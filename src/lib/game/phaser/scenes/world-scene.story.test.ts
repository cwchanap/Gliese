import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type EquipmentState, createEmptyEquipment } from '$lib/game/core/equipment';
import type { HudCommand } from '$lib/game/ui-bridge/events';
import type { WorldSceneStatus } from './WorldScene';
import { overworldMap } from '$lib/game/content/maps/overworld/map';
import { anchorPoint } from '$lib/game/content/maps/overworld/world';
import { phaserState } from './test-harness/phaser-mock';
import { storyClientMock } from './test-harness/module-mocks';
import {
	setUpWorldScene,
	tearDownWorldScene,
	openGround,
	installLocationSearch,
	flushStoryDialogue,
	createSlotCaptureStorage
} from './test-harness/scene-harness';

// vitest hoists `vi.mock` only within the file that calls it, so every scene test file repeats
// these calls. The factories and the state they share with the tests live in ./test-harness.
vi.mock('phaser', async () => (await import('./test-harness/phaser-mock')).phaserModule());
vi.mock('$lib/game/story/client', async (importOriginal) =>
	(await import('./test-harness/module-mocks')).storyClientModule(importOriginal)
);
vi.mock('@tauri-apps/plugin-fs', async () =>
	(await import('./test-harness/module-mocks')).tauriFsModule()
);
vi.mock('$lib/game/i18n/store', async () =>
	(await import('./test-harness/module-mocks')).i18nStoreModule()
);
vi.mock('$lib/game/i18n/translate', async () =>
	(await import('./test-harness/module-mocks')).i18nTranslateModule()
);
vi.mock('$lib/game/i18n/content', async () =>
	(await import('./test-harness/module-mocks')).i18nContentModule()
);
vi.mock('$lib/game/content/backgrounds/map-background-registry', async () =>
	(await import('./test-harness/module-mocks')).mapBackgroundRegistryModule()
);

