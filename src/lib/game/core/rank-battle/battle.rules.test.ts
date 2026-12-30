import { describe, expect, it } from 'vitest';

import { startFleeChannel } from '$lib/game/core/battle-presentation';
import {
	callRankAlly,
	createRankBattle,
	cycleRankAllyOrder,
	healRankHero,
	isShieldUp,
	pickAllyTarget,
	pinRankTarget,
	rankLessonSteps,
	setRankAllyOrder,
	startRankBattle,
	stepRankBattle,
	type RankBattleSetup,
	type RankBattleState,
	type RankEvent,
	type RankFoeSetup,
	type RankInput
} from '$lib/game/core/rank-battle/battle';
import { stepRankFrame } from '$lib/game/core/rank-battle/encounter';
import type { Lane, Rank, Spot } from '$lib/game/core/rank-battle/board';
import { rankTuning, type RankEnemyId } from '$lib/game/core/rank-battle/tuning';

const idle: RankInput = { press: null, held: null, snare: false };
const snare: RankInput = { ...idle, snare: true };
const press = (direction: RankInput['press']): RankInput => ({ ...idle, press: direction });
const hold = (direction: RankInput['held']): RankInput => ({ ...idle, held: direction });

const ours = (lane: Lane, rank: Rank): Spot => ({ side: 'ours', lane, rank });

function foe(
	enemyId: RankEnemyId,
	lane: Lane,
	rank: Rank = 'front',
	overrides: Partial<RankFoeSetup> = {}
): RankFoeSetup {
	return { enemyId, lane, rank, ...overrides };
}

type SetupInput = Omit<RankBattleSetup, 'hero'> & { hero?: RankBattleSetup['hero'] };

function make(setup: SetupInput, { started = true }: { started?: boolean } = {}): RankBattleState {
	const state = createRankBattle({
		...setup,
		hero: setup.hero ?? { hp: 100, maxHp: 100, attack: 4, defense: 0 }
	});
	if (started) startRankBattle(state);
	return state;
}

function step(state: RankBattleState, input: RankInput = idle, deltaMs = 10): RankEvent[] {
	return stepRankBattle(state, input, deltaMs);
}

function run(
	state: RankBattleState,
	ms: number,
	input: RankInput = idle,
	stepMs = 10
): RankEvent[] {
	const events: RankEvent[] = [];
	for (let elapsed = 0; elapsed < ms; elapsed += stepMs) {
		events.push(...step(state, input, stepMs));
	}
	return events;
}

function untilState(
	state: RankBattleState,
	done: () => boolean,
	input: RankInput = idle,
	limit = 15_000,
	stepMs = 10
): RankEvent[] {
	const events: RankEvent[] = [];
	for (let elapsed = 0; elapsed < limit; elapsed += stepMs) {
		events.push(...step(state, input, stepMs));
		if (done()) return events;
	}
	throw new Error('the fight never got there');
}

/** Stops the hero, allies or foes acting, for a test that drives one thing at a time. */
function disarmHero(state: RankBattleState) {
	state.hero.nextThrowAt = Number.POSITIVE_INFINITY;
}

function disarm(state: RankBattleState) {
	disarmHero(state);
	for (const ally of state.allies) ally.nextShotAt = Number.POSITIVE_INFINITY;
}

function freezeFoes(state: RankBattleState) {
	for (const each of state.foes) each.readyAt = Number.POSITIVE_INFINITY;
}

function landShot(
	state: RankBattleState,
	{ by = 'hero', from, unitId }: { by?: 'hero' | 'ally'; from?: Spot; unitId?: string } = {}
): RankEvent[] {
	const shotBy = by;
	const origin = from ?? (shotBy === 'hero' ? state.hero.spot : state.allies[0]!.spot);
	const targetId = unitId ?? state.foes[0]!.unitId;
	state.shots.push({ by: shotBy, from: origin, targetId, firedAt: state.now, landsAt: state.now });
	return step(state);
}

describe('the new enemies', () => {
	it('carries the starting numbers in tuning', () => {
		expect(rankTuning.foes['forest-wolf']).toMatchObject({
			hp: 120,
			damage: 5,
			attack: 'lunge',
			heldMs: 3_500
		});
		expect(rankTuning.foes['thornback-boar']).toMatchObject({
			hp: 180,
			damage: 9,
			attack: 'charge',
			heldMs: 3_000
		});
		expect(rankTuning.foes['mist-toad']).toMatchObject({
			hp: 50,
			damage: 10,
			attack: 'spit'
		});
		expect(rankTuning.foes['tunnel-crawler']).toMatchObject({
			hp: 210,
			damage: 12,
			attack: 'lunge',
			heldMs: 3_000
		});
		expect(rankTuning.foes['tunnel-crawler'].windupMs).toBeLessThan(
			rankTuning.foes['forest-wolf'].windupMs
		);
		expect(rankTuning.foes['human-soldier']).toMatchObject({
			hp: 220,
			damage: 11,
			shield: true,
			heldMs: 2_500
		});
		expect(rankTuning.foes['boar-king']).toMatchObject({
			hp: 1_200,
			damage: 14,
			attack: 'charge',
			heldMs: 3_000,
			phaseTwo: { heldMs: 2_000 }
		});
		expect(rankTuning.foes['sun-crest-captain']).toMatchObject({
			hp: 999,
			damage: 30,
			snareProof: true,
			finisher: { atMs: 25_000 }
		});
	});

	it('takes a per-foe HP and damage override from the setup', () => {
		const state = make({
			foes: [foe('forest-wolf', 1, 'front', { hp: 140, damage: 4 })],
			hero: { hp: 100, maxHp: 100, attack: 4, defense: 0 }
		});
		const wolf = state.foes[0]!;

		expect(wolf).toMatchObject({ hp: 140, maxHp: 140, damage: 4 });

		const events = untilState(state, () => state.hero.hp < 100);
		expect(events).toContainEqual({ type: 'hero-hit', unitId: wolf.unitId, damage: 4 });
	});
});

