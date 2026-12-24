import * as Phaser from 'phaser';

import { battleMusicFor } from '$lib/game/content/audio';
import { playSfx, setAmbience, setMusic } from '$lib/game/phaser/audio';
import { gradeBattleBackdrop } from '$lib/game/phaser/battle-backdrop';
import { buildBattleHudState, buildSnareHudActive } from '$lib/game/phaser/battle-hud';
import {
	actorAnimationAssets,
	actorAnimationKeys,
	animationPackAsset,
	getActorAnimationAsset,
	getBattleBackgroundAsset,
	getEnemyActorId,
	snareEffectAssets,
	type ActorAnimationId,
	type ActorAnimationKey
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
	battleArenaCamera,
	battleBackdropScale,
	cancelFleeChannel,
	cycleBattleTarget,
	selectBattleTarget,
	startFleeChannel,
	type FleeChannelState
} from '$lib/game/core/battle-presentation';
import { resolveMovementVector } from '$lib/game/core/input';
import { consumeStackItem } from '$lib/game/core/inventory';
import {
	circleCentre,
	createSnareBattle,
	getEnemyProfile,
	healSnareHero,
	isSnared,
	isStunned,
	stunLengthMs,
	type SnareBattleState,
	type SnareEnemy,
	type SnareEvent
} from '$lib/game/core/snare-battle/battle';
import {
	buildSnareBattleResult,
	snareSetupFromPayload,
	stepSnareFrame
} from '$lib/game/core/snare-battle/encounter';
import type { SnareFightId } from '$lib/game/core/snare-battle/fights';
import type { Vec } from '$lib/game/core/snare-battle/geometry';
import { snareTuning } from '$lib/game/core/snare-battle/tuning';
import { getActiveLocale } from '$lib/game/i18n/store';
import { t, type MessageKey } from '$lib/game/i18n/translate';
import type { SaveState } from '$lib/game/save/save-state';
import { emitHudState, onHudCommand, type HudCommand } from '$lib/game/ui-bridge/events';
import { WorldScene } from './WorldScene';

/**
 * What the world hands over to start a fight. `testFightId` marks a `?battleTest=`
 * dev fight: it restarts instead of returning to the field.
 */
export type SnareBattleStartData = { payload: BattleStartPayload; testFightId?: SnareFightId };

type DirectionKey = { isDown: boolean };
type DirectionKeys = Partial<Record<'left' | 'right' | 'up' | 'down', DirectionKey>>;
/** The battle's own keys: Q drinks a potion, E picks the next target, Esc starts the flee. */
type ActionKeys = Record<'heal' | 'nextTarget' | 'flee', Phaser.Input.Keyboard.Key>;

type EnemyView = {
	sprite: Phaser.GameObjects.Sprite;
	actorId: ActorAnimationId;
	clip: ActorAnimationKey;
	last: Vec;
	flashUntil: number;
};

type FxImage = Phaser.GameObjects.Image | Phaser.GameObjects.TileSprite;

type Flash = { points: Vec[]; color: number; until: number; durationMs: number; fill: boolean };

const colors = {
	loop: 0xffe08a,
	cut: 0xff5d5d,
	telegraph: 0xff4d4d,
	snared: 0x8fd3ff,
	stunned: 0xd8d8ff,
	bound: 0xffd166,
	front: 0xff6b6b,
	heroFront: 0xfff1b8,
	focus: 0xffc83d,
	hit: 0xfff0a8
} as const;

const hudPublishIntervalMs = 200;
const hitFlashMs = 120;
/** Spears fly at about hand height above the ground point they track. */
const spearHeight = 38;
/** Effect art is stored at twice its drawn size. */
const fxScale = 0.5;
/** Depth of art lying on the ground: above the drawn ground layer, under every actor. */
const groundFxDepth = 5;
/** The telegraph cone art spans this half angle (degrees) from its point. */
const coneArtHalfAngleDeg = 60;

/**
 * The game's battle: Snare, Flank, Loose (HPA-747). The world starts it with a
 * `BattleStartPayload` and takes a `BattleResult` back. The rules live in
 * `core/snare-battle`; this scene reads movement keys, steps the fight and
 * draws it. The `?battleTest=<fight>` dev link starts it too, but a finished
 * test fight restarts and nothing is saved.
 */
export class SnareBattleScene extends Phaser.Scene {
	static readonly key = 'snare-battle';

