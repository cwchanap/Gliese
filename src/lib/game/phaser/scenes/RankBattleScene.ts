import * as Phaser from 'phaser';
import { get } from 'svelte/store';

import { battleMusicFor } from '$lib/game/content/audio';
import {
	animationPackAsset,
	battleAlliesAsset,
	getActorAnimationAsset,
	getEnemyActorId,
	heroFacingsAsset,
	heroOriginX,
	npcPackAsset,
	battleEffectAssets,
	type ActorAnimationId,
	type ActorAnimationKey
} from '$lib/game/content/assets';
import { getItem } from '$lib/game/content/items';
import { isRankEncounterId } from '$lib/game/content/rank-battle';
import {
	applyBattleResultToSaveState,
	getBattleEnemyDefinition,
	isFacedFight,
	type BattleOutcome,
	type BattleResult,
	type BattleStartPayload,
	type BattleSummary
} from '$lib/game/core/battle';
import {
	battleHudBands,
	cancelFleeChannel,
	startFleeChannel,
	type FleeChannelState
} from '$lib/game/core/battle-presentation';
import { consumeStackItem } from '$lib/game/core/inventory';
import {
	callRankAlly,
	createRankBattle,
	cycleRankAllyOrder,
	cycleRankPin,
	healRankHero,
	isShieldUp,
	pickRankTarget,
	pinRankTarget,
	setRankAllyOrder,
	stageProgress,
	type RankBattleState,
	type RankEvent,
	type RankFoe,
	type RankInput,
	type RankShot
} from '$lib/game/core/rank-battle/battle';
import {
	directions,
	sameSpot,
	spotColumn,
	type Direction,
	type Spot
} from '$lib/game/core/rank-battle/board';
import { buildRankBattleResult, stepRankFrame } from '$lib/game/core/rank-battle/encounter';
import {
	rankTuning,
	type FoeProfile,
	type RankAllyId,
	type RankEnemyId
} from '$lib/game/core/rank-battle/tuning';
import { battleSounds } from '$lib/game/core/rank-battle/battle-sounds';
import type { SfxKey } from '$lib/game/content/audio';
import { getActiveLocale, motionReduced } from '$lib/game/i18n/store';
import { t, type MessageKey } from '$lib/game/i18n/translate';
import { playSfx, setAmbience, setMusic } from '$lib/game/phaser/audio';
import { BattleAllies } from '$lib/game/phaser/battle-allies';
import { paintBattleStage, type PaintedStage } from '$lib/game/phaser/battle-backdrop';
import { BattleEffects } from '$lib/game/phaser/battle-effects';
import { buildBattleHudState } from '$lib/game/phaser/battle-hud';
import {
	fitStage,
	stageSize,
	standingPoint,
	standsBefore,
	visitorPoint,
	type StagePoint
} from '$lib/game/phaser/battle-stage';
import { buildRankHudActive } from '$lib/game/phaser/rank-battle-hud';
import { drawFloor } from '$lib/game/phaser/rank-floor';
import { ensureActorAnimations, registerAssetFrames } from '$lib/game/phaser/world/actors';
import type { SaveState } from '$lib/game/save/save-state';
import { emitHudState, onHudCommand, type HudCommand } from '$lib/game/ui-bridge/events';
import { WorldScene } from './WorldScene';

/** What `BootScene` or the field hands over for a rank fight. */
export type RankBattleStartData = {
	payload: BattleStartPayload;
	/** The live encounter id this fight is for. */
	fightId: string;
	/** Set by `?battleTest=`: a throwaway fight that restarts in place and never writes a save. */
	throwaway?: true;
};

type Fighter = {
	sprite: Phaser.GameObjects.Sprite;
	actorId: ActorAnimationId;
	/** The sprite's drawn size at depth scale 1. */
	size: number;
	/** Where the picture is: it glides after the spot the rules give. */
	at: StagePoint;
	clip: ActorAnimationKey;
	/** A one-shot clip holds the sprite until then. */
	clipUntil: number;
	flashUntil: number;
	/** The last damage number popped off it. */
	number: Phaser.GameObjects.Text | null;
};

type Keys = Record<Direction, Phaser.Input.Keyboard.Key>;
type ActionKeys = Record<
	'snare' | 'heal' | 'nextTarget' | 'flee' | 'order' | 'callFirst' | 'callSecond',
	Phaser.Input.Keyboard.Key
>;

const heroSize = 200;
const foeSizes: Record<RankEnemyId, number> = {
	'forest-wolf': 200,
	'thornback-boar': 232,
	'mist-toad': 170,
	'tunnel-crawler': 190,
	'human-soldier': 210,
	'boar-king': 260,
	'sun-crest-captain': 220
};
/** How wide a held beast's rope coil is, at depth scale 1. A toad is never held. */
const coilWidths: Record<RankEnemyId, number> = {
	'forest-wolf': 210,
	'thornback-boar': 250,
	'mist-toad': 170,
	'tunnel-crawler': 190,
	'human-soldier': 210,
	'boar-king': 280,
	'sun-crest-captain': 210
};
/** How far up a sprite's cell from its feet each foe's head is. */
const headRatios: Partial<Record<ActorAnimationId, number>> = {
	forestWolf: 0.62,
	thornbackBoar: 0.72,
	mistToad: 0.56,
	tunnelCrawler: 0.62,
	humanSoldier: 0.68,
	boarKing: 0.72,
	sunCrestCaptain: 0.68
};
const colors = {
	hit: 0xfff0a8,
	held: 0x8fd3ff,
	staggered: 0xff9d9d,
	shield: 0xa9c7ff,
	gold: 0xffd166,
	windup: 0xffb020
};
/** How long a stopped throw stays marked on its target. */
const blockedMs = 450;
/** How faint a beast gets while it stands in front of Grik. */
const inTheWayAlpha = 0.6;
/** The room one damage number leaves before the next on the same fighter. */
const numberGap = 34;
const hudPublishIntervalMs = 200;
const glideMs = 45;
/** The summary ignores Continue this long: Space is a combat key and Continue takes focus. */
const summaryHoldMs = 500;
/** A live fight with no summary lingers this long so its final impact can be seen. */
const finalImpactHoldMs = 500;
/** The camera leans in this much while a beast is held. */
const lean = 0.06;
const leanMs = 160;
const depths = { floor: 1, shadow: 2, actor: 10, fx: 2_000, text: 2_002 };

const lerp = (from: StagePoint, to: StagePoint, amount: number): StagePoint => ({
	x: from.x + (to.x - from.x) * amount,
	y: from.y + (to.y - from.y) * amount,
	scale: from.scale + (to.scale - from.scale) * amount
});

/**
 * Keyboard focus on a HUD control means Space/Enter belong to that button, not the
 * fight. RankBattleScene reads Space as the snare key, so it must leave the press to
 * the browser while a HUD control is focused.
 */
function isBattleHudControlFocused(): boolean {
	if (typeof document === 'undefined') return false;
	const active = document.activeElement;
	return (
		active instanceof Element &&
		active.closest('[data-testid="battle-hud"]') !== null &&
		active.matches('button, [role="button"], a[href], input, select, textarea, summary')
	);
}

