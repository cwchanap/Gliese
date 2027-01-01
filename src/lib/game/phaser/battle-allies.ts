import type * as Phaser from 'phaser';

import {
	battleAlliesAsset,
	battleAllyFrameName,
	type BattleAllyFrameName
} from '$lib/game/content/assets';
import type { RankAlly, RankEvent, RankFoe } from '$lib/game/core/rank-battle/battle';
import { sameSpot, type Spot } from '$lib/game/core/rank-battle/board';
import type { RankAllyId } from '$lib/game/core/rank-battle/tuning';
import { standingPoint, type StagePoint } from './battle-stage';

/** An ally is drawn 200 px tall, the same cell as Grik. */
const allyCellPx = 200;
/** The ally crouches into its wind-up this long before its shot is due. */
export const allyWindupMs = 200;
const windupFrameMs = 100;
/** An idle pose holds this long before the sheet's next idle frame. */
const idleFrameMs = 200;
/** A release pose holds this long after the shot, two frames of it. */
const releaseFrameMs = 100;
const releaseMs = 200;
/** A called big move's clip reaches its release half in 100 ms. */
export const bigMoveWindupMs = 100;
/** And its blow lands under 200 ms after the press, on the scene's own frame clock. */
export const bigMoveLandMs = 180;
const actorDepth = 10;

/** The blow a waiting landing shows when it lands: the press's batch plus what waited. */
export type LandedBlow = {
	events: RankEvent[];
	/** The press's own events, for its sounds at the blow. */
	pressEvents: RankEvent[];
	bigMove: { living: string[]; targetId: string | null };
};

type Landing = {
	/** On the module's own frame clock, when the blow shows. */
	landsAt: number;
	/** The foes the blow hits; their later hits, rage and falls wait behind it. */
	foes: Set<string>;
	/** The press's own batch: its sounds play at the blow, before the queued batches'. */
	pressEvents: RankEvent[];
	/** The press's whole batch, then every event that waited, in the rules' order. */
	events: RankEvent[];
	/** Where the blow falls, from the call's snapshot taken before the rules applied it. */
	bigMove: { living: string[]; targetId: string | null };
	/** Traps a queued catch or tear took during the wait: the blow replays their
	 *  spring or snap, so their pictures hold here until it does. */
	heldTraps: { spot: Spot; expiresAt: number }[];
};

type AllySprite = {
	sprite: Phaser.GameObjects.Sprite;
	/** Until when the release pose holds, on the module's own frame clock. */
	releaseUntil: number;
	/** A called big move's clip, from its press until after its landing. */
	bigMoveFrom: number | null;
	bigMoveUntil: number;
	/** A shot launched during a big move shows the attack's release pose for one frame. */
	overrideFrame: BattleAllyFrameName | null;
};

/** Events a waiting landing keeps off the screen until its blow has shown: everything
 *  that would change one of its foes' picture — hits, rage, falls, a hold, a hold
 *  breaking (the landing's events replay in the rules' order after the blow). */
function landingUnitId(event: RankEvent): string | null {
	switch (event.type) {
		case 'foe-hit':
		case 'foe-defeated':
		case 'phase-two':
		case 'held':
		case 'snare-broken':
			return event.unitId;
		default:
			return null;
	}
}

/**
 * The three allies on the battle stage: their pictures, idle/wind-up/release poses, hand
 * points, and the late landing of a called big move. The scene owns the fight itself.
 */
export class BattleAllies {
	/** The module's own frame clock; landings run on it, not on the fight clock. */
	clock = 0;
	private sprites = new Map<RankAllyId, AllySprite>();
	private landing: Landing | null = null;
	private fightNow = 0;
	/** True once the fight is decided: a wind-up no longer re-enters, the ally idles. */
	private fightOver = false;
	/** How each living foe looked before the press that started the waiting landing. */
	private before: ReadonlyMap<string, RankFoe> = new Map();

	create(scene: Phaser.Scene, allyId: RankAllyId): void {
		const sprite = scene.add.sprite(
			0,
			0,
			battleAlliesAsset.key,
			battleAllyFrameName(allyId, 'idle', 0)
		);
		this.sprites.set(allyId, {
			sprite,
			releaseUntil: 0,
			bigMoveFrom: null,
			bigMoveUntil: 0,
			overrideFrame: null
		});
	}