describe('the still opening', () => {
	it('holds the clock, throws, wind-ups and snares until a fresh step', () => {
		const state = make({ foes: [foe('forest-wolf', 1)] }, { started: false });
		const startSpot = state.hero.spot;

		const events = [...run(state, 10_000, idle)];
		events.push(...step(state, snare));
		events.push(...run(state, 5_000, hold('up')));

		expect(state.started).toBe(false);
		expect(state.now).toBe(0);
		expect(state.hero.spot).toEqual(startSpot);
		expect(state.snares).toBe(rankTuning.snare.slots);
		expect(state.traps).toEqual([]);
		expect(state.foes[0]).toMatchObject({ stage: 'home', hp: 120 });
		expect(state.shots).toEqual([]);
		expect(events).toEqual([]);
	});

	it('does not start on a fresh press that cannot step', () => {
		const state = make({ foes: [foe('forest-wolf', 1)] }, { started: false });

		expect(step(state, press('right'))).toEqual([]);
		expect(state.started).toBe(false);
		expect(state.now).toBe(0);
		expect(state.hero.spot).toEqual(ours(1, 'front'));
	});

	it('does not set or spend a snare on the frame the first step starts the clock', () => {
		const state = make({ foes: [foe('forest-wolf', 1)] }, { started: false });

		step(state, { press: 'up', held: 'up', snare: true });

		expect(state.started).toBe(true);
		expect(state.hero.spot).toEqual(ours(2, 'front'));
		expect(state.snares).toBe(rankTuning.snare.slots);
		expect(state.traps).toEqual([]);

		step(state, snare);
		expect(state.snares).toBe(rankTuning.snare.slots - 1);
		expect(state.traps).toHaveLength(1);
	});

	it('starts on a fresh step and then runs the fight', () => {
		const state = make({ foes: [foe('forest-wolf', 1)] }, { started: false });

		step(state, press('up'));

		expect(state.started).toBe(true);
		expect(state.now).toBe(10);
		expect(state.hero.spot).toEqual(ours(2, 'front'));

		const events = run(state, rankTuning.openingMs + 10);
		expect(state.now).toBeGreaterThan(rankTuning.openingMs);
		expect(events).toContainEqual({ type: 'windup', unitId: 'forest-wolf:0' });
	});

	it('still allows orders, target pinning and healing before the first step', () => {
		const state = make(
			{
				foes: [foe('forest-wolf', 1), foe('mist-toad', 1, 'back')],
				allies: ['drogg'],
				hero: { hp: 10, maxHp: 30, attack: 4, defense: 0 }
			},
			{ started: false }
		);

		expect(setRankAllyOrder(state, 'drogg', 'hero')).toBe(true);
		expect(state.allies[0]!.order).toBe('hero');
		pinRankTarget(state, state.foes[0]!.unitId);
		expect(state.pinnedId).toBe('forest-wolf:0');
		expect(healRankHero(state, 5)).toBe(5);
		expect(state.hero.hp).toBe(15);

		expect(step(state, snare)).toEqual([]);
		expect(state.started).toBe(false);
		expect(state.snares).toBe(rankTuning.snare.slots);
	});

	it('starts the clock when a flee channel begins', () => {
		const state = make({ foes: [foe('forest-wolf', 1)] }, { started: false });
		const flee = startFleeChannel(0, 20);

		const first = stepRankFrame(state, flee, idle, 10);
		expect(first.fled).toBe(false);
		expect(state.started).toBe(true);
		expect(state.now).toBe(10);

		const second = stepRankFrame(state, flee, idle, 10);
		expect(second.fled).toBe(true);
		expect(state.now).toBe(10);
	});
});

