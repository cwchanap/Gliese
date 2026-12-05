import { describe, expect, it } from 'vitest';

import {
	circleCentre,
	createSnareBattle,
	healSnareHero,
	isSnared,
	isStunned,
	snareArenaBox,
	stepSnareBattle,
	stunLengthMs,
	type SnareBattleState,
	type SnareEnemy,
	type SnareEvent
} from '$lib/game/core/snare-battle/battle';
import {
	snareFights,
	snareFightSetup,
	type SnareFightId
} from '$lib/game/core/snare-battle/fights';
import { direction, distance, type Vec } from '$lib/game/core/snare-battle/geometry';
import { snareTuning } from '$lib/game/core/snare-battle/tuning';

const frameMs = 16;
const still: Vec = { x: 0, y: 0 };

/** A fight with every enemy parked: no walking, turning or attacking until released. */
function setup(
	fightId: SnareFightId,
	place: Array<Partial<SnareEnemy>>,
	hero: Vec = { x: 220, y: 252 }
) {
	const state = createSnareBattle(snareFightSetup(fightId));
	state.hero.x = hero.x;
	state.hero.y = hero.y;
	state.line.points = [{ ...hero }];
	state.enemies.forEach((enemy, index) => {
		Object.assign(enemy, { stunnedUntil: Number.POSITIVE_INFINITY }, place[index]);
		for (const name of Object.keys(enemy.readyAt) as Array<keyof SnareEnemy['readyAt']>) {
			enemy.readyAt[name] = Number.POSITIVE_INFINITY;
		}
	});
	return state;
}

function release(enemy: SnareEnemy) {
	enemy.stunnedUntil = 0;
}

function run(state: SnareBattleState, move: Vec, ms: number): SnareEvent[] {
	const events: SnareEvent[] = [];
	for (let elapsed = 0; elapsed < ms && !state.outcome; elapsed += frameMs) {
		events.push(...stepSnareBattle(state, { move }, Math.min(frameMs, ms - elapsed)));
	}
	return events;
}

function runUntil(
	state: SnareBattleState,
	move: Vec,
	done: (event: SnareEvent) => boolean,
	limitMs = 20_000
): SnareEvent[] {
	const events: SnareEvent[] = [];
	const start = state.now;
	while (state.now - start < limitMs && !state.outcome) {
		const step = stepSnareBattle(state, { move }, frameMs);
		events.push(...step);
		if (step.some(done)) return events;
	}
	throw new Error('the event never came');
}

/** Runs Grik through the waypoints in straight lines, the way held keys would. */
function runPath(state: SnareBattleState, waypoints: Vec[]): SnareEvent[] {
	const events: SnareEvent[] = [];
	for (const waypoint of waypoints) {
		for (let guard = 0; guard < 2_000 && distance(state.hero, waypoint) > 1; guard += 1) {
			const ms = Math.min(
				frameMs,
				(distance(state.hero, waypoint) / snareTuning.hero.runSpeed) * 1000
			);
			events.push(...stepSnareBattle(state, { move: direction(state.hero, waypoint) }, ms));
		}
	}
	return events;
}

/** A square loop around `center`, starting and ending on its left side. */
function loopAround(center: Vec, half = 60): Vec[] {
	return [
		{ x: center.x - half, y: center.y - half },
		{ x: center.x + half, y: center.y - half },
		{ x: center.x + half, y: center.y + half },
		{ x: center.x - half, y: center.y + half },
		{ x: center.x - half, y: center.y - half - 10 }
	];
}

function hits(events: SnareEvent[]) {
	return events.filter(
		(event): event is Extract<SnareEvent, { type: 'enemy-hit' }> => event.type === 'enemy-hit'
	);
}