	/**
	 * A called big move: the clip starts at the press, and the rest of the batch waits as
	 * one landing that lands under 200 ms after the press.
	 */
	beginBigMove(
		allyId: RankAllyId,
		events: RankEvent[],
		bigMove: { living: string[]; targetId: string | null },
		before: ReadonlyMap<string, RankFoe>
	): void {
		const ally = this.sprites.get(allyId);
		if (ally) {
			ally.bigMoveFrom = this.clock;
			ally.bigMoveUntil = this.clock + bigMoveLandMs + releaseMs;
		}
		const foes = new Set(
			events.flatMap((event) => {
				const unitId = landingUnitId(event);
				return unitId === null ? [] : [unitId];
			})
		);
		this.landing = {
			landsAt: this.clock + bigMoveLandMs,
			foes,
			pressEvents: events,
			events: [...events],
			bigMove,
			heldTraps: []
		};
		this.before = before;
	}

	/** The shot went out: the release pose shows, and the shot leaves the hand. */
	release(allyId: RankAllyId): void {
		const ally = this.sprites.get(allyId);
		if (!ally) return;
		if (ally.bigMoveFrom !== null && this.clock < ally.bigMoveUntil) {
			// A shot inside a big move shows the release pose for the launching frame only;
			// the clip goes on from where it would have been, so no timed attack release
			// may surface after it ends.
			ally.overrideFrame = battleAllyFrameName(allyId, 'attack', 2);
			return;
		}
		ally.releaseUntil = this.clock + releaseMs;
	}

	/** One frame. Advances the module's own clock; lands a due landing once. */
	update(delta: number, fightNow: number): LandedBlow | null {
		this.clock += Math.max(0, delta);
		this.fightNow = fightNow;
		const landing = this.landing;
		if (landing !== null && this.clock >= landing.landsAt) {
			this.landing = null;
			return {
				events: landing.events,
				pressEvents: landing.pressEvents,
				bigMove: landing.bigMove
			};
		}
		return null;
	}

	/** The fight clock this frame stepped to: the pose drawn after the step must read
	 *  the post-step time, or the wind-up frames skip and arrive a frame late. */
	syncFightClock(fightNow: number): void {
		this.fightNow = fightNow;
	}

	/** Events on a landing's foes wait behind the blow; the rest go on as usual. The
	 *  waiting ones come back too, so their own sounds can wait with them. */
	splitEvents(events: RankEvent[]): { free: RankEvent[]; queued: RankEvent[] } {
		const landing = this.landing;
		if (!landing) return { free: events, queued: [] };

		const free: RankEvent[] = [];
		const queued: RankEvent[] = [];
		for (const event of events) {
			const unitId = landingUnitId(event);
			if (unitId !== null && landing.foes.has(unitId)) {
				landing.events.push(event);
				queued.push(event);
			} else {
				free.push(event);
			}
		}
		return { free, queued };
	}

	/** True while a pending landing keeps this foe looking as it did before the press. */
	isUnlanded(unitId: string): boolean {
		return this.landing?.foes.has(unitId) ?? false;
	}

	/** How a foe a waiting landing will fell looked before the press; null once it landed. */
	unlandedFoe(unitId: string): RankFoe | null {
		if (!this.landing?.foes.has(unitId)) return null;
		return this.before.get(unitId) ?? null;
	}

	/** A queued catch or tear took this trap during the wait: keep it drawn until the
	 *  blow replays its spring or snap. One picture per spot. */
	retainConsumedTrap(trap: { spot: Spot; expiresAt: number }): void {
		const landing = this.landing;
		if (!landing) return;
		if (landing.heldTraps.some((held) => sameSpot(held.spot, trap.spot))) return;
		landing.heldTraps.push({ ...trap });
	}

	/** Traps the rules took during a landing's wait whose spring or snap the blow will
	 *  replay: drawn until the landing so the snare does not vanish early. A trap re-set
	 *  at the same spot is live and wins the spot. */
	unlandedTraps(
		liveTraps: readonly { spot: Spot; expiresAt: number }[]
	): { spot: Spot; expiresAt: number }[] {
		const held = this.landing?.heldTraps ?? [];
		if (held.length === 0) return [];
		return held.filter((trap) => !liveTraps.some((live) => sameSpot(live.spot, trap.spot)));
	}