/** Where the rules put a foe's picture right now. */
function foePoint(foe: RankFoe, now: number): StagePoint {
	const home = standingPoint(foe.home);
	if (foe.stage === 'home' || foe.stage === 'windup') return home;

	const away = visitorPoint(foe.spot);
	if (foe.stage === 'return') return lerp(away, home, stageProgress(foe, now));
	return away;
}

/**
 * The two-squad battle (GLIESE-71, GLIESE-72): the game's only fight. Opened by the field and by
 * `?battleTest=<encounter id>`. The rules live in `core/rank-battle`; this scene reads the keys,
 * steps the fight and draws it on the tilted stage. A finished throwaway fight restarts and nothing
 * is saved.
 */
export class RankBattleScene extends Phaser.Scene {
	static readonly key = 'rank-battle';

	private startData!: RankBattleStartData;
	private state!: RankBattleState;
	private inventory: SaveState['inventory'] = { stacks: [], equipment: [] };
	private hero!: Fighter;
	private foes = new Map<string, Fighter>();
	private allies!: BattleAllies;
	private blockedUntil = new Map<string, number>();
	/** On the allies' frame clock: when a won fight's held last picture gives way to the end. */
	private endHoldAt: number | null = null;
	/** A fight whose blow already had its hold goes straight out when it finishes. */
	private skipLeaveHold = false;
	private backdrop!: PaintedStage;
	private floor!: Phaser.GameObjects.Graphics;
	private shadows!: Phaser.GameObjects.Graphics;
	private marks!: Phaser.GameObjects.Graphics;
	private effects!: BattleEffects;
	private timerText!: Phaser.GameObjects.Text;
	/** Images redrawn every frame (trap, coils and shots) live in `effects`. */
	private cursorKeys?: Keys;
	private wasdKeys?: Keys;
	private actionKeys?: ActionKeys;
	private lastPressed: Direction | null = null;
	/** Held beasts whose flank has been named since they were caught. */
	private flankNamed = new Set<string>();
	private fleeChannel: FleeChannelState = { status: 'idle' };
	private lastHudPublishAt = 0;
	private zoom = 1;
	private lean = 1;
	private finished = false;
	private finishedAt = 0;
	private pendingLeave: { at: number; fled: boolean } | null = null;
	private leaving = false;
	private pendingResult: BattleResult | null = null;
	private appliedSaveState: SaveState | null = null;
	/** True once Grik's defeat is decided and he is drawn fallen. */
	private heroFell = false;
	/** A flee that completed while a blow was on its way: it lands first, then the end. */
	private fledWhileWaiting = false;
	/** Sounds of the batches that wait behind a landing, in order: each entry is one
	 *  stepped batch's own sounds, played at the landing after the press batch's. */
	private waitingSounds: SfxKey[][] = [];
	private removeListeners = () => {};

	constructor() {
		super(RankBattleScene.key);
	}

	create(data: RankBattleStartData) {
		// Only the 22 known encounters may open a fight; the stage table has no default.
		if (!isRankEncounterId(data.fightId)) {
			throw new Error(`RankBattleScene: unknown encounter "${data.fightId}"`);
		}
		this.startData = data;
		this.state = createRankBattle({
			foes: data.payload.foes,
			allies: data.payload.allies,
			hero: data.payload.hero,
			settings: data.payload.settings
		});
		const { inventory } = data.payload.saveState;
		this.inventory = {
			stacks: inventory.stacks.map((stack) => ({ ...stack })),
			equipment: [...inventory.equipment]
		};
		this.foes = new Map();
		this.allies = new BattleAllies();
		this.endHoldAt = null;
		this.skipLeaveHold = false;
		this.blockedUntil.clear();
		this.effects = new BattleEffects(this);
		this.lastPressed = null;
		this.flankNamed.clear();
		this.fleeChannel = cancelFleeChannel();
		this.lastHudPublishAt = 0;
		this.lean = 1;
		this.finished = false;
		this.pendingLeave = null;
		this.leaving = false;
		this.pendingResult = null;
		this.appliedSaveState = null;
		this.heroFell = false;
		this.fledWhileWaiting = false;
		this.waitingSounds = [];

		this.cameras.main.setBackgroundColor('#0b0d22');
		this.backdrop = paintBattleStage(this, data.fightId);
		for (const asset of [animationPackAsset, heroFacingsAsset, npcPackAsset, battleAlliesAsset]) {
			registerAssetFrames(this, asset);
		}
		ensureActorAnimations(this);
		this.effects.ensureAnimations();

		this.floor = this.add.graphics().setDepth(depths.floor);
		this.shadows = this.add.graphics().setDepth(depths.shadow);
		this.marks = this.add.graphics().setDepth(depths.fx);
		this.hero = this.createFighter('hero', heroSize, standingPoint(this.state.hero.spot));
		for (const foe of this.state.foes) {
			this.foes.set(
				foe.unitId,
				this.createFighter(
					getEnemyActorId(foe.enemyId),
					foeSizes[foe.enemyId],
					standingPoint(foe.home)
				)
			);
		}
		for (const ally of this.state.allies) {
			this.allies.create(this, ally.allyId);
		}
		this.timerText = this.add
			.text(stageSize.width / 2, 0, '', {
				color: '#f8fafc',
				fontFamily: 'monospace',
				fontSize: '16px',
				stroke: '#0b0d22',
				strokeThickness: 3
			})
			.setOrigin(0.5, 0)
			.setDepth(depths.text)
			.setVisible(Boolean(this.startData.throwaway));

		this.createKeys();
		const removeCommands = onHudCommand((command) => this.handleHudCommand(command));
		this.scale.on('resize', this.fit);
		this.removeListeners = () => {
			removeCommands();
			this.scale.off('resize', this.fit);
		};
		this.events.once('shutdown', () => this.removeListeners());
		this.fit();
		this.draw(0);

		setAmbience(this, null);
		setMusic(this, battleMusicFor(data.payload.foes[0]!.enemyId));
		playSfx(this, 'battle-start');
		this.publishHud('status.battleStarted');
	}