describe('snare battle: the loop', () => {
	it('snares exactly the enemies inside the loop', () => {
		const state = setup(
			'wolves-3',
			[
				{ x: 300, y: 210 },
				{ x: 300, y: 290 },
				{ x: 650, y: 250 }
			],
			{ x: 240, y: 150 }
		);

		const events = runPath(state, [
			{ x: 360, y: 150 },
			{ x: 360, y: 350 },
			{ x: 240, y: 350 },
			{ x: 240, y: 140 }
		]);

		expect(events.filter((event) => event.type === 'loop-closed')).toHaveLength(1);
		const [inside1, inside2, outside] = state.enemies as [SnareEnemy, SnareEnemy, SnareEnemy];
		expect(isSnared(inside1, state.now)).toBe(true);
		expect(isSnared(inside2, state.now)).toBe(true);
		expect(isSnared(outside, state.now)).toBe(false);
	});

	it('holds a wolf for its snare time: it cannot move, turn or attack', () => {
		const state = setup(
			'wolves-2',
			[
				{ x: 400, y: 250 },
				{ x: 800, y: 450 }
			],
			{ x: 340, y: 190 }
		);
		const wolf = state.enemies[0]!;
		release(wolf);
		runPath(state, loopAround(wolf));
		expect(isSnared(wolf, state.now)).toBe(true);

		// Ready to lunge, Grik in range and behind it: a free wolf would turn and lunge.
		wolf.readyAt.lunge = 0;
		const held = { x: wolf.x, y: wolf.y, facing: wolf.facing };
		const snaredAt = state.now;
		const events = run(state, still, snareTuning.enemies['forest-wolf'].snareMs - 100);

		expect(events.some((event) => event.type === 'windup')).toBe(false);
		expect({ x: wolf.x, y: wolf.y, facing: wolf.facing }).toEqual(held);
		const snareMs = snareTuning.enemies['forest-wolf'].snareMs;
		expect(snareMs).toBe(6_000);
		expect(isSnared(wolf, snaredAt + snareMs - 50)).toBe(true);
		expect(isSnared(wolf, snaredAt + snareMs)).toBe(false);
	});

	it('brings the Boar King down on the third Bound ring, for its bring-down time', () => {
		const state = setup('boar-king', [{ x: 450, y: 250 }], { x: 360, y: 160 });
		const boar = state.enemies[0]!;

		const first = runPath(state, loopAround(boar, 90));
		expect(first).toContainEqual({ type: 'bound', unitId: boar.unitId, rings: 1 });
		const second = runPath(state, loopAround(boar, 90));
		expect(second).toContainEqual({ type: 'bound', unitId: boar.unitId, rings: 2 });
		expect(isSnared(boar, state.now)).toBe(false);

		const third = runPath(state, loopAround(boar, 90));
		expect(third).toContainEqual({ type: 'snared', unitId: boar.unitId });
		expect(boar.boundRings).toBe(0);
		expect(boar.snaredUntil - state.now).toBeCloseTo(snareTuning.enemies['boar-king'].snareMs, -2);
	});

	it('drops the Bound rings 10 s after the last loop', () => {
		const state = setup('boar-king', [{ x: 450, y: 250 }], { x: 360, y: 160 });
		const boar = state.enemies[0]!;
		runPath(state, loopAround(boar, 90));
		expect(boar.boundRings).toBe(1);

		const loopedAt = state.now;
		run(state, still, 9_900);
		expect(boar.boundRings).toBe(1);
		run(state, still, 10_000 - (state.now - loopedAt) + 50);
		expect(boar.boundRings).toBe(0);
	});

	it('starts a fresh count when the old rings have run out', () => {
		const state = setup('boar-king', [{ x: 450, y: 250 }], { x: 360, y: 160 });
		const boar = state.enemies[0]!;
		boar.boundRings = 2;
		boar.ringsExpireAt = state.now;

		const events = runPath(state, loopAround(boar, 90));
		expect(events).toContainEqual({ type: 'bound', unitId: boar.unitId, rings: 1 });
		expect(isSnared(boar, state.now)).toBe(false);
	});

	it('does not snare an enemy again right after a snare ends', () => {
		const state = setup(
			'wolves-2',
			[
				{ x: 400, y: 250 },
				{ x: 800, y: 450 }
			],
			{ x: 340, y: 190 }
		);
		const wolf = state.enemies[0]!;
		runPath(state, loopAround(wolf));
		const firstEnd = wolf.snaredUntil;

		// The next loop closes just after the snare ends, inside the 1.5 s grace.
		run(state, still, firstEnd - state.now - 1_200);
		runPath(state, [{ x: 360, y: 210 }, ...loopAround(wolf, 40)]);

		expect(state.now).toBeGreaterThan(firstEnd);
		expect(state.now).toBeLessThan(firstEnd + snareTuning.snareImmuneMs);
		expect(isSnared(wolf, state.now)).toBe(false);
	});
});

