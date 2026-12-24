import type * as Phaser from 'phaser';

import { ambienceFor, musicFor, sceneMusic, sceneSfx } from '$lib/game/content/audio';
import { maps, openingMapId } from '$lib/game/content/maps';
import { getQuest, type QuestEffect } from '$lib/game/content/quests';
import { grantItems } from '$lib/game/core/equipment';
import { createEmptyMapExploration } from '$lib/game/core/map-exploration';
import { applyExperienceGain } from '$lib/game/core/progression';
import {
	applyQuestEvent,
	getStagedProgress,
	questEventAdvanced,
	takeNextQuestEffect,
	type QuestEvent,
	type QuestRewardGrant
} from '$lib/game/core/quests';
import { storyGateSignature } from '$lib/game/core/story-gates';
import { getActiveLocale } from '$lib/game/i18n/store';
import { playSfx, setAmbience, setMusic } from '$lib/game/phaser/audio';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { getStoryScene } from '$lib/game/story/client';
import { emitChapterTitle, emitPrologueEnd } from '$lib/game/ui-bridge/events';
import { playDreamCharge } from './charge';
import { poseLyingNpcs } from './content';
import { effectiveStats } from './run-state';
import { statusMessage, type WorldSceneStatus } from './status';

/**
 * The story as the field plays it: quest events and their rewards, the queue of quest
 * effects (scenes, fades, the prologue's end card), and the gate key that tells when the
 * map must be re-rendered because the story moved on.
 *
 * Every response that arrives after an await is fenced by the scene's counters
 * (`storyDialogueSeq`, `storySceneIncarnation`, `sceneShutDown`), which outlive `create()`:
 * a stale response from a shut-down or re-created scene settles nothing.
 */
export class WorldStory {
	/** A quest effect (a scene or a fade) is playing; the next one waits for it. */
	storyEffectRunning = false;
	/** A queued scene failed to load: the queue holds (no later effect, no
	 * terminal card) until a reload replays the preserved checkpoint. */
	storySceneHold: boolean;
	/** The popped play-scene effect until its dialogue has been read to the end: kept in
	 * every save snapshot (see `WorldSaves.buildSaveState`), so a save made meanwhile still
	 * owes the scene and Continue replays it from its first line. The seq identifies the
	 * request, so a response fenced by a shutdown/re-create is recognized as stale instead
	 * of settling the live queue. `shown` once its dialogue is on screen. */
	storySceneInFlight: { effect: QuestEffect; seq: number; shown?: true } | null = null;
	/** A story move has landed, and its fade-in or the scene it opens onto is not over. */
	private arriving: boolean;
	/** The chapter title card is up: only `finishChapterTitle` (via the shell's
	 * `chapter-title-done`) may clear the effect freeze. */
	private chapterTitleRunning = false;
	/** The story moved on; re-render once the current dialogue and effects finish. */
	private storyRefreshPending = false;
	private storyGateKey: string;
	/** The map's `lying` NPCs: up while a story scene is queued or playing, down on a clear field. */
	private lyingNpcs: readonly Phaser.GameObjects.Image[] = [];
	private lyingNpcsDown = true;

	constructor(
		private readonly scene: WorldScene,
		storySceneHold: boolean,
		landedFromMove = false
	) {
		this.storySceneHold = storySceneHold;
		this.arriving = landedFromMove;
		this.storyGateKey = this.computeStoryGateKey();
	}

	/** Takes the NPCs the freshly drawn map lays down, and poses them for the queue it opens with. */
	adoptLyingNpcs(markers: readonly Phaser.GameObjects.Image[]) {
		this.lyingNpcs = markers;
		this.lyingNpcsDown = !this.scene.run.quests.pendingEffects.some(
			(effect) => effect.type === 'play-scene'
		);
		poseLyingNpcs(markers, this.lyingNpcsDown);
	}

	/** A quest effect is queued, playing, or a scene not yet read: it would overwrite a held status. */
	get effectPending(): boolean {
		return (
			this.scene.run.quests.pendingEffects.length > 0 ||
			this.storyEffectRunning ||
			this.storySceneInFlight !== null
		);
	}

	/** The field HUD stays off from the start of a story move until its fade-in has cleared and
	 *  any scene it opens onto is up. A failed scene load keeps it, to show its notice. */
	get hidesFieldHud(): boolean {
		if (this.storySceneHold) return false;
		return this.arriving || this.scene.run.quests.pendingEffects[0]?.type === 'move-player';
	}