	update(_time: number, delta: number) {
		if (!this.state) {
			return;
		}
		const fightOver = this.state.outcome !== null || this.fledWhileWaiting;
		// The effects clock steps once per scene frame, here, so a rain started later in
		// the frame begins at the post-step clock and never sees this frame's elapsed time.
		this.effects.advance(delta);
		if (this.finished) {
			this.updatePendingLeave();
			// A landing still waiting keeps drawing even after the fight ended (a flee that
			// wins mid-blow): its numbers and falls must still land. A rain with arrows
			// due keeps its staggered strikes falling to the last one.
			const landed = this.allies.update(delta, this.state.now);
			if (landed) {
				this.handleLanding(landed);
				this.draw(delta);
			} else if (this.allies.landingPending() || this.effects.rainPending()) {
				this.draw(delta);
			}
			return;
		}

		// The allies' own frame clock; a due landing shows its blow even though the fight
		// clock has stopped.
		const landed = this.allies.update(delta, this.state.now);
		if (landed) {
			this.handleLanding(landed);
			this.publishHud('status.battleActive');
			if (fightOver) {
				// The blow and the end of the fight are two moments: hold the last picture,
				// then the summary, the return or the restart comes once.
				this.endHoldAt = this.allies.clock + finalImpactHoldMs;
			}
		}

		if (this.endHoldAt !== null) {
			// The fight is over and its blow has landed: keep drawing, take no more input.
			this.draw(delta);
			if (this.allies.clock >= this.endHoldAt) {
				this.endHoldAt = null;
				// The blow already had its hold: end the fight without a second one.
				this.skipLeaveHold = true;
				if (this.fledWhileWaiting) this.finishBattle('fled');
				else this.finish(this.state.outcome!);
			}
			return;
		}

		// A flee that completed while a blow was on its way: keep drawing, take no input,
		// and hold after the blow instead of finishing now.
		if (this.fledWhileWaiting) {
			this.draw(delta);
			return;
		}

		this.readActionKeys();
		const nerveBefore = this.state.nerve;
		// What the traps were before the step, so a queued catch or tear can keep its
		// snare drawn until the blow replays it.
		const trapsBeforeStep = this.state.traps.map((trap) => ({ ...trap }));
		const { fled, events } = stepRankFrame(this.state, this.fleeChannel, this.readInput(), delta);
		// The step moved the fight clock: the poses drawn below follow the post-step time.
		this.allies.syncFightClock(this.state.now);
		if (fled) {
			if (this.allies.landingPending() || landed) {
				// The blow must land first: record the flee and hold after it, then end once.
				this.fledWhileWaiting = true;
				if (!this.allies.landingPending() && this.endHoldAt === null) {
					this.endHoldAt = this.allies.clock + finalImpactHoldMs;
				}
				this.draw(delta);
				return;
			}
			this.finishBattle('fled');
			return;
		}
		// Events on the landing's foes wait behind the blow; each batch's own sounds wait
		// with it, so a held snare's chime or a queued arrow's hit is not lost.
		const { free, queued } = this.allies.splitEvents(events);
		if (queued.length > 0) {
			this.waitingSounds.push(
				battleSounds(queued, this.fightSoundContext(nerveBefore, free.length === 0))
			);
			this.retainConsumedTraps(trapsBeforeStep, queued);
		}
		this.handleEvents(free, this.fightSoundContext(nerveBefore, free.length > 0));
		// A defeat decided while a landing waits is shown at once, not after wait and hold.
		if (this.state.outcome === 'defeat') this.showHeroFall();
		this.draw(delta);

		// A landing still waiting for its blow keeps an ended fight on the stage.
		if (this.state.outcome && !this.allies.landingPending()) {
			this.finish(this.state.outcome);
			return;
		}

		if (events.length > 0 || this.state.now - this.lastHudPublishAt >= hudPublishIntervalMs) {
			this.publishHud('status.battleActive');
		}
	}

	/** The sound context for one part of a stepped batch: the Nerve crossing this step
	 *  observed rides the part that plays first — the free half when it has events,
	 *  otherwise the queued batch that waits for the blow — never an empty batch. */
	private fightSoundContext(nerveBefore: number, carriesCrossing: boolean) {
		return {
			nerveBefore: carriesCrossing ? nerveBefore : this.state.nerve,
			nerveAfter: this.state.nerve,
			hasAlly: this.state.allies.length > 0,
			bigMoveLanding: false
		};
	}

	/** A queued catch or tear takes its snare off the board before the blow replays the
	 *  spring or snap: keep that snare drawn until the landing. Only queued events
	 *  retain — a snare a free event consumed shows its spring at once, and an expired
	 *  one is gone for good. */
	private retainConsumedTraps(
		before: readonly { spot: Spot; expiresAt: number }[],
		queued: readonly RankEvent[]
	) {
		for (const event of queued) {
			const spot =
				event.type === 'held'
					? // The caught spot is where the beast stands now.
						this.state.foes.find((foe) => foe.unitId === event.unitId)?.spot
					: event.type === 'snare-broken' && !event.heldBeast
						? event.spot
						: null;
			if (!spot) continue;
			const consumed = before.find((trap) => sameSpot(trap.spot, spot));
			// A snare set and consumed in the same step never existed in the pre-step
			// snapshot: keep a display trap at the spot so the set snare stays drawn until
			// the blow replays the spring or snap. Display only — a trap re-set at the
			// spot wins it, and the entry dies with the landing.
			this.allies.retainConsumedTrap(
				consumed ?? { spot, expiresAt: this.state.now + rankTuning.snare.lastsMs }
			);
		}
	}

	/** The blow a landing shows: the press's own batch plays with `bigMoveLanding` true
	 *  (the big move's own hit stays silent; the call's sound played at the press), then
	 *  each queued batch's own sounds in order. The landing itself observes no Nerve
	 *  crossing: the wait's crossing already sounded with the part that played first. */
	private handleLanding(landed: NonNullable<ReturnType<BattleAllies['update']>>) {
		this.handleEvents(
			landed.events,
			{
				nerveBefore: this.state.nerve,
				bigMoveLanding: true,
				soundEvents: landed.pressEvents,
				waiting: this.waitingSounds
			},
			landed.bigMove
		);
		this.waitingSounds = [];
	}

	// ---- Keys -------------------------------------------------------------

	private createKeys() {
		const keyboard = this.input.keyboard;
		if (!keyboard) return;
		const { KeyCodes } = Phaser.Input.Keyboard;

		this.cursorKeys = keyboard.createCursorKeys() as unknown as Keys;
		this.wasdKeys = keyboard.addKeys({
			left: KeyCodes.A,
			right: KeyCodes.D,
			up: KeyCodes.W,
			down: KeyCodes.S
		}) as Keys;
		// No capture: Phaser would keep blocking these keys' defaults after the fight.
		this.actionKeys = keyboard.addKeys(
			{
				snare: KeyCodes.SPACE,
				heal: KeyCodes.Q,
				nextTarget: KeyCodes.E,
				flee: KeyCodes.ESC,
				order: KeyCodes.Z,
				callFirst: KeyCodes.ONE,
				callSecond: KeyCodes.TWO
			},
			false
		) as ActionKeys;
		// The default cursor keys capture Space and prevent the browser activating a focused
		// HUD button. The fight reads Space from its Key object without capture; WorldScene
		// re-adds its own captures when it restarts after the battle.
		keyboard.removeCapture(KeyCodes.SPACE);

		// These Key objects are new, so a key still held from the field arrives as an OS repeat and
		// Phaser counts it as just pressed. Only a fresh press may count.
		for (const keys of [this.cursorKeys, this.wasdKeys, this.actionKeys]) {
			for (const key of Object.values(keys)) {
				key.on('down', (_key: Phaser.Input.Keyboard.Key, event: KeyboardEvent) => {
					if (event.repeat) Phaser.Input.Keyboard.JustDown(key);
				});
			}
		}
	}