describe('snare battle: cutting the line', () => {
	it('a charge crossing the line cuts all of it, and a new line starts after 0.5 s', () => {
		const state = setup('boar-king', [{ x: 600, y: 250, facing: -1 }], { x: 400, y: 150 });
		const boar = state.enemies[0]!;
		runPath(state, [
			{ x: 400, y: 350 },
			{ x: 300, y: 350 },
			{ x: 300, y: 250 }
		]);
		release(boar);
		boar.readyAt.charge = state.now;

		runUntil(state, still, (event) => event.type === 'line-cut');
		expect(boar.attack?.pattern.name).toBe('charge');
		expect(state.line.points).toHaveLength(0);

		run(state, { x: 0, y: 1 }, snareTuning.line.cutPauseMs - 50);
		expect(state.line.points).toHaveLength(0);
		run(state, { x: 0, y: 1 }, 200);
		expect(state.line.points.length).toBeGreaterThan(1);
	});

	it('a charge across the drawn tip of the line cuts it', () => {
		const state = setup('boar-king', [{ x: 304, y: 420, facing: 1 }], { x: 306, y: 200 });
		const boar = state.enemies[0]!;
		state.line.points = [{ x: 300, y: 200 }];
		release(boar);
		boar.readyAt.charge = state.now;

		// The charge aims at x≈306. Grik then stands at 314, so the charge crosses the middle of the
		// 14 px tip (one stored sample, then Grik), not either end of it.
		runUntil(state, still, (event) => event.type === 'windup');
		state.hero.x = 314;
		const events = runUntil(state, still, (event) => event.type === 'line-cut', 4_000);
		expect(events).toContainEqual({ type: 'line-cut', unitId: boar.unitId });
	});

	it('a slash over the drawn tip of the line cuts it', () => {
		// One stored sample just outside the slash's reach, and Grik 7 px on, inside it: only the
		// drawn tip between them lies in the arc.
		const state = setup(
			'soldiers-2',
			[
				{ x: 420, y: 250, facing: -1 },
				{ x: 800, y: 450 }
			],
			{ x: 356, y: 250 }
		);
		const soldier = state.enemies[0]!;
		state.line.points = [{ x: 349, y: 250 }];
		release(soldier);
		soldier.readyAt.slash = state.now;

		const events = runUntil(state, still, (event) => event.type === 'strike', 4_000);
		expect(events).toContainEqual({ type: 'line-cut', unitId: soldier.unitId });
	});

	it('a charge through Grik before he has laid any line cuts nothing', () => {
		const state = setup('boar-king', [{ x: 304, y: 420, facing: 1 }], { x: 306, y: 200 });
		const boar = state.enemies[0]!;
		release(boar);
		boar.readyAt.charge = state.now;

		const events = runUntil(state, still, (event) => event.type === 'stunned', 6_000);
		expect(events).toContainEqual({ type: 'stunned', unitId: boar.unitId });
		expect(events.some((event) => event.type === 'line-cut')).toBe(false);
		expect(state.lineBlockedUntil).toBeLessThanOrEqual(state.now);
	});

	it('a wolf lunging across the line does not cut it', () => {
		const state = setup(
			'wolves-2',
			[
				{ x: 480, y: 250, facing: -1 },
				{ x: 800, y: 450 }
			],
			{ x: 400, y: 150 }
		);
		const wolf = state.enemies[0]!;
		runPath(state, [
			{ x: 400, y: 350 },
			{ x: 300, y: 350 },
			{ x: 300, y: 250 }
		]);
		const laid = state.line.points.length;
		release(wolf);
		wolf.readyAt.lunge = state.now;

		const events = run(state, still, 1_300);

		expect(events).toContainEqual({ type: 'strike', unitId: wolf.unitId, pattern: 'lunge' });
		expect(wolf.x).toBeLessThan(400);
		expect(events.some((event) => event.type === 'line-cut')).toBe(false);
		expect(state.line.points).toHaveLength(laid);
	});

	it('a Boar King gore over the line does not cut it', () => {
		const state = setup('boar-king', [{ x: 450, y: 250, facing: -1 }], { x: 400, y: 150 });
		const boar = state.enemies[0]!;
		runPath(state, [
			{ x: 400, y: 350 },
			{ x: 380, y: 350 },
			{ x: 380, y: 250 }
		]);
		const laid = state.line.points.length;
		release(boar);
		boar.readyAt.gore = state.now;

		const events = run(state, still, 1_000);

		expect(events).toContainEqual({ type: 'strike', unitId: boar.unitId, pattern: 'gore' });
		expect(events.some((event) => event.type === 'line-cut')).toBe(false);
		expect(state.line.points).toHaveLength(laid);
	});

	it('an enemy walking over the line does not cut it', () => {
		const state = setup(
			'wolves-2',
			[
				{ x: 520, y: 250 },
				{ x: 800, y: 450 }
			],
			{ x: 400, y: 150 }
		);
		const wolf = state.enemies[0]!;
		runPath(state, [{ x: 400, y: 350 }]);
		release(wolf);

		// Grik runs off to the left; the wolf follows him across the line.
		const events = run(state, { x: -1, y: 0 }, 1_200);

		expect(wolf.x).toBeLessThan(400);
		expect(events.some((event) => event.type === 'line-cut')).toBe(false);
		expect(state.line.points.some((point) => point.x === 400 && point.y > 300)).toBe(true);
	});
});

