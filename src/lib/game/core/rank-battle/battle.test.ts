import { describe, expect, it } from 'vitest';

import {
	createRankBattle,
	cycleRankPin,
	healRankHero,
	isOpen,
	pickAllyTarget,
	pickRankTarget,
	pinRankTarget,
	startRankBattle,
	stepRankBattle,
	type RankBattleSetup,
	type RankBattleState,
	type RankEvent,
	type RankInput
} from '$lib/game/core/rank-battle/battle';
import { stepSpot, type Lane, type Rank, type Spot } from '$lib/game/core/rank-battle/board';
import { rankTuning, type RankEnemyId } from '$lib/game/core/rank-battle/tuning';

const idle: RankInput = { press: null, held: null, snare: false };
const press = (direction: RankInput['press']): RankInput => ({ ...idle, press: direction });
const hold = (direction: RankInput['held']): RankInput => ({ ...idle, held: direction });
/** A key going down, as the scene reports it: pressed and held on the same frame. */
const keyDown = (direction: RankInput['press']): RankInput => ({
	...idle,
	press: direction,
	held: direction
});
const snare: RankInput = { ...idle, snare: true };

const wolf = rankTuning.foes['forest-wolf'];
const boar = rankTuning.foes['thornback-boar'];
const toad = rankTuning.foes['mist-toad'];

const ours = (lane: Lane, rank: Rank): Spot => ({ side: 'ours', lane, rank });
const foe = (enemyId: RankEnemyId, lane: Lane, rank: Rank = 'front') => ({ enemyId, lane, rank });

function fight(foes: RankBattleSetup['foes'], ally = false, hp = 99): RankBattleState {
	const state = createRankBattle({ foes, ally, hero: { hp, maxHp: hp, attack: 4, defense: 0 } });
	// These tests exercise a fight already under way; the opening has its own tests below.
	startRankBattle(state);
	return state;
}

/** Runs the fight on 10 ms frames for `ms`, keeping the same input, and returns every event. */
function run(state: RankBattleState, ms: number, input: RankInput = idle): RankEvent[] {
	const events: RankEvent[] = [];
	for (let elapsed = 0; elapsed < ms; elapsed += 10) {
		events.push(...stepRankBattle(state, input, 10));
	}
	return events;
}

/** Runs until `done` holds, failing the test if it never does. */
function runUntil(state: RankBattleState, done: (events: RankEvent[]) => boolean, limit = 10_000) {
	for (let elapsed = 0; elapsed < limit; elapsed += 10) {
		const events = stepRankBattle(state, idle, 10);
		if (done(events)) return events;
	}
	throw new Error('the fight never got there');
}

const windup = (events: RankEvent[]) => events.some((event) => event.type === 'windup');
const strike = (events: RankEvent[]) => events.some((event) => event.type === 'strike');

/** Keeps Grik from throwing, so a test can watch one thing at a time. */
function disarm(state: RankBattleState) {
	state.hero.nextThrowAt = Number.POSITIVE_INFINITY;
}