	private payload!: BattleStartPayload;
	private testFightId: SnareFightId | null = null;
	private state!: SnareBattleState;
	private inventory: SaveState['inventory'] = { stacks: [], equipment: [] };
	private hero!: Phaser.GameObjects.Sprite;
	private heroClip: ActorAnimationKey = 'idle';
	private heroClipLockedUntil = 0;
	private enemyViews = new Map<string, EnemyView>();
	private backdrop!: Phaser.GameObjects.Image;
	private ground!: Phaser.GameObjects.Graphics;
	private overlay!: Phaser.GameObjects.Graphics;
	private timerText!: Phaser.GameObjects.Text;
	private flashes: Flash[] = [];
	/** Effect images reused frame to frame, by texture key; `fxUsed` counts this frame's. */
	private fxPool = new Map<string, FxImage[]>();
	private fxUsed = new Map<string, number>();
	private cursorKeys?: DirectionKeys;
	private wasdKeys?: DirectionKeys;
	private actionKeys?: ActionKeys;
	private fleeChannel: FleeChannelState = { status: 'idle' };
	private lastHudPublishAt = 0;
	private finished = false;
	private pendingResult: BattleResult | null = null;
	/** The save with the result applied; the HUD shows it behind the summary. */
	private appliedSaveState: SaveState | null = null;
	private removeHudCommandListener = () => {};
	private removeResizeListener = () => {};

	constructor() {
		super(SnareBattleScene.key);
	}

	create(data: SnareBattleStartData) {
		this.payload = data.payload;
		this.testFightId = data.testFightId ?? null;
		this.state = createSnareBattle(snareSetupFromPayload(data.payload));
		const { inventory } = data.payload.saveState;
		this.inventory = {
			stacks: inventory.stacks.map((stack) => ({ ...stack })),
			equipment: [...inventory.equipment]
		};
		this.enemyViews = new Map();
		this.flashes = [];
		this.fxPool = new Map();
		this.fxUsed = new Map();
		this.fleeChannel = cancelFleeChannel();
		this.finished = false;
		this.pendingResult = null;
		this.appliedSaveState = null;
		this.heroClip = 'idle';
		this.heroClipLockedUntil = 0;
		this.lastHudPublishAt = 0;

		this.cameras.main.setBackgroundColor('#0b0d22');
		this.createBackdrop(data.payload);
		this.removeResizeListener();
		this.centerArena();
		this.scale.on('resize', this.centerArena);
		this.removeResizeListener = () => this.scale.off('resize', this.centerArena);

		this.registerAnimationPackFrames();
		this.ensureActorAnimations();
		this.ensureEffectAnimations();
		this.ground = this.add.graphics().setDepth(1);
		this.overlay = this.add.graphics().setDepth(2_000);
		this.hero = this.createActor('hero', this.state.hero);
		for (const enemy of this.state.enemies) {
			const actorId = getEnemyActorId(enemy.enemyId);
			this.enemyViews.set(enemy.unitId, {
				sprite: this.createActor(actorId, enemy),
				actorId,
				clip: 'idle',
				last: { x: enemy.x, y: enemy.y },
				flashUntil: 0
			});
		}
		this.timerText = this.add
			.text(snareTuning.arena.width / 2, 20, '', {
				color: '#f8fafc',
				fontFamily: 'monospace',
				fontSize: '14px'
			})
			.setOrigin(0.5, 0)
			.setDepth(2_001);

		this.cursorKeys = this.input.keyboard?.createCursorKeys();
		this.wasdKeys = this.input.keyboard?.addKeys({
			left: Phaser.Input.Keyboard.KeyCodes.A,
			right: Phaser.Input.Keyboard.KeyCodes.D,
			up: Phaser.Input.Keyboard.KeyCodes.W,
			down: Phaser.Input.Keyboard.KeyCodes.S
		}) as DirectionKeys | undefined;
		// No capture: Phaser would keep blocking these keys' defaults after the fight.
		this.actionKeys = this.input.keyboard?.addKeys(
			{
				heal: Phaser.Input.Keyboard.KeyCodes.Q,
				nextTarget: Phaser.Input.Keyboard.KeyCodes.E,
				flee: Phaser.Input.Keyboard.KeyCodes.ESC
			},
			false
		) as ActionKeys | undefined;

		this.removeHudCommandListener();
		this.removeHudCommandListener = onHudCommand((command) => this.handleHudCommand(command));
		this.events.once('shutdown', () => {
			this.removeHudCommandListener();
			this.removeResizeListener();
		});

		this.draw();
		// The fight has its own track and no ambience; the field restores both on return.
		setAmbience(this, null);
		setMusic(this, battleMusicFor(data.payload.sourceEnemyId));
		playSfx(this, 'battle-start');
		this.publishHud('status.battleStarted');
	}

	update(_time: number, delta: number) {
		if (!this.state || this.finished) {
			return;
		}

		// The drawn line, tip included, so a cut can flash it.
		const { points } = this.state.line;
		const lineBefore = points.length > 0 ? [...points, { ...this.state.hero }] : [];
		this.readActionKeys();
		const move = this.readMovement();
		const { fled, events } = stepSnareFrame(this.state, this.fleeChannel, { move }, delta);
		if (fled) {
			this.fleeChannel = cancelFleeChannel();
			this.finishBattle('fled');
			return;
		}
		this.handleEvents(events, lineBefore);
		this.updateHeroClip(move);
		this.draw();

		if (this.state.outcome) {
			this.finish();
			return;
		}

		if (events.length > 0 || this.state.now - this.lastHudPublishAt >= hudPublishIntervalMs) {
			this.publishHud('status.battleActive');
		}
	}