describe('snare battle: throws', () => {
	/**
	 * Grik plants 40 px behind a wolf that faces away and throws once. He is close
	 * enough that the spear lands before a free wolf's 400 ms turn is over.
	 */
	function throwAtWolfBack(wolf: Partial<SnareEnemy>) {
		const state = setup(
			'wolves-2',
			[
				{ x: 500, y: 250, facing: -1, ...wolf },
				{ x: 800, y: 450 }
			],
			{ x: 540, y: 250 }
		);
		return hits(runUntil(state, still, (event) => event.type === 'enemy-hit'))[0]!;
	}

	it('deals Attack on the front, even of a stunned enemy', () => {
		const front = setup(
			'wolves-2',
			[
				{ x: 500, y: 250, facing: -1 },
				{ x: 800, y: 450 }
			],
			{ x: 400, y: 250 }
		);
		const frontHit = hits(runUntil(front, still, (event) => event.type === 'enemy-hit'))[0]!;
		expect(frontHit).toMatchObject({ back: false, damage: 4 });
	});

	it('deals plain Attack on the back of a free enemy', () => {
		expect(throwAtWolfBack({ stunnedUntil: 0 })).toMatchObject({ back: false, damage: 4 });
	});

	it('deals 3 times on the back of a snared enemy', () => {
		const hit = throwAtWolfBack({ stunnedUntil: 0, snaredUntil: Number.POSITIVE_INFINITY });
		expect(hit).toMatchObject({ back: true, damage: 12 });
	});

	it('deals 3 times on the back of a stunned enemy', () => {
		// `setup` parks every enemy stunned.
		expect(throwAtWolfBack({})).toMatchObject({ back: true, damage: 12 });
	});

	it('deals plain Attack on the Boar King’s back with one or two Bound rings', () => {
		for (const boundRings of [1, 2]) {
			const state = setup(
				'boar-king',
				[
					{
						x: 500,
						y: 250,
						facing: -1,
						stunnedUntil: 0,
						boundRings,
						ringsExpireAt: Number.POSITIVE_INFINITY
					}
				],
				{ x: 540, y: 250 }
			);
			const hit = hits(runUntil(state, still, (event) => event.type === 'enemy-hit'))[0]!;
			// The Boar King fight's Grik hits for 8.
			expect(hit).toMatchObject({ back: false, damage: 8 });
		}
	});

	it('deals 3 times on the Boar King’s back once the third Bound ring brings it down', () => {
		// Parked stunned while Grik loops it, so it holds still; freed once it is snared.
		const state = setup('boar-king', [{ x: 450, y: 250 }], { x: 360, y: 160 });
		const boar = state.enemies[0]!;
		for (let loop = 0; loop < 3; loop += 1) {
			runPath(state, loopAround(boar, 90));
		}
		expect(isSnared(boar, state.now)).toBe(true);
		release(boar);
		expect(isStunned(boar, state.now)).toBe(false);

		state.hero.x = 490;
		state.hero.y = 250;
		const hit = hits(runUntil(state, still, (event) => event.type === 'enemy-hit'))[0]!;
		expect(hit).toMatchObject({ back: true, damage: 24 });
	});

	it('doubles every 4th throw in a row from the same spot', () => {
		const state = setup(
			'wolves-2',
			[
				{ x: 500, y: 250, facing: -1, hp: 999 },
				{ x: 800, y: 450 }
			],
			{
				x: 400,
				y: 250
			}
		);
		const events = run(state, still, 300 + 600 * 7 + 400);

		expect(hits(events).map((hit) => hit.damage)).toEqual([4, 4, 4, 8, 4, 4, 4, 8]);
	});

	it('stops throwing while Grik moves, and moving resets Focus', () => {
		const state = setup(
			'wolves-2',
			[
				{ x: 500, y: 300, facing: -1, hp: 999 },
				{ x: 800, y: 450 }
			],
			{
				x: 400,
				y: 250
			}
		);
		run(state, still, 300 + 600 * 2 + 50);
		expect(state.hero.focusCount).toBe(3);

		const moving = run(state, { x: 0, y: 1 }, 1_000);
		expect(moving.some((event) => event.type === 'throw')).toBe(false);
		expect(state.hero.focusCount).toBe(0);

		const planted = run(state, still, 300 + 600 * 3 + 400);
		expect(hits(planted).map((hit) => hit.damage)).toEqual([4, 4, 4, 8]);
	});
});

