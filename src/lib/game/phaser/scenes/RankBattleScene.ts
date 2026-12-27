import * as Phaser from 'phaser';
import { get } from 'svelte/store';

import { battleMusicFor } from '$lib/game/content/audio';
import {
	animationPackAsset,
	getActorAnimationAsset,
	getBattleBackgroundAsset,
	getEnemyActorId,
	heroFacingsAsset,
	heroOriginX,
	npcPackAsset,
	battleEffectAssets,
	type ActorAnimationId,
	type ActorAnimationKey,
	type NpcPackFrameName
} from '$lib/game/content/assets';
import { getItem } from '$lib/game/content/items';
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
import { getActiveLocale, motionReduced } from '$lib/game/i18n/store';
import { t, type MessageKey } from '$lib/game/i18n/translate';
import { playSfx, setAmbience, setMusic } from '$lib/game/phaser/audio';
import { gradeBattleBackdrop } from '$lib/game/phaser/battle-backdrop';
import { buildBattleHudState } from '$lib/game/phaser/battle-hud';
import {
	backdropSlices,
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
const allySize = 190;
const allyFrames: Record<RankAllyId, NpcPackFrameName> = {
	drogg: 'droggNpc',
	borak: 'borakNpc',
	lirra: 'lirraNpc'
};

/**
 * A genuine key press, not the first OS auto-repeat of a key held from the
 * field: a freshly created Phaser Key starts up, so that repeat sets justDown.
 */
function isFreshKeyPress(key: Phaser.Input.Keyboard.Key | undefined): boolean {
	if (!key) return false;
	const pressed = Phaser.Input.Keyboard.JustDown(key);
	return pressed && key.originalEvent?.repeat !== true;
}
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
	heal: 0x7ef0a2,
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
/** How far an ally kicks back when shooting, and how long the kick takes to settle. */
const allyKickDistance = 7;
const allyKickMs = 140;
/** The camera leans in this much while a beast is held. */
const lean = 0.06;
const leanMs = 160;
const depths = { sky: -12, ground: -11, floor: 1, shadow: 2, actor: 10, fx: 2_000, text: 2_002 };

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
	private allies = new Map<RankAllyId, Phaser.GameObjects.Image>();
	private allyKicks = new Map<RankAllyId, number>();
	private blockedUntil = new Map<string, number>();
	private sky!: Phaser.GameObjects.Image;
	private ground!: Phaser.GameObjects.Image;
	private floor!: Phaser.GameObjects.Graphics;
	private shadows!: Phaser.GameObjects.Graphics;
	private marks!: Phaser.GameObjects.Graphics;
	private timerText!: Phaser.GameObjects.Text;
	/** Images redrawn every frame (rope coils and spears); `used` counts this frame's. */
	private pool: Phaser.GameObjects.Image[] = [];
	private used = 0;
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
	private removeListeners = () => {};

	constructor() {
		super(RankBattleScene.key);
	}

	create(data: RankBattleStartData) {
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
		this.allies = new Map();
		this.allyKicks.clear();
		this.blockedUntil.clear();
		this.pool = [];
		this.used = 0;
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

		this.cameras.main.setBackgroundColor('#0b0d22');
		this.createBackdrop();
		for (const asset of [animationPackAsset, heroFacingsAsset, npcPackAsset]) {
			registerAssetFrames(this, asset);
		}
		ensureActorAnimations(this);
		this.ensureSparkAnimations();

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
			this.allies.set(ally.allyId, this.createAlly(ally.allyId, ally.spot));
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
		if (this.finished) {
			this.updatePendingLeave();
			return;
		}

		this.readActionKeys();
		const { fled, events } = stepRankFrame(this.state, this.fleeChannel, this.readInput(), delta);
		if (fled) {
			this.finishBattle('fled');
			return;
		}
		this.handleEvents(events);
		this.draw(delta);

		if (this.state.outcome) {
			this.finish(this.state.outcome);
			return;
		}

		if (events.length > 0 || this.state.now - this.lastHudPublishAt >= hudPublishIntervalMs) {
			this.publishHud('status.battleActive');
		}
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
		const sets = [this.cursorKeys, this.wasdKeys];
		let press: Direction | null = null;

		for (const direction of directions) {
			for (const keys of sets) {
				if (keys && isFreshKeyPress(keys[direction])) press = this.lastPressed = direction;
			}
		}

		const down = (direction: Direction) => sets.some((keys) => keys?.[direction].isDown);
		// The key pressed last wins while two are held.
		const held =
			this.lastPressed && down(this.lastPressed)
				? this.lastPressed
				: (directions.find(down) ?? null);
		const snare = Boolean(
			this.actionKeys && !isBattleHudControlFocused() && isFreshKeyPress(this.actionKeys.snare)
		);

		return { press, held, snare };
	}

	/** Q, E, Z, 1, 2 and Esc do what the HUD tiles and the ally card do. */
	private readActionKeys() {
		const keys = this.actionKeys;
		if (!keys) return;

		if (isFreshKeyPress(keys.heal)) this.handleHudCommand({ type: 'heal' });
		if (isFreshKeyPress(keys.nextTarget))
			this.handleHudCommand({ type: 'battle-cycle-target', direction: 1 });
		if (isFreshKeyPress(keys.order)) this.handleHudCommand({ type: 'battle-cycle-order' });
		if (isFreshKeyPress(keys.callFirst))
			this.handleHudCommand({ type: 'battle-call-ally', slot: 0 });
		if (isFreshKeyPress(keys.callSecond))
			this.handleHudCommand({ type: 'battle-call-ally', slot: 1 });
		if (isFreshKeyPress(keys.flee)) this.handleHudCommand({ type: 'battle-flee' });
	}

	// ---- Events -----------------------------------------------------------

	private handleEvents(
		events: RankEvent[],
		bigMove?: { living: string[]; targetId: string | null }
	) {
		const allyShots = this.state.shots.filter(
			(shot) => shot.by === 'ally' && shot.firedAt === this.state.now
		);

		for (const event of events) {
			switch (event.type) {
				case 'snare-set':
					playSfx(this, 'ui-select');
					break;
				case 'held':
					this.flankNamed.delete(event.unitId);
					break;
				case 'strike':
					this.showStrike(event.unitId, event.spot);
					break;
				case 'throw':
					if (event.by === 'hero') {
						this.playClip(this.hero, 'attack', 300);
						playSfx(this, 'hero-swing');
					} else {
						const shot = allyShots.shift();
						const ally = shot && this.state.allies.find((each) => sameSpot(each.spot, shot.from));
						// The ally's picture is kicked back as they loose; draw() applies the offset.
						if (ally) this.allyKicks.set(ally.allyId, this.state.now);
					}
					break;
				case 'blocked':
					this.showBlocked(event.unitId);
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
					playSfx(this, 'enemy-defeat');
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

	/** A beast leaps as it sets off; a toad's spit bursts on the spot it lit. */
	private showStrike(unitId: string, spot: Spot) {
		const foe = this.state.foes.find((each) => each.unitId === unitId)!;
		const profile = rankTuning.foes[foe.enemyId] as FoeProfile;
		this.playClip(this.foes.get(unitId)!, 'attack', rankTuning.runMs + 150);

		if (profile.attack === 'spit') {
			const at = standingPoint(spot);
			this.playOnce(battleEffectAssets.stunDust.key, at.x, at.y, at.scale, 1).setTint(0x9be7ff);
			return;
		}

		// The captain's finisher lights all six spots at once and lands on every one.
		if (profile.finisher && foe.lit.length === 6) {
			const color = getBattleEnemyDefinition(foe.enemyId).boss?.phaseTwoColor ?? colors.gold;
			for (const litSpot of foe.lit) {
				const at = standingPoint(litSpot);
				this.playOnce(battleEffectAssets.stunDust.key, at.x, at.y, at.scale, 1).setTint(color);
			}
			playSfx(this, 'boss-roar');
			if (!get(motionReduced)) this.cameras.main.shake(220, 0.012);
		}
	}

	/** A soldier's shield stops the throw: a blue flash and "Blocked" over him. */
	private showBlocked(unitId: string) {
		const fighter = this.foes.get(unitId);
		if (!fighter) return;
		this.blockedUntil.set(unitId, this.state.now + blockedMs);
		const { x, y, scale } = fighter.at;
		this.playOnce(battleEffectAssets.hitSpark.key, x, y - 60 * scale, scale).setTint(colors.shield);
		this.popNumber(fighter, 110, t(getActiveLocale(), 'ui.battleBlocked'), '#a9c7ff', false);
		playSfx(this, 'ui-select');
	}

	/** The Boar King reaches half health and stays enraged for the rest of the fight. */
	private showEnrage(unitId: string) {
		const foe = this.state.foes.find((each) => each.unitId === unitId);
		const fighter = this.foes.get(unitId);
		playSfx(this, 'boss-roar');
		this.publishHud('status.bossEnraged');
		if (!foe || !fighter) return;

		const color = getBattleEnemyDefinition(foe.enemyId).boss?.phaseTwoColor ?? colors.windup;
		const { x, y, scale } = fighter.at;
		this.playOnce(battleEffectAssets.stunDust.key, x, y, scale, 1).setTint(color);
		if (!get(motionReduced)) this.cameras.main.shake(160, 0.006);
	}

	/** Each ally's big move: Drogg's arrow rain, Borak's ground slam or Lirra's heal. */
	private showBigMove(
		allyId: RankAllyId,
		healed: number,
		bigMove?: { living: string[]; targetId: string | null }
	) {
		this.allyKicks.set(allyId, this.state.now);

		if (allyId === 'drogg') {
			const spearWidth = this.textures.getFrame(battleEffectAssets.spear.key).width;
			// The rules have applied the damage already, so the call's snapshot names the targets.
			const living =
				bigMove?.living ?? this.state.foes.filter((foe) => foe.hp > 0).map((foe) => foe.unitId);
			for (const unitId of living) {
				const fighter = this.foes.get(unitId);
				if (!fighter) continue;
				const { x, y, scale } = fighter.at;
				for (let arrow = 0; arrow < 3; arrow += 1) {
					const fall = this.add
						.image(
							x + (arrow - 1) * 24 * scale,
							y - (260 + arrow * 30) * scale,
							battleEffectAssets.spear.key
						)
						.setOrigin(0.5)
						.setScale((58 * scale) / spearWidth)
						.setRotation(Math.PI / 2)
						.setDepth(depths.fx);
					this.tweens.add({
						targets: fall,
						y: y - 40 * scale,
						duration: 180,
						onComplete: () => fall.destroy()
					});
				}
			}
			playSfx(this, 'hero-swing');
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
			playSfx(this, 'hero-swing');
			return;
		}

		// Lirra heals Grik; the number shows even when he is at full health and it restores 0.
		const { x, y, scale } = this.hero.at;
		this.popFloatingText(x, y - 140 * scale, `+${healed}`, '#7ef0a2', true);
		this.playOnce(battleEffectAssets.hitSpark.key, x, y - 60 * scale, scale).setTint(colors.heal);
		playSfx(this, 'heal');
	}

	private showFoeHit(unitId: string, damage: number, flank: boolean) {
		const fighter = this.foes.get(unitId)!;
		fighter.flashUntil = this.state.now + 120;
		playSfx(this, 'hit');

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
		playSfx(this, 'hero-hurt');
		this.fleeChannel = cancelFleeChannel();
	}

	// ---- Drawing ----------------------------------------------------------

	private draw(delta: number) {
		const { state } = this;
		const glide = delta > 0 ? 1 - Math.exp(-delta / glideMs) : 1;

		drawFloor(this.floor, state);
		this.shadows.clear();
		this.marks.clear();
		this.used = 0;

		this.drawHero(glide);
		for (const foe of state.foes) this.drawFoe(foe, this.foeGlide(foe, delta, glide));
		for (const ally of state.allies) {
			const point = standingPoint(ally.spot);
			this.drawShadow(point);
			const image = this.allies.get(ally.allyId);
			const kick = this.allyKickOffset(ally.allyId);
			if (image) image.setPosition(point.x + kick, point.y).setDepth(depths.actor + point.y);
		}
		for (const trap of state.traps) this.drawTrap(trap);
		for (const shot of state.shots) this.drawShot(shot);
		for (let index = this.used; index < this.pool.length; index += 1) {
			this.pool[index]!.setVisible(false);
		}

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

	/** How far an ally's picture is kicked back from its standing point right now. */
	private allyKickOffset(allyId: RankAllyId): number {
		const kickedAt = this.allyKicks.get(allyId);
		if (kickedAt === undefined) return 0;
		const elapsed = this.state.now - kickedAt;
		if (elapsed < 0 || elapsed >= allyKickMs) {
			this.allyKicks.delete(allyId);
			return 0;
		}
		return -allyKickDistance * Math.sin((elapsed / allyKickMs) * Math.PI);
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

		const staggered = state.now < state.hero.staggeredUntil;
		if (state.now < hero.flashUntil) hero.sprite.setTint(colors.hit);
		else if (staggered) hero.sprite.setTint(colors.staggered);
		else hero.sprite.clearTint();
	}

	/** A run covers the ground evenly and is over exactly when its hit, or the snare, lands. */
	private foeGlide(foe: RankFoe, delta: number, glide: number): number {
		const { now } = this.state;
		if (foe.stage === 'run') return delta / (foe.stageEndsAt - now + delta);
		return foe.stage !== 'home' && foe.stageStartedAt === now ? 1 : glide;
	}

	private drawFoe(foe: RankFoe, glide: number) {
		const fighter = this.foes.get(foe.unitId)!;
		if (foe.hp === 0) return;

		// Foes face the hunters, and turn their backs only to run home.
		const gap = this.place(fighter, foePoint(foe, this.state.now), glide, foe.stage !== 'return');
		this.drawShadow(fighter.at);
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

		const standing = foe.stage === 'recovery' || foe.stage === 'held';
		const inTheWay = standing && standsBefore(foe.spot, this.state.hero.spot);
		fighter.sprite.setAlpha(inTheWay ? inTheWayAlpha : 1);

		const targeted = pickRankTarget(this.state) === foe;
		// Over a beast that stands before Grik the marks would sit on his face: put them beside it.
		const markX = fighter.at.x + (inTheWay ? fighter.size * fighter.at.scale * 0.45 : 0);
		if (isShieldUp(foe)) this.drawShield(fighter);
		if (foe.stage === 'windup') this.drawWindup(foe, fighter, targeted);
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

	/** The foe about to go crouches and shivers under an amber "!". */
	private drawWindup(foe: RankFoe, fighter: Fighter, targeted: boolean) {
		const { sprite, size, at } = fighter;
		const drawn = size * at.scale;
		sprite.setDisplaySize(drawn * 1.08, drawn * 0.88);
		if (!get(motionReduced)) sprite.x += Math.sin(this.state.now / 22) * 3 * at.scale;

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
		const frame = this.textures.getFrame(key);
		const width = coilWidths[foe.enemyId] * scale;
		const half = frame.height / 2;

		for (const front of [false, true]) {
			this.useImage(key)
				.setPosition(x, y - 18 * scale)
				.setScale(width / frame.width)
				.setCrop(0, front ? half : 0, frame.width, half)
				.setAlpha(fighter.sprite.alpha)
				.setDepth(depths.actor + y + (front ? 0.5 : -0.5));
		}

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

	/** A set snare lies on its tile and fades as it runs out. */
	private drawTrap(trap: { spot: Spot; expiresAt: number }) {
		const { x, y, scale } = standingPoint(trap.spot);
		const key = battleEffectAssets.ropeCoilWolf.key;
		const frame = this.textures.getFrame(key);

		this.useImage(key)
			.setPosition(x, y)
			.setScale((150 * scale) / frame.width)
			.setAlpha(Math.min(1, 0.3 + (trap.expiresAt - this.state.now) / 700))
			.setDepth(depths.shadow + 0.5);
	}

	private drawShot(shot: RankShot) {
		const target = this.foes.get(shot.targetId)!;

		const from = standingPoint(shot.from);
		const start = { x: from.x, y: from.y - 70 * from.scale };
		const end = { x: target.at.x, y: target.at.y - 55 * target.at.scale };
		const flown = Math.min(1, (this.state.now - shot.firedAt) / (shot.landsAt - shot.firedAt));
		const key = battleEffectAssets.spear.key;
		const frame = this.textures.getFrame(key);
		const length = (shot.by === 'hero' ? 84 : 58) * from.scale;

		this.useImage(key)
			.setPosition(start.x + (end.x - start.x) * flown, start.y + (end.y - start.y) * flown)
			.setScale(length / frame.width)
			.setRotation(Math.atan2(end.y - start.y, end.x - start.x))
			.setDepth(depths.fx - 1);
	}

	/** An image from the per-frame pool, reset for this use. */
	private useImage(key: string): Phaser.GameObjects.Image {
		let image = this.pool[this.used];
		if (!image) {
			image = this.add.image(0, 0, key);
			this.pool.push(image);
		}
		this.used += 1;

		return image.setTexture(key).setVisible(true).setAlpha(1).setRotation(0).setCrop();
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

	private ensureSparkAnimations() {
		for (const asset of [
			battleEffectAssets.hitSpark,
			battleEffectAssets.backHitSpark,
			battleEffectAssets.stunDust
		]) {
			if (this.anims.exists(asset.key)) continue;
			this.anims.create({
				key: asset.key,
				frames: this.anims.generateFrameNumbers(asset.key, { start: 0, end: 3 }),
				frameRate: asset.key === battleEffectAssets.stunDust.key ? 12 : 24,
				repeat: 0
			});
		}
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

	private createAlly(allyId: RankAllyId, spot: Spot): Phaser.GameObjects.Image {
		const { x, y, scale } = standingPoint(spot);

		return this.add
			.image(x, y, npcPackAsset.key, allyFrames[allyId])
			.setOrigin(0.5, 92 / npcPackAsset.cellHeight)
			.setDisplaySize(allySize * scale, allySize * scale)
			.setDepth(depths.actor + y);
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

	/** The battle painting's sky and ground, set so the horizon sits where the floor needs it. */
	private createBackdrop() {
		const { payload } = this.startData;
		const { key } = getBattleBackgroundAsset(payload.sourceMapId);
		const texture = this.textures.get(key);
		if (!texture.has('rank-sky')) {
			const { width, height } = textureSourceSize(texture);
			const slices = backdropSlices(width, height);
			texture.add('rank-sky', 0, slices.sky.x, slices.sky.y, slices.sky.width, slices.sky.height);
			texture.add(
				'rank-ground',
				0,
				slices.ground.x,
				slices.ground.y,
				slices.ground.width,
				slices.ground.height
			);
		}
		this.sky = this.add.image(0, 0, key, 'rank-sky').setOrigin(0.5, 0).setDepth(depths.sky);
		this.ground = this.add
			.image(0, 0, key, 'rank-ground')
			.setOrigin(0.5, 0)
			.setDepth(depths.ground);
		gradeBattleBackdrop(this.sky, payload.sourceMapId, payload.saveState.quests);
		gradeBattleBackdrop(this.ground, payload.sourceMapId, payload.saveState.quests);
	}

	/** Fits the floor between the HUD's bands and stretches the painting to the window's edges. */
	private fit = () => {
		const { width, height } = this.scale;
		const { zoom, centerY } = fitStage({ width, height });
		this.zoom = zoom;
		this.cameras.main.setZoom(zoom * this.lean).centerOn(stageSize.width / 2, centerY);

		const wide = Math.max(stageSize.width, width / zoom);
		const top = Math.min(0, centerY - height / zoom / 2);
		const bottom = Math.max(stageSize.height, centerY + height / zoom / 2);
		this.sky.setPosition(stageSize.width / 2, top).setDisplaySize(wide, 295 - top);
		this.ground.setPosition(stageSize.width / 2, 292).setDisplaySize(wide, bottom - 292);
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
		const bigMove = {
			living: this.state.foes.filter((foe) => foe.hp > 0).map((foe) => foe.unitId),
			targetId: pickRankTarget(this.state)?.unitId ?? null
		};
		const events = callRankAlly(this.state, slot);
		if (events.length > 0) this.handleEvents(events, bigMove);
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
		if (outcome === 'defeat') {
			// The field freezes here: the last blow's flash must not stay on him.
			this.hero.sprite.clearTint();
			this.playClip(this.hero, 'dead', Number.POSITIVE_INFINITY);
		}
		this.finishBattle(outcome);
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
		if (this.startData.throwaway || !this.pendingResult) {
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

function textureSourceSize(texture: Phaser.Textures.Texture): { width: number; height: number } {
	const source = (texture as unknown as { source?: Array<{ width?: number; height?: number }> })
		.source?.[0];
	if (typeof source?.width === 'number' && typeof source.height === 'number') {
		return { width: source.width, height: source.height };
	}

	const frame = texture.get();
	return { width: frame.cutWidth, height: frame.cutHeight };
}