describe('the soldier shield', () => {
	it('blocks a hero throw from any lane in its rank or running, and down on our side', () => {
		for (const stage of ['home', 'windup', 'run', 'return'] as const) {
			for (const from of [ours(0, 'front'), ours(2, 'back')]) {
				const state = make({ foes: [foe('human-soldier', 1)] });
				const soldier = state.foes[0]!;
				freezeFoes(state);
				disarm(state);
				Object.assign(soldier, {
					stage,
					lit: stage === 'run' ? [ours(2, 'front')] : [],
					stageEndsAt: state.now + 9_999
				});
				expect(isShieldUp(soldier), stage).toBe(true);

				const events = landShot(state, { from });

				expect(events, `${stage} ${JSON.stringify(from)}`).toContainEqual({
					type: 'blocked',
					unitId: soldier.unitId
				});
				expect(events.some((event) => event.type === 'foe-hit')).toBe(false);
				expect(soldier.hp).toBe(220);
				expect(state.nerve).toBe(0);
			}
		}

		for (const stage of ['recovery', 'held'] as const) {
			const state = make({ foes: [foe('human-soldier', 1)] });
			const soldier = state.foes[0]!;
			freezeFoes(state);
			disarm(state);
			Object.assign(soldier, {
				stage,
				spot: ours(1, 'front'),
				stageEndsAt: state.now + 9_999
			});
			expect(isShieldUp(soldier), stage).toBe(false);

			const events = landShot(state);

			expect(events).toContainEqual({
				type: 'foe-hit',
				unitId: soldier.unitId,
				damage: 4,
				flank: false
			});
			expect(events.some((event) => event.type === 'blocked')).toBe(false);
			expect(soldier.hp).toBe(216);
		}
	});

	it('is down a moment after a miss', () => {
		const state = make({ foes: [foe('human-soldier', 1)] });
		disarmHero(state);
		untilState(state, () => state.foes[0]!.stage === 'windup');
		step(state, press('up'));
		untilState(state, () => state.foes[0]!.stage === 'recovery');

		expect(isShieldUp(state.foes[0]!)).toBe(false);
		const events = landShot(state);
		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: 'human-soldier:0',
			damage: 4,
			flank: false
		});
	});

	it('lets an ally arrow and Drogg’s rain through', () => {
		const arrow = make({ foes: [foe('human-soldier', 1)], allies: ['drogg'] });
		freezeFoes(arrow);
		disarm(arrow);
		const arrowEvents = landShot(arrow, { by: 'ally', from: ours(2, 'back') });
		expect(arrowEvents).toContainEqual({
			type: 'foe-hit',
			unitId: 'human-soldier:0',
			damage: 3,
			flank: false
		});
		expect(arrowEvents.some((event) => event.type === 'blocked')).toBe(false);

		const rain = make({
			foes: [foe('human-soldier', 1)],
			allies: ['drogg'],
			settings: { startingNerve: 3 }
		});
		freezeFoes(rain);
		disarm(rain);
		const rainEvents = callRankAlly(rain, 0);
		expect(rainEvents).toContainEqual({
			type: 'foe-hit',
			unitId: 'human-soldier:0',
			damage: 40,
			flank: false
		});
		expect(rainEvents.some((event) => event.type === 'blocked')).toBe(false);
		expect(rain.foes[0]!.hp).toBe(180);
	});
});

describe('the Boar King', () => {
	function kingState(overrides: Partial<RankBattleSetup> = {}): RankBattleState {
		return make({
			foes: [foe('boar-king', 1)],
			hero: { hp: 200, maxHp: 200, attack: 1, defense: 0 },
			...overrides
		});
	}

	function enrage(state: RankBattleState): void {
		const king = state.foes[0]!;
		king.hp = 601;
		untilState(state, () => king.phase === 2);
		disarm(state);
	}

	function baitKing(state: RankBattleState): RankEvent[] {
		const events: RankEvent[] = [];
		untilState(state, () => state.foes[0]!.stage === 'windup');
		events.push(...step(state, snare));
		events.push(...step(state, press('up')));
		events.push(...untilState(state, () => state.foes[0]!.stage === 'held'));
		return events;
	}

	it('enrages at half health, once, through the boss phase rule', () => {
		const above = kingState();
		freezeFoes(above);
		disarm(above);
		above.hero.attack = 100;
		landShot(above);
		expect(above.foes[0]).toMatchObject({ hp: 1_100, phase: 1 });

		const state = kingState();
		freezeFoes(state);
		disarm(state);
		const king = state.foes[0]!;
		king.hp = 601;

		let events = landShot(state);
		expect(king).toMatchObject({ hp: 600, phase: 2 });
		expect(events).toContainEqual({ type: 'phase-two', unitId: king.unitId });

		events = landShot(state);
		expect(events.some((event) => event.type === 'phase-two')).toBe(false);
		expect(king.phase).toBe(2);
	});

	it('holds for 3 s before enraging and 2 s after', () => {
		const before = kingState();
		disarm(before);
		baitKing(before);
		expect(before.foes[0]!.stageEndsAt - before.now).toBe(3_000);

		const after = kingState();
		enrage(after);
		baitKing(after);
		expect(after.foes[0]!.phase).toBe(2);
		expect(after.foes[0]!.stageEndsAt - after.now).toBe(2_000);
	});

	it('charges twice in a row once enraged, the second down Grik’s new lane', () => {
		const state = kingState();
		enrage(state);
		const king = state.foes[0]!;

		const firstWindup = untilState(state, () => king.stage === 'windup');
		expect(firstWindup).toContainEqual({ type: 'windup', unitId: king.unitId });
		const firstAt = state.now;
		expect(king.lit).toEqual([ours(1, 'front'), ours(1, 'back')]);

		// Step out of the lane before the first charge lands, so it misses into recovery.
		step(state, press('down'));
		expect(state.hero.spot).toEqual(ours(0, 'front'));

		untilState(state, () => king.stage !== 'windup');
		untilState(state, () => king.stage === 'windup');
		expect(king.secondCharge).toBe(true);
		expect(king.lit).toEqual([ours(0, 'front'), ours(0, 'back')]);
		expect(state.now - firstAt).toBeLessThan(4_000);
	});

	it('stops at two charges, then waits its interval before the next pair', () => {
		const state = kingState();
		enrage(state);
		const king = state.foes[0]!;

		const events = run(state, 7_000);
		expect(events.filter((event) => event.type === 'windup')).toHaveLength(2);
		expect(events.filter((event) => event.type === 'hero-hit')).toHaveLength(2);
		expect(king.stage).toBe('home');
		expect(king.readyAt).toBeGreaterThan(state.now + 100);

		const quiet = run(state, king.readyAt - state.now - 100);
		expect(quiet.some((event) => event.type === 'windup')).toBe(false);
		const next = run(state, 200);
		expect(next.some((event) => event.type === 'windup')).toBe(true);
	});

	it('cancels the second charge when a snare catches the first', () => {
		const state = kingState();
		enrage(state);
		const king = state.foes[0]!;
		const events = baitKing(state);
		expect(events).toContainEqual({ type: 'held', unitId: king.unitId });
		expect(king.stage).toBe('held');

		untilState(state, () => king.stage === 'home');
		const homeAt = state.now;

		const quiet = untilState(
			state,
			() => state.now >= homeAt + rankTuning.foes['boar-king'].intervalMs - 100,
			idle,
			5_000
		);
		expect(quiet.some((event) => event.type === 'windup')).toBe(false);
		expect(king.stage).toBe('home');

		const next = untilState(state, () => king.stage === 'windup', idle, 500);
		expect(next).toContainEqual({ type: 'windup', unitId: king.unitId });
	});
});