describe('snare battle: enemy attacks', () => {
	it('deals 1.5 times on Grik’s back', () => {
		// Grik is planted facing his target on the right; a second wolf lunges from his left.
		const state = setup(
			'wolves-2',
			[
				{ x: 560, y: 250 },
				{ x: 360, y: 250, facing: 1 }
			],
			{ x: 450, y: 250 }
		);
		const lunger = state.enemies[1]!;
		release(lunger);
		lunger.readyAt.lunge = 0;

		const backHit = runUntil(state, still, (event) => event.type === 'hero-hit').at(-1);
		expect(backHit).toMatchObject({ type: 'hero-hit', back: true, damage: 6 });

		const front = setup(
			'wolves-2',
			[
				{ x: 560, y: 250 },
				{ x: 360, y: 250, facing: 1 }
			],
			{ x: 450, y: 250 }
		);
		front.targetId = front.enemies[1]!.unitId;
		release(front.enemies[1]!);
		front.enemies[1]!.readyAt.lunge = 0;
		const frontHit = runUntil(front, still, (event) => event.type === 'hero-hit').at(-1);
		expect(frontHit).toMatchObject({ type: 'hero-hit', back: false, damage: 4 });
	});

	it('a hit staggers Grik: no throws for 1 s, and Focus starts over', () => {
		const state = setup(
			'wolves-2',
			[
				{ x: 560, y: 250 },
				{ x: 360, y: 250, facing: 1 }
			],
			{ x: 450, y: 250 }
		);
		state.targetId = state.enemies[0]!.unitId;
		const lunger = state.enemies[1]!;
		release(lunger);
		lunger.readyAt.lunge = 0;

		const before = runUntil(state, still, (event) => event.type === 'hero-hit');
		expect(before.some((event) => event.type === 'throw')).toBe(true);
		expect(state.hero.focusCount).toBe(0);

		const staggered = run(state, still, snareTuning.hero.hitStaggerMs - 20);
		expect(staggered.some((event) => event.type === 'throw')).toBe(false);
		const after = run(state, still, 100);
		expect(after.some((event) => event.type === 'throw')).toBe(true);
	});

	it('a lunge does not reach Grik standing just past the end of its lane', () => {
		const state = setup(
			'wolves-2',
			[
				{ x: 400, y: 250, facing: 1 },
				{ x: 800, y: 450 }
			],
			{ x: 540, y: 250 }
		);
		const wolf = state.enemies[0]!;
		release(wolf);
		wolf.readyAt.lunge = state.now;

		// The lane is aimed while Grik is in range; he then steps 15 px past its far end.
		runUntil(state, still, (event) => event.type === 'windup');
		const end = wolf.attack!.origin.x + wolf.attack!.length;
		state.hero.x = end + 15;
		const events = run(state, still, 1_300);
		expect(events).toContainEqual({ type: 'strike', unitId: wolf.unitId, pattern: 'lunge' });
		expect(events.some((event) => event.type === 'hero-hit')).toBe(false);
	});

	it('deals damage only through attacks: touching Grik does nothing', () => {
		const state = setup(
			'wolves-2',
			[
				{ x: 400, y: 250 },
				{ x: 800, y: 450 }
			],
			{ x: 400, y: 250 }
		);
		release(state.enemies[0]!);
		const events = run(state, still, 3_000);

		expect(events.some((event) => event.type === 'hero-hit')).toBe(false);
		expect(state.hero.hp).toBe(state.hero.maxHp);
	});

	it('stuns the Boar King when its charge reaches the arena edge, and its cooldown starts after', () => {
		const state = setup('boar-king', [{ x: 500, y: 250, facing: 1 }], { x: 640, y: 250 });
		const boar = state.enemies[0]!;
		release(boar);
		boar.readyAt.charge = 0;

		runUntil(state, { x: 0, y: -1 }, (event) => event.type === 'stunned');
		expect(boar.x).toBeCloseTo(snareTuning.arena.width - snareTuning.arena.padding);
		expect(isStunned(boar, state.now + 2_400)).toBe(true);
		expect(isStunned(boar, state.now + 2_500)).toBe(false);
		// The next charge waits its full 8 s after the stun, not after the wind-up began.
		expect(boar.readyAt.charge).toBe(boar.stunnedUntil + 8_000);
	});

	it('measures an edge stun by the lane pattern that causes it', () => {
		expect(stunLengthMs({ enemyId: 'boar-king' })).toBe(2_500);
		// An enemy with no edge stun has none to measure; 1 ms keeps a ratio from dividing by zero.
		expect(stunLengthMs({ enemyId: 'forest-wolf' })).toBe(1);
	});

	it('enters phase 2 at half HP: faster, charging every 5 s', () => {
		const halfHp = snareTuning.enemies['boar-king'].hp / 2;
		const state = setup('boar-king', [{ x: 520, y: 250, facing: -1, hp: halfHp + 2 }], {
			x: 400,
			y: 250
		});
		const boar = state.enemies[0]!;
		// Not parked: a parked boar counts as stunned, and its cooldowns would wait for that.
		release(boar);

		const events = runUntil(state, still, (event) => event.type === 'phase-two');
		expect(hits(events).at(-1)!.damage).toBe(8);
		expect(boar.hp).toBeLessThanOrEqual(boar.maxHp / 2);
		expect(boar.phase).toBe(2);
		expect(boar.readyAt.charge).toBe(state.now + 5_000);
		expect(state.phaseTwoAt).toBe(state.now);
	});
});