	private readInput(): RankInput {
		const { JustDown } = Phaser.Input.Keyboard;
		const sets = [this.cursorKeys, this.wasdKeys];
		let press: Direction | null = null;

		for (const direction of directions) {
			for (const keys of sets) {
				if (keys && JustDown(keys[direction])) press = this.lastPressed = direction;
			}
		}

		const down = (direction: Direction) => sets.some((keys) => keys?.[direction].isDown);
		// The key pressed last wins while two are held.
		const held =
			this.lastPressed && down(this.lastPressed)
				? this.lastPressed
				: (directions.find(down) ?? null);
		const snare = Boolean(
			this.actionKeys && !isBattleHudControlFocused() && JustDown(this.actionKeys.snare)
		);

		return { press, held, snare };
	}

	/** Q, E, Z, 1, 2 and Esc do what the HUD tiles and the ally card do. */
	private readActionKeys() {
		const keys = this.actionKeys;
		if (!keys) return;
		const { JustDown } = Phaser.Input.Keyboard;

		if (JustDown(keys.heal)) this.handleHudCommand({ type: 'heal' });
		if (JustDown(keys.nextTarget))
			this.handleHudCommand({ type: 'battle-cycle-target', direction: 1 });
		if (JustDown(keys.order)) this.handleHudCommand({ type: 'battle-cycle-order' });
		if (JustDown(keys.callFirst)) this.handleHudCommand({ type: 'battle-call-ally', slot: 0 });
		if (JustDown(keys.callSecond)) this.handleHudCommand({ type: 'battle-call-ally', slot: 1 });
		if (JustDown(keys.flee)) this.handleHudCommand({ type: 'battle-flee' });
	}

	// ---- Events -----------------------------------------------------------

	/** The sounds a handled batch asks for — or, at a landing, the press's own batch's
	 *  sounds, then the sounds of the batches that waited behind the blow, each batch
	 *  in its own order: no cross-batch dedupe to reorder them. */
	private playFightSounds(
		events: RankEvent[],
		sound: {
			nerveBefore: number;
			bigMoveLanding: boolean;
			/** The events whose sounds to compute; the drawn batch by default. */
			soundEvents?: RankEvent[];
			waiting?: SfxKey[][];
		}
	) {
		const keys = battleSounds(sound.soundEvents ?? events, {
			nerveBefore: sound.nerveBefore,
			nerveAfter: this.state.nerve,
			hasAlly: this.state.allies.length > 0,
			bigMoveLanding: sound.bigMoveLanding
		});
		for (const key of keys) playSfx(this, key);
		for (const batch of sound.waiting ?? []) {
			for (const key of batch) playSfx(this, key);
		}
	}

	/** Plays a batch's sounds, then draws everything it shows. */
	private handleEvents(
		events: RankEvent[],
		sound: {
			nerveBefore: number;
			bigMoveLanding: boolean;
			soundEvents?: RankEvent[];
			waiting?: SfxKey[][];
		},
		bigMove?: { living: string[]; targetId: string | null }
	) {
		this.playFightSounds(events, sound);
		for (const event of events) {
			switch (event.type) {
				case 'held': {
					this.flankNamed.delete(event.unitId);
					// The spring jumps up on the snare's own spot; the coil comes with the hold.
					const caught = this.state.foes.find((each) => each.unitId === event.unitId);
					if (caught) {
						this.effects.playPlaced(battleEffectAssets.snareSpring, standingPoint(caught.spot));
					}
					break;
				}
				case 'strike':
					this.showStrike(event.unitId, event.spot, event.finisher === true);
					break;
				case 'throw':
					if (event.by === 'hero') {
						this.playClip(this.hero, 'attack', 300);
					} else {
						// The release pose shows on the frame that launches the shot.
						this.allies.release(event.allyId);
					}
					break;
				case 'blocked':
					this.showBlocked(event.unitId);
					break;
				case 'snare-broken':
					this.showSnareTorn(event);
					break;
				case 'phase-two':
					this.showEnrage(event.unitId);
					break;
				case 'big-move':
					this.showBigMove(event.allyId, event.healed, bigMove);
					break;
				case 'foe-hit':
					this.showFoeHit(event.unitId, event.damage, event.flank);
					break;
				case 'foe-defeated': {
					const fighter = this.foes.get(event.unitId)!;
					// It is not drawn again: shed a wind-up's crouch and a hit's flash now.
					const drawn = fighter.size * fighter.at.scale;
					fighter.sprite.clearTint().setDisplaySize(drawn, drawn);
					this.playClip(fighter, 'dead', Number.POSITIVE_INFINITY);
					this.tweens.add({ targets: fighter.sprite, alpha: 0, delay: 500, duration: 500 });
					break;
				}
				case 'hero-hit':
					this.showHeroHit(event.damage);
					break;
				default:
					break;
			}
		}
	}

	/** A beast leaps as it sets off; a toad's spit splashes on the spot it lit. */
	private showStrike(unitId: string, spot: Spot, finisher: boolean) {
		const foe = this.state.foes.find((each) => each.unitId === unitId)!;
		const profile = rankTuning.foes[foe.enemyId] as FoeProfile;
		this.playClip(this.foes.get(unitId)!, 'attack', rankTuning.runMs + 150);

		if (profile.attack === 'spit') {
			this.effects.playPlaced(battleEffectAssets.spitSplash, standingPoint(spot));
			return;
		}

		// The captain's finisher lights all six spots at once and lands on every one.
		if (finisher) {
			const color = getBattleEnemyDefinition(foe.enemyId).boss?.phaseTwoColor ?? colors.gold;
			for (const litSpot of foe.lit) {
				const at = standingPoint(litSpot);
				this.playOnce(battleEffectAssets.stunDust.key, at.x, at.y, at.scale, 1).setTint(color);
			}
			if (!get(motionReduced)) this.cameras.main.shake(220, 0.012);
		}
	}

	/** A soldier's shield stops the throw: the cold steel spark and "Blocked" over him. */
	private showBlocked(unitId: string) {
		const fighter = this.foes.get(unitId);
		if (!fighter) return;
		this.blockedUntil.set(unitId, this.state.now + blockedMs);
		// On the shield in front of him (mockup 6), and it goes where he goes: a
		// blocked charge keeps gliding under its spark for the animation's length.
		this.effects.playAnchored(battleEffectAssets.shieldBlock, () => {
			const { x, y, scale } = fighter.at;
			return { x: x - 26 * scale, y: y - 76 * scale, scale };
		});
		this.popNumber(fighter, 110, t(getActiveLocale(), 'ui.battleBlocked'), '#a9c7ff', false);
	}