describe('steps', () => {
	it('moves one spot per press, and the hero stands there at once', () => {
		const state = fight([foe('forest-wolf', 0)]);
		expect(state.hero.spot).toEqual(ours(1, 'front'));

		stepRankBattle(state, press('up'), 10);
		expect(state.hero.spot).toEqual(ours(2, 'front'));

		run(state, rankTuning.hero.stepMs);
		stepRankBattle(state, press('left'), 10);
		expect(state.hero.spot).toEqual(ours(2, 'back'));
	});

	it('stays on the hunters side of the stage', () => {
		expect(stepSpot(ours(2, 'front'), 'up')).toBeNull();
		expect(stepSpot(ours(0, 'front'), 'down')).toBeNull();
		expect(stepSpot(ours(1, 'front'), 'right')).toBeNull();
		expect(stepSpot(ours(1, 'back'), 'left')).toBeNull();
	});

	it('moves one spot for a key held shorter than the repeat delay', () => {
		const state = fight([foe('forest-wolf', 0)]);
		state.hero.spot = ours(0, 'front');

		stepRankBattle(state, keyDown('up'), 10);
		run(state, rankTuning.hero.repeatDelayMs - 10, hold('up'));

		expect(state.hero.spot.lane).toBe(1);
	});

	it('repeats a held key after the delay, then on the step time', () => {
		const state = fight([foe('forest-wolf', 0)]);
		state.hero.spot = ours(0, 'front');

		stepRankBattle(state, keyDown('up'), 10);
		run(state, rankTuning.hero.repeatDelayMs, hold('up'));
		expect(state.hero.spot.lane).toBe(2);

		state.hero.spot = ours(0, 'front');
		run(state, rankTuning.hero.stepMs - 10, hold('up'));
		expect(state.hero.spot.lane).toBe(0);
		run(state, 10, hold('up'));
		expect(state.hero.spot.lane).toBe(1);
	});

	it('starts the delay over for another key', () => {
		const state = fight([foe('forest-wolf', 0)]);

		stepRankBattle(state, keyDown('up'), 10);
		run(state, rankTuning.hero.repeatDelayMs - 50, hold('up'));
		run(state, rankTuning.hero.repeatDelayMs, hold('down'));
		expect(state.hero.spot.lane).toBe(2);
		run(state, 10, hold('down'));
		expect(state.hero.spot.lane).toBe(1);
	});

	it('buffers one press made during a step', () => {
		const state = fight([foe('forest-wolf', 0)]);

		stepRankBattle(state, press('up'), 10);
		stepRankBattle(state, press('left'), 10);
		stepRankBattle(state, press('down'), 10);
		expect(state.hero.spot).toEqual(ours(2, 'front'));
		run(state, rankTuning.hero.stepMs);
		// The last press wins, and only it runs.
		expect(state.hero.spot).toEqual(ours(1, 'front'));
		run(state, 500);
		expect(state.hero.spot).toEqual(ours(1, 'front'));
	});

	it('cannot enter a spot held by the ally', () => {
		const state = fight([foe('forest-wolf', 0)], true);
		state.hero.spot = ours(2, 'front');

		stepRankBattle(state, press('left'), 10);

		expect(state.hero.spot).toEqual(ours(2, 'front'));
	});

	it('cannot enter a spot a snare holds a beast on', () => {
		const state = fight([foe('forest-wolf', 1)]);
		Object.assign(state.foes[0]!, { stage: 'held', spot: ours(2, 'front'), stageEndsAt: 9_999 });

		stepRankBattle(state, press('up'), 10);

		expect(state.hero.spot).toEqual(ours(1, 'front'));
	});
});

