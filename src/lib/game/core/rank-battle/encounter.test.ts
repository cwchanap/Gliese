import { describe, expect, it } from 'vitest';

import {
	rankEncounterIds,
	rankPacks,
	rankEncounterReferences
} from '$lib/game/content/rank-battle';
import { startFleeChannel } from '$lib/game/core/battle-presentation';
import { createRankBattle } from '$lib/game/core/rank-battle/battle';
import { buildRankBattleResult, stepRankFrame } from '$lib/game/core/rank-battle/encounter';
import { createReferenceRankBattleSetup } from '$lib/game/core/rank-battle/setup';
import { createRankTestPayload } from '$lib/game/phaser/rank-test-payload';

const idle = { press: null, held: null, snare: false };

describe('the real encounter fights', () => {
	it.each(rankEncounterIds)(
		'%s: stands every foe on its own spot, apart from allies',
		(encounterId) => {
			const setup = createReferenceRankBattleSetup(encounterId);
			const state = createRankBattle(setup);
			const spots = [state.hero.spot, ...state.foes.map((foe) => foe.home)];
			for (const ally of state.allies) spots.push(ally.spot);

			expect(new Set(spots.map((spot) => JSON.stringify(spot))).size).toBe(spots.length);
			expect(state.foes).toHaveLength(rankPacks[encounterId].length);
			expect(state.allies.map((ally) => ally.allyId)).toEqual(setup.allies ?? []);
			expect(state.hero.hp).toBe(setup.hero.maxHp);
		}
	);

	it.each(rankEncounterIds)(
		'%s: has a payload with its reference hero and items',
		(encounterId) => {
			const setup = createReferenceRankBattleSetup(encounterId);
			const { saveState, hero, sourceEncounterId, sourceMapId, foes, allies, settings } =
				createRankTestPayload(encounterId);

			expect(sourceEncounterId).toBe(encounterId);
			expect(sourceMapId).toBe(saveState.mapId);
			expect(foes).toEqual(rankPacks[encounterId].map((foe) => ({ ...foe })));
			expect(allies).toEqual(setup.allies);
			expect(settings).toEqual(setup.settings);
			expect(hero).toEqual(setup.hero);
			expect(saveState.inventory.equipment).toEqual(rankEncounterReferences[encounterId].gear);
		}
	);
});

describe('stepRankFrame', () => {
	it('flees before a frame that would finish the channel', () => {
		const state = createRankBattle(createReferenceRankBattleSetup('wildwood-wolves-mouth'));
		const flee = startFleeChannel(0, 20);

		expect(stepRankFrame(state, flee, idle, 10).fled).toBe(false);
		expect(stepRankFrame(state, flee, idle, 10).fled).toBe(true);
		expect(state.now).toBe(10);
	});

	it('keeps a win already decided when the channel completes', () => {
		const state = createRankBattle(createReferenceRankBattleSetup('wildwood-wolves-mouth'));
		state.outcome = 'victory';

		expect(stepRankFrame(state, startFleeChannel(0, 5), idle, 10).fled).toBe(false);
	});
});

describe('buildRankBattleResult', () => {
	it('pays the foes of a win only', () => {
		const payload = createRankTestPayload('mistfen-toads-entry');
		const state = createRankBattle(createReferenceRankBattleSetup('mistfen-toads-entry'));
		const input = { payload, state, inventory: payload.saveState.inventory, random: () => 0 };

		expect(buildRankBattleResult({ ...input, outcome: 'victory' }).defeatedUnits).toHaveLength(2);
		expect(buildRankBattleResult({ ...input, outcome: 'defeat' }).defeatedUnits).toEqual([]);
	});
});