	/** A queued or requested scene has yet to reach the screen. */
	private get sceneComing(): boolean {
		return this.storySceneInFlight
			? !this.storySceneInFlight.shown
			: this.scene.run.quests.pendingEffects[0]?.type === 'play-scene';
	}

	/** The field's dialogue ended: true when it was a story scene, which has now been read. */
	finishStoryScene(): boolean {
		if (!this.storySceneInFlight?.shown) return false;
		this.storySceneInFlight = null;
		return true;
	}

	/** The shell dismissed the chapter title card: release the freeze and
	 * republish so `storyEffectPending: false` reaches the shell at once. */
	finishChapterTitle() {
		if (!this.chapterTitleRunning) return;
		this.chapterTitleRunning = false;
		this.storyEffectRunning = false;
		this.scene.hud.publish(this.scene.hud.lastPublishedStatus);
	}

	/** Applies one quest event; true when the event actually advanced the quest. */
	applyQuestProgress(
		event: QuestEvent,
		fallbackStatus: WorldSceneStatus | null,
		onEvaluated?: (advanced: boolean) => void,
		heldStatus?: WorldSceneStatus | null
	): boolean {
		const { scene } = this;
		const { run, hud, dialogue } = scene;
		const result = applyQuestEvent({ state: run.quests, event });
		const advanced = questEventAdvanced(result);
		run.quests = result.state;
		const equippedStatus = this.applyQuestRewards(result.rewards);
		this.storyRefreshPending = true;
		onEvaluated?.(advanced);

		// A silent completion passes without its sound or toast: the story goes straight on.
		const completedGrant = result.rewards.find(
			(grant) =>
				result.completedQuestIds.includes(grant.questId) &&
				!getQuest(grant.questId)?.silentCompletion
		);
		if (completedGrant) {
			playSfx(scene, 'quest-complete');
		}
		const namedStatus = equippedStatus ?? heldStatus ?? null;
		if (namedStatus && (dialogue.session || completedGrant)) {
			// FieldHud is unmounted while the dialogue is up — or the completed
			// quest's own toast claims the footer: hold the named status for a
			// later close so neither publish erases it unseen.
			hud.holdFieldStatus(namedStatus);
		}
		hud.publish(
			completedGrant
				? statusMessage('status.questComplete', {
						questTitle: {
							questId: completedGrant.questId,
							fallback: completedGrant.title
						}
					})
				: dialogue.session
					? fallbackStatus
					: (equippedStatus ?? fallbackStatus)
		);

		return advanced;
	}

	/**
	 * Plays one queued quest effect at a time, between interactions, then re-renders
	 * the map once the story has moved on. Returns true while the world is held.
	 */
	update(delta: number): boolean {
		const { scene } = this;
		const { run, hud, dialogue } = scene;
		if (this.arriving && !scene.fieldCamera.isFading && !this.sceneComing) {
			this.arriving = false;
			hud.publish(hud.lastPublishedStatus);
		}
		if (this.storyEffectRunning || dialogue.session || dialogue.openShopId) {
			return this.storyEffectRunning;
		}

		// A queued scene failed to load: hold later effects (the terminal card
		// must never run past a cue the player never saw) until a reload replays
		// the preserved checkpoint. Story-gate refreshes still run so new
		// story-window overlays and NPCs render.
		if (!this.storySceneHold) {
			const next = takeNextQuestEffect(run.quests);
			if (next.effect) {
				// A move stays queued until it arrives: a save made during its fade still owes it,
				// and the field keeps showing the story it is leaving.
				if (next.effect.type !== 'move-player') run.quests = next.state;
				this.runQuestEffect(next.effect);
				return true;
			}
			this.setLyingNpcsDown(true);
		}

		if (this.storyRefreshPending) {
			this.storyRefreshPending = false;
			if (this.computeStoryGateKey() !== this.storyGateKey) {
				scene.scene.restart({
					saveState: scene.saves.buildSaveState(),
					reason: 'story',
					// A held reward status is unshown field copy: carry it as the
					// arrival status so the re-created scene still publishes it.
					// A held scene load carries its failure notice instead — the
					// unshown equip line must not mask it.
					status: this.storySceneHold
						? statusMessage('status.storySceneFailed')
						: (hud.pendingFieldStatus ?? hud.lastPublishedStatus),
					storySceneHold: this.storySceneHold
				});
				return true;
			}
			// The story moved on without changing this map: the music may still change.
			this.refreshFieldAudio();
		}

		// This tick is clear of dialogues, shops, effects, and gate restarts:
		// the claiming toast's window runs down, then the held line lands so a
		// no-dialogue completion never strands it waiting for a close. A held
		// scene load freezes the release — its failure notice stays the status.
		if (hud.pendingFieldStatus !== null && !this.storySceneHold) {
			hud.tickHeldFieldStatus(delta);
		}
		hud.tickResumedStatus(delta);

		return false;
	}