describe('spears', () => {
	it('starts throwing after standing still, then on the interval', () => {
		const state = fight([foe('thornback-boar', 1)]);
		const { throwDelayMs, throwIntervalMs } = rankTuning.hero;

		expect(run(state, throwDelayMs - 10).filter((event) => event.type === 'throw')).toEqual([]);
		expect(run(state, 10).filter((event) => event.type === 'throw')).toHaveLength(1);
		expect(run(state, throwIntervalMs - 10).filter((event) => event.type === 'throw')).toEqual([]);
		expect(run(state, 10).filter((event) => event.type === 'throw')).toHaveLength(1);
	});

	it('starts over after a step', () => {
		const state = fight([foe('thornback-boar', 1)]);

		run(state, 200);
		stepRankBattle(state, press('up'), 10);

		const early = run(state, rankTuning.hero.throwDelayMs - 10);
		expect(early.filter((event) => event.type === 'throw')).toEqual([]);
		expect(run(state, 10).filter((event) => event.type === 'throw')).toHaveLength(1);
	});

	it('never come sooner for stepping after every throw', () => {
		const state = fight([foe('thornback-boar', 1)]);
		state.foes[0]!.readyAt = Number.POSITIVE_INFINITY;
		const thrownAt: number[] = [];
		let direction: 'up' | 'down' = 'down';
		let input = idle;

		for (let elapsed = 0; elapsed < 6_000; elapsed += 10) {
			const threw = stepRankBattle(state, input, 10).some((event) => event.type === 'throw');
			input = idle;
			if (threw) {
				thrownAt.push(state.now);
				direction = direction === 'up' ? 'down' : 'up';
				input = press(direction);
			}
		}

		const gaps = thrownAt.slice(1).map((at, index) => at - thrownAt[index]!);
		expect(gaps.length).toBeGreaterThan(5);
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(rankTuning.hero.throwIntervalMs);
	});

	it('does the hero attack when it lands', () => {
		const state = fight([foe('thornback-boar', 1)]);

		run(state, rankTuning.hero.throwDelayMs + rankTuning.shotMs + 20);

		expect(state.foes[0]!.hp).toBe(boar.hp - 4);
	});

	it('wins the fight once every foe is down', () => {
		const state = fight([foe('mist-toad', 1, 'back')]);
		state.foes[0]!.hp = 1;

		const events = run(state, 1_000);

		expect(events.some((event) => event.type === 'foe-defeated')).toBe(true);
		expect(state.outcome).toBe('victory');
		expect(stepRankBattle(state, idle, 10)).toEqual([]);
	});

	it('are wasted if their foe falls while they are still in the air', () => {
		const state = fight([foe('forest-wolf', 1), foe('forest-wolf', 2)]);
		run(state, rankTuning.hero.throwDelayMs + 10);
		expect(state.shots).toHaveLength(1);
		state.foes[0]!.hp = 0;

		const events = run(state, rankTuning.shotMs);

		expect(state.shots).toEqual([]);
		expect(events.filter((event) => event.type === 'foe-hit')).toEqual([]);
	});
});

describe('healing', () => {
	it('gives back HP up to the maximum and never takes any', () => {
		const state = fight([foe('forest-wolf', 0)], false, 20);
		state.hero.hp = 5;

		expect(healRankHero(state, 8)).toBe(8);
		expect(healRankHero(state, 30)).toBe(7);
		expect(state.hero.hp).toBe(20);
		expect(healRankHero(state, -5)).toBe(0);
		expect(state.hero.hp).toBe(20);
	});
});

describe('who can be hit', () => {
	it('covers a back-rank foe while a living foe stands at home in front of it', () => {
		const state = fight([foe('thornback-boar', 1), foe('mist-toad', 1, 'back')]);
		const [front, back] = state.foes;

		expect(isOpen(state, front!)).toBe(true);
		expect(isOpen(state, back!)).toBe(false);

		front!.hp = 0;
		expect(isOpen(state, back!)).toBe(true);
	});

	it('leaves a back-rank foe open in an empty lane', () => {
		const state = fight([foe('thornback-boar', 1), foe('mist-toad', 2, 'back')]);

		expect(isOpen(state, state.foes[1]!)).toBe(true);
	});

	it('does not count a front foe that is out or held as cover', () => {
		const state = fight([foe('forest-wolf', 1), foe('mist-toad', 1, 'back')]);
		const [front, back] = state.foes;

		for (const stage of ['run', 'recovery', 'held', 'return'] as const) {
			front!.stage = stage;
			expect(isOpen(state, front!), stage).toBe(true);
			expect(isOpen(state, back!), stage).toBe(true);
		}
		front!.stage = 'windup';
		expect(isOpen(state, back!)).toBe(false);
	});
});