	/** A snare gave way: round a broken-free beast as wide as its coil, or on the
	 *  snare's own spot at the snare's size when a snare-proof foe tore it. */
	private showSnareTorn(event: Extract<RankEvent, { type: 'snare-broken' }>) {
		if (event.heldBeast) {
			const fighter = this.foes.get(event.unitId);
			const foe = this.state.foes.find((each) => each.unitId === event.unitId);
			if (!fighter || !foe) return;
			// Where the coil hung, as wide as the coil it replaces.
			const { x, y, scale } = fighter.at;
			this.effects.playPlaced(
				battleEffectAssets.snareSnap,
				{ x, y: y - 18 * scale, scale },
				coilWidths[foe.enemyId] * scale
			);
			return;
		}
		const at = standingPoint(event.spot);
		const set = battleEffectAssets.snareSet;
		this.effects.playPlaced(
			battleEffectAssets.snareSnap,
			at,
			set.frameWidth * (set.drawnScale ?? 1) * at.scale
		);
	}

	/** The Boar King reaches half health and stays enraged for the rest of the fight. */
	private showEnrage(unitId: string) {
		const foe = this.state.foes.find((each) => each.unitId === unitId);
		const fighter = this.foes.get(unitId);
		this.publishHud('status.bossEnraged');
		if (!foe || !fighter) return;

		const color = getBattleEnemyDefinition(foe.enemyId).boss?.phaseTwoColor ?? colors.windup;
		const { x, y, scale } = fighter.at;
		this.playOnce(battleEffectAssets.stunDust.key, x, y, scale, 1).setTint(color);
		if (!get(motionReduced)) this.cameras.main.shake(160, 0.006);
	}

	/** Each ally's big move: Drogg's arrow rain, Borak's ground slam or Lirra's heal. The
	 *  pictures and numbers land with the blow; the clip itself started at the press. */
	private showBigMove(
		allyId: RankAllyId,
		healed: number,
		bigMove?: { living: string[]; targetId: string | null }
	) {
		if (allyId === 'drogg') {
			// The rules have applied the damage already, so the call's snapshot names the targets;
			// the strikes stagger out on the effects module's own frame clock.
			const living =
				bigMove?.living ?? this.state.foes.filter((foe) => foe.hp > 0).map((foe) => foe.unitId);
			this.effects.startArrowRain(
				living.flatMap((unitId) => {
					const fighter = this.foes.get(unitId);
					return fighter ? [{ x: fighter.at.x, y: fighter.at.y, scale: fighter.at.scale }] : [];
				})
			);
			return;
		}

		if (allyId === 'borak') {
			const targetId = bigMove?.targetId ?? pickRankTarget(this.state)?.unitId ?? null;
			const fighter = targetId ? this.foes.get(targetId) : null;
			if (fighter) {
				const { x, y, scale } = fighter.at;
				this.playOnce(battleEffectAssets.stunDust.key, x, y, scale, 1).setTint(colors.gold);
			}
			if (!get(motionReduced)) this.cameras.main.shake(160, 0.008);
			return;
		}

		// Lirra heals Grik; the number shows even when he is at full health and it restores 0.
		const { x, y, scale } = this.hero.at;
		this.popFloatingText(x, y - 140 * scale, `+${healed}`, '#7ef0a2', true);
		this.effects.playPlaced(battleEffectAssets.herbHeal, this.hero.at);
	}

	private showFoeHit(unitId: string, damage: number, flank: boolean) {
		const fighter = this.foes.get(unitId)!;
		fighter.flashUntil = this.state.now + 120;

		const { x, y, scale } = fighter.at;
		this.playOnce(
			flank ? battleEffectAssets.backHitSpark.key : battleEffectAssets.hitSpark.key,
			x,
			y - 60 * scale,
			scale
		);
		// Floor hits (the dream's half-health hold, the Captain's 1 HP) deal 0:
		// flash and spark, but never pop a "-0".
		if (damage <= 0) return;
		// The first flank of each hold is named; after that the gold number says it.
		const named = flank && !this.flankNamed.has(unitId);
		if (named) this.flankNamed.add(unitId);
		const text = named
			? `-${damage}  ${t(getActiveLocale(), 'ui.battleFlank', { multiplier: rankTuning.flankMultiplier })}`
			: `-${damage}`;
		// Low on the body, clear of the marks over its head.
		this.popNumber(fighter, 80, text, flank ? '#ffd166' : '#f8fafc', flank);
	}

	private showHeroHit(damage: number) {
		const { x, y, scale } = this.hero.at;
		this.hero.flashUntil = this.state.now + 120;
		this.popNumber(this.hero, 140, `-${damage}`, '#ff8a8a', true);
		this.playOnce(battleEffectAssets.hitSpark.key, x, y - 60 * scale, scale);
		if (!get(motionReduced)) this.cameras.main.shake(90, 0.004);
		this.fleeChannel = cancelFleeChannel();
	}

	// ---- Drawing ----------------------------------------------------------

	private draw(delta: number) {
		const { state } = this;
		const glide = delta > 0 ? 1 - Math.exp(-delta / glideMs) : 1;
		this.effects.update();

		// A foe a waiting landing will fell shows as it did before the press — the floor too.
		const foes = state.foes.map((foe) => this.allies.unlandedFoe(foe.unitId) ?? foe);
		drawFloor(this.floor, { ...state, foes });
		this.shadows.clear();
		this.marks.clear();

		this.drawHero(glide);
		for (const foe of foes) this.drawFoe(foe, this.foeGlide(foe, delta, glide));
		for (const ally of state.allies) this.drawShadow(standingPoint(ally.spot));
		this.allies.draw(state.allies, this.state.outcome !== null || this.fledWhileWaiting);
		for (const trap of state.traps) this.effects.drawTrap(trap, state.now);
		// A trap the rules took during a landing's wait stays drawn until the blow's
		// spring or snap replaces it.
		for (const trap of this.allies.unlandedTraps(state.traps)) {
			this.effects.drawTrap(trap, state.now);
		}
		for (const shot of state.shots) this.drawShot(shot);
		// The spit reads the live fight, not the landing's frozen snapshots: a toad the
		// blow will fell still strikes for real during the wait, and its splash must end
		// the flight then, not at the landing.
		for (const foe of state.foes) this.drawSpitIfWinding(foe);
		this.effects.endFrame();

		this.drawCamera(delta);
		if (this.startData.throwaway) {
			this.timerText.setText(`${(state.now / 1000).toFixed(1)} s`);
		}
	}

	private drawCamera(delta: number) {
		const held = this.state.foes.some((foe) => foe.hp > 0 && foe.stage === 'held');
		const target = held && !get(motionReduced) ? 1 + lean : 1;
		this.lean += (target - this.lean) * (1 - Math.exp(-delta / leanMs));
		this.cameras.main.setZoom(this.zoom * this.lean);
	}

	private drawShadow({ x, y, scale }: StagePoint) {
		this.shadows.fillStyle(0x05070f, 0.4);
		this.shadows.fillEllipse(x, y, 116 * scale, 28 * scale);
	}