describe('snare battle: phase 2 during an edge stun', () => {
	it('counts the phase-2 charge cooldown from the end of the stun', () => {
		const halfHp = snareTuning.enemies['boar-king'].hp / 2;
		const state = setup('boar-king', [{ x: 520, y: 250, facing: -1, hp: halfHp + 2 }], {
			x: 400,
			y: 250
		});
		const boar = state.enemies[0]!;
		boar.stunnedUntil = state.now + 2_500;

		runUntil(state, still, (event) => event.type === 'phase-two');
		expect(isStunned(boar, state.now)).toBe(true);
		expect(boar.readyAt.charge).toBe(boar.stunnedUntil + 5_000);
	});
});

describe('snare battle: lanes stop at the arena edge', () => {
	it('a lunge toward the wall ends there, so it cannot slide along the wall into Grik', () => {
		const bottom = snareArenaBox.maxY;
		const state = setup(
			'wolves-2',
			[
				{ x: 500, y: bottom - 26, facing: 1 },
				{ x: 100, y: 100 }
			],
			{ x: 560, y: bottom }
		);
		const wolf = state.enemies[0]!;
		release(wolf);
		wolf.readyAt.lunge = state.now;

		runUntil(state, still, (event) => event.type === 'windup');
		// The wall is about 65 px away along the aim, well short of the 160 px lunge.
		expect(wolf.attack!.length).toBeCloseTo(Math.hypot(60, 26), 0);

		// Grik waits further along the wall, past the end of the drawn lane.
		state.hero.x = 640;
		const events = run(state, still, 1_300);
		expect(events).toContainEqual({ type: 'strike', unitId: wolf.unitId, pattern: 'lunge' });
		expect(events.some((event) => event.type === 'hero-hit')).toBe(false);
		expect(wolf.x).toBeLessThanOrEqual(561);
	});
});