describe('targeting', () => {
	const hold = (state: RankBattleState, index: number, spot: Spot) => {
		Object.assign(state.foes[index]!, { stage: 'held', spot, stageEndsAt: 9_999 });
	};

	it('takes the first open foe in the hero lane, then the nearest lane', () => {
		const state = fight([foe('forest-wolf', 0), foe('forest-wolf', 1)]);
		expect(pickRankTarget(state)).toBe(state.foes[1]);

		state.foes[1]!.hp = 0;
		expect(pickRankTarget(state)).toBe(state.foes[0]);
	});

	it('prefers a held foe in another lane', () => {
		const state = fight([foe('forest-wolf', 0), foe('forest-wolf', 1)]);
		hold(state, 0, ours(0, 'front'));

		expect(pickRankTarget(state)).toBe(state.foes[0]);
	});

	it('takes the pinned foe over the one in the hero lane', () => {
		const state = fight([foe('forest-wolf', 0), foe('thornback-boar', 1)]);
		pinRankTarget(state, state.foes[0]!.unitId);

		expect(pickRankTarget(state)).toBe(state.foes[0]);
	});

	it('cannot pin a covered foe', () => {
		const state = fight([foe('forest-wolf', 0), foe('mist-toad', 0, 'back')]);

		pinRankTarget(state, state.foes[1]!.unitId);

		expect(state.pinnedId).toBeNull();
	});

	it('drops the pin once its foe is covered again', () => {
		const state = fight([foe('forest-wolf', 0), foe('mist-toad', 0, 'back')]);
		disarm(state);
		const [wolfFoe, toadFoe] = state.foes;
		Object.assign(wolfFoe!, { stage: 'recovery', spot: ours(0, 'front'), stageEndsAt: 100 });
		pinRankTarget(state, toadFoe!.unitId);
		expect(state.pinnedId).toBe(toadFoe!.unitId);

		run(state, 100 + rankTuning.returnMs + 10);

		expect(wolfFoe!.stage).toBe('home');
		expect(state.pinnedId).toBeNull();
	});

	it('drops the pin when a beast is caught, so spears go to the held one', () => {
		const state = fight([foe('forest-wolf', 1), foe('forest-wolf', 2)]);
		disarm(state);
		pinRankTarget(state, state.foes[1]!.unitId);
		runUntil(state, windup);
		stepRankBattle(state, snare, 10);
		stepRankBattle(state, press('down'), 10);

		run(state, wolf.windupMs + rankTuning.runMs);

		expect(state.foes[0]!.stage).toBe('held');
		expect(state.pinnedId).toBeNull();
		expect(pickRankTarget(state)).toBe(state.foes[0]);
	});

	it('cycles the pin along the open foes', () => {
		const state = fight([
			foe('forest-wolf', 0),
			foe('forest-wolf', 1),
			foe('mist-toad', 0, 'back')
		]);

		cycleRankPin(state, 1);
		expect(pickRankTarget(state)).toBe(state.foes[0]);
		cycleRankPin(state, 1);
		expect(pickRankTarget(state)).toBe(state.foes[1]);
		cycleRankPin(state, -1);
		expect(pickRankTarget(state)).toBe(state.foes[0]);
	});
});

describe('wind-ups', () => {
	it('lights the hero spot when a lunge or a spit starts, and both lane spots for a charge', () => {
		for (const [enemyId, lit] of [
			['forest-wolf', [ours(1, 'front')]],
			['mist-toad', [ours(1, 'front')]],
			['thornback-boar', [ours(1, 'front'), ours(1, 'back')]]
		] as const) {
			const state = fight([foe(enemyId, 1, enemyId === 'mist-toad' ? 'back' : 'front')]);
			disarm(state);
			runUntil(state, windup);

			expect(state.foes[0]!.lit, enemyId).toEqual(lit);
		}
	});

	it('start with the foe that has been ready longest', () => {
		const state = fight([foe('forest-wolf', 0), foe('forest-wolf', 2)]);
		// Both are ready by the time the gap since the last wind-up has passed.
		state.lastWindupAt = 0;
		state.foes[0]!.readyAt = 200;
		state.foes[1]!.readyAt = 100;

		expect(runUntil(state, windup)).toContainEqual({
			type: 'windup',
			unitId: state.foes[1]!.unitId
		});
	});

	it('spaces wind-ups and lets only one beast out at a time', () => {
		const state = fight(
			[foe('forest-wolf', 0), foe('forest-wolf', 2), foe('mist-toad', 1, 'back')],
			false,
			999
		);
		disarm(state);
		const started: number[] = [];
		let most = 0;

		for (let elapsed = 0; elapsed < 30_000; elapsed += 10) {
			if (windup(stepRankBattle(state, idle, 10))) started.push(state.now);
			most = Math.max(
				most,
				state.foes.filter((each) => each.enemyId === 'forest-wolf' && each.stage !== 'home').length
			);
		}

		expect(most).toBe(1);
		expect(started.length).toBeGreaterThan(5);
		for (let index = 1; index < started.length; index += 1) {
			expect(started[index]! - started[index - 1]!).toBeGreaterThanOrEqual(rankTuning.windupGapMs);
		}
	});
});