describe('WorldScene', () => {
	beforeEach(setUpWorldScene);
	afterEach(tearDownWorldScene);

	/** Seeds the end-of-prologue moment: every quest completed, the final
	 * chapter-one scene queued just ahead of the terminal card marker, exactly
	 * as the chapter-one checkpoint on disk would hold it. */
	async function createPrologueEndScene(equipment?: EquipmentState) {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			dialogue: {
				session: unknown;
			};
			run: {
				quests: { pendingEffects: unknown[] };
			};
			story: {
				storyEffectRunning: boolean;
				storySceneHold: boolean;
			};
			hud: {
				lastPublishedStatus: unknown;
			};
			handleHudCommand: (command: HudCommand) => void;
		};

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'overworld',
				...(equipment ? { equipment } : {}),
				quests: {
					...questStateAt(null),
					pendingEffects: [
						{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
						{ type: 'show-prologue-end' }
					]
				}
			}
		});

		return { scene, sceneState };
	}

	it('plays the title theme for the end card when Continue skips the Chapter One scene', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { resetAudio } = await import('$lib/game/phaser/audio');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const add = vi.fn((key: string) => ({ key, volume: 0, play: vi.fn(), destroy: vi.fn() }));
		Object.assign(scene, {
			sound: { play: vi.fn(), add },
			cache: { audio: { exists: (key: string) => key.startsWith('bgm-') } },
			game: { events: { on: vi.fn(), off: vi.fn() } }
		});

		try {
			// The Chapter One checkpoint: only the card marker is still pending.
			scene.create({
				saveState: {
					...createMorningSaveState(),
					mapId: 'overworld',
					quests: { ...questStateAt(null), pendingEffects: [{ type: 'show-prologue-end' }] }
				},
				reason: 'resume'
			});
			expect(add.mock.calls.map(([key]) => key)).toEqual(['bgm-tunnel']);

			scene.update(0, 16);

			expect(add.mock.calls.map(([key]) => key)).toEqual(['bgm-tunnel', 'bgm-title']);
		} finally {
			resetAudio();
		}
	});

	/** Drives the story dialogue to its final line and closes it. */
	function closeStoryDialogue(sceneState: {
		dialogue: { session: unknown };
		handleHudCommand: (command: HudCommand) => void;
	}) {
		let guard = 0;
		while (sceneState.dialogue.session && guard < 64) {
			sceneState.handleHudCommand({ type: 'dialogue-advance' });
			guard += 1;
		}

		expect(sceneState.dialogue.session).toBeNull();
	}

	it('publishes storyEffectPending on the initial ready frame and flips it false once the opening dialogue closes', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			dialogue: { session: unknown };
			story: { storyEffectRunning: boolean };
			handleHudCommand: (command: HudCommand) => void;
		};

		try {
			// A fresh run boots with the opening narration still queued, so the
			// first ready frame must already carry the freeze flag.
			scene.create({
				saveState: {
					...createMorningSaveState(),
					mapId: 'overworld',
					quests: {
						...questStateAt('talk-to-mott'),
						pendingEffects: [{ type: 'play-scene', sceneId: 'prologue.opening' }]
					}
				}
			});

			const readyStates = emitHudStateSpy.mock.calls
				.map(([state]) => state as { ready?: boolean; storyEffectPending?: boolean })
				.filter((state) => state.ready);
			expect(readyStates.length).toBeGreaterThan(0);
			expect(readyStates.every((state) => state.storyEffectPending === true)).toBe(true);

			scene.update(0, 16);
			await flushStoryDialogue();
			expect(sceneState.dialogue.session).toBeTruthy();

			// The prose arrival publish still carried the in-flight hold: the
			// flag stayed raised through the effect running.
			const shown = emitHudStateSpy.mock.calls.at(-1)![0] as {
				storyEffectPending?: boolean;
			};
			expect(shown.storyEffectPending).toBe(true);

			// Closing the dialogue releases the hold: the next publish reads false.
			closeStoryDialogue(sceneState);
			scene.update(16, 16);
			await flushStoryDialogue();
			expect(sceneState.story.storyEffectRunning).toBe(false);
			const last = emitHudStateSpy.mock.calls.at(-1)![0] as {
				storyEffectPending?: boolean;
			};
			expect(last.storyEffectPending).toBe(false);
		} finally {
			emitHudStateSpy.mockRestore();
		}
	});

	it('runs the chapter title card: title-card sfx, an emptied queue persisted to slot 0, a freeze that stops Grik, and a clear republish on chapter-title-done', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const emitChapterTitleSpy = vi.spyOn(events, 'emitChapterTitle');
		const slots = await import('$lib/game/save/slots');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);

		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const play = vi.fn();
		Object.assign(scene, {
			sound: { play, add: vi.fn(() => ({ play: vi.fn(), destroy: vi.fn() })) },
			cache: { audio: { exists: (key: string) => key === 'title-card' } }
		});
		const sceneState = scene as unknown as {
			run: { quests: { pendingEffects: unknown[] } };
			story: { storyEffectRunning: boolean };
			handleHudCommand: (command: HudCommand) => void;
		};

		try {
			// The queue is seeded directly with the card marker (no objective
			// completes into it here; the objective-driven path has its own test).
			scene.create({
				saveState: {
					...createMorningSaveState(),
					mapId: 'overworld',
					quests: { ...questStateAt(null), pendingEffects: [{ type: 'show-chapter-title' }] }
				}
			});

			scene.update(0, 16);
			await flushStoryDialogue();

			expect(emitChapterTitleSpy).toHaveBeenCalledTimes(1);
			expect(play).toHaveBeenCalledWith('title-card', expect.anything());
			expect(sceneState.run.quests.pendingEffects).toEqual([]);
			expect(sceneState.story.storyEffectRunning).toBe(true);

			// Consumption persists: the autosave holds an emptied queue so a
			// reload never replays the card.
			await vi.waitFor(() => expect(memoryStorage.setItem).toHaveBeenCalled());
			const autosave = slots.loadSaveSlots(memoryStorage).slots[0];
			expect(autosave?.kind).toBe('autosave');
			expect(autosave?.state.quests.pendingEffects).toEqual([]);

			// The card owns the screen: further ticks keep the freeze up and the
			// HUD flag raised.
			scene.update(16, 16);
			scene.update(32, 16);
			expect(sceneState.story.storyEffectRunning).toBe(true);
			const held = emitHudStateSpy.mock.calls.at(-1)![0] as {
				storyEffectPending?: boolean;
			};
			expect(held.storyEffectPending).toBe(true);

			// The freeze is real: a held movement key cannot move Grik behind
			// the card.
			Object.assign(phaserState.playerMarker, openGround);
			phaserState.wasdKeys.down.isDown = true;
			scene.update(48, 1000);
			phaserState.wasdKeys.down.isDown = false;
			expect(phaserState.playerMarker.x).toBe(openGround.x);
			expect(phaserState.playerMarker.y).toBe(openGround.y);

			// The shell's dismissal releases the freeze and republishes at once.
			emitHudStateSpy.mockClear();
			sceneState.handleHudCommand({ type: 'chapter-title-done' });
			expect(sceneState.story.storyEffectRunning).toBe(false);
			expect(emitHudStateSpy).toHaveBeenCalledTimes(1);
			const released = emitHudStateSpy.mock.calls[0]![0] as {
				storyEffectPending?: boolean;
			};
			expect(released.storyEffectPending).toBe(false);

			// Control returns for real: the same held key moves Grik again.
			Object.assign(phaserState.playerMarker, openGround);
			phaserState.wasdKeys.down.isDown = true;
			scene.update(64, 1000);
			phaserState.wasdKeys.down.isDown = false;
			expect(phaserState.playerMarker.y).toBeGreaterThan(openGround.y);
		} finally {
			emitHudStateSpy.mockRestore();
			emitChapterTitleSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('reads the gear hooks: the inspection queues its scene, freezes the field, and hands the objective to the desk', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			run: { quests: { pendingEffects: unknown[] } };
			dialogue: { session: { id: string; mode: string; canClose: boolean } | null };
			saves: { buildSaveState: () => ReturnType<typeof createMorningSaveState> };
		};

		try {
			const save = createMorningSaveState();
			scene.create({
				saveState: {
					...save,
					mapId: 'hero-house',
					player: { ...save.player, facing: 'up' },
					quests: questStateAt('put-on-hunting-gear')
				}
			});

			// The hooks discovery stands west of the hall's south wall; its
			// approach is clear of Mott and Tikka (asserted in maps.test.ts).
			Object.assign(phaserState.playerMarker, { x: 208, y: 308 });
			phaserState.interactKeys.e.justDown = true;
			scene.update(16, 16);
			// The inspection's own publish already carries the freeze: the scene
			// sits in the queue from the moment readDiscovery unshifted it, one
			// tick before the pop opens the dialogue.
			expect(sceneState.run.quests.pendingEffects).toEqual([
				{ type: 'play-scene', sceneId: 'prologue.home-gear-hooks' }
			]);
			const queued = emitHudStateSpy.mock.calls.at(-1)![0] as {
				storyEffectPending?: boolean;
			};
			expect(queued.storyEffectPending).toBe(true);
			// The queue pops on the tick after the inspection read it.
			scene.update(32, 16);
			await flushStoryDialogue();

			// The scene is on screen and cannot be closed early: the field is
			// frozen behind it while it plays.
			expect(sceneState.dialogue.session).toMatchObject({
				id: 'scene:prologue.home-gear-hooks',
				mode: 'system',
				canClose: false
			});
			const shown = emitHudStateSpy.mock.calls.at(-1)![0] as {
				storyEffectPending?: boolean;
			};
			expect(shown.storyEffectPending).toBe(true);

			// The inspection itself already counted: the next objective waits.
			expect(
				sceneState.saves.buildSaveState().quests.entries['prologue-proving-morning']
			).toMatchObject({ currentObjectiveId: 'read-father-desk' });
			expect(
				sceneState.saves.buildSaveState().quests.completedObjectives['prologue-proving-morning']
			).toContain('put-on-hunting-gear');
		} finally {
			emitHudStateSpy.mockRestore();
		}
	});

	it('closes the door talk into a doorstep fade: the restart lands at grikDoorstep with narration and the title card queued', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { grikDoorstep } = await import('$lib/game/content/quests');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			dialogue: { session: unknown };
			saves: { buildSaveState: () => ReturnType<typeof createMorningSaveState> };
			handleHudCommand: (command: HudCommand) => void;
		};

		const save = createMorningSaveState();
		scene.create({
			saveState: {
				...save,
				mapId: 'overworld',
				quests: questStateAt('talk-to-drogg-door')
			}
		});

		// Drogg waits on his door anchor outside Grik's house.
		Object.assign(phaserState.playerMarker, anchorPoint('sundrop-drogg-home-door'));
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();
		expect(sceneState.dialogue.session).toBeTruthy();

		// The talk counted as soon as the dialogue opened; the staged move
		// waits behind it until the conversation closes.
		expect(
			sceneState.saves.buildSaveState().quests.entries['prologue-proving-morning']
		).toMatchObject({ currentObjectiveId: 'collect-practice-spear' });

		closeStoryDialogue(sceneState);
		scene.update(16, 16);

		expect(scene.scene.restart).toHaveBeenCalledTimes(1);
		const payload = vi.mocked(scene.scene.restart).mock.calls.at(-1)?.[0] as
			| Parameters<InstanceType<typeof WorldScene>['create']>[0]
			| undefined;
		if (!payload?.saveState || !('reason' in payload)) {
			throw new Error('Expected story-move restart payload');
		}
		expect(payload.reason).toBe('story-move');
		expect(payload.saveState).toMatchObject({
			mapId: grikDoorstep.mapId,
			player: expect.objectContaining({
				x: grikDoorstep.x,
				y: grikDoorstep.y,
				facing: grikDoorstep.facing
			})
		});
		// The move itself is consumed: the arrival scene opens on the narration
		// and the chapter title card with Drogg already gone.
		expect(payload.saveState.quests.pendingEffects).toEqual([
			{ type: 'play-scene', sceneId: 'prologue.morning-narration' },
			{ type: 'show-chapter-title' }
		]);
	});

	it('consumes the prologue-end marker only after the last chapter-one dialogue closes, then persists the finished slot', async () => {
		const slots = await import('$lib/game/save/slots');
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);
		const { scene, sceneState } = await createPrologueEndScene();

		try {
			scene.update(0, 16);
			await flushStoryDialogue();

			// The chapter-one scene is on screen; the marker is still queued.
			expect(sceneState.dialogue.session).toBeTruthy();
			expect(sceneState.run.quests.pendingEffects).toContainEqual({ type: 'show-prologue-end' });
			expect(emitPrologueEndSpy).not.toHaveBeenCalled();

			closeStoryDialogue(sceneState);
			scene.update(16, 16);

			await vi.waitFor(() => expect(emitPrologueEndSpy).toHaveBeenCalledWith({ success: true }));
			expect(sceneState.run.quests.pendingEffects).toEqual([]);

			const autosave = slots.loadSaveSlots(memoryStorage).slots[0];
			expect(autosave?.kind).toBe('autosave');
			expect(autosave?.state.quests.pendingEffects).toEqual([]);
			const entries = Object.values(autosave?.state.quests.entries ?? {});
			expect(entries).toHaveLength(8);
			expect(entries.every((entry) => entry?.status === 'completed')).toBe(true);
			// The freeze holds until the shell tears the scene down on dismiss.
			expect(sceneState.story.storyEffectRunning).toBe(true);
		} finally {
			emitPrologueEndSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('persists the chapter-one checkpoint and the terminal write through the same post-render queue and never restores the pending marker', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		const storage = await import('$lib/game/save/storage');
		const fs = await import('@tauri-apps/plugin-fs');
		const tauriStorage = await import('$lib/game/save/tauri-storage');
		const mockedFs = vi.mocked(fs);

		// The real disk-backed adapter with deferred filesystem operations: the
		// checkpoint write reaches writeTextFile and stalls there, the terminal
		// write queues behind it, so the asynchronous persistence order — not
		// just the synchronous cache writes — is what the assertions read.
		const diskWrites: Array<{ path: string; contents: string; resolve: () => void }> = [];
		mockedFs.exists.mockResolvedValue(false);
		mockedFs.mkdir.mockResolvedValue(undefined);
		mockedFs.readTextFile.mockResolvedValue('');
		mockedFs.rename.mockResolvedValue(undefined);
		mockedFs.writeTextFile.mockImplementation(
			(path, contents) =>
				new Promise<void>((resolve) => {
					diskWrites.push({ path: String(path), contents, resolve });
				})
		);

		const globalScope = globalThis as { window?: unknown };
		const originalWindow = globalScope.window;
		globalScope.window = { __TAURI_INTERNALS__: {} };
		let adapter: Awaited<ReturnType<typeof tauriStorage.hydrateTauriStorage>>;
		try {
			adapter = await tauriStorage.hydrateTauriStorage();
		} finally {
			globalScope.window = originalWindow;
		}
		storage.setSaveStorage(adapter);

		const renderer = phaserState.renderer as { once?: unknown };
		const originalOnce = renderer.once;
		const postRenderCallbacks: Array<() => void> = [];
		renderer.once = vi.fn((event: string, callback: () => void) => {
			if (event === 'postrender') postRenderCallbacks.push(callback);
		});

		try {
			const { scene, sceneState } = await createPrologueEndScene();
			scene.update(0, 16);
			await flushStoryDialogue();
			closeStoryDialogue(sceneState);
			scene.update(16, 16);
			await flushStoryDialogue();

			// Both the chapter-one checkpoint and the terminal write wait on the
			// same post-render tick, in registration order.
			expect(postRenderCallbacks).toHaveLength(2);

			// The checkpoint write reaches the disk first and stalls there.
			postRenderCallbacks[0]();
			await vi.waitFor(() => expect(diskWrites).toHaveLength(1));
			const saveFilePath = `${tauriStorage.SAVE_FILE_DIR}/${tauriStorage.SAVE_FILE_TMP_NAME}`;
			expect(diskWrites[0]?.path).toBe(saveFilePath);
			const checkpointPayload = JSON.parse(diskWrites[0]?.contents ?? '') as {
				slots: Array<{ state: { quests: { pendingEffects: unknown[] } } } | null>;
			};
			// First durable write: the checkpoint still carries the pending marker.
			expect(checkpointPayload.slots[0]?.state.quests.pendingEffects).toEqual([
				{ type: 'show-prologue-end' }
			]);

			// The terminal write queues behind the in-flight checkpoint write.
			postRenderCallbacks[1]();
			// Completion stays unannounced while durability is unresolved.
			expect(emitPrologueEndSpy).not.toHaveBeenCalled();

			diskWrites[0]?.resolve();
			await vi.waitFor(() => expect(diskWrites).toHaveLength(2));
			expect(diskWrites[1]?.path).toBe(saveFilePath);
			// Still unannounced: the terminal write has not been confirmed yet.
			expect(emitPrologueEndSpy).not.toHaveBeenCalled();

			diskWrites[1]?.resolve();
			await vi.waitFor(() => expect(emitPrologueEndSpy).toHaveBeenCalledWith({ success: true }));
			expect(emitPrologueEndSpy).toHaveBeenCalledTimes(1);

			// The durable order on disk is checkpoint first, terminal last, and
			// the final committed payload holds the finished state: a queued
			// checkpoint can never overwrite the terminal slot, synchronously or
			// across the asynchronous flush.
			const saveFileWrites = diskWrites.filter((write) => write.path === saveFilePath);
			expect(saveFileWrites).toHaveLength(2);
			const terminalPayload = JSON.parse(saveFileWrites[1]?.contents ?? '') as {
				slots: Array<{ state: { quests: { pendingEffects: unknown[] } } } | null>;
			};
			expect(terminalPayload.slots[0]?.state.quests.pendingEffects).toEqual([]);
		} finally {
			renderer.once = originalOnce;
			emitPrologueEndSpy.mockRestore();
			storage.setSaveStorage(undefined);
			tauriStorage.__resetTauriStorageForTests();
			mockedFs.writeTextFile.mockReset();
			mockedFs.exists.mockReset();
			mockedFs.mkdir.mockReset();
			mockedFs.readTextFile.mockReset();
			mockedFs.rename.mockReset();
		}
	});

	it('resolves the prologue-end signal with a failure when the adapter flush does not confirm the terminal write', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = { ...createSlotCaptureStorage(), flush: vi.fn(async () => false) };
		storage.setSaveStorage(memoryStorage);
		const { scene, sceneState } = await createPrologueEndScene();

		try {
			scene.update(0, 16);
			await flushStoryDialogue();
			closeStoryDialogue(sceneState);
			scene.update(16, 16);

			// An unconfirmed flush is an explicit failure, not a hang, not a success.
			await vi.waitFor(() => expect(emitPrologueEndSpy).toHaveBeenCalledWith({ success: false }));
			expect(sceneState.story.storyEffectRunning).toBe(true);
		} finally {
			emitPrologueEndSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('resolves the prologue-end signal with a failure when the terminal slot write throws', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		const storage = await import('$lib/game/save/storage');
		const base = createSlotCaptureStorage();
		const memoryStorage = {
			...base,
			setItem: vi.fn((key: string, value: string) => {
				if (key === 'gliese.saves.v1') throw new Error('storage unavailable');
				base.setItem(key, value);
			})
		};
		storage.setSaveStorage(memoryStorage);
		const { scene, sceneState } = await createPrologueEndScene();

		try {
			scene.update(0, 16);
			await flushStoryDialogue();
			closeStoryDialogue(sceneState);
			scene.update(16, 16);

			await vi.waitFor(() => expect(emitPrologueEndSpy).toHaveBeenCalledWith({ success: false }));
			expect(sceneState.story.storyEffectRunning).toBe(true);
		} finally {
			emitPrologueEndSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('completes the prologue-end card path without any disk write on a ?startMap= dev run', async () => {
		const restoreLocation = installLocationSearch('?startMap=overworld');
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);
		const { scene, sceneState } = await createPrologueEndScene();

		try {
			scene.update(0, 16);
			await flushStoryDialogue();
			closeStoryDialogue(sceneState);
			scene.update(16, 16);

			// The throwaway run still plays the card path, saving nothing and
			// reporting the skipped checkpoint instead of a confirmed one.
			await vi.waitFor(() =>
				expect(emitPrologueEndSpy).toHaveBeenCalledWith({ success: false, saveSkipped: true })
			);
			expect(sceneState.dialogue.session).toBeNull();
			expect(memoryStorage.setItem).not.toHaveBeenCalled();
		} finally {
			restoreLocation();
			emitPrologueEndSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('keeps Grik frozen behind the card after a failed terminal save and never restarts the scene', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = { ...createSlotCaptureStorage(), flush: vi.fn(async () => false) };
		storage.setSaveStorage(memoryStorage);
		const { scene, sceneState } = await createPrologueEndScene();

		try {
			scene.update(0, 16);
			await flushStoryDialogue();
			closeStoryDialogue(sceneState);
			scene.update(16, 16);
			await vi.waitFor(() => expect(emitPrologueEndSpy).toHaveBeenCalledWith({ success: false }));

			// The card is up (failed or not): no movement, no story-gate restart,
			// and the signal never repeats while the world stays frozen.
			Object.assign(phaserState.playerMarker, openGround);
			phaserState.wasdKeys.down.isDown = true;
			scene.update(0, 1000);
			phaserState.wasdKeys.down.isDown = false;

			expect(phaserState.playerMarker.x).toBe(openGround.x);
			expect(phaserState.playerMarker.y).toBe(openGround.y);

			// Interaction stays frozen too: even with the save unconfirmed,
			// pressing interact beside an ambient villager opens no conversation
			// behind the card (the freeze outlives the flush, whatever its result).
			Object.assign(phaserState.playerMarker, anchorPoint('sundrop-wanderer'));
			phaserState.interactKeys.e.justDown = true;
			scene.update(0, 16);
			phaserState.interactKeys.e.justDown = false;
			expect(sceneState.dialogue.session).toBeNull();

			expect(sceneState.story.storyEffectRunning).toBe(true);
			expect(scene.scene.restart).not.toHaveBeenCalled();
			expect(emitPrologueEndSpy).toHaveBeenCalledTimes(1);
		} finally {
			emitPrologueEndSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('keeps Grik frozen behind the card after a successful terminal save: no movement, no interaction', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);
		const { scene, sceneState } = await createPrologueEndScene();

		try {
			scene.update(0, 16);
			await flushStoryDialogue();
			closeStoryDialogue(sceneState);
			scene.update(16, 16);
			await vi.waitFor(() => expect(emitPrologueEndSpy).toHaveBeenCalledWith({ success: true }));

			// The confirmed terminal write does not unfreeze the world: movement
			// stays blocked until the shell tears the scene down on dismissal.
			Object.assign(phaserState.playerMarker, openGround);
			phaserState.wasdKeys.down.isDown = true;
			scene.update(0, 1000);
			phaserState.wasdKeys.down.isDown = false;
			expect(phaserState.playerMarker.x).toBe(openGround.x);
			expect(phaserState.playerMarker.y).toBe(openGround.y);

			// Interaction stays blocked as well: beside an ambient villager, the
			// drained interact press must not open a conversation behind the card.
			Object.assign(phaserState.playerMarker, anchorPoint('sundrop-wanderer'));
			phaserState.interactKeys.e.justDown = true;
			scene.update(0, 16);
			phaserState.interactKeys.e.justDown = false;
			expect(sceneState.dialogue.session).toBeNull();

			expect(sceneState.story.storyEffectRunning).toBe(true);
			expect(scene.scene.restart).not.toHaveBeenCalled();
			expect(emitPrologueEndSpy).toHaveBeenCalledTimes(1);
		} finally {
			emitPrologueEndSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('holds the story queue when the chapter-one request fails and never saves past the unseen cue', async () => {
		const slots = await import('$lib/game/save/slots');
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		storyClientMock.getStoryScene.mockRejectedValueOnce(new Error('story service unavailable'));
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);

		// The chapter-one checkpoint is already durable, carrying both effects.
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		slots.writeSaveSlot(0, {
			kind: 'autosave',
			savedAt: '2026-11-15T12:00:00.000Z',
			playtimeSeconds: 600,
			state: {
				...createMorningSaveState(),
				mapId: 'overworld',
				quests: {
					...questStateAt(null),
					pendingEffects: [
						{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
						{ type: 'show-prologue-end' }
					]
				}
			}
		});

		const { scene, sceneState } = await createPrologueEndScene();
		try {
			scene.update(0, 16);
			await vi.waitFor(() => expect(sceneState.story.storyEffectRunning).toBe(false));

			// The rejected request must not reach the terminal card.
			expect(emitPrologueEndSpy).not.toHaveBeenCalled();
			expect(sceneState.dialogue.session).toBeNull();
			// The failed scene stays queued ahead of the marker: no skipping.
			expect(sceneState.run.quests.pendingEffects).toEqual([
				{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
				{ type: 'show-prologue-end' }
			]);

			// Later updates keep holding the queue: the marker is not consumed.
			scene.update(16, 16);
			scene.update(32, 16);
			await flushStoryDialogue();
			expect(emitPrologueEndSpy).not.toHaveBeenCalled();
			expect(sceneState.run.quests.pendingEffects).toEqual([
				{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
				{ type: 'show-prologue-end' }
			]);

			// The hold is not a freeze: Grik can still walk the world.
			Object.assign(phaserState.playerMarker, openGround);
			phaserState.wasdKeys.down.isDown = true;
			scene.update(48, 1000);
			phaserState.wasdKeys.down.isDown = false;
			expect(phaserState.playerMarker.y).toBeGreaterThan(openGround.y);

			// The unfinished checkpoint on disk still replays scene and marker.
			const autosave = slots.loadSaveSlots(memoryStorage).slots[0];
			expect(autosave?.state.quests.pendingEffects).toEqual([
				{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
				{ type: 'show-prologue-end' }
			]);
			// The failure wrote nothing: the seed is the only slot write.
			expect(memoryStorage.setItem).toHaveBeenCalledTimes(1);
		} finally {
			emitPrologueEndSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('keeps an in-flight chapter-one scene in saves during its request, so rejection and reload still resume with cue and marker', async () => {
		const slots = await import('$lib/game/save/slots');
		const storyClient = await import('$lib/game/story/client');
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);

		// The chapter-one checkpoint is already durable, carrying both effects
		// and the hero's sword.
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		slots.writeSaveSlot(0, {
			kind: 'autosave',
			savedAt: '2026-11-15T12:00:00.000Z',
			playtimeSeconds: 600,
			state: {
				...createMorningSaveState(),
				mapId: 'overworld',
				equipment: { ...createEmptyEquipment(), weapon: 'training-sword' },
				quests: {
					...questStateAt(null),
					pendingEffects: [
						{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
						{ type: 'show-prologue-end' }
					]
				}
			}
		});

		// The chapter-one prose request hangs; its effect has been popped off
		// the queue while the player waits.
		let rejectScene: (error: Error) => void = () => {};
		vi.mocked(storyClient.getStoryScene).mockImplementationOnce(
			() =>
				new Promise((_, reject) => {
					rejectScene = reject as (error: Error) => void;
				})
		);

		const { scene, sceneState } = await createPrologueEndScene({
			...createEmptyEquipment(),
			weapon: 'training-sword'
		});
		try {
			scene.update(0, 16);
			await flushStoryDialogue();
			expect(sceneState.dialogue.session).toBeNull();

			// While the request hangs, the player opens the Bag and unequips
			// the sword: a durable mutation that autosaves the scene-less window.
			sceneState.handleHudCommand({ type: 'unequip-slot', slot: 'weapon' });
			await vi.waitFor(() => expect(memoryStorage.setItem).toHaveBeenCalledTimes(2));

			// The intervening autosave must still carry the unseen cue.
			const pending = slots.loadSaveSlots(memoryStorage).slots[0];
			expect(pending?.state.equipment.weapon).toBeNull();
			expect(pending?.state.quests.pendingEffects).toEqual([
				{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
				{ type: 'show-prologue-end' }
			]);

			// The request rejects: requeue in memory and hold, writing nothing.
			rejectScene(new Error('story service unavailable'));
			await flushStoryDialogue();
			expect(emitPrologueEndSpy).not.toHaveBeenCalled();
			expect(sceneState.run.quests.pendingEffects).toEqual([
				{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
				{ type: 'show-prologue-end' }
			]);
			expect(sceneState.story.storySceneHold).toBe(true);
			expect(memoryStorage.setItem).toHaveBeenCalledTimes(2);

			// The hold is not silent: the existing field status names the
			// failure (as a retranslatable descriptor), while the world and
			// checkpoint stay as they were.
			expect(emitHudStateSpy).toHaveBeenLastCalledWith(
				expect.objectContaining({ status: 'Story could not load' })
			);
			expect(sceneState.hud.lastPublishedStatus).toEqual({
				key: 'status.storySceneFailed',
				params: {}
			});

			// Restart → Continue: the checkpoint on disk still replays the cue
			// ahead of the marker.
			const reloaded = slots.loadSaveSlots(memoryStorage).slots[0];
			expect(reloaded?.state.quests.pendingEffects).toEqual([
				{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
				{ type: 'show-prologue-end' }
			]);

			const { WorldScene } = await import('./WorldScene');
			const replay = new WorldScene();
			replay.create({ saveState: reloaded!.state });
			replay.update(0, 16);
			await flushStoryDialogue();
			expect(storyClient.getStoryScene).toHaveBeenCalledWith(
				expect.objectContaining({ sceneId: 'prologue.chapter-one' })
			);
			expect(emitPrologueEndSpy).not.toHaveBeenCalled();
		} finally {
			emitPrologueEndSpy.mockRestore();
			emitHudStateSpy.mockRestore();
			vi.mocked(storyClient.getStoryScene).mockClear();
			storage.setSaveStorage(undefined);
		}
	});

	it('requeues a superseded quest scene without holding or failing when a shop opens mid-load', async () => {
		const storyClient = await import('$lib/game/story/client');
		const { createDialogueSession } = await import('$lib/game/core/dialogue');
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');

		let resolveCancelled: (session: unknown) => void = () => {};
		vi.mocked(storyClient.getStoryScene)
			.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						resolveCancelled = resolve as (session: unknown) => void;
					})
			)
			.mockResolvedValueOnce(
				createDialogueSession({
					id: 'prologue.chapter-one',
					lines: [{ speaker: 'Narrator', text: 'Chapter One: The Hunt.' }],
					mode: 'system'
				})
			);

		const { scene, sceneState } = await createPrologueEndScene();
		const typedState = sceneState as unknown as {
			dialogue: {
				nearbyShopId: string | null;
				openShopId: string | null;
			};
			hud: {
				lastPublishedStatus: unknown;
			};
		};
		typedState.dialogue.nearbyShopId = 'sundrop-forge';
		try {
			scene.update(0, 16);
			await flushStoryDialogue();

			// Player opens the nearby shop before the scene request settles.
			sceneState.handleHudCommand({ type: 'open-shop', shopId: 'sundrop-forge' });
			expect(typedState.dialogue.openShopId).toBe('sundrop-forge');

			resolveCancelled(
				createDialogueSession({
					id: 'prologue.chapter-one',
					lines: [{ speaker: 'Narrator', text: 'Late arrival.' }],
					mode: 'system'
				})
			);
			await flushStoryDialogue();

			// Superseded request puts the cue back without holding or failing.
			expect(sceneState.story.storySceneHold).toBe(false);
			expect(sceneState.run.quests.pendingEffects).toEqual([
				{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
				{ type: 'show-prologue-end' }
			]);
			expect(typedState.hud.lastPublishedStatus).not.toEqual({
				key: 'status.storySceneFailed',
				params: {}
			});

			// Closing the shop lets the re-queued scene play normally.
			sceneState.handleHudCommand({ type: 'close-shop' });
			scene.update(16, 16);
			await flushStoryDialogue();
			expect(sceneState.dialogue.session).toBeTruthy();
			expect(sceneState.story.storySceneHold).toBe(false);
		} finally {
			emitHudStateSpy.mockRestore();
			vi.mocked(storyClient.getStoryScene).mockClear();
		}
	});

	it('still runs story-gate refreshes while storySceneHold is active and preserves the hold', async () => {
		const storyClient = await import('$lib/game/story/client');
		vi.mocked(storyClient.getStoryScene).mockRejectedValueOnce(
			new Error('story service unavailable')
		);

		const { scene, sceneState } = await createPrologueEndScene();
		const typedState = sceneState as unknown as {
			story: {
				storyRefreshPending: boolean;
				storyGateKey: string;
			};
			hud: {
				pendingFieldStatus: WorldSceneStatus | null;
			};
		};
		try {
			scene.update(0, 16);
			await vi.waitFor(() => expect(sceneState.story.storyEffectRunning).toBe(false));
			expect(sceneState.story.storySceneHold).toBe(true);

			// A held equip notice must not ride the restart over the failure
			// status the player needs to see.
			typedState.hud.pendingFieldStatus = {
				key: 'status.equippedItem',
				params: { itemName: { itemId: 'iron-cap' } }
			};
			typedState.story.storyRefreshPending = true;
			typedState.story.storyGateKey = 'stale';
			scene.update(16, 16);

			expect(scene.scene.restart).toHaveBeenCalledWith(
				expect.objectContaining({
					reason: 'story',
					storySceneHold: true,
					status: { key: 'status.storySceneFailed', params: {} }
				})
			);
		} finally {
			vi.mocked(storyClient.getStoryScene).mockClear();
		}
	});

	it('holds the cues the ridge inspection unlocks when its scene fails, and replays the ridge cue after reload', async () => {
		const slots = await import('$lib/game/save/slots');
		const storyClient = await import('$lib/game/story/client');
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);

		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			dialogue: {
				session: unknown;
			};
			run: {
				quests: { pendingEffects: unknown[] };
			};
			story: {
				storyEffectRunning: boolean;
				storySceneHold: boolean;
			};
		};

		// The cues inspecting the ridge queues behind its own scene.
		const unlockedCues = [
			{ type: 'play-scene', sceneId: 'prologue.the-vow' },
			{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
			{ type: 'show-prologue-end' }
		];
		const ridgeCue = { type: 'play-scene', sceneId: 'prologue.ridge-overlook' };
		const discovery = (overworldMap.discoveries ?? []).find(
			(candidate) => candidate.id === 'ridge-overlook'
		);
		expect(discovery).toBeDefined();

		// Only the ridge scene rejects; the unlocked scenes still load.
		storyClientMock.getStoryScene.mockRejectedValueOnce(new Error('story service unavailable'));

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'overworld',
				quests: { ...questStateAt('climb-to-the-ridge') }
			}
		});
		memoryStorage.setItem.mockClear();

		try {
			Object.assign(phaserState.playerMarker, { x: discovery!.x, y: discovery!.y });
			phaserState.interactKeys.e.justDown = true;
			scene.update(0, 16);

			// The inspection completes climb-to-the-ridge and checkpoints the
			// ridge cue ahead of every cue it unlocked.
			await vi.waitFor(() => expect(memoryStorage.setItem).toHaveBeenCalledTimes(1));
			const checkpoint = slots.loadSaveSlots(memoryStorage).slots[0];
			expect(checkpoint?.state.quests.pendingEffects).toEqual([ridgeCue, ...unlockedCues]);
			expect(checkpoint?.state.seenDiscoveries).toContain('ridge-overlook');

			// The ridge request pops and rejects: the unlocked cues stay queued
			// behind it, the hold status shows, and no card or terminal write runs.
			scene.update(16, 16);
			await vi.waitFor(() => expect(sceneState.story.storyEffectRunning).toBe(false));
			expect(sceneState.story.storySceneHold).toBe(true);
			expect(sceneState.dialogue.session).toBeNull();
			expect(emitPrologueEndSpy).not.toHaveBeenCalled();
			expect(sceneState.run.quests.pendingEffects).toEqual([ridgeCue, ...unlockedCues]);
			expect(memoryStorage.setItem).toHaveBeenCalledTimes(1);

			// Later frames keep holding: a story-gate restart preserves the cue,
			// and the on-disk checkpoint never loses it either.
			scene.update(32, 16);
			await flushStoryDialogue();
			expect(emitPrologueEndSpy).not.toHaveBeenCalled();
			expect(memoryStorage.setItem).toHaveBeenCalledTimes(1);
			expect(scene.scene.restart).toHaveBeenCalledWith(
				expect.objectContaining({ reason: 'story', storySceneHold: true })
			);
			expect(slots.loadSaveSlots(memoryStorage).slots[0]?.state.quests.pendingEffects).toEqual([
				ridgeCue,
				...unlockedCues
			]);

			// Continue replays the preserved checkpoint: the ridge scene loads this
			// time, then the unlocked cues run on to the end card.
			const reloaded = slots.loadSaveSlots(memoryStorage).slots[0];
			const replay = new WorldScene();
			const replayState = replay as unknown as {
				dialogue: {
					session: unknown;
				};
				run: {
					quests: { pendingEffects: unknown[] };
				};
				handleHudCommand: (command: HudCommand) => void;
			};
			replay.create({ saveState: reloaded!.state });
			replay.update(0, 16);
			await flushStoryDialogue();
			expect(storyClient.getStoryScene).toHaveBeenCalledWith(
				expect.objectContaining({ sceneId: 'prologue.ridge-overlook' })
			);
			expect(replayState.dialogue.session).toBeTruthy();

			closeStoryDialogue(replayState);
			replay.update(16, 16);
			await flushStoryDialogue();
			expect(replayState.dialogue.session).toBeTruthy();
			closeStoryDialogue(replayState);
			replay.update(32, 16);
			await flushStoryDialogue();
			expect(replayState.dialogue.session).toBeTruthy();
			closeStoryDialogue(replayState);
			replay.update(48, 16);

			await vi.waitFor(() => expect(emitPrologueEndSpy).toHaveBeenCalledWith({ success: true }));
			expect(replayState.run.quests.pendingEffects).toEqual([]);
		} finally {
			emitPrologueEndSpy.mockRestore();
			vi.mocked(storyClient.getStoryScene).mockClear();
			storage.setSaveStorage(undefined);
		}
	});

	it('consumes a shown chapter-one scene exactly once even when an autosave landed during its request', async () => {
		const slots = await import('$lib/game/save/slots');
		const storyClient = await import('$lib/game/story/client');
		const { createDialogueSession } = await import('$lib/game/core/dialogue');
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);

		// Hold the chapter-one prose request in flight.
		let resolveScene: (session: unknown) => void = () => {};
		vi.mocked(storyClient.getStoryScene).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveScene = resolve as (session: unknown) => void;
				})
		);

		const { scene, sceneState } = await createPrologueEndScene({
			...createEmptyEquipment(),
			weapon: 'training-sword'
		});
		try {
			scene.update(0, 16);
			await flushStoryDialogue();

			// The same scene-less window: the unequip autosave lands mid-request
			// and must carry the scene ahead of the marker.
			sceneState.handleHudCommand({ type: 'unequip-slot', slot: 'weapon' });
			await vi.waitFor(() => expect(memoryStorage.setItem).toHaveBeenCalledTimes(1));
			expect(slots.loadSaveSlots(memoryStorage).slots[0]?.state.quests.pendingEffects).toEqual([
				{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
				{ type: 'show-prologue-end' }
			]);

			// The request succeeds: the scene is on screen but unread, so it is still
			// owed and nothing new is written.
			resolveScene(
				createDialogueSession({
					id: 'prologue.chapter-one',
					lines: [{ speaker: 'Narrator', text: 'Chapter One: The Hunt.' }]
				})
			);
			await flushStoryDialogue();
			expect(sceneState.dialogue.session).toBeTruthy();
			expect(memoryStorage.setItem).toHaveBeenCalledTimes(1);

			// Read: consumption is persisted exactly once — the scene must not
			// reappear in the snapshot that records it as read.
			closeStoryDialogue(sceneState);
			await vi.waitFor(() => expect(memoryStorage.setItem).toHaveBeenCalledTimes(2));
			expect(slots.loadSaveSlots(memoryStorage).slots[0]?.state.quests.pendingEffects).toEqual([
				{ type: 'show-prologue-end' }
			]);
			expect(emitPrologueEndSpy).not.toHaveBeenCalled();
		} finally {
			emitPrologueEndSpy.mockRestore();
			vi.mocked(storyClient.getStoryScene).mockClear();
			storage.setSaveStorage(undefined);
		}
	});

	it('replays a scene quit partway through from its first line on Continue', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const create = (saveState: ReturnType<typeof createMorningSaveState>) => {
			const scene = new WorldScene();
			scene.create({ saveState });
			return scene;
		};
		const scene = create({
			...createMorningSaveState(),
			mapId: 'overworld',
			quests: {
				...questStateAt('report-boar-king'),
				pendingEffects: [{ type: 'play-scene', sceneId: 'prologue.boar-king-felled' }]
			}
		});

		scene.update(0, 16);
		await flushStoryDialogue();
		const firstLine = scene.dialogue.session!.line;
		scene.handleHudCommand({ type: 'dialogue-advance' });
		expect(scene.dialogue.session!.lineIndex).toBe(1);

		const replay = create(scene.saves.buildSaveState());
		replay.update(0, 16);
		await flushStoryDialogue();
		expect(replay.dialogue.session).toMatchObject({ lineIndex: 0, line: firstLine });
	});

	it('carries an in-flight scene through a re-create and drops its stale response without duplicating the restored cue', async () => {
		const storyClient = await import('$lib/game/story/client');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			run: {
				quests: { pendingEffects: unknown[] };
			};
			story: {
				storySceneHold: boolean;
			};
		};

		// Hold the chapter-one prose request in flight.
		let resolveScene: (session: unknown) => void = () => {};
		vi.mocked(storyClient.getStoryScene).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveScene = resolve as (session: unknown) => void;
				})
		);

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'overworld',
				quests: {
					...questStateAt(null),
					pendingEffects: [
						{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
						{ type: 'show-prologue-end' }
					]
				}
			}
		});
		try {
			scene.update(0, 16);
			await flushStoryDialogue();

			// A story-gate restart re-creates the same instance from a snapshot;
			// that snapshot must carry the in-flight scene at the queue head.
			const payload = (
				scene as unknown as {
					saves: { buildSaveState(): ReturnType<typeof createMorningSaveState> };
				}
			).saves.buildSaveState();
			scene.events.emit('shutdown');
			scene.create({ saveState: payload });
			expect(sceneState.run.quests.pendingEffects).toEqual([
				{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
				{ type: 'show-prologue-end' }
			]);

			// The stale response arrives after re-create: the restored queue
			// already owns the scene, so the failure path must not re-add it or
			// hold a fresh scene that is about to replay it.
			resolveScene({ speaker: 'Narrator', line: 'Late line' });
			await flushStoryDialogue();
			expect(sceneState.run.quests.pendingEffects).toEqual([
				{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
				{ type: 'show-prologue-end' }
			]);
			expect(sceneState.story.storySceneHold).toBe(false);
		} finally {
			vi.mocked(storyClient.getStoryScene).mockClear();
		}
	});

	it("keeps the recreated scene's terminal freeze when a stale pre-recreate request settles after the card started", async () => {
		const slots = await import('$lib/game/save/slots');
		const storyClient = await import('$lib/game/story/client');
		const { createDialogueSession } = await import('$lib/game/core/dialogue');
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);

		// Two hung chapter-one requests: the first belongs to the incarnation
		// a shutdown replaces, the second to the re-created scene.
		const resolvers: Array<(session: unknown) => void> = [];
		const hang = () =>
			vi.mocked(storyClient.getStoryScene).mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						resolvers.push(resolve as (session: unknown) => void);
					})
			);
		hang();
		hang();

		const { scene, sceneState } = await createPrologueEndScene();
		try {
			scene.update(0, 16);
			await flushStoryDialogue();

			// Story-gate restart: re-create the same instance from a snapshot
			// that carries the in-flight scene ahead of the marker.
			const payload = (
				scene as unknown as {
					saves: {
						buildSaveState(): import('$lib/game/save/save-state').SaveState;
					};
				}
			).saves.buildSaveState();
			scene.events.emit('shutdown');
			scene.create({ saveState: payload });
			expect(sceneState.run.quests.pendingEffects).toEqual([
				{ type: 'play-scene', sceneId: 'prologue.chapter-one' },
				{ type: 'show-prologue-end' }
			]);

			// The restored request succeeds, its dialogue plays out, and the
			// terminal card starts on the freeze that must outlive everything.
			scene.update(0, 16);
			await flushStoryDialogue();
			resolvers[1](
				createDialogueSession({
					id: 'prologue.chapter-one',
					lines: [{ speaker: 'Narrator', text: 'Chapter One: The Hunt.' }]
				})
			);
			await flushStoryDialogue();
			expect(sceneState.dialogue.session).toBeTruthy();
			closeStoryDialogue(sceneState);
			// Read to the end: only now is the scene consumed in the slot.
			expect(slots.loadSaveSlots(memoryStorage).slots[0]?.state.quests.pendingEffects).toEqual([
				{ type: 'show-prologue-end' }
			]);
			scene.update(16, 16);
			await vi.waitFor(() => expect(emitPrologueEndSpy).toHaveBeenCalledWith({ success: true }));
			expect(sceneState.story.storyEffectRunning).toBe(true);

			// Only now does the stale pre-recreate response settle. It must
			// neither repeat the signal, write again, nor release the card's
			// freeze — the newer request that owned the flag already finished.
			resolvers[0](
				createDialogueSession({
					id: 'prologue.chapter-one',
					lines: [{ speaker: 'Narrator', text: 'Late stale line.' }]
				})
			);
			await flushStoryDialogue();

			expect(emitPrologueEndSpy).toHaveBeenCalledTimes(1);
			expect(memoryStorage.setItem).toHaveBeenCalledTimes(2);
			expect(sceneState.story.storyEffectRunning).toBe(true);

			// Movement stays frozen behind the card.
			Object.assign(phaserState.playerMarker, openGround);
			phaserState.wasdKeys.down.isDown = true;
			scene.update(0, 1000);
			phaserState.wasdKeys.down.isDown = false;
			expect(phaserState.playerMarker.x).toBe(openGround.x);
			expect(phaserState.playerMarker.y).toBe(openGround.y);

			// Interaction stays frozen too: no conversation opens behind the card.
			Object.assign(phaserState.playerMarker, anchorPoint('sundrop-wanderer'));
			phaserState.interactKeys.e.justDown = true;
			scene.update(0, 16);
			phaserState.interactKeys.e.justDown = false;
			expect(sceneState.dialogue.session).toBeNull();

			expect(scene.scene.restart).not.toHaveBeenCalled();
		} finally {
			emitPrologueEndSpy.mockRestore();
			vi.mocked(storyClient.getStoryScene).mockClear();
			storage.setSaveStorage(undefined);
		}
	});

	it('drops the prologue-end signal when the terminal save settles after shutdown', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);
		const { scene, sceneState } = await createPrologueEndScene();

		try {
			scene.update(0, 16);
			await flushStoryDialogue();
			closeStoryDialogue(sceneState);
			scene.update(16, 16);

			// The terminal write is in flight when teardown lands — the same
			// window a return-to-title hits while the adapter flush pends.
			scene.events.emit('shutdown');
			// A macrotask drains the whole write chain: the stale continuation
			// must resolve without announcing the card over a dead run.
			await new Promise((resolve) => setTimeout(resolve, 0));

			expect(emitPrologueEndSpy).not.toHaveBeenCalled();
		} finally {
			emitPrologueEndSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('drops the prologue-end signal when the terminal save settles after a re-create', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitPrologueEndSpy = vi.spyOn(events, 'emitPrologueEnd');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);
		const { scene, sceneState } = await createPrologueEndScene();
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');

		try {
			scene.update(0, 16);
			await flushStoryDialogue();
			closeStoryDialogue(sceneState);
			scene.update(16, 16);

			// Teardown plus a fresh run's create() land while the old run's
			// write is still in flight. The re-created scene clears the
			// shutdown flag, so only the incarnation fence can drop the stale
			// completion — its emit must never flash the card over the new run.
			scene.events.emit('shutdown');
			scene.create({
				saveState: {
					...createMorningSaveState(),
					mapId: 'overworld',
					quests: questStateAt('report-boar-king')
				}
			});
			await new Promise((resolve) => setTimeout(resolve, 0));

			expect(emitPrologueEndSpy).not.toHaveBeenCalled();
		} finally {
			emitPrologueEndSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('fences late story responses after shutdown: no dialogue, no HUD publish, and the guard resets on create', async () => {
		const storyClient = await import('$lib/game/story/client');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			dialogue: {
				session: unknown;
			};
			hud: {
				publish: (status: { text: string } | null) => void;
			};
		};
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');

		// Hold the prose fetch behind a gate so the shell's teardown lands first.
		let resolveScene: (session: unknown) => void = () => {};
		vi.mocked(storyClient.getStoryScene).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveScene = resolve as (session: unknown) => void;
				})
		);

		try {
			scene.create({
				saveState: {
					...createMorningSaveState(),
					mapId: 'overworld',
					quests: {
						...questStateAt('report-boar-king'),
						pendingEffects: [{ type: 'play-scene', sceneId: 'prologue.chapter-one' }]
					}
				}
			});
			emitHudStateSpy.mockClear();

			// The queued scene starts loading; the scene shuts down mid-flight,
			// exactly as returnToTitle() destroys the frozen run.
			scene.update(0, 16);
			scene.events.emit('shutdown');
			resolveScene({ speaker: 'Narrator', line: 'Late line' });
			await flushStoryDialogue();

			// The response seq was bumped on shutdown, so the late prose is
			// dropped instead of repopulating dialogue on a dead scene.
			expect(sceneState.dialogue.session).toBeNull();
			expect(emitHudStateSpy).not.toHaveBeenCalled();

			// publishHudState is a no-op after shutdown (stale status can't
			// overwrite the reset HUD payload).
			sceneState.hud.publish({ text: 'stale status' });
			expect(emitHudStateSpy).not.toHaveBeenCalled();

			// The shutdown guard resets on create (story-gate scene.restart
			// re-creates the same scene instance).
			scene.create({ mapId: 'hero-house' });
			emitHudStateSpy.mockClear();
			sceneState.hud.publish({ text: 'fresh run' });
			expect(emitHudStateSpy).toHaveBeenCalledTimes(1);
			expect(emitHudStateSpy.mock.calls[0]![0].ready).toBe(true);
		} finally {
			emitHudStateSpy.mockRestore();
			vi.mocked(storyClient.getStoryScene).mockClear();
		}
	});

	it('keeps an unequip made during a story-move fade in the arrival state and durable autosave', async () => {
		const slots = await import('$lib/game/save/slots');
		const storage = await import('$lib/game/save/storage');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { homeBedside } = await import('$lib/game/content/player');
		const { STORY_FADE_MS } = await import('$lib/game/phaser/world/camera');
		const { effectiveStats } = await import('$lib/game/phaser/world/run-state');
		const { WorldScene } = await import('./WorldScene');

		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);

		const camera = phaserState.mainCamera as unknown as {
			once?: (event: string, callback: () => void) => void;
			fadeOut?: (...args: number[]) => void;
		};
		const originalOnce = camera.once;
		const originalFadeOut = camera.fadeOut;

		try {
			let onFadeComplete: (() => void) | undefined;
			const fadeOut = vi.fn();
			camera.once = vi.fn((event: string, callback: () => void) => {
				if (event === 'camerafadeoutcomplete') onFadeComplete = callback;
			});
			camera.fadeOut = fadeOut;

			const baseSave = createMorningSaveState();
			const scene = new WorldScene();
			const sceneState = scene as unknown as {
				run: {
					equipment: EquipmentState;
					playerProgress: { hp: number };
				};
				handleHudCommand: (command: HudCommand) => void;
			};

			scene.create({
				saveState: {
					...baseSave,
					mapId: 'overworld',
					player: { ...baseSave.player, hp: 10 },
					inventory: { ...baseSave.inventory, equipment: ['traveler-vest'] },
					equipment: { ...createEmptyEquipment(), body: 'traveler-vest' },
					quests: {
						...questStateAt('report-boar-king'),
						pendingEffects: [{ type: 'move-player', ...homeBedside }]
					}
				}
			});

			scene.update(0, 16);

			expect(fadeOut).toHaveBeenCalledWith(STORY_FADE_MS, 0, 0, 0);
			expect(scene.scene.restart).not.toHaveBeenCalled();
			expect(sceneState.run.equipment.body).toBe('traveler-vest');

			sceneState.handleHudCommand({ type: 'unequip-slot', slot: 'body' });
			expect(sceneState.run.equipment.body).toBeNull();
			expect(sceneState.run.playerProgress.hp).toBe(10);

			if (!onFadeComplete) throw new Error('Expected camerafadeoutcomplete callback');
			onFadeComplete();

			expect(scene.scene.restart).toHaveBeenCalledTimes(1);
			expect(scene.scene.restart).toHaveBeenCalledWith(
				expect.objectContaining({
					reason: 'story-move',
					saveState: expect.objectContaining({
						mapId: homeBedside.mapId,
						equipment: expect.objectContaining({ body: null }),
						player: expect.objectContaining({
							hp: 20,
							x: homeBedside.x,
							y: homeBedside.y,
							facing: homeBedside.facing
						})
					})
				})
			);

			const restartPayload = vi.mocked(scene.scene.restart).mock.calls.at(-1)?.[0];
			if (!restartPayload) throw new Error('Expected story-move restart payload');

			const arrivalScene = new WorldScene();
			const arrivalState = arrivalScene as unknown as {
				run: import('$lib/game/phaser/world/run-state').RunState;
			};
			arrivalScene.create(restartPayload);
			arrivalScene.events.emit('render');

			expect(arrivalState.run.equipment.body).toBeNull();
			expect(arrivalState.run.playerProgress.hp).toBe(20);
			expect(effectiveStats(arrivalState.run).maxHp).toBe(20);

			const autosave = slots.loadSaveSlots(memoryStorage).slots[0];
			expect(autosave?.kind).toBe('autosave');
			expect(autosave?.state.mapId).toBe('hero-house');
			expect(autosave?.state.equipment.body).toBeNull();
			expect(autosave?.state.player.hp).toBe(20);
		} finally {
			if (originalOnce === undefined) {
				delete camera.once;
			} else {
				camera.once = originalOnce;
			}
			if (originalFadeOut === undefined) {
				delete camera.fadeOut;
			} else {
				camera.fadeOut = originalFadeOut;
			}
			storage.setSaveStorage(undefined);
		}
	});
});