describe('the Sun Crest captain', () => {
	it('never drops below 1 HP, however hard Grik hits', () => {
		const state = make({ foes: [foe('sun-crest-captain', 1)] });
		freezeFoes(state);
		disarm(state);
		state.hero.attack = 5_000;
		const captain = state.foes[0]!;

		let events = landShot(state);
		expect(captain.hp).toBe(1);
		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: captain.unitId,
			damage: 998,
			flank: false
		});
		expect(events.some((event) => event.type === 'foe-defeated')).toBe(false);
		expect(state.outcome).toBeNull();

		events = landShot(state);
		expect(captain.hp).toBe(1);
		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: captain.unitId,
			damage: 0,
			flank: false
		});
		expect(state.outcome).toBeNull();
	});

	it('lights all six spots at 25 s of the fight clock and takes all Grik’s health, ignoring defense', () => {
		const state = make({
			foes: [foe('sun-crest-captain', 1)],
			hero: { hp: 123, maxHp: 200, attack: 4, defense: 999 }
		});
		disarm(state);

		run(state, 24_990);
		expect(state.outcome).toBeNull();
		const hpBefore = state.hero.hp;

		const events = run(state, 10);
		expect(state.now).toBe(25_000);
		expect(state.outcome).toBe('defeat');
		expect(state.hero.hp).toBe(0);
		expect(events).toContainEqual({
			type: 'hero-hit',
			unitId: 'sun-crest-captain:0',
			damage: hpBefore
		});
		expect(events).toContainEqual({ type: 'defeat' });
		expect(events.some((event) => event.type === 'windup')).toBe(true);
		expect(events).toContainEqual({
			type: 'strike',
			unitId: 'sun-crest-captain:0',
			spot: ours(1, 'front'),
			finisher: true
		});

		const lit = state.foes[0]!.lit;
		expect(lit).toHaveLength(6);
		expect(new Set(lit.map((spot) => JSON.stringify(spot))).size).toBe(6);
		expect(lit.every((spot) => spot.side === 'ours')).toBe(true);
	});

	it('counts its 25 s from the fight clock, not while the opening is still', () => {
		const state = make(
			{
				foes: [foe('sun-crest-captain', 1)],
				hero: { hp: 1_000, maxHp: 1_000, attack: 4, defense: 999 }
			},
			{ started: false }
		);
		disarm(state);

		run(state, 60_000);
		expect(state.now).toBe(0);
		expect(state.outcome).toBeNull();

		startRankBattle(state);
		run(state, 25_000);
		expect(state.outcome).toBe('defeat');
		expect(state.now).toBe(25_000);
	});

	it('tears through a snare even when it hits Grik standing on it', () => {
		const state = make({
			foes: [foe('sun-crest-captain', 1)],
			hero: { hp: 100, maxHp: 100, attack: 4, defense: 0 }
		});
		disarmHero(state);
		const captain = state.foes[0]!;

		untilState(state, () => captain.stage === 'windup');
		const placed = step(state, snare);
		expect(placed).toContainEqual({ type: 'snare-set' });
		expect(state.traps).toEqual([{ spot: ours(1, 'front'), expiresAt: expect.any(Number) }]);

		const events = untilState(state, () => state.hero.hp < 100);

		expect(events).toContainEqual({
			type: 'hero-hit',
			unitId: captain.unitId,
			damage: 30
		});
		expect(events.some((event) => event.type === 'held')).toBe(false);
		expect(captain.stage).toBe('return');
		expect(state.traps).toEqual([]);
		expect(state.nerve).toBe(0);
	});

	it('tears through a snare without being held or giving Nerve', () => {
		const state = make({
			foes: [foe('sun-crest-captain', 1)],
			hero: { hp: 100, maxHp: 100, attack: 0, defense: 0 }
		});
		disarm(state);
		const captain = state.foes[0]!;

		untilState(state, () => captain.stage === 'windup');
		const events: RankEvent[] = [...step(state, snare), ...step(state, press('up'))];
		expect(state.traps).toHaveLength(1);

		events.push(...untilState(state, () => captain.stage === 'recovery'));

		expect(events).toContainEqual({
			type: 'snare-broken',
			unitId: captain.unitId,
			spot: ours(1, 'front'),
			heldBeast: false
		});
		expect(events.some((event) => event.type === 'held')).toBe(false);
		expect(captain.stage).not.toBe('held');
		expect(state.traps).toEqual([]);
		expect(state.nerve).toBe(0);
	});

	it('marks only the finisher strike, not ordinary strikes', () => {
		const state = make({ foes: [foe('forest-wolf', 1)] });
		disarm(state);

		const events = untilState(state, () => state.foes[0]!.stage === 'run');

		expect(events.filter((event) => event.type === 'strike')).toEqual([
			{ type: 'strike', unitId: state.foes[0]!.unitId, spot: ours(1, 'front') }
		]);
	});
});