	private readMovement(): Vec {
		const down = (key: 'left' | 'right' | 'up' | 'down') =>
			Boolean(this.cursorKeys?.[key]?.isDown || this.wasdKeys?.[key]?.isDown);
		const vector = resolveMovementVector({
			left: down('left'),
			right: down('right'),
			up: down('up'),
			down: down('down')
		});
		return { x: vector.x, y: vector.y };
	}

	/** Q, E and Esc do what the Potion tile, the target plates and the Flee tile do. */
	private readActionKeys() {
		const keys = this.actionKeys;
		if (!keys) return;
		const { JustDown } = Phaser.Input.Keyboard;

		if (JustDown(keys.heal)) this.handleHudCommand({ type: 'heal' });
		if (JustDown(keys.nextTarget))
			this.handleHudCommand({ type: 'battle-cycle-target', direction: 1 });
		if (JustDown(keys.flee)) this.handleHudCommand({ type: 'battle-flee' });
	}

	private handleEvents(events: SnareEvent[], lineBefore: Vec[]) {
		const now = this.state.now;

		for (const event of events) {
			switch (event.type) {
				case 'loop-closed':
					this.flashes.push({
						points: event.loop,
						color: colors.loop,
						until: now + 450,
						durationMs: 450,
						fill: true
					});
					break;
				case 'line-cut':
					this.flashes.push({
						points: lineBefore,
						color: colors.cut,
						until: now + 350,
						durationMs: 350,
						fill: false
					});
					break;
				case 'strike':
					this.playEnemyClip(event.unitId, 'attack', 400);
					break;
				case 'throw':
					this.playHeroClip('attack', 300);
					playSfx(this, 'hero-swing');
					break;
				case 'enemy-hit': {
					const enemy = this.findEnemy(event.unitId);
					const view = this.enemyViews.get(event.unitId);
					if (view) view.flashUntil = now + hitFlashMs;
					playSfx(this, 'hit');
					if (enemy) {
						// The spark bursts where the spear arrives, at spear height.
						this.playOnce(
							event.back ? snareEffectAssets.backHitSpark.key : snareEffectAssets.hitSpark.key,
							enemy.x,
							enemy.y - spearHeight
						);
					}
					const multiplier =
						(event.back ? snareTuning.hero.backHitMultiplier : 1) *
						(event.focus ? snareTuning.hero.focusMultiplier : 1);
					if (enemy) {
						// A hit the enemy shrugs off is a plain 0, however good the throw was.
						const landed = event.damage > 0;
						this.popNumber(
							enemy,
							landed ? `-${event.damage}${multiplier > 1 ? ` ×${multiplier}` : ''}` : '0',
							landed && event.back ? '#ffd166' : '#f8fafc',
							landed && (event.back || event.focus)
						);
					}
					break;
				}
				case 'enemy-defeated': {
					this.playEnemyClip(event.unitId, 'dead', Number.POSITIVE_INFINITY);
					playSfx(this, 'enemy-defeat');
					const sprite = this.enemyViews.get(event.unitId)?.sprite;
					if (sprite) {
						this.tweens.add({ targets: sprite, alpha: 0, delay: 500, duration: 500 });
					}
					this.publishHud('status.enemyDefeated');
					break;
				}
				case 'hero-hit':
					this.popNumber(
						this.state.hero,
						`-${event.damage}${event.back ? ` ×${snareTuning.hero.backHurtMultiplier}` : ''}`,
						'#ff8a8a',
						event.back
					);
					this.cameras.main.shake(event.back ? 120 : 70, event.back ? 0.006 : 0.003);
					playSfx(this, 'hero-hurt');
					this.fleeChannel = cancelFleeChannel();
					break;
				case 'stunned': {
					const enemy = this.findEnemy(event.unitId);
					if (enemy) this.playOnce(snareEffectAssets.stunDust.key, enemy.x, enemy.y, 1);
					break;
				}
				case 'phase-two':
					playSfx(this, 'boss-roar');
					this.publishHud('status.bossEnraged');
					break;
				default:
					break;
			}
		}
	}

	/** The fight ended on its own: someone won. */
	private finish() {
		const outcome = this.state.outcome!;

		if (this.testFightId) {
			const seconds = (this.state.now / 1000).toFixed(1);
			const phaseTwo =
				this.state.phaseTwoAt === null
					? ''
					: `, phase 2 ${((this.state.now - this.state.phaseTwoAt) / 1000).toFixed(1)} s`;
			console.info(`[battleTest] ${this.testFightId}: ${outcome} in ${seconds} s${phaseTwo}`);
		}

		if (outcome === 'defeat') this.playHeroClip('dead', Number.POSITIVE_INFINITY);
		this.finishBattle(outcome);
	}

