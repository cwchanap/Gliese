import * as Phaser from 'phaser';

import { playSfx } from '$lib/game/phaser/audio';
import {
	animationPackAsset,
	environmentDressingAsset,
	getActorAnimationAsset,
	heroFacingsAsset,
	interiorPropAsset,
	npcPackAsset,
	starterPackAsset,
	type HeroClip
} from '$lib/game/content/assets';
import type { MapBackgroundPackageSelection } from '$lib/game/content/backgrounds/map-background-package';
import { openingMapId, type WorldMapDefinition } from '$lib/game/content/maps';
import { GRID_OBJECT_SHEET } from '$lib/game/content/maps/grid/objects';
import { getQuest } from '$lib/game/content/quests';
import {
	applyBattleResultToSaveState,
	type BattleResult,
	type RecentlyFledEncounter
} from '$lib/game/core/battle';
import { FieldAnimationClock } from '$lib/game/core/field-animation';
import { resolveMovementVector } from '$lib/game/core/input';
import type { Direction } from '$lib/game/core/types';
import { preferences } from '$lib/game/i18n/store';
import { createNewSaveState, type SaveState } from '$lib/game/save/save-state';
import { onHudCommand, type HudCommand } from '$lib/game/ui-bridge/events';
import {
	resolveWorldRenderOptions,
	type WorldRenderOptions
} from '$lib/game/phaser/world-render-options';
import {
	registerAssetFrames,
	ensureActorAnimations,
	defeatHero,
	setHeroAnimation,
	type ActorMarker
} from '../world/actors';
import {
	renderRegionalBackgroundPackage,
	resolveMapBackgroundPackageSelection,
	resolveWorldMap
} from '../world/backgrounds';
import { BedPose } from '../world/bed';
import { FieldCamera } from '../world/camera';
import { renderCollisionDebugOverlay } from '../world/collision-debug';
import { TILE_SIZE } from '../world/constants';
import {
	renderAmbientNpcs,
	renderBlockers,
	renderDiscoveries,
	renderInteriorProps,
	renderNpcs,
	renderPickups,
	renderTransitions
} from '../world/content';
import { NpcDialogue } from '../world/dialogue';
import { FieldEncounters } from '../world/encounters';
import { WorldFog } from '../world/fog';
import { handleHudCommand as runHudCommand } from '../world/hud-commands';
import { WorldHud } from '../world/hud';
import { FieldInteractions } from '../world/interactions';
import {
	createMapNavigation,
	movePlayer,
	revealCurrentMapArea,
	type MapNavigation
} from '../world/movement';
import { createRunState, type RunState } from '../world/run-state';
import { WorldSaves } from '../world/saves';
import { initialStatus, type WorldSceneStatus } from '../world/status';
import { WorldStory } from '../world/story';
import { WorldTerrain } from '../world/terrain';

export type { WorldSceneStatus, WorldSceneStatusName } from '../world/status';

export interface WorldSceneData {
	battleResult?: BattleResult;
	mapId?: string;
	mapBackgroundPackageSelection?: MapBackgroundPackageSelection;
	/**
	 * `story` re-renders the map in place after the story moved on; `story-move`
	 * is a quest effect fading the hero somewhere else (sleeping, the tunnel).
	 */
	reason?: 'battle-result' | 'new' | 'resume' | 'transition' | 'story' | 'story-move';
	/** The colour a `story-move` faded out to, and so fades back in from. */
	fade?: 'white';
	recentlyFled?: RecentlyFledEncounter;
	saveState?: SaveState | null;
	/** `null` keeps the field copy cleared (an omitted status resolves the reason default). */
	status?: WorldSceneStatus | null;
	/** Preserves an active story-scene hold across a story-gate scene restart. */
	storySceneHold?: boolean;
	/** Boot-time marker for a throwaway tooling run that must not write save slots. */
	saveWritesDisabled?: true;
}