	/** The music, ambience, light and fog for this map at this point of the story. */
	refreshFieldAudio() {
		const { scene } = this;
		const progress = getStagedProgress(scene.run.quests);
		setMusic(scene, musicFor(scene.mapId, progress));
		setAmbience(scene, ambienceFor(scene.mapId, progress));
		scene.fieldCamera.applyLighting();
		scene.fog.refresh();
	}

	private setLyingNpcsDown(down: boolean) {
		if (this.lyingNpcsDown === down) return;
		this.lyingNpcsDown = down;
		poseLyingNpcs(this.lyingNpcs, down);
	}

	/** Grants reward items through the shared auto-equip policy and returns
	 *  the named status for the last auto-equipped item, if any. */
	private applyQuestRewards(rewards: QuestRewardGrant[]): WorldSceneStatus | null {
		const { run } = this.scene;
		const items = rewards.flatMap((grant) => grant.reward.items ?? []);

		for (const grant of rewards) {
			if (grant.reward.xp) {
				run.playerProgress = applyExperienceGain(run.playerProgress, grant.reward.xp);
			}

			if (grant.reward.coins) {
				run.wallet = { coins: run.wallet.coins + grant.reward.coins };
			}
		}

		const granted = grantItems({ inventory: run.inventory, equipment: run.equipment }, items);
		run.inventory = granted.inventory;
		run.equipment = granted.equipment;
		const equippedItemId = granted.equipped.at(-1);

		return equippedItemId === undefined
			? null
			: statusMessage('status.equippedItem', { itemName: { itemId: equippedItemId } });
	}

	private runQuestEffect(effect: QuestEffect) {
		const { scene } = this;
		this.storyEffectRunning = true;

		if (effect.type === 'play-scene') {
			this.setLyingNpcsDown(false);
			const requestSeq = ++scene.storyDialogueSeq;
			const requestIncarnation = scene.storySceneIncarnation;
			// Popped but not yet read: keep it in every save snapshot.
			this.storySceneInFlight = { effect, seq: requestSeq };
			void this.playStoryScene(effect.sceneId, requestSeq)
				.then((outcome) => {
					// A shutdown or re-create fenced this response: the re-created
					// scene (a fresh WorldStory) already owns the restored queue from
					// its snapshot, so settling would duplicate the cue.
					if (scene.storySceneIncarnation !== requestIncarnation) return;
					if (this.storySceneInFlight?.seq !== requestSeq) return;
					// On screen: still owed until read to the end (`finishStoryScene`).
					if (outcome === 'shown') return;
					this.storySceneInFlight = null;
					if (outcome === 'cancelled') {
						// Superseded before the prose arrived (for example, the player
						// opened a shop): re-queue without holding or reporting an error
						// so the scene plays once clear.
						scene.run.quests.pendingEffects.unshift(effect);
						return;
					}
					if (outcome === 'failed') {
						// The request failed: put the scene back and hold the queue so
						// the marker behind it can't run and save past an unseen cue.
						// The on-disk checkpoint still carries it, so Continue replays.
						scene.run.quests.pendingEffects.unshift(effect);
						this.storySceneHold = true;
						// The hold is not silent: the field status names the failure
						// so the player knows why later beats stopped. No retry here —
						// a reload replays the preserved checkpoint.
						scene.hud.publish(statusMessage('status.storySceneFailed'));
					}
				})
				.finally(() => {
					// A stale response must not clear a newer request's hold, and a
					// request from a shut-down incarnation must never release the
					// re-created scene's hold — not even once the re-created request
					// finished and cleared the in-flight field (its terminal card
					// freeze lasts until teardown).
					if (scene.storySceneIncarnation !== requestIncarnation) return;
					if (this.storySceneInFlight && this.storySceneInFlight.seq !== requestSeq) return;
					this.storyEffectRunning = false;
				});
			return;
		}

		// The card concludes the prologue: the world stays frozen until the card
		// is dismissed and the return-to-title teardown destroys this scene, so
		// the freeze is never cleared here — not even after the autosave settles.
		if (effect.type === 'show-prologue-end') {
			// The card owns its music: a Continue from the Chapter One checkpoint
			// lands here without replaying the scene that starts it.
			setMusic(scene, 'bgm-title');
			void this.completePrologueEnd();
			return;
		}

		// The card names the chapter: it owns the screen until the shell sends
		// `chapter-title-done`, so nothing releases the freeze here.
		if (effect.type === 'show-chapter-title') {
			this.chapterTitleRunning = true;
			playSfx(scene, 'title-card');
			// Persist the card's consumption so a reload does not replay it.
			void scene.saves.writeAutosave(scene.saves.buildSaveState());
			emitChapterTitle();
			return;
		}

		// Sleep, or wake somewhere new: fade out, rest to full HP, and arrive.
		const arrive = () => {
			scene.run.quests = takeNextQuestEffect(scene.run.quests).state;
			if (effect.forgetMap) scene.run.mapExploration = createEmptyMapExploration();
			const saveState = scene.saves.buildSaveState();
			scene.scene.restart({
				saveState: {
					...saveState,
					mapId: effect.mapId,
					player: {
						...saveState.player,
						hp: effectiveStats(scene.run).maxHp,
						x: effect.x,
						y: effect.y,
						facing: effect.facing
					}
				},
				reason: 'story-move',
				fade: effect.fade,
				// A held reward status rides the fade so the move cannot drop it;
				// an omitted status keeps the default arrival line otherwise, and a
				// white fade (the dream) arrives with no line at all.
				status: scene.hud.pendingFieldStatus ?? (effect.fade ? null : undefined)
			});
		};
		const camera = scene.cameras.main;
		// The move is still queued, so this publish takes the HUD off as the fade starts.
		scene.hud.publish(scene.hud.lastPublishedStatus);
		if (!camera.fadeOut) {
			arrive();
			return;
		}
		camera.once('camerafadeoutcomplete', arrive);
		scene.fieldCamera.fadeStoryMove('out', effect.fade);
	}

