import * as Phaser from 'phaser';

import { battleEffectAssets } from '$lib/game/content/assets';
import type { RankShot } from '$lib/game/core/rank-battle/battle';
import type { Spot } from '$lib/game/core/rank-battle/board';
import { standingPoint, type StagePoint } from './battle-stage';

type EffectAsset = (typeof battleEffectAssets)[keyof typeof battleEffectAssets];
/** A table entry that carries a placement point, so it can be drawn on a spot. */
type PlacedAsset = Extract<EffectAsset, { placement: unknown }>;
/** The placed strips that animate; a single frame never completes, so it cannot play placed. */
type AnimatedPlacedAsset = Exclude<PlacedAsset, { frames: 1 }>;
/** The placed strips drawn at their own table scale; the snap is drawn to a width instead. */
type ScaledPlacedAsset = Extract<AnimatedPlacedAsset, { drawnScale: number }>;

/** How long the toad's spit is in the air: the last stretch of its wind-up. */
export const spitFlightMs = 200;
/** How many arrow-strikes every living foe of the rain takes. */
const rainArrows = 3;
/** The pause between two arrows of the rain, on this module's own frame clock. */
const rainStaggerMs = 80;
/** How far one volley of the rain sits from the next, at depth scale 1: mockup 5's
 *  three arrows straddle the foe ±34 px of its own standing point. */
const rainSpreadPx = 34;
/** How fast a spinning shot turns over. */
const spinPeriodMs = 150;
/** Grik's spear length at depth scale 1, as drawn today. */
const spearLength = 84;
/** Depths the effect drawings sit at; the scene's actors and marks live around them. */
const depths = { trap: 2.5, shot: 1_999, fx: 2_000 };

/** Each ally's own in-air picture. */
const allyShotAssets = {
	drogg: battleEffectAssets.arrow,
	borak: battleEffectAssets.throwingAxe,
	lirra: battleEffectAssets.herbPouch
} as const;

/** The ally shots that spin over; the spear and the arrow point along the flight. */
const spinningShots = new Set<string>([allyShotAssets.borak.key, allyShotAssets.lirra.key]);

type Rain = {
	/** On the module's frame clock, when the first arrow falls. */
	from: number;
	/** Where each living foe of the landing stood. */
	targets: StagePoint[];
	/** How many of the three arrows have fallen so far. */
	next: number;
};

/** A placed strip pinned to a moving point: re-read every frame until it ends. */
type Anchored = {
	sprite: Phaser.GameObjects.Sprite;
	asset: ScaledPlacedAsset;
	anchor: () => StagePoint;
};

/**
 * The battle's effect drawings: the one-shot placed effects of the design's
 * table, the per-frame pooled pictures (trap, coils, shots), and the effects
 * that need motion — the spit's flight and the rain's staggered arrows, driven
 * by this module's own frame clock, not Phaser timers. `RankBattleScene` calls
 * into it; the drawing never grows the scene.
 */
export class BattleEffects {
	/** The module's own frame clock; the rain staggers on it. */
	clock = 0;
	private pool: Phaser.GameObjects.Image[] = [];
	private used = 0;
	private rains: Rain[] = [];

	private anchored: Anchored[] = [];

	constructor(private readonly scene: Phaser.Scene) {}

	/** One animation per animated strip, its length and speed read from the table. */
	ensureAnimations(): void {
		for (const asset of Object.values(battleEffectAssets)) {
			if (!('frames' in asset) || asset.frames < 2 || this.scene.anims.exists(asset.key)) continue;
			this.scene.anims.create({
				key: asset.key,
				frames: this.scene.anims.generateFrameNumbers(asset.key, {
					start: 0,
					end: asset.frames - 1
				}),
				frameRate: asset.frameRate,
				repeat: 0
			});
		}
	}

	// ---- One-shot placed effects ------------------------------------------

