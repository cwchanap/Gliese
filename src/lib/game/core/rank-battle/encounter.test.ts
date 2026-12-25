import { describe, expect, it } from 'vitest';

import { startFleeChannel } from '$lib/game/core/battle-presentation';
import { createRankBattle } from '$lib/game/core/rank-battle/battle';
import { buildRankBattleResult, stepRankFrame } from '$lib/game/core/rank-battle/encounter';
import { rankFightIds, rankFights, rankFightSetup } from '$lib/game/core/rank-battle/fights';
import { createRankTestPayload } from '$lib/game/phaser/rank-test-payload';

const idle = { press: null, held: null, snare: false };

describe('the test fights', () => {
	it.each(rankFightIds)('%s: stands every foe on its own spot, apart from Drogg', (fightId) => {
		const state = createRankBattle(rankFightSetup(fightId));
		const spots = [state.hero.spot, ...state.foes.map((foe) => foe.home)];
		if (state.ally) spots.push(state.ally.spot);

		expect(new Set(spots.map((spot) => JSON.stringify(spot))).size).toBe(spots.length);
		expect(state.ally !== null).toBe(rankFights[fightId].ally);
		expect(state.hero.hp).toBe(rankFights[fightId].hero.maxHp);
	});

	it.each(rankFightIds)('%s: has a payload with its preset hero and items', (fightId) => {
		const fight = rankFights[fightId];
		const { saveState, hero, sourceEncounterId, enemyCount } = createRankTestPayload(fightId);

		expect(sourceEncounterId).toBe(`battle-test:${fightId}`);
		expect(enemyCount).toBe(fight.foes.length);
		expect(hero).toMatchObject({ hp: fight.hero.maxHp, attack: fight.hero.attack });
		expect(saveState.player.level).toBe(fight.hero.level);
		expect(saveState.inventory.stacks).toEqual(fight.items);
	});
});

describe('stepRankFrame', () => {
	it('flees before a frame that would finish the channel', () => {
		const state = createRankBattle(rankFightSetup('ranks-alone'));
		const flee = startFleeChannel(0, 20);

		expect(stepRankFrame(state, flee, idle, 10).fled).toBe(false);
		expect(stepRankFrame(state, flee, idle, 10).fled).toBe(true);
		expect(state.now).toBe(10);
	});
});

describe('buildRankBattleResult', () => {
	it('pays the foes of a win only', () => {
		const payload = createRankTestPayload('ranks-mixed');
		const state = createRankBattle(rankFightSetup('ranks-mixed'));
		const input = { payload, state, inventory: payload.saveState.inventory, random: () => 0 };

		expect(buildRankBattleResult({ ...input, outcome: 'victory' }).defeatedUnits).toHaveLength(4);
		expect(buildRankBattleResult({ ...input, outcome: 'defeat' }).defeatedUnits).toEqual([]);
	});
});