type DirectionKey = {
	isDown: boolean;
};

/**
 * The field: one map the hero walks, talks and fights on. This class is the Phaser lifecycle
 * and the wiring; each concern lives in `phaser/world/` and is reached through the field
 * below (`hud`, `dialogue`, `story`, …). Everything that becomes the save is `run`.
 */
export class WorldScene extends Phaser.Scene {
	static readonly key = 'world';

	// State that outlives one create(): Phaser reuses this scene instance across
	// restarts, and responses still in flight from an earlier create() are fenced by
	// these counters and flags, so a fresh module instance must never reset them.
	/** Set on shutdown, cleared on create: a destroyed run (return-to-title
	 *  teardown) must not publish HUD state or accept late story responses. */
	sceneShutDown = false;
	/** Bumped by every create() and by shutdown, and by anything that supersedes a dialogue
	 * request: a response whose seq is stale (a shut-down incarnation's, a closed
	 * dialogue's) is dropped. */
	storyDialogueSeq = 0;
	/** Bumped by every create(): requests capture it at start so a stale
	 * response from a shut-down incarnation never finalizes world state —
	 * even after the re-created scene's own request already finished (its
	 * terminal card must stay frozen until teardown). */
	storySceneIncarnation = 0;
	/** Slot writes. The instance and its render epoch outlive a restart; `create()` resets only
	 *  its thumbnail cache. */
	readonly saves = new WorldSaves(this);
	/** Once armed at boot, stays armed across world restarts for the life of this game. */
	saveWritesDisabled = false;
	/** Drives the field's loops: fire, river water, waterfalls and the discovery glint. */
	private fieldClock = new FieldAnimationClock();
	/** Game-ms the interact key stays dead after a dialogue ends. Outlives create(): ending a
	 *  talk can restart the scene. */
	interactCooldownMs = 0;
	private removeHudCommandListener = () => {};
	private unsubscribePreferences: (() => void) | null = null;

	// Where the hero is; built from the save by create().
	renderOptions!: WorldRenderOptions;
	/** Everything that becomes the save. */
	run!: RunState;
	mapId = openingMapId;
	facing: Direction = 'down';
	player?: ActorMarker;
	heroDefeated = false;
	/** The clip Grik's sprite is showing (null until create() sets one); setHeroAnimation compares it. */
	heroVisualState: HeroClip | null = null;
	/** The gameplay menu is open: the world stands still. */
	simulationPaused = false;
	nav!: MapNavigation;

	// One instance of each concern per create(); see `phaser/world/`.
	hud!: WorldHud;
	dialogue!: NpcDialogue;
	story!: WorldStory;
	encounters!: FieldEncounters;
	interactions!: FieldInteractions;
	terrain!: WorldTerrain;
	fieldCamera!: FieldCamera;
	fog!: WorldFog;
	private bed!: BedPose;

	private cursorKeys?: Partial<Record<'left' | 'right' | 'up' | 'down', DirectionKey>>;
	private wasdKeys?: Partial<Record<'left' | 'right' | 'up' | 'down', DirectionKey>>;
	private interactKeys: Phaser.Input.Keyboard.Key[] = [];

	constructor() {
		super(WorldScene.key);
	}

	/** The map as the story has it now: gates applied, background package attached. */
	currentMap(): WorldMapDefinition {
		return resolveWorldMap(this.mapId, this.run.quests, this.renderOptions);
	}

	/** The Svelte HUD's commands land here (wired in `create`). */
	handleHudCommand(command: HudCommand) {
		runHudCommand(this, command);
	}