	/**
	 * Plays a strip so its placement point sits on `at`, drawn for that spot's
	 * scale — or, with `width`, drawn as wide as the picture it replaces (the
	 * snap, whose entry carries `drawnScale: null` and needs that width). The
	 * sprite goes away when its animation ends; single-frame strips cannot play
	 * placed, because an animation that never completes would never destroy it.
	 */
	playPlaced(asset: AnimatedPlacedAsset, at: StagePoint, width: number): void;
	playPlaced(asset: ScaledPlacedAsset, at: StagePoint, width?: number): void;
	playPlaced(asset: AnimatedPlacedAsset, at: StagePoint, width?: number): void {
		const { drawnScale } = asset;
		if (drawnScale === null && width === undefined) {
			throw new Error(`battle effect ${asset.key} is drawn to a target width; give one`);
		}
		const sprite = this.scene.add
			.sprite(at.x, at.y, asset.key, 0)
			.setOrigin(asset.placement.x / asset.frameWidth, asset.placement.y / asset.frameHeight)
			.setScale(width === undefined ? drawnScale! * at.scale : width / asset.frameWidth)
			.setDepth(depths.fx);
		sprite.play(asset.key);
		sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => sprite.destroy());
	}

	/** Plays a strip pinned to a moving point: every frame, until the animation
	 *  ends, it re-reads its anchor's placement point and depth scale. This is
	 *  how the shield spark stays on a soldier who keeps gliding under it. */
	playAnchored(asset: ScaledPlacedAsset, anchor: () => StagePoint): void {
		const at = anchor();
		const sprite = this.scene.add
			.sprite(at.x, at.y, asset.key, 0)
			.setOrigin(asset.placement.x / asset.frameWidth, asset.placement.y / asset.frameHeight)
			.setScale(asset.drawnScale * at.scale)
			.setDepth(depths.fx);
		sprite.play(asset.key);
		sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
			this.anchored = this.anchored.filter((each) => each.sprite !== sprite);
			sprite.destroy();
		});
		this.anchored.push({ sprite, asset, anchor });
	}

	// ---- Per-frame drawings -----------------------------------------------

	/** A set snare lies flat on its tile at its placement point and fades as it runs out. */
	drawTrap(trap: { spot: Spot; expiresAt: number }, now: number): void {
		const { x, y, scale } = standingPoint(trap.spot);
		const asset = battleEffectAssets.snareSet;
		this.useImage(asset.key)
			.setPosition(x, y)
			.setOrigin(asset.placement.x / asset.frameWidth, asset.placement.y / asset.frameHeight)
			.setScale((asset.drawnScale ?? 1) * scale)
			.setAlpha(Math.min(1, 0.3 + (trap.expiresAt - now) / 700))
			.setDepth(depths.trap);
	}

	/** The rope round a held beast, back half under it and front half over. */
	drawCoil(key: string, at: StagePoint, width: number, alpha: number, depth: number): void {
		const frame = this.scene.textures.getFrame(key);
		const half = frame.height / 2;

		for (const front of [false, true]) {
			this.useImage(key)
				.setPosition(at.x, at.y)
				.setScale(width / frame.width)
				.setCrop(0, front ? half : 0, frame.width, half)
				.setAlpha(alpha)
				.setDepth(depth + (front ? 0.5 : -0.5));
		}
	}

	/** A shot in the air: Grik's spear, or the ally's own arrow, axe or pouch. */
	drawShot(
		shot: RankShot,
		start: { x: number; y: number },
		end: { x: number; y: number },
		scale: number,
		now: number
	): void {
		const flown = Math.min(1, (now - shot.firedAt) / (shot.landsAt - shot.firedAt));
		const x = start.x + (end.x - start.x) * flown;
		const y = start.y + (end.y - start.y) * flown;

		if (!shot.allyId) {
			const key = battleEffectAssets.spear.key;
			const frame = this.scene.textures.getFrame(key);
			this.useImage(key)
				.setPosition(x, y)
				.setScale((spearLength * scale) / frame.width)
				.setRotation(Math.atan2(end.y - start.y, end.x - start.x))
				.setDepth(depths.shot);
			return;
		}

		const asset = allyShotAssets[shot.allyId];
		const rotation = spinningShots.has(asset.key)
			? ((now - shot.firedAt) / spinPeriodMs) * Math.PI * 2
			: Math.atan2(end.y - start.y, end.x - start.x);
		this.useImage(asset.key)
			.setPosition(x, y)
			.setScale((asset.drawnScale ?? 1) * scale)
			.setRotation(rotation)
			.setDepth(depths.shot);
	}

	/** The toad's spit, in the air only over the last stretch of its wind-up; a slain
	 *  toad's spit goes with it. */
	drawSpitFlight(
		foe: { stage: string; stageEndsAt: number; hp: number },
		from: StagePoint,
		to: StagePoint,
		now: number
	): void {
		const startedAt = foe.stageEndsAt - spitFlightMs;
		if (foe.hp <= 0 || foe.stage !== 'windup' || now < startedAt) return;
		const asset = battleEffectAssets.toadSpit;
		const flown = Math.min(1, (now - startedAt) / spitFlightMs);
		this.useImage(asset.key)
			.setPosition(from.x + (to.x - from.x) * flown, from.y + (to.y - from.y) * flown)
			.setScale((asset.drawnScale ?? 1) * from.scale)
			.setDepth(depths.shot);
	}

	/** Hides the pool pictures this frame did not use; call after the frame's drawings. */
	endFrame(): void {
		// After the frame's placements, so an anchored spark reads where its
		// fighter was put this frame, not where he stood when it played.
		for (const { sprite, asset, anchor } of this.anchored) {
			const at = anchor();
			sprite.setPosition(at.x, at.y).setScale(asset.drawnScale * at.scale);
		}
		for (let index = this.used; index < this.pool.length; index += 1) {
			this.pool[index]!.setVisible(false);
		}
		this.used = 0;
	}

	// ---- The frame-clock effects ------------------------------------------

	/** Drogg's rain: three arrow-strikes on each of the landing's living foes. */
	startArrowRain(targets: StagePoint[]): void {
		if (targets.length > 0) this.rains.push({ from: this.clock, targets, next: 0 });
	}

	/** Steps the module's frame clock. The scene calls this once per scene frame,
	 *  before its landing and rules work, so a rain started this frame keeps the
	 *  whole frame's elapsed time out of its own first stagger. */
	advance(delta: number): void {
		this.clock += Math.max(0, delta);
	}

	/** Lays down every rain's due arrows; the scene calls this from its draw, after
	 *  this frame's advance. */
	update(): void {
		if (this.rains.length === 0) return;
		const pending: Rain[] = [];
		for (const rain of this.rains) {
			while (rain.next < rainArrows && this.clock >= rain.from + rain.next * rainStaggerMs) {
				// Each volley falls one spread further across the pack: left flank, the
				// foe itself, right flank (mockup 5's ±34 px of depth scale).
				const volley = rain.next;
				for (const target of rain.targets) {
					this.playPlaced(battleEffectAssets.arrowStrike, {
						...target,
						x: target.x + (volley - 1) * rainSpreadPx * target.scale
					});
				}
				rain.next += 1;
			}
			if (rain.next < rainArrows) pending.push(rain);
		}
		this.rains = pending;
	}

	/** True while a rain still has arrows due, so the scene keeps drawing them even
	 *  after the fight has finished. */
	rainPending(): boolean {
		return this.rains.length > 0;
	}

	// ---- Pool -------------------------------------------------------------

	/** An image from the per-frame pool, reset for this use. */
	private useImage(key: string): Phaser.GameObjects.Image {
		let image = this.pool[this.used];
		if (!image) {
			image = this.scene.add.image(0, 0, key);
			this.pool.push(image);
		}
		this.used += 1;

		return image
			.setTexture(key)
			.setVisible(true)
			.setAlpha(1)
			.setRotation(0)
			.setOrigin(0.5, 0.5)
			.setCrop();
	}
}