	landingPending(): boolean {
		return this.landing !== null;
	}

	/** Where a shot leaves this ally: the hand point on the release frame, in stage pixels. */
	handPoint(allyId: RankAllyId, spot: Spot): StagePoint {
		const at = standingPoint(spot);
		const hand = battleAlliesAsset.handPoints[allyId];
		const cellPx = (allyCellPx * at.scale) / battleAlliesAsset.cellWidth;
		return {
			x: at.x + (hand.x - battleAlliesAsset.cellWidth / 2) * cellPx,
			y: at.y + (hand.y - battleAlliesAsset.groundContactY) * cellPx,
			scale: at.scale
		};
	}

	/** One drawn frame: every ally stands on its spot in its current pose. Once the fight
	 *  is decided a wind-up no longer re-enters: the ally idles instead. */
	draw(allies: readonly RankAlly[], fightOver = false): void {
		this.fightOver = fightOver;
		for (const ally of allies) {
			const entry = this.sprites.get(ally.allyId);
			if (!entry) continue;
			const point = standingPoint(ally.spot);
			const drawn = allyCellPx * point.scale;
			entry.sprite
				.setPosition(point.x, point.y)
				.setDisplaySize(drawn, drawn)
				.setOrigin(0.5, battleAlliesAsset.groundContactY / battleAlliesAsset.cellHeight)
				.setDepth(actorDepth + point.y);
			entry.sprite.setFrame(this.poseFrame(ally, entry));
		}
	}

	private poseFrame(ally: RankAlly, entry: AllySprite): BattleAllyFrameName {
		const { allyId } = ally;
		if (entry.overrideFrame !== null) {
			const frame = entry.overrideFrame;
			entry.overrideFrame = null;
			return frame;
		}
		const { clock } = this;
		if (entry.bigMoveFrom !== null && clock < entry.bigMoveUntil) {
			const elapsed = clock - entry.bigMoveFrom;
			const index =
				// The fourth frame is the impact: it shows from the landing onward, chosen by
				// the same absolute deadline the landing itself uses, so a fractional clock's
				// rounding cannot leave the pose one frame behind the blow.
				clock >= entry.bigMoveFrom + bigMoveLandMs
					? 3
					: elapsed < bigMoveWindupMs
						? Math.min(1, Math.floor(elapsed / (bigMoveWindupMs / 2)))
						: // The third pose holds to the landing.
							Math.min(
								2,
								2 + Math.floor((elapsed - bigMoveWindupMs) / (bigMoveLandMs - bigMoveWindupMs))
							);
			return battleAllyFrameName(allyId, 'bigMove', index);
		}
		if (clock < entry.releaseUntil) {
			// The clamp keeps a fractional clock's hair of rounding from reading the
			// launching frame as elapsed-before-zero, which would floor to the wind-up.
			const elapsed = Math.max(0, releaseMs - (entry.releaseUntil - clock));
			const index = Math.min(3, 2 + Math.floor(elapsed / releaseFrameMs));
			return battleAllyFrameName(allyId, 'attack', index);
		}
		// The wind-up follows the rules' own schedule: it starts 200 ms before the shot is
		// due, and a shot with no target never comes, so the ally returns to idle at due.
		// Once the fight is decided the clock freezes, so a due wind-up would hang there:
		// the ally idles instead.
		const dueAt = ally.nextShotAt;
		if (!this.fightOver && this.fightNow >= dueAt - allyWindupMs && this.fightNow < dueAt) {
			const elapsed = this.fightNow - (dueAt - allyWindupMs);
			const index = Math.min(1, Math.floor(elapsed / windupFrameMs));
			return battleAllyFrameName(allyId, 'attack', index);
		}
		// A standing ally breathes through its four idle frames on the module's clock.
		const idleFrames = battleAlliesAsset.clips[allyId].idle.length;
		return battleAllyFrameName(allyId, 'idle', Math.floor(clock / idleFrameMs) % idleFrames);
	}
}