	create(data: WorldSceneData = {}) {
		this.sceneShutDown = false;
		this.renderOptions = resolveWorldRenderOptions();
		if (data.saveWritesDisabled) this.saveWritesDisabled = true;
		const battleApplication =
			data.battleResult && data.saveState
				? applyBattleResultToSaveState(data.saveState, data.battleResult)
				: null;
		const activeSave =
			battleApplication?.saveState ??
			data.saveState ??
			// A new run starts from the fresh save, on the dream's trail.
			(data.reason === 'new' ? createNewSaveState() : undefined);
		// Story gates read the quest state, so it must be in place before the map resolves.
		this.run = createRunState(activeSave);
		const requestedPackageSelection = data.mapBackgroundPackageSelection;
		const map = resolveWorldMap(
			activeSave?.mapId ?? data.mapId,
			this.run.quests,
			this.renderOptions,
			requestedPackageSelection
		);
		this.nav = createMapNavigation(map);
		const packageSelection: MapBackgroundPackageSelection =
			requestedPackageSelection?.definition && requestedPackageSelection.definition.mapId !== map.id
				? { mode: 'fallback', definition: null }
				: (requestedPackageSelection ??
					resolveMapBackgroundPackageSelection(this.renderOptions, map.id));
		const width = map.width * TILE_SIZE;
		const height = map.height * TILE_SIZE;
		const reason = data.reason ?? (activeSave ? 'resume' : 'new');

		this.mapId = map.id;
		this.facing = activeSave?.player.facing ?? map.spawnDirection;
		this.heroDefeated = false;
		this.heroVisualState = null;
		this.simulationPaused = false;
		this.storyDialogueSeq++;
		this.storySceneIncarnation += 1;
		this.hud = new WorldHud(this);
		this.dialogue = new NpcDialogue(this);
		this.story = new WorldStory(this, data.storySceneHold ?? false, reason === 'story-move');
		this.encounters = new FieldEncounters(
			this,
			data.battleResult?.outcome === 'fled' ? (data.recentlyFled ?? null) : null
		);
		this.interactions = new FieldInteractions(this);
		this.terrain = new WorldTerrain(this);
		this.fieldCamera = new FieldCamera(
			this,
			reason === 'story' ? this.fieldCamera?.lift : undefined
		);
		this.fog = new WorldFog(this);
		this.bed = new BedPose(this);

		registerAssetFrames(this, starterPackAsset);
		registerAssetFrames(this, npcPackAsset);
		registerAssetFrames(this, environmentDressingAsset);
		registerAssetFrames(this, interiorPropAsset);
		registerAssetFrames(this, animationPackAsset);
		registerAssetFrames(this, heroFacingsAsset);
		registerAssetFrames(this, GRID_OBJECT_SHEET);
		ensureActorAnimations(this);
		this.terrain.ensureTilesetTexture();
		const packageRender = renderRegionalBackgroundPackage(this, map, packageSelection);
		if (
			packageRender.presentationMode === 'fallback' ||
			packageRender.coverage === 'historical-partial' ||
			packageRender.coverage === null
		) {
			this.terrain.renderGround(map);
		}
		renderBlockers(this, map, packageRender);
		renderInteriorProps(this, map, ['floor', 'furniture'], packageRender);
		const heroAnimation = getActorAnimationAsset('hero');
		this.player = this.add.sprite(
			activeSave?.player.x ?? map.spawn.x,
			activeSave?.player.y ?? map.spawn.y,
			animationPackAsset.key,
			heroAnimation.clips.idle.frames[0]
		) as ActorMarker;
		this.player.setDisplaySize(heroAnimation.displaySize.width, heroAnimation.displaySize.height);
		this.interactions.holdBattleReturnTransitions(battleApplication ? map.transitions : []);
		if (this.run.playerProgress.hp === 0) {
			defeatHero(this);
		} else {
			setHeroAnimation(this, 'idle');
		}

		this.encounters.setup(map);
		renderTransitions(this, map);
		this.interactions.pickupMarkers = renderPickups(this, map);
		this.interactions.discoveryMarkers = renderDiscoveries(this, map);
		this.story.adoptLyingNpcs(renderNpcs(this, map));
		renderAmbientNpcs(this, map);
		renderInteriorProps(this, map, ['foreground'], packageRender);
		renderCollisionDebugOverlay(this, map);

		this.fieldCamera.attach(width, height);

		this.cursorKeys = this.input?.keyboard?.createCursorKeys?.();
		this.wasdKeys = this.input?.keyboard?.addKeys?.({
			left: Phaser.Input.Keyboard.KeyCodes.A,
			right: Phaser.Input.Keyboard.KeyCodes.D,
			up: Phaser.Input.Keyboard.KeyCodes.W,
			down: Phaser.Input.Keyboard.KeyCodes.S
		}) as Partial<Record<'left' | 'right' | 'up' | 'down', DirectionKey>> | undefined;
		const keyboard = this.input?.keyboard;
		this.interactKeys = keyboard
			? [
					keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E),
					keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
					keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER)
				]
			: [];
		this.removeHudCommandListener();
		this.removeHudCommandListener = onHudCommand((command) => this.handleHudCommand(command));
		this.unsubscribePreferences?.();
		let preferencesInitialized = false;
		this.unsubscribePreferences = preferences.subscribe(() => {
			// Svelte stores emit once on subscribe; skip that and re-publish only
			// on real changes, so a locale switch refreshes the translated quest
			// and status strings without waiting for the next world event.
			if (!preferencesInitialized) {
				preferencesInitialized = true;
				return;
			}
			this.hud.publish(this.hud.lastPublishedStatus);
		});
		// Each create() tears down its own camera and fog listeners, even if it is re-created unshut.
		const { fieldCamera, fog } = this;
		const cleanup = () => {
			this.saves.invalidatePendingFrames();
			// Fence deferred story work: the seq bump turns in-flight
			// playStoryScene / startStoryDialogue responses stale, and
			// the shutdown flag makes hud.publish a no-op until the scene is
			// re-created (a story-gate scene.restart re-runs create()).
			this.sceneShutDown = true;
			this.storyDialogueSeq += 1;
			this.removeHudCommandListener();
			this.unsubscribePreferences?.();
			this.unsubscribePreferences = null;
			fieldCamera.detach();
			fog.detach();
			this.events?.off?.('shutdown', cleanup);
			this.events?.off?.('destroy', cleanup);
		};
		this.events?.once?.('shutdown', cleanup);
		this.events?.once?.('destroy', cleanup);

		this.story.refreshFieldAudio();
		if (reason === 'transition') {
			playSfx(this, 'door');
		}

		revealCurrentMapArea(this);
		// Explicit durable points write the autosave slot: new-run readiness,
		// map transitions, and applied battle results. Resume and fog reveal do not.
		// The write waits for this scene's first render (Phaser RENDER event) and
		// then hops to the renderer's post-render tick, so the slot thumbnail
		// captures the arrival map as a completed frame.
		this.saves.resetThumbnailCache();
		if (
			reason === 'new' ||
			reason === 'transition' ||
			reason === 'story-move' ||
			battleApplication
		) {
			this.events?.once?.(
				'render',
				() => void this.saves.writeAutosave(this.saves.buildSaveState())
			);
		}
		if (battleApplication?.completedQuestIds.some((id) => !getQuest(id)?.silentCompletion)) {
			playSfx(this, 'quest-complete');
		}
		if (reason === 'story-move') {
			this.fieldCamera.fadeStoryMove('in', data.fade);
			// The arrival save above lands under the fade, so it has no preview: save the run as it
			// stands on the first clear frame.
			this.cameras.main.once?.(
				'camerafadeincomplete',
				() => void this.saves.writeAutosave(this.saves.buildSaveState())
			);
		}

		this.bed.sync();
		this.hud.updateOcclusion(false);

		// The arrival publish names the arrival region; the update loop only
		// republishes once the hero has actually left it.
		this.hud.refreshPublishedRegion();

		// `??` would resurrect a cleared status: an explicit null must survive the
		// story-gate restart instead of falling back to the reason default.
		this.hud.publish(
			data.status !== undefined
				? data.status
				: initialStatus(reason, this.encounters.fledPackHasBounds, this.encounters.fledPackZone)
		);

		if (data.status) this.dialogue.markNearbyPromptPublished();
	}

	update(time: number, delta: number) {
		if (!this.player) {
			return;
		}

		// Drain pending interact presses every frame so presses during pause,
		// defeat, story effects, or map transitions never fire on resume. A press just after a
		// dialogue ends is dropped too.
		const interactPressed = this.hasInteractJustDown() && this.interactCooldownMs <= 0;
		this.interactCooldownMs -= delta;

		this.hud.updateOcclusion();
		this.bed.sync();
		this.fieldCamera.keepAboveDialogue(delta);
		// The field's loops stop with the world while the game is paused or a dialogue is open.
		this.fieldClock.advance(delta, this.simulationPaused || this.dialogue.session !== null);
		this.terrain.animate(this.fieldClock.elapsedMs);
		this.fog.update(this.fieldClock.elapsedMs);
		this.interactions.animateDiscoveries(this.fieldClock.elapsedMs);

		if (this.simulationPaused) {
			return;
		}

		if (this.heroDefeated) {
			return;
		}

		if (this.story.update(delta)) {
			return;
		}

		// A dialogue session freezes the world's moving parts: WASD reaches
		// Phaser as raw window keydowns the DOM handler cannot swallow, and
		// enemies must not run mid-conversation. Proximity sensing (NPC refresh,
		// the interact key, transitions, pickups) stays live so an open prompt
		// can still be superseded by a real interaction.
		const dialogueFrozen = this.dialogue.session !== null;

		if (!dialogueFrozen) {
			this.encounters.updateFledGrace(delta);
		}

		const direction = dialogueFrozen
			? { x: 0, y: 0 }
			: resolveMovementVector({
					left: Boolean(this.cursorKeys?.left?.isDown || this.wasdKeys?.left?.isDown),
					right: Boolean(this.cursorKeys?.right?.isDown || this.wasdKeys?.right?.isDown),
					up: Boolean(this.cursorKeys?.up?.isDown || this.wasdKeys?.up?.isDown),
					down: Boolean(this.cursorKeys?.down?.isDown || this.wasdKeys?.down?.isDown)
				});
		// movePlayer turns Grik to face `direction`, so he moves first and the clip follows.
		movePlayer(this, direction, delta);
		setHeroAnimation(this, direction.x !== 0 || direction.y !== 0 ? 'walk' : 'idle');

		const explorationChanged = revealCurrentMapArea(this);
		const areaChanged = this.hud.refreshPublishedRegion();
		if (explorationChanged || areaChanged) {
			// Fog reveal mutates exploration in memory only; the next durable
			// mutation persists it. Movement itself never writes the save.
			this.hud.publish(this.hud.lastPublishedStatus);
		}

		if (this.interactions.tryTransition()) {
			return;
		}

		if (!dialogueFrozen && this.interactions.tryEnterDiscovery()) {
			return;
		}

		this.dialogue.updateProximity();
		this.hud.refreshInReach();
		this.interactions.updateDiscoveryMarkers();
		this.dialogue.handleInteractInput(interactPressed);
		this.interactions.tryCollectPickup();

		const battleTarget = !dialogueFrozen ? this.encounters.findContactTarget() : undefined;

		if (battleTarget) {
			this.encounters.startBattle(battleTarget);
			return;
		}

		if (!this.encounters.hasLivingEnemies()) {
			return;
		}

		if (!dialogueFrozen) {
			this.encounters.update(delta);
		}
	}

	private hasInteractJustDown() {
		return this.interactKeys.reduce(
			(pressed, key) => Phaser.Input.Keyboard.JustDown(key) || pressed,
			false
		);
	}
}
