import { describe, expect, it } from 'vitest';

import { startFleeChannel } from '$lib/game/core/battle-presentation';
import {
	createRankBattle,
	startRankBattle,
	stepRankBattle
} from '$lib/game/core/rank-battle/battle';
import { createReferenceRankBattleSetup } from '$lib/game/core/rank-battle/setup';
import { rankTuning } from '$lib/game/core/rank-battle/tuning';
import { buildRankHudActive } from '$lib/game/phaser/rank-battle-hud';

const inventory = { stacks: [{ itemId: 'field-potion', quantity: 2 }], equipment: [] };
const fleeChannel = { status: 'idle' } as const;

describe('buildRankHudActive', () => {
	it('shows a plate per foe, the current target and a full set of snares', () => {
		const state = createRankBattle(createReferenceRankBattleSetup('mistfen-toads-entry'));

		const active = buildRankHudActive(state, { inventory, fleeChannel });

		expect(active.enemies.map((plate) => plate.enemyId)).toEqual(['mist-toad', 'forest-wolf']);
		expect(active.enemies.map((plate) => plate.snareProof)).toEqual([true, false]);
		expect(active.targetUnitId).toBe(state.foes[1]!.unitId);
		expect(active.snares).toEqual({ carried: 3, slots: 3, refill: 0 });
		expect(active.heals).toBe(2);
	});

	it('marks a covered plate closed until the front foe lunges', () => {
		const state = createRankBattle(createReferenceRankBattleSetup('mistfen-toads-entry'));
		const input = { press: null, held: null, snare: false } as const;

		let active = buildRankHudActive(state, { inventory, fleeChannel });
		expect(active.enemies[0]).toMatchObject({ enemyId: 'mist-toad', open: false });
		expect(active.enemies[1]).toMatchObject({ enemyId: 'forest-wolf', open: true });

		startRankBattle(state);
		for (let elapsed = 0; elapsed < 5_000 && state.foes[1]!.stage !== 'run'; elapsed += 10) {
			stepRankBattle(state, input, 10);
		}
		expect(state.foes[1]!.stage).toBe('run');
		active = buildRankHudActive(state, { inventory, fleeChannel });
		expect(active.enemies[0]).toMatchObject({ enemyId: 'mist-toad', open: true });
	});

	it('counts the refill of a spent snare and the hold on a caught beast', () => {
		const state = createRankBattle(createReferenceRankBattleSetup('wildwood-wolves-mouth'));
		startRankBattle(state);
		stepRankBattle(state, { press: null, held: null, snare: true }, 100);
		state.foes[0]!.stage = 'held';
		state.now += rankTuning.snare.refillMs / 2;
		state.foes[0]!.stageStartedAt = state.now - 1_750;
		state.foes[0]!.stageEndsAt = state.now + 1_750;

		const active = buildRankHudActive(state, {
			inventory,
			fleeChannel: startFleeChannel(state.now)
		});

		expect(active.snares).toEqual({ carried: 2, slots: 3, refill: 0.5 });
		expect(active.enemies[0]!.status).toEqual({ kind: 'snared', msLeft: 1_750, ratioLeft: 0.5 });
		expect(active.enemies[1]!.status).toBeNull();
		expect(active.flee.status).toBe('channeling');
	});

	it('adds the ally cards, Nerve, lesson and order state', () => {
		const dreaming = createRankBattle(createReferenceRankBattleSetup('dream-wolf'));

		const before = buildRankHudActive(dreaming, { inventory, fleeChannel });
		expect(before).toMatchObject({
			started: false,
			lesson: null,
			ordersEnabled: false,
			nerve: { current: 1, max: 5, cost: 3 }
		});
		expect(before.allies).toEqual([
			{ allyId: 'drogg', name: 'Drogg', order: 'held' },
			{ allyId: 'borak', name: 'Borak', order: 'held' }
		]);

		startRankBattle(dreaming);
		const started = buildRankHudActive(dreaming, { inventory, fleeChannel });
		expect(started).toMatchObject({
			started: true,
			lesson: { index: 0, step: 'see-where-it-lands', done: false }
		});

		const lirra = createRankBattle(createReferenceRankBattleSetup('wildwood-wolves-climb'));
		expect(buildRankHudActive(lirra, { inventory, fleeChannel })).toMatchObject({
			allies: [{ allyId: 'lirra', name: 'Lirra', order: 'held' }],
			ordersEnabled: true,
			lesson: null,
			nerve: { current: 0, max: 5, cost: 3 }
		});
	});

	it('flags a shield up or blocked and drops it on the hunters’ side', () => {
		const state = createRankBattle(createReferenceRankBattleSetup('raid-soldiers-lane'));
		const unitId = state.foes[0]!.unitId;

		const raised = buildRankHudActive(state, { inventory, fleeChannel });
		expect(raised.enemies.every((plate) => plate.shieldUp && !plate.snareProof)).toBe(true);

		const blocked = buildRankHudActive(state, {
			inventory,
			fleeChannel,
			blockedUntil: new Map([[unitId, 400]])
		});
		expect(blocked.enemies[0]!.blocked).toBe(true);
		expect(blocked.enemies[1]!.blocked).toBe(false);

		state.now = 500;
		for (const foe of state.foes) foe.stage = 'recovery';
		const down = buildRankHudActive(state, {
			inventory,
			fleeChannel,
			blockedUntil: new Map([[unitId, 400]])
		});
		expect(down.enemies.every((plate) => !plate.shieldUp && !plate.blocked)).toBe(true);
	});

	it('flags the Captain as snare-proof and the enraged Boar King with its shorter hold', () => {
		const captain = createRankBattle(createReferenceRankBattleSetup('sun-crest-captain'));
		expect(buildRankHudActive(captain, { inventory, fleeChannel }).enemies[0]).toMatchObject({
			snareProof: true,
			enraged: false,
			shieldUp: false
		});

		const state = createRankBattle(createReferenceRankBattleSetup('boar-king'));
		const boar = state.foes[0]!;
		boar.phase = 2;
		boar.stage = 'held';
		boar.stageStartedAt = state.now - 1_000;
		boar.stageEndsAt = state.now + 1_000;

		const active = buildRankHudActive(state, { inventory, fleeChannel });
		expect(active.enemies[0]).toMatchObject({
			enraged: true,
			status: { kind: 'snared', msLeft: 1_000, ratioLeft: 0.5 }
		});
	});

	it('keeps the drain ratio on the active hold when the Boar King enrages mid-hold', () => {
		const state = createRankBattle(createReferenceRankBattleSetup('boar-king'));
		const boar = state.foes[0]!;
		boar.phase = 1;
		boar.stage = 'held';
		boar.stageStartedAt = state.now;
		boar.stageEndsAt = state.now + 3_000;
		state.now += 600;
		boar.phase = 2;

		const active = buildRankHudActive(state, { inventory, fleeChannel });
		expect(active.enemies[0]).toMatchObject({
			enraged: true,
			status: { kind: 'snared', msLeft: 2_400, ratioLeft: 0.8 }
		});
	});
});