describe('WorldScene waking in bed', () => {
	beforeEach(setUpWorldScene);
	afterEach(tearDownWorldScene);

	async function createBedsideScene(sceneId: string) {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { homeBedside } = await import('$lib/game/content/player');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = createMorningSaveState();
		scene.create({
			saveState: {
				...save,
				mapId: homeBedside.mapId,
				player: { ...save.player, x: homeBedside.x, y: homeBedside.y },
				quests: { ...save.quests, pendingEffects: [{ type: 'play-scene', sceneId }] }
			}
		});
		const sceneState = scene as unknown as {
			dialogue: { session: unknown };
			handleHudCommand: (command: HudCommand) => void;
		};
		const headsDrawn = () =>
			phaserState.imageMarkers.filter((marker) => marker.frame === 'heroHeadAbed');
		return { scene, sceneState, homeBedside, headsDrawn };
	}

	it.each(['prologue.opening', 'prologue.raid-wakes'])(
		'draws Grik in his bed until %s is read, then stands him at the bedside',
		async (sceneId) => {
			const { scene, sceneState, homeBedside, headsDrawn } = await createBedsideScene(sceneId);

			// Queued: already abed on the first frame.
			expect(phaserState.playerMarker.visible).toBe(false);
			expect(headsDrawn()).toHaveLength(1);

			scene.update(0, 16);
			await flushStoryDialogue();
			scene.update(16, 16);
			expect(sceneState.dialogue.session).toBeTruthy();
			expect(phaserState.playerMarker.visible).toBe(false);
			expect(headsDrawn()).toHaveLength(1);
			// Only the picture is in bed.
			expect(phaserState.playerMarker).toMatchObject({ x: homeBedside.x, y: homeBedside.y });

			for (let line = 0; sceneState.dialogue.session && line < 64; line += 1) {
				sceneState.handleHudCommand({ type: 'dialogue-advance' });
			}
			scene.update(32, 16);

			expect(phaserState.playerMarker.visible).toBe(true);
			expect(headsDrawn()[0]!.destroy).toHaveBeenCalled();
		}
	);

	it('leaves him standing for any other scene', async () => {
		const { headsDrawn } = await createBedsideScene('prologue.nightfall');

		expect(phaserState.playerMarker.visible).not.toBe(false);
		expect(headsDrawn()).toHaveLength(0);
	});
});