	/** Moves a fighter's picture toward where it belongs; returns how far it still has to go. */
	private place(fighter: Fighter, to: StagePoint, glide: number, flipX: boolean): number {
		const gap = Math.hypot(to.x - fighter.at.x, to.y - fighter.at.y);
		fighter.at = lerp(fighter.at, to, glide);
		const { x, y, scale } = fighter.at;
		const asset = getActorAnimationAsset(fighter.actorId);
		const idleFrame = asset.clips.idle.frames[0]!;
		const originX = fighter.actorId === 'hero' ? heroOriginX(flipX) : 0.5;

		fighter.sprite
			.setPosition(x, y)
			.setDisplaySize(fighter.size * scale, fighter.size * scale)
			.setOrigin(originX, (asset.groundContactY[idleFrame] ?? 188) / animationPackAsset.cellHeight)
			.setFlipX(flipX)
			.setDepth(depths.actor + y);
		return gap;
	}

	private drawHero(glide: number) {
		const { state, hero } = this;
		const target = pickRankTarget(state);
		// He turns round for a beast held behind him.
		const behind = target !== null && spotColumn(target.spot) < spotColumn(state.hero.spot);
		const gap = this.place(hero, standingPoint(state.hero.spot), glide, behind);
		this.drawShadow(hero.at);
		this.setClip(hero, gap > 4 ? 'walk' : 'idle');

		// He lies fallen once his defeat is decided: no flash, stagger or walk comes back.
		if (this.heroFell) return;
		const staggered = state.now < state.hero.staggeredUntil;
		if (state.now < hero.flashUntil) hero.sprite.setTint(colors.hit);
		else if (staggered) hero.sprite.setTint(colors.staggered);
		else hero.sprite.clearTint();
	}

	/** A run covers the ground evenly and is over exactly when its hit, or the snare, lands. */
	private foeGlide(foe: RankFoe, delta: number, glide: number): number {
		const { now } = this.state;
		if (foe.stage === 'run') {
			// A stale deadline (the rules stopped stepping a slain foe) must not fling it.
			return Math.min(1, Math.max(0, delta / (foe.stageEndsAt - now + delta)));
		}
		return foe.stage !== 'home' && foe.stageStartedAt === now ? 1 : glide;
	}

	private drawFoe(foe: RankFoe, glide: number) {
		const fighter = this.foes.get(foe.unitId)!;
		if (foe.hp === 0) return;
		// A foe a waiting landing will fell keeps everything it had before the press: its
		// picture holds still, and only the marks are drawn afresh.
		const still = this.allies.isUnlanded(foe.unitId);
		const standing = foe.stage === 'recovery' || foe.stage === 'held';
		const inTheWay = standing && standsBefore(foe.spot, this.state.hero.spot);
		const targeted = pickRankTarget(this.state)?.unitId === foe.unitId;

		if (!still) {
			// Foes face the hunters, and turn their backs only to run home.
			const gap = this.place(fighter, foePoint(foe, this.state.now), glide, foe.stage !== 'return');
			this.setClip(
				fighter,
				foe.stage === 'run' || foe.stage === 'return' || gap > 4 ? 'walk' : 'idle'
			);

			const blocked = this.state.now < (this.blockedUntil.get(foe.unitId) ?? 0);
			const enragedTint =
				foe.phase === 2 ? getBattleEnemyDefinition(foe.enemyId).boss?.phaseTwoColor : null;
			const tint =
				this.state.now < fighter.flashUntil ? colors.hit : blocked ? colors.shield : enragedTint;
			if (tint === null) fighter.sprite.clearTint();
			else fighter.sprite.setTint(tint);
			fighter.sprite.setAlpha(inTheWay ? inTheWayAlpha : 1);
		}
		this.drawShadow(fighter.at);
		// After placement, so the mark follows a moving or charging foe horizontally. Over a
		// beast that stands before Grik the marks would sit on his face: put them beside it.
		const markX = fighter.at.x + (inTheWay ? fighter.size * fighter.at.scale * 0.45 : 0);

		if (isShieldUp(foe)) this.drawShield(fighter);
		if (foe.stage === 'windup') this.drawWindup(foe, fighter, targeted, still);
		if (foe.stage === 'held') this.drawHold(foe, fighter, markX);
		if (targeted) this.drawTargetMark(fighter, markX);
	}

	/** A steel-blue arc in front of a shielded soldier while his shield is up. */
	private drawShield(fighter: Fighter) {
		const { x, scale } = fighter.at;
		const centreY = this.headY(fighter) + 46 * scale;
		this.marks.lineStyle(5, 0x0b0d22, 0.85);
		this.marks.beginPath();
		this.marks.arc(x - 8 * scale, centreY, 44 * scale, Math.PI / 2, (Math.PI * 3) / 2);
		this.marks.strokePath();
		this.marks.lineStyle(4, colors.shield, 1);
		this.marks.beginPath();
		this.marks.arc(x - 12 * scale, centreY, 40 * scale, Math.PI / 2, (Math.PI * 3) / 2);
		this.marks.strokePath();
	}

	/** The foe about to go crouches and shivers under an amber "!"; a frozen one keeps its
	 *  crouch from before the press and only the mark is redrawn. */
	private drawWindup(foe: RankFoe, fighter: Fighter, targeted: boolean, still: boolean) {
		const { sprite, size, at } = fighter;
		const drawn = size * at.scale;
		if (!still) {
			sprite.setDisplaySize(drawn * 1.08, drawn * 0.88);
			if (!get(motionReduced)) sprite.x += Math.sin(this.state.now / 22) * 3 * at.scale;
		}

		// Just over the head, or over the target mark when it wears one. In the back rank it
		// leans outward, clear of the foe one lane further back.
		const x = at.x + (foe.home.rank === 'back' ? drawn * 0.3 : 0);
		const top = this.headY(fighter) - (targeted ? 62 : 44);
		this.marks.lineStyle(6, 0x0b0d22, 0.9);
		this.marks.strokeRoundedRect(x - 6, top, 12, 24, 5);
		this.marks.strokeCircle(x, top + 34, 6);
		this.marks.fillStyle(colors.windup, 1);
		this.marks.fillRoundedRect(x - 6, top, 12, 24, 5);
		this.marks.fillCircle(x, top + 34, 6);
	}

	private headY({ actorId, at, size }: Fighter): number {
		return at.y - size * at.scale * (headRatios[actorId] ?? 0.68);
	}