describe('beasts', () => {
	it('hurts the hero who is still on a lit spot when it arrives, then runs home', () => {
		const state = fight([foe('forest-wolf', 1)]);
		disarm(state);
		runUntil(state, windup);

		run(state, wolf.windupMs);
		expect(state.hero.hp).toBe(99);
		run(state, rankTuning.runMs);

		expect(state.hero.hp).toBe(99 - wolf.damage);
		expect(state.foes[0]!.stage).toBe('return');
		run(state, rankTuning.returnMs);
		expect(state.foes[0]!.stage).toBe('home');
		expect(state.foes[0]!.spot).toEqual(state.foes[0]!.home);
	});

	it('misses a hero who steps off, stands there for its recovery and runs home', () => {
		const state = fight([foe('forest-wolf', 1)]);
		disarm(state);
		runUntil(state, windup);
		stepRankBattle(state, press('up'), 10);

		run(state, wolf.windupMs + rankTuning.runMs);

		expect(state.hero.hp).toBe(99);
		expect(state.foes[0]!.stage).toBe('recovery');
		expect(state.foes[0]!.spot).toEqual(ours(1, 'front'));
		// The beast holds its spot against the hero.
		stepRankBattle(state, press('down'), 10);
		expect(state.hero.spot).toEqual(ours(2, 'front'));
	});

	it('is held by a snare on a lit spot when it finds no hero there', () => {
		const state = fight([foe('forest-wolf', 1)]);
		disarm(state);
		runUntil(state, windup);
		stepRankBattle(state, snare, 10);
		stepRankBattle(state, press('up'), 10);

		const events = run(state, wolf.windupMs + rankTuning.runMs);

		expect(events).toContainEqual({ type: 'held', unitId: state.foes[0]!.unitId });
		expect(state.foes[0]!.stage).toBe('held');
		expect(state.foes[0]!.spot).toEqual(ours(1, 'front'));
		expect(state.traps).toEqual([]);

		expect(run(state, wolf.heldMs - 100).filter((event) => event.type === 'windup')).toEqual([]);
		expect(state.foes[0]!.stage).toBe('held');
		run(state, 100 + rankTuning.returnMs);
		expect(state.foes[0]!.stage).toBe('home');
		// It starts its normal wait from home.
		expect(state.foes[0]!.readyAt - state.now).toBeGreaterThan(wolf.intervalMs - 100);
	});

	it('is not held while the hero still stands on a lit spot', () => {
		const state = fight([foe('thornback-boar', 1)]);
		disarm(state);
		runUntil(state, windup);
		stepRankBattle(state, snare, 10);
		stepRankBattle(state, press('left'), 10);

		run(state, boar.windupMs + rankTuning.runMs);

		expect(state.hero.hp).toBe(99 - boar.damage);
		expect(state.foes[0]!.stage).toBe('return');
		expect(state.traps).toHaveLength(1);
	});

	it('takes plain damage in its recovery, from any lane', () => {
		const state = fight([foe('thornback-boar', 1)]);
		Object.assign(state.foes[0]!, {
			stage: 'recovery',
			spot: ours(1, 'front'),
			stageEndsAt: 9_999,
			readyAt: 9_999
		});
		state.hero.spot = ours(2, 'back');

		const events = run(state, rankTuning.hero.throwDelayMs + rankTuning.shotMs + 20);

		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: state.foes[0]!.unitId,
			damage: 4,
			flank: false
		});
	});

	it('a charge is held by a snare on either lit spot, and ends on the far one without', () => {
		const held = fight([foe('thornback-boar', 1)]);
		disarm(held);
		held.hero.spot = ours(1, 'back');
		runUntil(held, windup);
		stepRankBattle(held, snare, 10);
		stepRankBattle(held, press('up'), 10);
		run(held, boar.windupMs + rankTuning.runMs);
		expect(held.foes[0]!.spot).toEqual(ours(1, 'back'));
		expect(held.foes[0]!.stage).toBe('held');

		const free = fight([foe('thornback-boar', 1)]);
		disarm(free);
		runUntil(free, windup);
		stepRankBattle(free, press('up'), 10);
		run(free, boar.windupMs + rankTuning.runMs);
		expect(free.foes[0]!.spot).toEqual(ours(1, 'back'));
		expect(free.foes[0]!.stage).toBe('recovery');
	});

	it('runs for the spot it will land on, and turns with Grik on the way', () => {
		const state = fight([foe('thornback-boar', 1)]);
		disarm(state);
		state.hero.spot = ours(1, 'back');
		runUntil(state, strike);
		expect(state.foes[0]!.spot).toEqual(ours(1, 'back'));

		stepRankBattle(state, press('right'), 10);
		expect(state.foes[0]!.stage).toBe('run');
		expect(state.foes[0]!.spot).toEqual(ours(1, 'front'));

		stepRankBattle(state, snare, 10);
		stepRankBattle(state, press('up'), 200);
		run(state, 50);
		expect(state.foes[0]!.spot).toEqual(ours(1, 'front'));
	});

	it('a charge does not end on the ally', () => {
		const state = fight([foe('thornback-boar', 2)], true);
		disarm(state);
		state.ally!.nextShotAt = Number.POSITIVE_INFINITY;
		state.hero.spot = ours(2, 'front');
		runUntil(state, windup);
		stepRankBattle(state, press('down'), 10);

		run(state, boar.windupMs + rankTuning.runMs);

		expect(state.foes[0]!.spot).toEqual(ours(2, 'front'));
	});

	it('takes triple damage from a hero in another lane while held, and plain from its own', () => {
		for (const [lane, damage] of [
			[2, 12],
			[1, 4]
		] as const) {
			const state = fight([foe('thornback-boar', 1)]);
			Object.assign(state.foes[0]!, {
				stage: 'held',
				spot: ours(1, 'front'),
				stageEndsAt: 9_999,
				readyAt: 9_999
			});
			state.hero.spot = ours(lane, 'back');

			const events = run(state, rankTuning.hero.throwDelayMs + rankTuning.shotMs + 20);

			expect(events).toContainEqual({
				type: 'foe-hit',
				unitId: state.foes[0]!.unitId,
				damage,
				flank: damage === 12
			});
		}
	});
});