describe('snare battle: each enemy’s own attack', () => {
	it('a toad’s spit lands on the spot Grik stood on: stepping out of it is a dodge', () => {
		const place = [
			{ x: 500, y: 250, facing: -1 as const },
			{ x: 800, y: 450 }
		];
		const stays = setup('toads-2', place, { x: 300, y: 250 });
		const steps = setup('toads-2', place, { x: 300, y: 250 });

		for (const state of [stays, steps]) {
			release(state.enemies[0]!);
			state.enemies[0]!.readyAt.spit = state.now;
			runUntil(state, still, (event) => event.type === 'windup');
			expect(circleCentre(state.enemies[0]!.attack!)).toEqual(
				expect.objectContaining({ x: expect.closeTo(300, 5), y: expect.closeTo(250, 5) })
			);
		}

		steps.hero.y = 320;
		const hit = run(stays, still, 900);
		const missed = run(steps, still, 900);

		expect(hit).toContainEqual(expect.objectContaining({ type: 'hero-hit' }));
		expect(missed).toContainEqual(expect.objectContaining({ type: 'strike', pattern: 'spit' }));
		expect(missed.some((event) => event.type === 'hero-hit')).toBe(false);
	});

	it('a toad’s spit on the line does not cut it', () => {
		const state = setup(
			'toads-2',
			[
				{ x: 560, y: 250, facing: -1 },
				{ x: 800, y: 450 }
			],
			{ x: 400, y: 150 }
		);
		runPath(state, [
			{ x: 400, y: 350 },
			{ x: 300, y: 350 },
			{ x: 300, y: 250 }
		]);
		const laid = state.line.points.length;
		release(state.enemies[0]!);
		state.enemies[0]!.readyAt.spit = state.now;

		const events = run(state, still, 1_000);
		expect(events).toContainEqual(expect.objectContaining({ type: 'strike', pattern: 'spit' }));
		expect(events.some((event) => event.type === 'line-cut')).toBe(false);
		expect(state.line.points).toHaveLength(laid);
	});

	it('a thornback boar’s short charge cuts the line it crosses', () => {
		const state = setup('thornback-boar', [{ x: 480, y: 250, facing: -1 }], { x: 400, y: 150 });
		const boar = state.enemies[0]!;
		runPath(state, [
			{ x: 400, y: 350 },
			{ x: 300, y: 350 },
			{ x: 300, y: 250 }
		]);
		release(boar);
		boar.readyAt.charge = state.now;

		runUntil(state, still, (event) => event.type === 'line-cut');
		expect(boar.attack?.pattern.name).toBe('charge');
		expect(state.line.points).toHaveLength(0);
	});

	it('a soldier’s slash cuts a line passing in front of him', () => {
		const state = setup(
			'soldiers-2',
			[
				{ x: 420, y: 250, facing: -1 },
				{ x: 800, y: 450 }
			],
			{ x: 400, y: 150 }
		);
		const soldier = state.enemies[0]!;
		runPath(state, [
			{ x: 400, y: 350 },
			{ x: 360, y: 350 },
			{ x: 360, y: 250 }
		]);
		release(soldier);
		soldier.readyAt.slash = state.now;

		const events = runUntil(state, still, (event) => event.type === 'line-cut');
		expect(events).toContainEqual({ type: 'strike', unitId: soldier.unitId, pattern: 'slash' });
		expect(state.line.points).toHaveLength(0);
	});
});