	/**
	 * Builds the result and applies it to a copy of the save. A fight with a summary
	 * shows it and waits for the player; a flee, a faced fight or the raid's scripted
	 * defeat has no summary, so the result goes straight back to the field.
	 */
	private finishBattle(outcome: BattleOutcome) {
		if (this.pendingResult) {
			return;
		}

		this.finished = true;
		this.pendingResult = buildSnareBattleResult({
			payload: this.payload,
			state: this.state,
			inventory: this.inventory,
			outcome
		});
		playSfx(this, outcome === 'fled' ? 'flee' : outcome);

		const application = applyBattleResultToSaveState(this.payload.saveState, this.pendingResult);

		if (application.summary === null) {
			// A faced fight is over however it ended: nothing to leave and return to.
			const faced = isFacedFight(this.payload.saveState, this.payload.sourceEncounterId);
			this.leave(outcome === 'fled' && !faced);
			return;
		}

		this.appliedSaveState = application.saveState;
		this.publishHud(
			application.summary.outcome === 'victory' ? 'status.battleVictory' : 'status.battleDefeat',
			application.summary
		);
	}

	/** Back to the field with the result; a `?battleTest=` fight starts over instead. */
	private leave(fled = false) {
		if (this.testFightId || !this.pendingResult) {
			this.scene.restart({
				payload: this.payload,
				testFightId: this.testFightId ?? undefined
			} satisfies SnareBattleStartData);
			return;
		}

		this.scene.start(WorldScene.key, {
			saveState: this.payload.saveState,
			reason: 'battle-result',
			battleResult: this.pendingResult,
			...(fled ? { recentlyFled: { encounterId: this.payload.sourceEncounterId } } : {})
		});
	}

	// ---- Drawing -------------------------------------------------------------

	private draw() {
		const { now } = this.state;
		this.ground.clear();
		this.overlay.clear();
		this.fxUsed.clear();

		for (const enemy of this.state.enemies) {
			if (!enemy.defeated) this.drawTelegraph(enemy);
		}
		this.drawFlashes();
		this.drawLine();
		for (const enemy of this.state.enemies) {
			this.drawEnemy(enemy);
		}
		this.drawHero();
		this.drawSpears();
		this.hideUnusedFx();

		this.flashes = this.flashes.filter((flash) => flash.until > now);

		// The fight clock is a playtest aid for `?battleTest=`; normal play has no timer.
		if (this.testFightId) {
			const phaseTwo =
				this.state.phaseTwoAt === null
					? ''
					: `   phase 2 ${((now - this.state.phaseTwoAt) / 1000).toFixed(1)} s`;
			this.timerText.setText(`${(now / 1000).toFixed(1)} s${phaseTwo}`);
		}
	}

	private drawLine() {
		const { line, hero, now, lineBlockedUntil } = this.state;
		const points = [...line.points, { x: hero.x, y: hero.y }];

		if (now < lineBlockedUntil || points.length < 2) {
			return;
		}

		// The rope texture repeats along the path; its pattern runs on across joints.
		const height = this.textures.getFrame(snareEffectAssets.rope.key).height * fxScale;
		let travelled = 0;
		for (let index = 1; index < points.length; index += 1) {
			const from = points[index - 1]!;
			const to = points[index]!;
			const length = Math.hypot(to.x - from.x, to.y - from.y);
			if (length < 0.5) continue;
			const age = index / points.length;
			const rope = this.useTileFx(snareEffectAssets.rope.key)
				.setPosition(from.x, from.y)
				.setOrigin(0, 0.5)
				.setSize(length + 1, height)
				.setRotation(Math.atan2(to.y - from.y, to.x - from.x))
				.setAlpha(0.35 + 0.65 * age)
				.setDepth(groundFxDepth);
			rope.setTileScale(fxScale, fxScale);
			rope.tilePositionX = travelled / fxScale;
			travelled += length;
		}
	}

	private drawFlashes() {
		const { now } = this.state;

		for (const flash of this.flashes) {
			const alpha = Math.max(0, (flash.until - now) / flash.durationMs);
			if (flash.points.length < 2) continue;
			const points = flash.points.map((point) => new Phaser.Math.Vector2(point.x, point.y));

			if (flash.fill) {
				this.ground.fillStyle(flash.color, 0.35 * alpha);
				this.ground.fillPoints(points, true);
			}
			this.ground.lineStyle(4, flash.color, alpha);
			this.ground.strokePoints(points, flash.fill);
		}
	}