describe('the toad', () => {
	it('spits on the lit spot without leaving its rank or springing a snare', () => {
		const state = fight([foe('mist-toad', 1, 'back')]);
		disarm(state);
		runUntil(state, windup);
		stepRankBattle(state, snare, 10);

		const events = runUntil(state, strike);

		expect(events.some((event) => event.type === 'hero-hit')).toBe(true);
		expect(state.hero.hp).toBe(99 - toad.damage);
		expect(state.foes[0]!.stage).toBe('home');
		expect(state.traps).toHaveLength(1);
	});

	it('misses a hero who steps away', () => {
		const state = fight([foe('mist-toad', 1, 'back')]);
		disarm(state);
		runUntil(state, windup);
		stepRankBattle(state, press('up'), 10);

		runUntil(state, strike);

		expect(state.hero.hp).toBe(99);
	});

	it('names the lit spot on the strike, wherever the hero has gone', () => {
		const state = fight([foe('mist-toad', 1, 'back')]);
		disarm(state);
		runUntil(state, windup);
		stepRankBattle(state, press('up'), 10);

		const events = runUntil(state, strike);

		expect(events).toContainEqual({
			type: 'strike',
			unitId: state.foes[0]!.unitId,
			spot: ours(1, 'front')
		});
	});

	it('waits while the hero has no free spot to step to', () => {
		// Boxed in at the far front: Drogg behind him, a held boar on the other side.
		const state = fight([foe('thornback-boar', 1), foe('mist-toad', 1, 'back')], true);
		disarm(state);
		state.hero.spot = ours(2, 'front');
		Object.assign(state.foes[0]!, { stage: 'held', spot: ours(1, 'front'), stageEndsAt: 5_000 });

		expect(run(state, 4_900).filter((event) => event.type === 'windup')).toEqual([]);

		expect(runUntil(state, windup)).toContainEqual({
			type: 'windup',
			unitId: state.foes[1]!.unitId
		});
	});

	it('waits while the only spot to step to is lit', () => {
		const state = fight([foe('forest-wolf', 1), foe('mist-toad', 1, 'back')], true);
		disarm(state);
		// The wolf lights the middle front, and Grik steps up to the far front beside Drogg.
		runUntil(state, windup);
		stepRankBattle(state, press('up'), 10);

		const events = run(state, wolf.windupMs - 20);
		expect(state.foes[0]!.stage).toBe('windup');
		expect(events.filter((event) => event.type === 'windup')).toEqual([]);

		expect(runUntil(state, windup)).toContainEqual({
			type: 'windup',
			unitId: state.foes[1]!.unitId
		});
		expect(state.foes[0]!.stage).not.toBe('recovery');
	});
});