	/** The rope round a held beast, back half under it and front half over, and its time left. */
	private drawHold(foe: RankFoe, fighter: Fighter, markX: number) {
		const { x, y, scale } = fighter.at;
		const key =
			foe.enemyId === 'thornback-boar' || foe.enemyId === 'boar-king'
				? battleEffectAssets.ropeCoilBoar.key
				: battleEffectAssets.ropeCoilWolf.key;

		this.effects.drawCoil(
			key,
			{ x, y: y - 18 * scale, scale },
			coilWidths[foe.enemyId] * scale,
			fighter.sprite.alpha,
			depths.actor + y
		);

		const left = 1 - stageProgress(foe, this.state.now);
		// Above the target mark.
		const top = this.headY(fighter) - 32;
		this.marks.lineStyle(6, 0x0b0d22, 0.7);
		this.marks.strokeCircle(markX, top, 13);
		this.marks.lineStyle(5, colors.held, 1);
		this.marks.beginPath();
		this.marks.arc(markX, top, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
		this.marks.strokePath();
	}

	/** A small gold point over the foe the spears are flying at. */
	private drawTargetMark(fighter: Fighter, x: number) {
		const tip = this.headY(fighter);

		this.marks.fillStyle(colors.gold, 1);
		this.marks.lineStyle(2, 0x0b0d22, 0.9);
		this.marks.fillTriangle(x - 10, tip - 14, x + 10, tip - 14, x, tip);
		this.marks.strokeTriangle(x - 10, tip - 14, x + 10, tip - 14, x, tip);
	}

	/** A toad winding up carries its spit once it is close to letting go. */
	private drawSpitIfWinding(foe: RankFoe) {
		const profile = rankTuning.foes[foe.enemyId] as FoeProfile;
		if (foe.stage !== 'windup' || profile.attack !== 'spit' || foe.lit.length === 0) return;
		const fighter = this.foes.get(foe.unitId)!;
		this.effects.drawSpitFlight(foe, fighter.at, standingPoint(foe.lit[0]!), this.state.now);
	}

	private drawShot(shot: RankShot) {
		const target = this.foes.get(shot.targetId)!;

		// An ally's arrow leaves its hand on the release frame; Grik's spear flies from over
		// his head.
		const from = shot.allyId
			? this.allies.handPoint(shot.allyId, shot.from)
			: standingPoint(shot.from);
		const start = shot.allyId ? from : { x: from.x, y: from.y - 70 * from.scale };
		const end = { x: target.at.x, y: target.at.y - 55 * target.at.scale };
		this.effects.drawShot(shot, start, end, from.scale, this.state.now);
	}

	// ---- Effects ----------------------------------------------------------

	private playOnce(key: string, x: number, y: number, scale: number, originY = 0.5) {
		// The effect art is stored at twice its drawn size in the live arena, which is smaller.
		const fx = this.add
			.sprite(x, y, key, 0)
			.setOrigin(0.5, originY)
			.setScale(0.75 * scale)
			.setDepth(depths.fx);
		fx.play(key);
		fx.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => fx.destroy());
		return fx;
	}

	/**
	 * A damage number rising off a fighter from `height` above its feet. Two can land close
	 * together (Grik's and Drogg's): the second starts under the first, but never below the feet,
	 * where it would read as another foe's.
	 */
	private popNumber(fighter: Fighter, height: number, text: string, color: string, big: boolean) {
		const { x, y, scale } = fighter.at;
		const last = fighter.number;
		const top = y - height * scale;
		const from = last?.active ? Math.min(Math.max(top, last.y + numberGap), y) : top;
		const label = this.add
			.text(x, from, text, {
				color,
				fontFamily: 'Zen Maru Gothic, system-ui, sans-serif',
				fontSize: big ? '30px' : '22px',
				fontStyle: 'bold',
				stroke: '#0b0d22',
				strokeThickness: 5
			})
			.setOrigin(0.5)
			.setDepth(depths.text);
		fighter.number = label;
		// A steady rise for its whole life, so a later number never catches it.
		this.tweens.add({
			targets: label,
			y: from - 100,
			alpha: { from: 1, to: 0, delay: 350, duration: 800 },
			duration: 1150,
			onComplete: () => label.destroy()
		});
	}

	private popFloatingText(x: number, y: number, text: string, color: string, big: boolean) {
		const label = this.add
			.text(x, y, text, {
				color,
				fontFamily: 'Zen Maru Gothic, system-ui, sans-serif',
				fontSize: big ? '30px' : '22px',
				fontStyle: 'bold',
				stroke: '#0b0d22',
				strokeThickness: 5
			})
			.setOrigin(0.5)
			.setDepth(depths.text);
		this.tweens.add({
			targets: label,
			y: y - 100,
			alpha: { from: 1, to: 0, delay: 350, duration: 800 },
			duration: 1150,
			onComplete: () => label.destroy()
		});
		return label;
	}

	// ---- Actors -----------------------------------------------------------

	private createFighter(actorId: ActorAnimationId, size: number, at: StagePoint): Fighter {
		const asset = getActorAnimationAsset(actorId);
		const sprite = this.add.sprite(at.x, at.y, animationPackAsset.key, asset.clips.idle.frames[0]);
		sprite.play(asset.clips.idle.key);

		return { sprite, actorId, size, at, clip: 'idle', clipUntil: 0, flashUntil: 0, number: null };
	}

	private playClip(fighter: Fighter, clip: ActorAnimationKey, lockMs: number) {
		fighter.clip = clip;
		fighter.clipUntil = this.state.now + lockMs;
		fighter.sprite.play(getActorAnimationAsset(fighter.actorId).clips[clip].key);
	}

	private setClip(fighter: Fighter, clip: ActorAnimationKey) {
		if (this.state.now < fighter.clipUntil || fighter.clip === clip) return;
		fighter.clip = clip;
		fighter.sprite.play(getActorAnimationAsset(fighter.actorId).clips[clip].key);
	}

	// ---- Stage ------------------------------------------------------------

	/** Fits the floor between the HUD's bands and stretches the painting to the window's edges. */
	private fit = () => {
		const { width, height } = this.scale;
		const { zoom, centerY } = fitStage({ width, height });
		this.zoom = zoom;
		this.cameras.main.setZoom(zoom * this.lean).centerOn(stageSize.width / 2, centerY);

		const wide = Math.max(stageSize.width, width / zoom);
		const top = Math.min(0, centerY - height / zoom / 2);
		const bottom = Math.max(stageSize.height, centerY + height / zoom / 2);
		this.backdrop.stretch(top, bottom, wide);
		// The clock keeps its screen size and sits just under the enemy plates.
		const belowPlates = centerY + (battleHudBands(height).top + 12 - height / 2) / zoom;
		this.timerText.setY(belowPlates).setScale(1 / zoom);
	};

	// ---- HUD and the end of the fight --------------------------------------

	private handleHudCommand(command: HudCommand) {
		if (this.finished) {
			if (
				!this.pendingLeave &&
				command.type === 'dismiss-battle-summary' &&
				this.pendingResult &&
				this.time.now - this.finishedAt >= summaryHoldMs
			) {
				this.leave();
			}
			return;
		}
		// The fight ended at a big-move press, or a flee is waiting out a landing: its blow
		// is still on its way, or the held last picture is waiting out its impact: no more
		// steps, orders, potions or flee.
		if (
			(this.state.outcome || this.fledWhileWaiting) &&
			(this.allies.landingPending() || this.endHoldAt !== null)
		)
			return;

		switch (command.type) {
			case 'heal':
				this.useFirstHealingItem();
				return;
			case 'battle-cycle-target':
				cycleRankPin(this.state, command.direction);
				break;
			case 'battle-select-target':
				pinRankTarget(this.state, command.unitId);
				break;
			case 'battle-cycle-order':
				this.cycleAllyOrder();
				break;
			case 'battle-call-ally':
				this.callAlly(command.slot);
				break;
			case 'battle-flee':
				if (this.fleeChannel.status === 'channeling') return;
				this.fleeChannel = startFleeChannel(this.state.now);
				break;
			default:
				this.publishHud('status.battleLocked');
				return;
		}
		this.publishHud('status.battleActive');
	}