	/**
	 * Consumes the terminal marker's moment: the queue is already past the last
	 * chapter-one line, so the final autosave persists every quest completed
	 * with no pending marker, and its outcome drives the completion card. The
	 * world stays frozen behind the card until the shell tears this scene down.
	 */
	private async completePrologueEnd() {
		const { scene } = this;
		// Same fence as the story-scene continuations: the write outlives a
		// teardown, so its result must only reach the shell while this run —
		// not a re-created scene or a dead one — still owns the card.
		const requestIncarnation = scene.storySceneIncarnation;
		const checkpoint = await scene.saves.writeAutosave(scene.saves.buildSaveState());
		if (scene.sceneShutDown || scene.storySceneIncarnation !== requestIncarnation) return;
		emitPrologueEnd({
			success: checkpoint === 'confirmed',
			...(checkpoint === 'skipped' ? { saveSkipped: true as const } : {})
		});
	}

	/** Shows a story scene as a system dialogue once its prose arrives. */
	private async playStoryScene(
		sceneId: string,
		requestSeq: number
	): Promise<'shown' | 'cancelled' | 'failed'> {
		const { scene } = this;
		try {
			const session = await getStoryScene({ sceneId, locale: getActiveLocale() });
			if (scene.storyDialogueSeq !== requestSeq) return 'cancelled';
			scene.dialogue.show(session);
			if (this.storySceneInFlight) this.storySceneInFlight.shown = true;
			const cue = sceneSfx[sceneId];
			if (cue) playSfx(scene, cue);
			// The unseen charge is shown with its sound.
			if (cue === 'dream-charge') playDreamCharge(scene);
			const music = sceneMusic[sceneId];
			if (music) setMusic(scene, music);
			scene.hud.publish(statusMessage('status.dialogueUpdated'));
			return 'shown';
		} catch (error) {
			console.error('[story] story scene failed for scene=%s:', sceneId, error);
			return scene.storyDialogueSeq !== requestSeq ? 'cancelled' : 'failed';
		}
	}

	private computeStoryGateKey(): string {
		const source = maps[this.scene.mapId] ?? maps[openingMapId];
		return storyGateSignature(source, getStagedProgress(this.scene.run.quests));
	}
}