describe('snares', () => {
	it('carries three, one per spot, and gets one back on the refill time', () => {
		const state = fight([foe('forest-wolf', 0)]);
		disarm(state);
		const { slots, refillMs, lastsMs } = rankTuning.snare;

		stepRankBattle(state, snare, 10);
		stepRankBattle(state, snare, 10);
		expect(state.snares).toBe(slots - 1);
		expect(state.traps).toHaveLength(1);

		run(state, lastsMs);
		expect(state.traps).toEqual([]);
		run(state, refillMs - lastsMs);
		expect(state.snares).toBe(slots);
		expect(state.refillAt).toBeNull();
	});

	it('gets spent snares back one at a time', () => {
		const state = fight([foe('forest-wolf', 0)]);
		disarm(state);
		const { slots, refillMs } = rankTuning.snare;

		stepRankBattle(state, snare, 10);
		stepRankBattle(state, press('up'), 10);
		stepRankBattle(state, snare, 10);
		expect(state.snares).toBe(slots - 2);

		run(state, refillMs - 20);
		expect(state.snares).toBe(slots - 1);
		run(state, refillMs - 10);
		expect(state.snares).toBe(slots - 1);
		run(state, 10);
		expect(state.snares).toBe(slots);
	});

	it('stays on the spot the hero was on when he steps on the same frame', () => {
		const state = fight([foe('forest-wolf', 0)]);

		stepRankBattle(state, { ...keyDown('up'), snare: true }, 10);

		expect(state.hero.spot).toEqual(ours(2, 'front'));
		expect(state.traps.map((trap) => trap.spot)).toEqual([ours(1, 'front')]);
	});

	it('does nothing with none carried', () => {
		const state = fight([foe('forest-wolf', 0)]);
		state.snares = 0;

		expect(stepRankBattle(state, snare, 10)).toEqual([]);
		expect(state.traps).toEqual([]);
	});

	it('reports a held beast breaking free on the snare’s spot', () => {
		const state = fight([foe('forest-wolf', 1)]);
		disarm(state);
		runUntil(state, windup);
		stepRankBattle(state, snare, 10);
		stepRankBattle(state, press('up'), 10);
		run(state, wolf.windupMs + rankTuning.runMs);
		expect(state.foes[0]!.stage).toBe('held');
		expect(state.foes[0]!.spot).toEqual(ours(1, 'front'));

		const events = runUntil(state, (frame) => frame.some((event) => event.type === 'snare-broken'));

		expect(events).toEqual([
			{
				type: 'snare-broken',
				unitId: state.foes[0]!.unitId,
				spot: ours(1, 'front'),
				heldBeast: true
			}
		]);
		expect(state.foes[0]!.stage).toBe('return');
	});

	it('a trap that simply expires is not a broken snare', () => {
		const state = fight([foe('forest-wolf', 1)]);
		disarm(state);
		state.foes[0]!.readyAt = Number.POSITIVE_INFINITY;
		stepRankBattle(state, snare, 10);
		const expiresAt = state.traps[0]!.expiresAt;

		const events = run(state, expiresAt - state.now + 100);

		expect(events.some((event) => event.type === 'snare-broken')).toBe(false);
		expect(state.traps).toEqual([]);
	});
});