	private drawTelegraph(enemy: SnareEnemy) {
		const attack = enemy.attack;
		if (!attack || attack.stage === 'recovery') return;

		const { pattern, origin, aim, length } = attack;
		const progress =
			attack.stage === 'windup'
				? 1 - Math.max(0, attack.stageEndsAt - this.state.now) / pattern.windupMs
				: 1;

		if (pattern.shape === 'circle') {
			// The spot it lands on: a faint disc, and a ring closing in on it with the wind-up.
			const centre = circleCentre(attack);
			this.ground.fillStyle(colors.telegraph, 0.28);
			this.ground.fillCircle(centre.x, centre.y, pattern.radius);
			this.ground.lineStyle(3, colors.telegraph, 0.85);
			this.ground.strokeCircle(centre.x, centre.y, pattern.radius * (1 - progress) + 4);
			return;
		}

		const angle = Math.atan2(aim.y, aim.x);
		// A faint copy marks the whole area; a stronger one grows with the wind-up.
		const layers = [
			{ reach: length, alpha: 0.45 },
			{ reach: length * progress, alpha: 0.7 }
		];

		if (pattern.shape === 'lane') {
			const tileHeight = this.textures.getFrame(snareEffectAssets.telegraphLane.key).height;
			for (const { reach, alpha } of layers) {
				if (reach < 1) continue;
				const lane = this.useTileFx(snareEffectAssets.telegraphLane.key)
					.setPosition(origin.x, origin.y)
					.setOrigin(0, 0.5)
					.setSize(reach, pattern.width)
					.setRotation(angle)
					.setTint(colors.telegraph)
					.setAlpha(alpha)
					.setDepth(groundFxDepth - 1);
				lane.setTileScale(fxScale, pattern.width / tileHeight);
			}
			return;
		}

		// The cone art is a 120 degree fan; stretch it to this attack's spread.
		const spread = Phaser.Math.DegToRad(pattern.halfAngleDeg);
		const heightPerReach = Math.sin(spread) / Math.sin(Phaser.Math.DegToRad(coneArtHalfAngleDeg));
		const artHeightPerReach = 2 * Math.sin(Phaser.Math.DegToRad(coneArtHalfAngleDeg));
		for (const { reach, alpha } of layers) {
			if (reach < 1) continue;
			this.useImageFx(snareEffectAssets.telegraphCone.key)
				.setPosition(origin.x, origin.y)
				.setOrigin(0, 0.5)
				.setDisplaySize(reach, reach * artHeightPerReach * heightPerReach)
				.setRotation(angle)
				.setTint(colors.telegraph)
				.setAlpha(alpha)
				.setDepth(groundFxDepth - 1);
		}
	}

	private drawEnemy(enemy: SnareEnemy) {
		const view = this.enemyViews.get(enemy.unitId);
		if (!view) return;

		const { now } = this.state;
		const sprite = view.sprite;
		sprite
			.setPosition(enemy.x, enemy.y)
			.setDepth(10 + enemy.y)
			.setFlipX(enemy.facing === -1);

		if (enemy.defeated) {
			sprite.clearTint();
			return;
		}

		const moved = Math.hypot(enemy.x - view.last.x, enemy.y - view.last.y) > 0.3;
		view.last = { x: enemy.x, y: enemy.y };
		if (now >= view.flashUntil || view.clip !== 'attack') {
			this.setEnemyClip(view, moved ? 'walk' : 'idle');
		}

		const profile = getEnemyProfile(enemy);
		const snared = isSnared(enemy, now);
		const stunned = isStunned(enemy, now);
		const tint =
			now < view.flashUntil
				? colors.hit
				: snared
					? colors.snared
					: stunned
						? colors.stunned
						: enemy.phase === 2
							? (getBattleEnemyDefinition(enemy.enemyId).boss?.phaseTwoColor ?? null)
							: null;
		if (tint === null) sprite.clearTint();
		else sprite.setTint(tint);

		const footWidth = profile.radius * 2.2;

		// Its front: a wedge on the side it faces.
		const tipX = enemy.x + enemy.facing * (profile.radius + 26);
		const baseX = enemy.x + enemy.facing * (profile.radius + 4);
		this.ground.fillStyle(colors.front, snared || stunned ? 0.12 : 0.4);
		this.ground.fillTriangle(baseX, enemy.y - 14, baseX, enemy.y + 14, tipX, enemy.y);

		if (snared || stunned) {
			const until = snared ? enemy.snaredUntil : enemy.stunnedUntil;
			const total = snared ? profile.snareMs : stunLengthMs(enemy);
			const left = Math.max(0, until - now) / total;
			const color = snared ? colors.snared : colors.stunned;
			this.overlay.lineStyle(4, color, 0.95);
			this.overlay.beginPath();
			this.overlay.arc(
				enemy.x,
				enemy.y - sprite.displayHeight - 6,
				9,
				-Math.PI / 2,
				-Math.PI / 2 + Math.PI * 2 * left
			);
			this.overlay.strokePath();
		}

		if (snared) this.drawRopeCoil(enemy, sprite.depth, footWidth);
		if (stunned) this.drawStunStars(enemy, sprite.displayHeight, sprite.depth);

		const ringTexture = this.textures.getFrame(snareEffectAssets.boundRing.key);
		for (let ring = 0; ring < enemy.boundRings; ring += 1) {
			const grow = (1 + ring * 0.22) * ((footWidth * 1.2) / (ringTexture.width * fxScale));
			this.useImageFx(snareEffectAssets.boundRing.key)
				.setPosition(enemy.x, enemy.y)
				.setOrigin(0.5)
				.setScale(fxScale * grow)
				.setDepth(groundFxDepth);
		}

		this.drawEnemyBars(enemy, sprite.displayHeight, profile.loopsToSnare);
	}