describe('WorldScene field HUD through a story move', () => {
	beforeEach(setUpWorldScene);
	afterEach(tearDownWorldScene);

	async function createMovingScene(sceneData: Record<string, unknown>, pendingEffects: unknown[]) {
		const events = await import('$lib/game/ui-bridge/events');
		const emitted = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = createMorningSaveState();
		scene.create({
			saveState: {
				...save,
				mapId: 'hero-house',
				quests: { ...save.quests, pendingEffects: pendingEffects as never }
			},
			...sceneData
		});
		const hidden = () => emitted.mock.calls.at(-1)![0].fieldHidden;
		return { scene, hidden, emitted };
	}

	it('takes the HUD off as the fade starts', async () => {
		const { homeBedside } = await import('$lib/game/content/player');
		const camera = phaserState.mainCamera as unknown as {
			once?: () => void;
			fadeOut?: () => void;
		};
		camera.once = vi.fn();
		camera.fadeOut = vi.fn();
		try {
			const { scene, hidden } = await createMovingScene({}, []);
			expect(hidden()).toBe(false);
			const { createDialogueSession } = await import('$lib/game/core/dialogue');
			scene.dialogue.show(
				createDialogueSession({ id: 'last', lines: [{ speaker: 'Tikka', text: 'Go.' }] })
			);
			scene.run.quests.pendingEffects.push({ type: 'move-player', ...homeBedside });

			scene.dialogue.end();
			scene.update(0, 16);

			expect(camera.fadeOut).toHaveBeenCalled();
			expect(hidden()).toBe(true);
		} finally {
			delete camera.once;
			delete camera.fadeOut;
		}
	});

	it('keeps it off until the fade-in has cleared, then puts it back', async () => {
		const camera = phaserState.mainCamera as unknown as { fadeEffect?: { isRunning: boolean } };
		camera.fadeEffect = { isRunning: true };
		try {
			const { scene, hidden } = await createMovingScene({ reason: 'story-move' }, []);
			expect(hidden()).toBe(true);

			scene.update(0, 16);
			expect(hidden()).toBe(true);

			camera.fadeEffect.isRunning = false;
			scene.update(16, 16);
			expect(hidden()).toBe(false);
		} finally {
			delete camera.fadeEffect;
		}
	});

	it('does not flash it between the fade and the scene that follows', async () => {
		let resolveScene!: (session: unknown) => void;
		storyClientMock.getStoryScene.mockImplementationOnce(
			() => new Promise((resolve) => (resolveScene = resolve))
		);
		const { createDialogueSession } = await import('$lib/game/core/dialogue');
		const { scene, hidden } = await createMovingScene({ reason: 'story-move' }, [
			{ type: 'play-scene', sceneId: 'prologue.opening' }
		]);

		scene.update(0, 16);
		await flushStoryDialogue();
		scene.update(16, 16);
		expect(hidden()).toBe(true);

		resolveScene(
			createDialogueSession({ id: 'late', lines: [{ speaker: 'Narrator', text: 'Morning.' }] })
		);
		await flushStoryDialogue();
		scene.update(32, 16);

		expect(hidden()).toBe(false);
	});

	it('has it back on in the first publish that shows a scene', async () => {
		const { scene, emitted } = await createMovingScene({}, [
			{ type: 'play-scene', sceneId: 'prologue.opening' }
		]);

		scene.update(0, 16);
		await flushStoryDialogue();

		const shown = emitted.mock.calls.map(([state]) => state).filter((state) => state.dialogue);
		expect(shown[0]).toMatchObject({ fieldHidden: false });
	});

	it('does not flash it between two scenes', async () => {
		const { scene, hidden } = await createMovingScene({}, [
			{ type: 'play-scene', sceneId: 'prologue.dream-silence' },
			{ type: 'play-scene', sceneId: 'prologue.dream-horn' }
		]);
		scene.update(0, 16);
		await flushStoryDialogue();
		expect(scene.dialogue.session).not.toBeNull();

		scene.dialogue.end();

		expect(hidden()).toBe(true);
	});

	it('shows the HUD with the notice when the scene fails to load', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		storyClientMock.getStoryScene.mockImplementationOnce(() => Promise.reject(new Error('no')));
		const { scene, hidden } = await createMovingScene({ reason: 'story-move' }, [
			{ type: 'play-scene', sceneId: 'prologue.opening' }
		]);

		scene.update(0, 16);
		await flushStoryDialogue();

		expect(hidden()).toBe(false);
		expect(scene.hud.lastPublishedStatus).toEqual({ key: 'status.storySceneFailed', params: {} });
	});
});