describe('a hit', () => {
	it('staggers the hero: no steps, snares or throws', () => {
		const state = fight([foe('mist-toad', 1, 'back')]);
		runUntil(state, (events) => events.some((event) => event.type === 'hero-hit'));
		const before = state.snares;

		const events = run(state, rankTuning.hero.staggerMs - 10, {
			press: 'up',
			held: 'up',
			snare: true
		});

		expect(state.hero.spot).toEqual(ours(1, 'front'));
		expect(state.snares).toBe(before);
		expect(events.filter((event) => event.type === 'throw')).toEqual([]);
		run(state, 20, hold('up'));
		expect(state.hero.spot).toEqual(ours(2, 'front'));
	});

	it('ends the fight when it takes the last HP', () => {
		const state = fight([foe('mist-toad', 1, 'back')], false, 1);
		disarm(state);

		runUntil(state, (events) => events.some((event) => event.type === 'defeat'));

		expect(state.hero.hp).toBe(0);
		expect(state.outcome).toBe('defeat');
	});
});

describe('the ally', () => {
	it('stands in the far back rank and shoots on his interval', () => {
		const state = fight([foe('thornback-boar', 1)], true);
		disarm(state);

		expect(state.ally!.spot).toEqual(ours(2, 'back'));
		run(state, rankTuning.ally.intervalMs + rankTuning.shotMs + 20);

		expect(state.foes[0]!.hp).toBe(boar.hp - rankTuning.ally.damage);
	});

	it('shoots the held foe first, then a covered back-rank foe, then the nearest open one', () => {
		const state = fight(
			[foe('thornback-boar', 1), foe('forest-wolf', 0), foe('mist-toad', 1, 'back')],
			true
		);
		const [boarFoe, wolfFoe, toadFoe] = state.foes;

		expect(pickAllyTarget(state)).toBe(toadFoe);
		Object.assign(wolfFoe!, { stage: 'held', spot: ours(0, 'front') });
		expect(pickAllyTarget(state)).toBe(wolfFoe);
		wolfFoe!.hp = 0;
		toadFoe!.hp = 0;
		expect(pickAllyTarget(state)).toBe(boarFoe);
	});

	it('has no target in a fight without him', () => {
		expect(pickAllyTarget(fight([foe('forest-wolf', 0)]))).toBeNull();
	});

	it('flanks a foe held outside his lane', () => {
		const state = fight([foe('thornback-boar', 1)], true);
		disarm(state);
		Object.assign(state.foes[0]!, {
			stage: 'held',
			spot: ours(1, 'front'),
			stageEndsAt: 9_999,
			readyAt: 9_999
		});

		const events = run(state, rankTuning.ally.intervalMs + rankTuning.shotMs + 20);

		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: state.foes[0]!.unitId,
			damage: rankTuning.ally.damage * rankTuning.flankMultiplier,
			flank: true
		});
	});
});