	/** The coil's back half lies under the enemy and its front half over its feet. */
	private drawRopeCoil(enemy: SnareEnemy, depth: number, footWidth: number) {
		const key =
			getEnemyProfile(enemy).radius >= 40
				? snareEffectAssets.ropeCoilBoar.key
				: snareEffectAssets.ropeCoilWolf.key;
		const frame = this.textures.getFrame(key);
		const scale = (footWidth * 1.25) / frame.width;
		const half = frame.height / 2;
		for (const front of [false, true]) {
			const coil = this.useImageFx(key)
				.setPosition(enemy.x, enemy.y)
				.setOrigin(0.5)
				.setScale(scale)
				.setDepth(front ? depth + 0.5 : groundFxDepth);
			(coil as Phaser.GameObjects.Image).setCrop(0, front ? half : 0, frame.width, half);
		}
	}

	/** Three stars circle over the head of a stunned enemy. */
	private drawStunStars(enemy: SnareEnemy, spriteHeight: number, depth: number) {
		const turn = (this.state.now / 900) * Math.PI * 2;
		for (let star = 0; star < 3; star += 1) {
			const angle = turn + (star * Math.PI * 2) / 3;
			this.useImageFx(snareEffectAssets.stunStar.key)
				.setPosition(
					enemy.x + Math.cos(angle) * 30,
					enemy.y - spriteHeight * 0.85 + Math.sin(angle) * 8
				)
				.setOrigin(0.5)
				.setScale(fxScale)
				.setRotation(angle)
				.setDepth(Math.sin(angle) > 0 ? depth + 1 : depth - 1);
		}
	}

	private drawEnemyBars(enemy: SnareEnemy, spriteHeight: number, loopsToSnare: number) {
		const width = enemy.enemyId === 'boar-king' ? 90 : 40;
		const top = enemy.y - spriteHeight - 2;
		this.overlay.fillStyle(0x0f172a, 0.92);
		this.overlay.fillRect(enemy.x - width / 2 - 2, top - 2, width + 4, 7);
		this.overlay.fillStyle(0xff5d8f, 1);
		this.overlay.fillRect(enemy.x - width / 2, top, width * (enemy.hp / enemy.maxHp), 3);

		// Bound pips: how many loops it takes, and how many are on.
		if (loopsToSnare > 1) {
			for (let pip = 0; pip < loopsToSnare; pip += 1) {
				const x = enemy.x + (pip - (loopsToSnare - 1) / 2) * 16;
				this.overlay.lineStyle(2, colors.bound, 0.9);
				this.overlay.strokeCircle(x, top - 10, 5);
				if (pip < enemy.boundRings) {
					this.overlay.fillStyle(colors.bound, 1);
					this.overlay.fillCircle(x, top - 10, 3.5);
				}
			}
		}
	}

	private drawHero() {
		const { hero } = this.state;
		this.hero
			.setPosition(hero.x, hero.y)
			.setDepth(10 + hero.y)
			.setFlipX(hero.facing === -1);

		// His front, so a back hit on him is readable.
		const tipX = hero.x + hero.facing * 34;
		const baseX = hero.x + hero.facing * 16;
		this.ground.fillStyle(colors.heroFront, 0.45);
		this.ground.fillTriangle(baseX, hero.y - 9, baseX, hero.y + 9, tipX, hero.y);

		if (!hero.planted) return;

		// Focus pips: every 4th planted throw doubles. Red while a hit staggers him.
		const every = snareTuning.hero.focusEvery;
		const filled = hero.focusCount % every;
		const top = hero.y - this.hero.displayHeight - 4;
		const pipColor = this.state.now < hero.staggeredUntil ? colors.cut : colors.focus;
		for (let pip = 0; pip < every - 1; pip += 1) {
			const x = hero.x + (pip - (every - 2) / 2) * 12;
			this.overlay.lineStyle(2, pipColor, 0.9);
			this.overlay.strokeCircle(x, top, 4);
			if (pip < filled) {
				this.overlay.fillStyle(colors.focus, 1);
				this.overlay.fillCircle(x, top, 3);
			}
		}
		if (filled === every - 1) {
			this.overlay.lineStyle(2, colors.focus, 0.6);
			this.overlay.strokeCircle(hero.x, top, 22);
		}
	}

