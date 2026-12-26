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

	it('counts the refill of a spent snare and the hold on a caught beast', () => {
		const state = createRankBattle(createReferenceRankBattleSetup('wildwood-wolves-mouth'));
		startRankBattle(state);
		stepRankBattle(state, { press: null, held: null, snare: true }, 100);
		state.foes[0]!.stage = 'held';
		state.now += rankTuning.snare.refillMs / 2;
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
});