describe('allies', () => {
	it('places Drogg at the far back, Borak at the near back, and supports 0 to 2', () => {
		const duo = make({ foes: [foe('forest-wolf', 1)], allies: ['drogg', 'borak'] });
		expect(duo.allies.map((ally) => [ally.allyId, ally.spot])).toEqual([
			['drogg', ours(2, 'back')],
			['borak', ours(0, 'back')]
		]);
		expect(duo.ally).toBe(duo.allies[0]);

		const lirra = make({ foes: [foe('forest-wolf', 1)], allies: ['lirra'] });
		expect(lirra.allies.map((ally) => [ally.allyId, ally.spot])).toEqual([
			['lirra', ours(2, 'back')]
		]);

		const none = make({ foes: [foe('forest-wolf', 1)], allies: [] });
		expect(none.allies).toEqual([]);
		expect(none.ally).toBeNull();

		const legacy = make({ foes: [foe('forest-wolf', 1)], ally: true });
		expect(legacy.allies.map((ally) => ally.allyId)).toEqual(['drogg']);

		const crossingPair = make({ foes: [foe('forest-wolf', 1)], allies: ['drogg', 'lirra'] });
		expect(crossingPair.allies.map((ally) => [ally.allyId, ally.spot])).toEqual([
			['drogg', ours(2, 'back')],
			['lirra', ours(0, 'back')]
		]);

		for (const allies of [
			['drogg', 'borak', 'lirra'],
			['drogg', 'drogg']
		] as const) {
			expect(() =>
				createRankBattle({
					foes: [foe('forest-wolf', 1)],
					allies: [...allies],
					hero: { hp: 24, maxHp: 24, attack: 4, defense: 0 }
				})
			).toThrow();
		}
	});

	it('cannot be walked onto on either back corner', () => {
		const state = make({ foes: [foe('forest-wolf', 1)], allies: ['drogg', 'borak'] });
		state.hero.spot = ours(0, 'front');

		step(state, press('left'));

		expect(state.hero.spot).toEqual(ours(0, 'front'));
	});

	it('has each ally shoot every 1.2 s for 3, never targeting allies', () => {
		const state = make({ foes: [foe('forest-wolf', 1)], allies: ['drogg', 'borak'] });
		disarmHero(state);
		freezeFoes(state);

		const events = run(state, 1_400);
		const hits = events.filter((event) => event.type === 'foe-hit');

		expect(hits).toEqual([
			{ type: 'foe-hit', unitId: 'forest-wolf:0', damage: 3, flank: false },
			{ type: 'foe-hit', unitId: 'forest-wolf:0', damage: 3, flank: false }
		]);
		expect(state.hero.hp).toBe(100);
	});

	it('uses the allyDamage setting for their normal shots', () => {
		const state = make({
			foes: [foe('forest-wolf', 1)],
			allies: ['drogg', 'borak'],
			settings: { allyDamage: 1 }
		});
		disarmHero(state);
		freezeFoes(state);

		const events = run(state, 1_400);
		expect(events.filter((event) => event.type === 'foe-hit').map((event) => event.damage)).toEqual(
			[1, 1]
		);
	});

	it('names the ally on its throws and shots; the hero’s stay unnamed', () => {
		const state = make({ foes: [foe('forest-wolf', 1)], allies: ['drogg', 'borak'] });
		disarmHero(state);
		freezeFoes(state);

		const events = run(state, rankTuning.ally.intervalMs + 10);

		// Both allies shoot in the same frame, each named on the event and the shot.
		expect(events.filter((event) => event.type === 'throw')).toEqual([
			{ type: 'throw', by: 'ally', allyId: 'drogg', unitId: 'forest-wolf:0' },
			{ type: 'throw', by: 'ally', allyId: 'borak', unitId: 'forest-wolf:0' }
		]);
		expect(state.shots.map(({ by, allyId, targetId }) => [by, allyId, targetId])).toEqual([
			['ally', 'drogg', 'forest-wolf:0'],
			['ally', 'borak', 'forest-wolf:0']
		]);

		const hero = make({ foes: [foe('forest-wolf', 1)] });
		freezeFoes(hero);

		const heroEvents = run(hero, rankTuning.hero.throwDelayMs + 10);

		expect(heroEvents.filter((event) => event.type === 'throw')).toEqual([
			{ type: 'throw', by: 'hero', unitId: 'forest-wolf:0' }
		]);
		expect(hero.shots.map(({ by, allyId, targetId }) => [by, allyId, targetId])).toEqual([
			['hero', undefined, 'forest-wolf:0']
		]);
	});

	it('follows each order: held first, with Grik, or the back rank behind cover', () => {
		const state = make({
			foes: [
				foe('forest-wolf', 1, 'front'),
				foe('mist-toad', 1, 'back'),
				foe('thornback-boar', 2, 'front')
			],
			allies: ['drogg']
		});
		const [wolf, toad, boar] = state.foes;

		expect(state.allies[0]!.order).toBe('held');
		expect(pickAllyTarget(state)).toBe(toad);

		expect(setRankAllyOrder(state, 'drogg', 'hero')).toBe(true);
		expect(pickAllyTarget(state)).toBe(wolf);

		expect(setRankAllyOrder(state, 'drogg', 'back')).toBe(true);
		expect(pickAllyTarget(state)).toBe(toad);

		Object.assign(boar!, { stage: 'held', spot: ours(2, 'front'), stageEndsAt: 9_999 });
		expect(pickAllyTarget(state)).toBe(toad);
		expect(cycleRankAllyOrder(state, 'drogg')).toBe('held');
		expect(pickAllyTarget(state)).toBe(boar);
		expect(cycleRankAllyOrder(state, 'drogg')).toBe('hero');
		expect(cycleRankAllyOrder(state, 'drogg')).toBe('back');
		expect(cycleRankAllyOrder(state, 'drogg', -1)).toBe('hero');
	});

	it('opens on the default order and lets the order be set before the first step', () => {
		const state = make({ foes: [foe('forest-wolf', 1)], allies: ['lirra'] }, { started: false });

		expect(state.allies[0]!.order).toBe('held');
		expect(setRankAllyOrder(state, 'lirra', 'back')).toBe(true);
		expect(state.allies[0]!.order).toBe('back');
	});

	it('shuts order control in the dream', () => {
		const state = make({
			foes: [foe('forest-wolf', 1)],
			allies: ['drogg'],
			settings: { ordersEnabled: false }
		});

		expect(state.settings.ordersEnabled).toBe(false);
		expect(setRankAllyOrder(state, 'drogg', 'hero')).toBe(false);
		expect(cycleRankAllyOrder(state, 'drogg')).toBeNull();
		expect(state.allies[0]!.order).toBe('held');
	});
});

