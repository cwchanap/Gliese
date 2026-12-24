import * as Phaser from 'phaser';

import { findMap, type MapTransition } from '$lib/game/content/maps';
import { cloneMapExploration } from '$lib/game/core/map-exploration';
import { cloneQuestState } from '$lib/game/core/quests';
import { playSfx } from '$lib/game/phaser/audio';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { getPlaytimeSeconds } from '$lib/game/save/playtime';
import { SAVE_STATE_VERSION, type SaveState } from '$lib/game/save/save-state';
import { writeSaveSlot, type SaveSlotRecord } from '$lib/game/save/slots';
import { flushSaveStorage } from '$lib/game/save/storage';
import { captureSaveThumbnail } from '$lib/game/save/thumbnail';
import { cloneInventory, cloneResolvedEncounterDrops, cloneShopStockState } from './run-state';
import { statusMessage } from './status';
import { resolveWorldMap } from './backgrounds';

/**
 * Turns the scene into save snapshots and writes them to the slots.
 *
 * Unlike the other world modules this one is built once per scene, not per `create()`:
 * a deferred write queued by an earlier incarnation still lands on this instance, so the
 * instance and the render epoch fencing it outlive a restart. Only the thumbnail cache is
 * reset by `create()` (`resetThumbnailCache`).
 */
export class WorldSaves {
	// Bumped on scene shutdown: a deferred POST_RENDER callback that was queued
	// before a same-update scene switch (pickup autosave followed by
	// startBattle) must not treat the shared canvas as this scene's frame.
	private renderEpoch = 0;
	// Copying the canvas and encoding a JPEG is expensive, so thumbnails are
	// captured once per map and reused while the save stays on it.
	private lastThumbnailMapId: string | null = null;
	private lastThumbnail: string | undefined;

	constructor(private readonly scene: WorldScene) {}

	/** `create()` starts the thumbnail cache over: the new run captures its own first frame. */
	resetThumbnailCache() {
		this.lastThumbnailMapId = null;
		this.lastThumbnail = undefined;
	}

	/** Shutdown: frames rendered after this belong to whichever scene took the canvas. */
	invalidatePendingFrames() {
		this.renderEpoch += 1;
	}

	buildSaveState(): SaveState {
		const { scene } = this;
		const { run } = scene;
		const quests = cloneQuestState(run.quests);
		// The in-flight scene was already popped; re-add it at the head so
		// snapshots taken during its request keep the unseen cue. The success
		// path clears the field before snapshotting, so it is consumed exactly
		// once, and a re-created scene's fresh story makes a stale response
		// settle as foreign instead of re-adding a duplicate.
		if (scene.story.storySceneInFlight) {
			quests.pendingEffects.unshift({ ...scene.story.storySceneInFlight.effect });
		}
		return {
			version: SAVE_STATE_VERSION,
			mapId: scene.mapId,
			player: {
				level: run.playerProgress.level,
				xp: run.playerProgress.xp,
				hp: run.playerProgress.hp,
				attack: run.playerProgress.attack,
				x: scene.player?.x ?? 64,
				y: scene.player?.y ?? 64,
				facing: scene.facing
			},
			flags: {
				clearedEncounters: [...run.clearedEncounterIds].sort(),
				clearedEncounterUnitCounts: { ...run.clearedEncounterUnitCounts },
				collectedPickups: [...run.collectedPickupIds].sort(),
				resolvedEncounterDrops: cloneResolvedEncounterDrops(run.resolvedEncounterDrops)
			},
			inventory: cloneInventory(run.inventory),
			equipment: { ...run.equipment },
			wallet: { ...run.wallet },
			shops: {
				stock: cloneShopStockState(run.shopStock)
			},
			quests,
			mapExploration: cloneMapExploration(run.mapExploration),
			seenDiscoveries: [...run.seenDiscoveryIds].sort()
		};
	}

	/** The save a map transition writes: the hero arrives at the next map's door. */
	buildTransitionSaveState(transition: MapTransition): SaveState {
		const { scene } = this;
		const nextMap = resolveWorldMap(transition.toMapId, scene.run.quests, scene.renderOptions);
		const arrival = transition.arrival;
		const saveState = this.buildSaveState();

		return {
			...saveState,
			mapId: nextMap.id,
			player: {
				...saveState.player,
				x: arrival?.x ?? nextMap.spawn.x,
				y: arrival?.y ?? nextMap.spawn.y,
				facing: arrival?.facing ?? nextMap.spawnDirection
			}
		};
	}