describe('snare battle: the Sun Crest captain', () => {
	const finisher = snareTuning.enemies['sun-crest-captain'].patterns.find(
		(pattern) => pattern.name === 'finisher'
	)!;

	it('no loop holds him', () => {
		const state = setup('captain', [{ x: 400, y: 250 }], { x: 340, y: 190 });
		const events = runPath(state, loopAround({ x: 400, y: 250 }));

		expect(events.filter((event) => event.type === 'loop-closed')).toHaveLength(1);
		expect(events.some((event) => event.type === 'snared' || event.type === 'bound')).toBe(false);
		expect(isSnared(state.enemies[0]!, state.now)).toBe(false);
	});

	it('every one of his attacks cuts the line', () => {
		for (const pattern of snareTuning.enemies['sun-crest-captain'].patterns) {
			expect(pattern.cutsLine, pattern.name).toBe(true);
		}
	});

	it('lands the finisher once the fight runs long: Grik falls wherever he stands', () => {
		const state = setup('captain', [{ x: 700, y: 250, facing: -1 }], { x: 200, y: 250 });
		const captain = state.enemies[0]!;
		release(captain);
		// Only the finisher, at its own time: nothing else ever reaches Grik.
		captain.readyAt.finisher = finisher.intervalMs;

		runUntil(state, still, (event) => event.type === 'windup', 40_000);
		expect(state.now).toBeGreaterThanOrEqual(finisher.intervalMs);
		// Grik lays a little line, then stands in the far corner.
		const laying = runPath(state, [{ x: 260, y: 330 }]);
		state.hero.x = snareArenaBox.maxX;
		state.hero.y = snareArenaBox.maxY;
		const events = [...laying, ...run(state, still, finisher.windupMs)];

		expect(events).toContainEqual({ type: 'strike', unitId: captain.unitId, pattern: 'finisher' });
		expect(events).toContainEqual({ type: 'line-cut', unitId: captain.unitId });
		expect(events.at(-1)).toEqual({ type: 'defeat' });
		expect(state.outcome).toBe('defeat');
	});
});

describe('snare battle: the whole fight', () => {
	it.each(['thornback-boar', 'toads-2', 'soldiers-2', 'crawlers-3'] as const)(
		'standing still against %s loses, even with three Field Potions',
		(fightId) => {
			const state = createSnareBattle(snareFightSetup(fightId));
			let potions = 3;

			while (!state.outcome && state.now < 120_000) {
				if (potions > 0 && state.hero.maxHp - state.hero.hp >= 8) {
					healSnareHero(state, 8);
					potions -= 1;
				}
				stepSnareBattle(state, { move: still }, frameMs);
			}

			expect(state.outcome).toBe('defeat');
		}
	);

	it('standing still against the Boar King loses, even with all three Field Potions', () => {
		const state = createSnareBattle(snareFightSetup('boar-king'));
		const potion = snareFights['boar-king'].items[0]!;
		let potions = potion.quantity;

		while (!state.outcome && state.now < 120_000) {
			if (potions > 0 && state.hero.maxHp - state.hero.hp >= 8) {
				healSnareHero(state, 8);
				potions -= 1;
			}
			stepSnareBattle(state, { move: still }, frameMs);
		}

		expect(potions).toBe(0);
		expect(state.outcome).toBe('defeat');
	});

	it('moves the target to a living enemy after a kill', () => {
		const state = setup('wolves-2', [
			{ x: 400, y: 250, hp: 1 },
			{ x: 420, y: 260 }
		]);
		state.targetId = state.enemies[0]!.unitId;
		runUntil(state, still, (event) => event.type === 'enemy-defeated');

		expect(state.targetId).toBe(state.enemies[1]!.unitId);
	});

	it('wins once every enemy is down', () => {
		const state = setup('wolves-2', [
			{ x: 400, y: 200, hp: 1 },
			{ x: 400, y: 300, hp: 1 }
		]);
		const events = run(state, still, 3_000);

		expect(events.filter((event) => event.type === 'enemy-defeated')).toHaveLength(2);
		expect(events.at(-1)).toEqual({ type: 'victory' });
		expect(state.outcome).toBe('victory');
	});
});