describe('Nerve and big moves', () => {
	it('starts empty, caps at 5, and honours startingNerve', () => {
		const none = make({ foes: [foe('forest-wolf', 1)], allies: ['drogg'] });
		expect(none.nerve).toBe(0);

		const dream = make({
			foes: [foe('forest-wolf', 1)],
			allies: ['drogg'],
			settings: { startingNerve: 1 }
		});
		expect(dream.nerve).toBe(1);

		const full = make({
			foes: [foe('forest-wolf', 1)],
			allies: ['drogg'],
			settings: { startingNerve: 99 }
		});
		expect(full.nerve).toBe(rankTuning.nerve.max);
	});

	it('pays 1 when a snare catches a foe, not when the snare is set', () => {
		const state = make({ foes: [foe('forest-wolf', 1)] });
		disarm(state);
		untilState(state, () => state.foes[0]!.stage === 'windup');

		const setEvents = step(state, snare);
		expect(setEvents).toContainEqual({ type: 'snare-set' });
		expect(state.nerve).toBe(0);

		step(state, press('up'));
		const catchEvents = untilState(state, () => state.foes[0]!.stage === 'held');

		expect(catchEvents).toContainEqual({ type: 'held', unitId: 'forest-wolf:0' });
		expect(state.nerve).toBe(1);
	});

	it('pays 1 for Grik’s first flank on each hold, not for ally flanks or repeats', () => {
		const state = make({ foes: [foe('forest-wolf', 1)], allies: ['drogg'] });
		freezeFoes(state);
		disarm(state);
		const wolf = state.foes[0]!;
		Object.assign(wolf, {
			stage: 'held',
			spot: ours(1, 'front'),
			stageEndsAt: state.now + 5_000
		});
		state.hero.spot = ours(2, 'front');

		let events = landShot(state, { by: 'ally', from: ours(2, 'back') });
		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: wolf.unitId,
			damage: rankTuning.ally.damage * rankTuning.flankMultiplier,
			flank: true
		});
		expect(state.nerve).toBe(0);
		expect(wolf.flankedByHero).toBe(false);

		events = landShot(state);
		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: wolf.unitId,
			damage: 4 * rankTuning.flankMultiplier,
			flank: true
		});
		expect(state.nerve).toBe(1);

		events = landShot(state);
		expect(events.some((event) => event.type === 'foe-hit' && event.flank)).toBe(true);
		expect(state.nerve).toBe(1);
	});

	it('clamps Nerve gains at 5', () => {
		const state = make({
			foes: [foe('forest-wolf', 1)],
			allies: ['drogg'],
			settings: { startingNerve: 5 }
		});
		freezeFoes(state);
		disarm(state);
		const wolf = state.foes[0]!;
		Object.assign(wolf, {
			stage: 'held',
			spot: ours(1, 'front'),
			stageEndsAt: state.now + 5_000
		});
		state.hero.spot = ours(2, 'front');

		landShot(state);
		expect(state.nerve).toBe(rankTuning.nerve.max);
	});

	it('cannot call before the fight starts, without 3 Nerve, or with an empty slot', () => {
		const early = make(
			{
				foes: [foe('forest-wolf', 1)],
				allies: ['drogg'],
				settings: { startingNerve: 3 }
			},
			{ started: false }
		);
		expect(callRankAlly(early, 0)).toEqual([]);
		expect(early.nerve).toBe(3);
		expect(early.foes[0]!.hp).toBe(120);

		const poor = make({
			foes: [foe('forest-wolf', 1)],
			allies: ['drogg'],
			settings: { startingNerve: 2 }
		});
		expect(callRankAlly(poor, 0)).toEqual([]);
		expect(poor.nerve).toBe(2);

		const empty = make({
			foes: [foe('forest-wolf', 1)],
			allies: ['lirra'],
			settings: { startingNerve: 3 }
		});
		expect(callRankAlly(empty, 1)).toEqual([]);
		expect(empty.nerve).toBe(3);
	});

	it('Drogg’s Arrow Rain hits every foe for 40, covered or not', () => {
		const state = make({
			foes: [foe('forest-wolf', 1, 'front'), foe('mist-toad', 1, 'back')],
			allies: ['drogg'],
			settings: { startingNerve: 3 }
		});
		disarm(state);
		freezeFoes(state);

		const events = callRankAlly(state, 0);

		expect(state.nerve).toBe(0);
		expect(events).toContainEqual({ type: 'big-move', allyId: 'drogg', healed: 0 });
		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: 'forest-wolf:0',
			damage: rankTuning.bigMove.arrowRainDamage,
			flank: false
		});
		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: 'mist-toad:1',
			damage: rankTuning.bigMove.arrowRainDamage,
			flank: false
		});
		expect(state.foes.map((each) => each.hp)).toEqual([80, 10]);
	});

	it('Borak’s ground slam hits only the foe Grik is fighting', () => {
		const state = make({
			foes: [foe('forest-wolf', 1), foe('mist-toad', 2)],
			allies: ['drogg', 'borak'],
			settings: { startingNerve: 3 }
		});
		disarm(state);
		freezeFoes(state);

		const events = callRankAlly(state, 1);

		expect(state.nerve).toBe(0);
		expect(events).toContainEqual({ type: 'big-move', allyId: 'borak', healed: 0 });
		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: 'forest-wolf:0',
			damage: rankTuning.bigMove.groundSlamDamage,
			flank: false
		});
		expect(events.some((event) => event.type === 'foe-hit' && event.unitId === 'mist-toad:1')).toBe(
			false
		);
		expect(state.foes.map((each) => each.hp)).toEqual([80, 50]);
	});

	it('Lirra heals 40% of Grik’s health and reports what she restored', () => {
		const state = make({
			foes: [foe('forest-wolf', 1)],
			allies: ['lirra'],
			hero: { hp: 10, maxHp: 30, attack: 4, defense: 0 },
			settings: { startingNerve: 3 }
		});
		disarm(state);
		freezeFoes(state);

		const events = callRankAlly(state, 0);

		expect(state.nerve).toBe(0);
		expect(state.hero.hp).toBe(22);
		expect(events).toContainEqual({ type: 'big-move', allyId: 'lirra', healed: 12 });

		state.hero.hp = 27;
		state.nerve = 3;
		const capped = callRankAlly(state, 0);
		expect(state.hero.hp).toBe(30);
		expect(capped).toContainEqual({ type: 'big-move', allyId: 'lirra', healed: 3 });
	});
});