	private drawSpears() {
		for (const spear of this.state.spears) {
			const target = this.findEnemy(spear.targetId);
			if (!target) continue;
			const dx = target.x - spear.x;
			const dy = target.y - spear.y;
			this.useImageFx(spear.focus ? snareEffectAssets.spearFocus.key : snareEffectAssets.spear.key)
				.setPosition(spear.x, spear.y - spearHeight)
				.setOrigin(1, 0.5)
				.setScale(fxScale)
				.setRotation(Math.atan2(dy, dx))
				.setDepth(1_999);
		}
	}

	// ---- Effect images -------------------------------------------------------

	private nextFx<T extends FxImage>(key: string, create: () => T): T {
		const pool = this.fxPool.get(key) ?? [];
		this.fxPool.set(key, pool);
		const used = this.fxUsed.get(key) ?? 0;
		this.fxUsed.set(key, used + 1);
		const existing = pool[used];
		if (existing) {
			existing.setVisible(true).setAlpha(1).clearTint().setScale(1).setRotation(0);
			return existing as T;
		}
		const created = create();
		pool.push(created);
		return created;
	}

	private useImageFx(key: string): Phaser.GameObjects.Image {
		return this.nextFx(key, () => this.add.image(0, 0, key));
	}

	private useTileFx(key: string): Phaser.GameObjects.TileSprite {
		return this.nextFx(key, () => this.add.tileSprite(0, 0, 1, 1, key));
	}

	private hideUnusedFx() {
		for (const [key, pool] of this.fxPool) {
			const used = this.fxUsed.get(key) ?? 0;
			for (let index = used; index < pool.length; index += 1) pool[index]!.setVisible(false);
		}
	}