	/**
	 * Persists the autosave slot after this scene's next rendered frame, so the
	 * thumbnail captures the completed canvas. Resolves only once the attempt
	 * settled: `confirmed` when the write was confirmed on storage, including the
	 * adapter's asynchronous flush; `skipped` when nothing is written: a
	 * non-saving tooling run, or a dialogue still being read, whose end writes
	 * it. Ordinary callers may ignore the result; the prologue-end card awaits
	 * it.
	 */
	writeAutosave(state: SaveState): Promise<'confirmed' | 'failed' | 'skipped'> {
		if (this.isNonSavingRun || this.scene.dialogue.saveOwed) return Promise.resolve('skipped');
		return new Promise((resolve) => {
			this.afterNextRenderedFrame((canvasOwned) => {
				void this.persistAutosaveSlot(state, canvasOwned).then((saved) => {
					resolve(saved ? 'confirmed' : 'failed');
				});
			});
		});
	}

	writeManualSlot(slot: 1 | 2) {
		const { scene } = this;
		if (this.isNonSavingRun || scene.dialogue.saveOwed) {
			scene.hud.publish(statusMessage('status.saveFailed'));
			return;
		}
		const state = this.buildSaveState();
		this.afterNextRenderedFrame(async (canvasOwned) => {
			try {
				const result = writeSaveSlot(slot, this.buildSlotRecord('manual', state, canvasOwned));
				// setItem only queues the disk write on Tauri — wait for it before
				// telling the player the save landed (review: critical).
				if (!(await flushSaveStorage())) {
					throw new Error('The save was not confirmed on disk.');
				}
				playSfx(scene, 'save');
				scene.hud.publish(
					statusMessage(result.thumbnailDropped ? 'status.savedWithoutThumbnail' : 'status.saved')
				);
			} catch (error) {
				console.error('Failed to persist manual save slot.', error);
				scene.hud.publish(statusMessage('status.saveFailed'));
			}
		});
	}

	/**
	 * Dev and protected fallback tooling runs are throwaway: they never overwrite
	 * the player's save slots. The start-map lookup matches BootScene, so an
	 * unknown id leaves a normal, saving run.
	 */
	private get isNonSavingRun(): boolean {
		return (
			this.scene.saveWritesDisabled || findMap(this.scene.renderOptions.startMapId) !== undefined
		);
	}

	private async persistAutosaveSlot(state: SaveState, canvasOwned: boolean): Promise<boolean> {
		try {
			writeSaveSlot(0, this.buildSlotRecord('autosave', state, canvasOwned));
			// The adapter queues an asynchronous disk write; a cache-only
			// "success" must still reach the log when the disk rejects it.
			if (await flushSaveStorage()) {
				return true;
			}
			console.error('Autosave slot was not confirmed on disk.');
			return false;
		} catch (error) {
			// The envelope already retried without thumbnails; a remaining failure
			// means storage is unavailable. Never break gameplay over the autosave.
			console.error('Failed to persist autosave slot.', error);
			return false;
		}
	}

	private buildSlotRecord(
		kind: SaveSlotRecord['kind'],
		state: SaveState,
		canvasOwned = true
	): SaveSlotRecord {
		return {
			kind,
			savedAt: new Date().toISOString(),
			playtimeSeconds: getPlaytimeSeconds(),
			thumbnail: this.captureSlotThumbnail(state.mapId, canvasOwned),
			state
		};
	}

	private captureSlotThumbnail(mapId: string, canvasOwned = true): string | undefined {
		// The canvas belongs to another scene (battle started after this save
		// was queued): capturing would cache a foreign frame under this map's
		// id. Reuse the last good thumbnail or save without one — the save
		// itself must still land.
		if (!canvasOwned) {
			return this.lastThumbnail;
		}
		if (mapId !== this.lastThumbnailMapId) {
			// A fade would leave a blank preview: the arrival saves again once it has cleared.
			if (this.scene.fieldCamera.isFading) return undefined;
			const captured = captureSaveThumbnail(this.scene.game?.canvas);
			// Cache only a successful capture — a failed one (canvas not ready
			// yet) must retry on the next save, not stay dropped until the map
			// changes.
			if (captured !== undefined) {
				this.lastThumbnail = captured;
				this.lastThumbnailMapId = mapId;
			}
			return captured;
		}
		return this.lastThumbnail;
	}

	/**
	 * Run `action` on the renderer's post-render tick — after every scene has
	 * drawn, while the canvas buffer still holds the completed frame. This is
	 * what lets thumbnail capture work without preserveDrawingBuffer (which
	 * would slow every frame). Renderers without an event emitter — mocked or
	 * headless environments — run the action immediately.
	 *
	 * The action receives whether THIS scene still owned the canvas when the
	 * frame rendered: a same-update scene switch (pickup autosave queued, then
	 * startBattle) shuts this scene down before the render pass, so the
	 * post-render canvas holds another scene's frame.
	 */
	private afterNextRenderedFrame(action: (canvasOwned: boolean) => void) {
		const renderer = this.scene.game?.renderer;
		if (typeof renderer?.once !== 'function') {
			action(true);
			return;
		}
		const epoch = this.renderEpoch;
		renderer.once(Phaser.Renderer.Events.POST_RENDER, () => {
			action(epoch === this.renderEpoch);
		});
	}
}