function dreamSetup(overrides: Partial<RankBattleSetup> = {}): RankBattleSetup {
	return {
		foes: [foe('forest-wolf', 1, 'front', { hp: 140, damage: 4 })],
		allies: ['drogg', 'borak'],
		hero: { hp: 24, maxHp: 24, attack: 4, defense: 0 },
		settings: {
			startingNerve: 1,
			ordersEnabled: false,
			lesson: true,
			halfHpUntilSnared: true,
			allyDamage: 1
		},
		...overrides
	};
}

describe('the dream fight', () => {
	it('applies the dream settings from an ordinary setup', () => {
		const state = createRankBattle(dreamSetup());

		expect(state.settings).toEqual({
			startingNerve: 1,
			ordersEnabled: false,
			lesson: true,
			halfHpUntilSnared: true,
			allyDamage: 1
		});
		expect(state.nerve).toBe(1);
		expect(state.lesson).toBeNull();
		expect(state.foes[0]).toMatchObject({
			enemyId: 'forest-wolf',
			hp: 140,
			maxHp: 140,
			damage: 4,
			hpFloor: 70
		});
		expect(state.allies.map((ally) => ally.allyId)).toEqual(['drogg', 'borak']);
		expect(setRankAllyOrder(state, 'drogg', 'back')).toBe(false);

		step(state, press('up'));
		expect(state.started).toBe(true);
		expect(state.lesson).toEqual({ index: 0, step: 'see-where-it-lands', done: false });
	});

	it('keeps the wolf at half health or more until a snare has held it', () => {
		const state = make({
			...dreamSetup(),
			hero: { hp: 24, maxHp: 24, attack: 50, defense: 0 }
		});
		freezeFoes(state);
		disarm(state);
		const wolf = state.foes[0]!;

		let events = landShot(state);
		expect(wolf.hp).toBe(90);
		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: wolf.unitId,
			damage: 50,
			flank: false
		});

		events = landShot(state);
		expect(wolf.hp).toBe(70);
		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: wolf.unitId,
			damage: 20,
			flank: false
		});

		events = landShot(state);
		expect(wolf.hp).toBe(70);
		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: wolf.unitId,
			damage: 0,
			flank: false
		});
		expect(state.outcome).toBeNull();
	});

	it('lifts the half-health floor once a snare holds the wolf, and it stays lifted', () => {
		const state = make(dreamSetup());
		disarm(state);
		const wolf = state.foes[0]!;
		untilState(state, () => wolf.stage === 'windup');
		step(state, snare);
		step(state, press('up'));
		untilState(state, () => wolf.stage === 'held');

		expect(wolf.hpFloor).toBe(0);

		state.hero.attack = 50;
		state.hero.spot = ours(1, 'back');
		wolf.hp = 70;
		disarm(state);
		const events = landShot(state);
		expect(wolf.hp).toBe(20);
		expect(events).toContainEqual({
			type: 'foe-hit',
			unitId: wolf.unitId,
			damage: 50,
			flank: false
		});

		untilState(state, () => wolf.stage === 'home');
		expect(wolf.hpFloor).toBe(0);
	});

	it('has the allies hit for 1 in the dream', () => {
		const state = make(dreamSetup());
		disarmHero(state);
		freezeFoes(state);

		const events = run(state, 1_400);
		const hits = events.filter((event) => event.type === 'foe-hit');

		expect(hits.map((event) => event.damage)).toEqual([1, 1]);
		expect(state.foes[0]!.hp).toBe(138);
	});

	it('lights the five lesson steps in turn and pays for the call', () => {
		const state = createRankBattle(dreamSetup());

		step(state, press('up'));
		expect(state.lesson).toEqual({ index: 0, step: 'see-where-it-lands', done: false });

		untilState(state, () => state.lesson?.index === 1);
		expect(state.lesson).toEqual({ index: 1, step: 'leave-a-snare', done: false });

		step(state, snare);
		expect(state.lesson).toEqual({ index: 2, step: 'step-aside', done: false });

		step(state, press('down'));
		expect(state.lesson).toEqual({ index: 3, step: 'strike-from-another-lane', done: false });

		untilState(state, () => state.lesson?.index === 4);
		expect(state.lesson).toEqual({ index: 4, step: 'call-your-family', done: false });
		expect(state.nerve).toBe(3);

		const events = callRankAlly(state, 0);
		expect(events).toContainEqual({ type: 'big-move', allyId: 'drogg', healed: 0 });
		expect(state.nerve).toBe(0);
		expect(state.lesson).toEqual({ index: rankLessonSteps.length, step: null, done: true });
	});

	it('does not count a snare that expires before the catch', () => {
		const state = createRankBattle(dreamSetup());
		const wolf = state.foes[0]!;

		step(state, press('up'));
		step(state, snare);

		untilState(state, () => wolf.stage === 'windup');
		expect(state.lesson).toEqual({ index: 1, step: 'leave-a-snare', done: false });
	});

	it('reteaches the snare when frame delays outlast an early trap', () => {
		const state = createRankBattle(dreamSetup());
		const wolf = state.foes[0]!;

		step(state, press('up'), 16);
		run(state, 144, idle, 16);
		step(state, snare, 16);
		expect(state.now).toBe(176);

		untilState(state, () => wolf.stage === 'windup', idle, 15_000, 16);
		expect(state.lesson).toEqual({ index: 2, step: 'step-aside', done: false });

		step(state, press('down'), 16);
		expect(state.lesson).toEqual({ index: 3, step: 'strike-from-another-lane', done: false });

		untilState(state, () => wolf.stage === 'recovery', idle, 15_000, 16);
		expect(wolf.hpFloor).toBe(70);
		expect(state.lesson).toEqual({ index: 1, step: 'leave-a-snare', done: false });
	});

	it('accepts a snare already covering the first lit spot', () => {
		const state = createRankBattle(dreamSetup());
		const wolf = state.foes[0]!;

		step(state, press('up'));
		run(state, 590);
		step(state, snare);
		expect(state.traps).toHaveLength(1);

		untilState(state, () => wolf.stage === 'windup');
		expect(state.lesson).toEqual({ index: 2, step: 'step-aside', done: false });

		step(state, press('down'));
		expect(state.lesson).toEqual({ index: 3, step: 'strike-from-another-lane', done: false });
		untilState(state, () => wolf.stage === 'held');
		expect(wolf.hpFloor).toBe(0);

		untilState(state, () => state.lesson?.index === 4);
		expect(state.lesson).toEqual({ index: 4, step: 'call-your-family', done: false });
		expect(state.nerve).toBe(3);

		const events = callRankAlly(state, 0);
		expect(events).toContainEqual({ type: 'big-move', allyId: 'drogg', healed: 0 });
		expect(state.lesson).toEqual({ index: rankLessonSteps.length, step: null, done: true });
	});

	it('asks for another snare when the first bait ends in a hit', () => {
		const state = createRankBattle(dreamSetup());
		const wolf = state.foes[0]!;

		step(state, press('up'));
		untilState(state, () => wolf.stage === 'windup');
		step(state, snare);
		expect(state.lesson).toEqual({ index: 2, step: 'step-aside', done: false });

		untilState(state, () => state.hero.hp < state.hero.maxHp);
		expect(wolf.stage).not.toBe('held');
		expect(state.lesson).toEqual({ index: 2, step: 'step-aside', done: false });

		untilState(state, () => wolf.stage === 'windup');
		expect(state.lesson).toEqual({ index: 1, step: 'leave-a-snare', done: false });

		step(state, snare);
		expect(state.lesson).toEqual({ index: 2, step: 'step-aside', done: false });
		step(state, press('down'));
		expect(state.lesson).toEqual({ index: 3, step: 'strike-from-another-lane', done: false });
		untilState(state, () => wolf.stage === 'held');
		expect(wolf.hpFloor).toBe(0);

		untilState(state, () => state.lesson?.index === 4);
		expect(state.lesson).toEqual({ index: 4, step: 'call-your-family', done: false });
		expect(state.nerve).toBe(3);

		const events = callRankAlly(state, 0);
		expect(events).toContainEqual({ type: 'big-move', allyId: 'drogg', healed: 0 });
		expect(state.lesson).toEqual({ index: rankLessonSteps.length, step: null, done: true });
	});

	it('can end before the last lesson step and still wins', () => {
		const state = make({
			foes: [foe('forest-wolf', 1, 'front', { hp: 1 })],
			hero: { hp: 24, maxHp: 24, attack: 4, defense: 0 },
			settings: { lesson: true }
		});
		disarm(state);
		freezeFoes(state);

		const events = landShot(state);

		expect(events).toContainEqual({ type: 'victory' });
		expect(state.outcome).toBe('victory');
		expect(state.lesson).toEqual({ index: 0, step: 'see-where-it-lands', done: false });
	});
});

describe('starting through startRankBattle', () => {
	it('starts the clock once and exposes the lesson when enabled', () => {
		const state = createRankBattle({
			...dreamSetup(),
			settings: { ...dreamSetup().settings, lesson: true }
		});

		expect(startRankBattle(state)).toBeUndefined();
		expect(state.started).toBe(true);
		expect(state.now).toBe(0);
		expect(state.lesson?.step).toBe(rankLessonSteps[0]);

		step(state, idle);
		startRankBattle(state);
		expect(state.now).toBe(10);
	});
});