	/** Plays a one-row effect strip once at a point (origin y 0.5 = centred, 1 = standing on it). */
	private playOnce(key: string, x: number, y: number, originY = 0.5) {
		const fx = this.add
			.sprite(x, y, key, 0)
			.setOrigin(0.5, originY)
			.setScale(fxScale)
			.setDepth(2_000);
		fx.play(key);
		fx.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => fx.destroy());
	}

	private ensureEffectAnimations() {
		for (const asset of [
			snareEffectAssets.hitSpark,
			snareEffectAssets.backHitSpark,
			snareEffectAssets.stunDust
		]) {
			if (this.anims.exists(asset.key)) continue;
			this.anims.create({
				key: asset.key,
				frames: this.anims.generateFrameNumbers(asset.key, { start: 0, end: 3 }),
				frameRate: asset.key === snareEffectAssets.stunDust.key ? 12 : 24,
				repeat: 0
			});
		}
	}

	private popNumber(at: Vec, text: string, color: string, big: boolean) {
		const label = this.add
			.text(at.x, at.y - 70, text, {
				color,
				fontFamily: 'monospace',
				fontSize: big ? '18px' : '13px',
				fontStyle: big ? 'bold' : 'normal',
				stroke: '#0b0d22',
				strokeThickness: 3
			})
			.setOrigin(0.5)
			.setDepth(2_002);
		this.tweens.add({
			targets: label,
			y: label.y - 28,
			alpha: 0,
			duration: 700,
			ease: 'Sine.easeOut',
			onComplete: () => label.destroy()
		});
	}

	// ---- Actors ---------------------------------------------------------------

	private createActor(actorId: ActorAnimationId, at: Vec): Phaser.GameObjects.Sprite {
		const asset = getActorAnimationAsset(actorId);
		const idleFrame = asset.clips.idle.frames[0]!;
		const sprite = this.add.sprite(at.x, at.y, animationPackAsset.key, idleFrame);
		sprite.setDisplaySize(asset.displaySize.width, asset.displaySize.height);
		// The core works in ground points: stand the sprite on its feet.
		sprite.setOrigin(0.5, (asset.groundContactY[idleFrame] ?? 188) / animationPackAsset.cellHeight);
		sprite.play(asset.clips.idle.key);
		return sprite;
	}

	private updateHeroClip(move: Vec) {
		if (this.state.now < this.heroClipLockedUntil) return;
		const clip = move.x !== 0 || move.y !== 0 ? 'walk' : 'idle';
		if (clip === this.heroClip) return;
		this.heroClip = clip;
		this.hero.play(getActorAnimationAsset('hero').clips[clip].key);
	}

	private playHeroClip(clip: ActorAnimationKey, lockMs: number) {
		this.heroClip = clip;
		this.heroClipLockedUntil = this.state.now + lockMs;
		this.hero.play(getActorAnimationAsset('hero').clips[clip].key);
	}

	private playEnemyClip(unitId: string, clip: ActorAnimationKey, lockMs: number) {
		const view = this.enemyViews.get(unitId);
		if (!view) return;
		view.clip = clip;
		view.flashUntil = Math.max(view.flashUntil, this.state.now + Math.min(lockMs, 400));
		view.sprite.play(getActorAnimationAsset(view.actorId).clips[clip].key);
	}

	private setEnemyClip(view: EnemyView, clip: ActorAnimationKey) {
		if (view.clip === clip || view.clip === 'dead') return;
		view.clip = clip;
		view.sprite.play(getActorAnimationAsset(view.actorId).clips[clip].key);
	}

	private registerAnimationPackFrames() {
		const texture = this.textures.get(animationPackAsset.key);
		for (const [frameName, frame] of Object.entries(animationPackAsset.frames)) {
			if (!texture.has(frameName)) {
				texture.add(frameName, 0, frame.x, frame.y, frame.w, frame.h);
			}
		}
	}

	private ensureActorAnimations() {
		for (const animation of Object.values(actorAnimationAssets)) {
			for (const clipName of actorAnimationKeys) {
				const clip = animation.clips[clipName];
				if (this.anims.exists(clip.key)) continue;
				this.anims.create({
					key: clip.key,
					frames: clip.frames.map((frame) => ({ key: animationPackAsset.key, frame })),
					frameRate: clip.frameRate,
					repeat: clip.repeat
				});
			}
		}
	}

	private createBackdrop({ sourceMapId, saveState }: BattleStartPayload) {
		const { width, height } = snareTuning.arena;
		const background = getBattleBackgroundAsset(sourceMapId);
		// Sized in centerArena, which grows it when the window outruns it.
		this.backdrop = this.add.image(width / 2, height / 2, background.key).setDepth(-10);
		gradeBattleBackdrop(this.backdrop, sourceMapId, saveState.quests);
		this.add.rectangle(width / 2, height / 2, width, height, 0x07130f, 0.35).setDepth(-9);
		const box = snareTuning.arena.padding;
		this.add
			.rectangle(width / 2, height / 2, width - box * 2, height - box * 2)
			.setStrokeStyle(1, 0xf8d78f, 0.25)
			.setDepth(-8);
	}

	/**
	 * Fits the arena between the HUD's bands: the foes' plates above and Grik's
	 * plate and the actions below (`battleArenaCamera`).
	 */
	private centerArena = () => {
		const { width, height } = snareTuning.arena;
		const { zoom, offsetY } = battleArenaCamera(
			{ width: this.scale.width, height: this.scale.height },
			snareTuning.arena
		);
		this.cameras.main.setZoom(zoom);
		this.cameras.main.centerOn(width / 2, height / 2 + offsetY);
		const scale = battleBackdropScale(
			{ width: this.scale.width, height: this.scale.height },
			snareTuning.arena
		);
		this.backdrop.setDisplaySize(width * 2 * scale, height * 2 * scale);
	};

	// ---- HUD: the Svelte battle HUD ---------------------------------------------

	private handleHudCommand(command: HudCommand) {
		if (command.type === 'dismiss-battle-summary' && this.pendingResult) {
			this.leave();
			return;
		}
		if (this.finished) return;

		switch (command.type) {
			case 'heal':
				this.useFirstHealingItem();
				return;
			case 'battle-cycle-target': {
				const next = cycleBattleTarget(
					this.state.enemies,
					this.state.targetId,
					command.direction,
					this.state.hero
				);
				this.state.targetId = next?.unitId ?? null;
				this.publishHud('status.battleActive');
				return;
			}
			case 'battle-select-target': {
				const next = selectBattleTarget(this.state.enemies, command.unitId);
				if (next) this.state.targetId = next.unitId;
				this.publishHud('status.battleActive');
				return;
			}
			case 'battle-flee':
				if (this.fleeChannel.status !== 'channeling') {
					this.fleeChannel = startFleeChannel(this.state.now);
					this.publishHud('status.battleActive');
				}
				return;
			default:
				this.publishHud('status.battleLocked');
		}
	}

	/** Drinks the first healing item in the bag: the Potion tile, Q and pad A. */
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

		const result = consumeStackItem(this.inventory, stack.itemId);
		if (!result.consumed) {
			this.publishHud('status.noHealCharges');
			return;
		}

		this.inventory = result.inventory;
		healSnareHero(this.state, item.effect.amount);
		playSfx(this, 'heal');
		this.publishHud('status.recoveredHp');
	}

	private findEnemy(unitId: string): SnareEnemy | undefined {
		return this.state.enemies.find((enemy) => enemy.unitId === unitId);
	}

	private publishHud(statusKey: MessageKey, summary: BattleSummary | null = null) {
		const { hero } = this.state;

		this.lastHudPublishAt = this.state.now;
		emitHudState(
			buildBattleHudState({
				payload: this.payload,
				applied: this.appliedSaveState ?? undefined,
				hero: { hp: hero.hp, maxHp: hero.maxHp, attack: hero.attack, defense: hero.defense },
				inventory: this.inventory,
				status: t(getActiveLocale(), statusKey),
				summary,
				active: buildSnareHudActive(this.state, {
					inventory: this.inventory,
					fleeChannel: this.fleeChannel,
					lesson: isFacedFight(this.payload.saveState, this.payload.sourceEncounterId)
				})
			})
		);
	}
}