	/** The allies share one order: Z steps all of them through held, hero, back. */
	private cycleAllyOrder() {
		const first = this.state.allies[0];
		if (!first) return;
		const next = cycleRankAllyOrder(this.state, first.allyId, 1);
		if (!next) return;
		for (const ally of this.state.allies.slice(1)) {
			setRankAllyOrder(this.state, ally.allyId, next);
		}
	}

	/** Key 1 or 2 calls that ally card's big move when Nerve can pay for it. */
	private callAlly(slot: 0 | 1) {
		// One landing at a time: a call during a waiting landing is ignored, so the first
		// blow keeps its batch and the Nerve is not spent.
		if (this.allies.landingPending()) return;
		const bigMove = {
			living: this.state.foes.filter((foe) => foe.hp > 0).map((foe) => foe.unitId),
			targetId: pickRankTarget(this.state)?.unitId ?? null
		};
		// How the foes the blow will fell looked before the rules applied it: the landing
		// draws them so until the blow lands. Traps the wait consumes are kept by the
		// queued catch and tear events themselves, as the steps that take them happen.
		const before = new Map(
			this.state.foes
				.filter((foe) => foe.hp > 0)
				.map((foe) => [foe.unitId, { ...foe, lit: [...foe.lit] }])
		);
		const nerveBefore = this.state.nerve;
		const events = callRankAlly(this.state, slot);
		const pressed = events.find((event) => event.type === 'big-move');
		if (!pressed || pressed.type !== 'big-move') return;

		// The clip starts at the press; the rest of the batch waits as one landing.
		this.allies.beginBigMove(pressed.allyId, events, bigMove, before);
		// The call's sound plays at the press (Drogg's rain, Lirra's heal); Borak's axe
		// and every number and fall wait for the blow. The HUD's plates and health bars
		// change at the press; the one press publish comes from handleHudCommand.
		this.playFightSounds([pressed], { nerveBefore, bigMoveLanding: false });
	}

	private useFirstHealingItem() {
		const stack = this.inventory.stacks.find((candidate) => {
			const item = getItem(candidate.itemId);
			return item?.type === 'consumable' && item.effect.type === 'heal' && candidate.quantity > 0;
		});
		const item = stack && getItem(stack.itemId);

		if (!stack || item?.type !== 'consumable') {
			this.publishHud('status.noHealCharges');
			return;
		}
		if (this.state.hero.hp >= this.state.hero.maxHp) {
			this.publishHud('status.hpAlreadyFull');
			return;
		}

		this.inventory = consumeStackItem(this.inventory, stack.itemId).inventory;
		healRankHero(this.state, item.effect.amount);
		playSfx(this, 'heal');
		this.publishHud('status.recoveredHp');
	}

	private finish(outcome: 'victory' | 'defeat') {
		if (this.startData.throwaway) {
			const seconds = (this.state.now / 1000).toFixed(1);
			console.info(`[battleTest] ${this.startData.fightId}: ${outcome} in ${seconds} s`);
		}
		if (outcome === 'defeat') this.showHeroFall();
		this.finishBattle(outcome);
	}

	/** Defeat is decided: lay Grik down now and keep him drawn that way. Idempotent. */
	private showHeroFall() {
		if (this.heroFell) return;
		this.heroFell = true;
		// The field freezes here: the last blow's flash must not stay on him.
		this.hero.sprite.clearTint();
		this.playClip(this.hero, 'dead', Number.POSITIVE_INFINITY);
	}

	/**
	 * Builds the result and applies it to a copy of the save. A fight with a summary shows it and
	 * waits for the player; a flee, a faced fight or the raid's scripted defeat has no summary, so
	 * the result goes straight back to the field. A throwaway dev fight starts over instead.
	 */
	private finishBattle(outcome: BattleOutcome) {
		if (this.pendingResult) return;

		const { payload } = this.startData;
		this.finished = true;
		this.finishedAt = this.time.now;
		this.pendingResult = buildRankBattleResult({
			payload,
			state: this.state,
			inventory: this.inventory,
			outcome
		});
		playSfx(this, outcome === 'fled' ? 'flee' : outcome);

		const application = applyBattleResultToSaveState(payload.saveState, this.pendingResult);
		if (application.summary === null) {
			// A faced fight is over however it ended: nothing to leave and return to.
			const faced = isFacedFight(payload.saveState, payload.sourceEncounterId);
			this.queueLeave(outcome === 'fled' && !faced);
			return;
		}

		this.appliedSaveState = application.saveState;
		this.publishHud(
			outcome === 'victory' ? 'status.battleVictory' : 'status.battleDefeat',
			application.summary
		);
	}

	/** A live return waits for the final impact to settle; a throwaway fight restarts at once. */
	private queueLeave(fled = false) {
		if (this.startData.throwaway || !this.pendingResult || this.skipLeaveHold) {
			this.leave(fled);
			return;
		}
		// The outcome branch returns before the periodic HUD publish, so send the final
		// battle state (e.g. Grik at 0 HP after the Captain) once before the static hold.
		this.publishHud('status.battleActive');
		this.pendingLeave = { at: this.time.now + finalImpactHoldMs, fled };
	}

	private updatePendingLeave() {
		const pending = this.pendingLeave;
		if (!pending || this.time.now < pending.at) return;
		this.pendingLeave = null;
		this.leave(pending.fled);
	}

	/** Back to the field with the result; a `?battleTest=` fight starts over instead. */
	private leave(fled = false) {
		if (this.leaving) return;
		this.leaving = true;
		try {
			if (this.startData.throwaway || !this.pendingResult) {
				this.scene.restart(this.startData);
				return;
			}

			const { payload } = this.startData;
			this.scene.start(WorldScene.key, {
				saveState: payload.saveState,
				reason: 'battle-result',
				battleResult: this.pendingResult,
				...(fled ? { recentlyFled: { encounterId: payload.sourceEncounterId } } : {})
			});
		} catch (error) {
			this.leaving = false;
			throw error;
		}
	}

	private publishHud(statusKey: MessageKey, summary: BattleSummary | null = null) {
		const { hero } = this.state;

		this.lastHudPublishAt = this.state.now;
		emitHudState(
			buildBattleHudState({
				payload: this.startData.payload,
				applied: this.appliedSaveState ?? undefined,
				hero: { hp: hero.hp, maxHp: hero.maxHp, attack: hero.attack, defense: hero.defense },
				inventory: this.inventory,
				status: t(getActiveLocale(), statusKey),
				summary,
				active: buildRankHudActive(this.state, {
					inventory: this.inventory,
					fleeChannel: this.fleeChannel,
					blockedUntil: this.blockedUntil
				})
			})
		);
	}
}
