import { describe, expect, it } from 'vitest';

import { openingMapId } from '$lib/game/content/maps';
import { getQuest, mainQuestIds } from '$lib/game/content/quests';
import {
	applyBattleResultToSaveState,
	type BattleResult,
	type BattleStartPayload,
	type BattleSummary
} from '$lib/game/core/battle';
import { startFleeChannel } from '$lib/game/core/battle-presentation';
import { createSnareBattle, type SnareBattleState } from '$lib/game/core/snare-battle/battle';
import { snareFightSetup, type SnareFightId } from '$lib/game/core/snare-battle/fights';
import { snareTuning } from '$lib/game/core/snare-battle/tuning';
import {
	buildBattleHudState,
	buildSnareHudActive,
	countConsumables,
	countHealingItems
} from '$lib/game/phaser/battle-hud';
import { createNewSaveState } from '$lib/game/save/save-state';
import type { HudBattleActive } from '$lib/game/ui-bridge/events';

const active: HudBattleActive = {
	targetUnitId: null,
	enemies: [],
	hero: { stance: 'running', focus: 0, focusSlots: 3 },
	heals: 0,
	flee: { status: 'idle', progress: 0 }
};

function payloadFor(): BattleStartPayload {
	const saveState = createNewSaveState();
	return {
		saveState: {
			...saveState,
			mapId: 'overworld',
			inventory: { stacks: [{ itemId: 'field-potion', quantity: 2 }], equipment: [] }
		},
		sourceMapId: 'overworld',
		sourceEncounterId: 'wildwood-wolves-mouth',
		sourceEnemyId: 'forest-wolf',
		enemyCount: 1,
		hero: { hp: 12, maxHp: 20, attack: 5, defense: 1 }
	};
}

describe('battle HUD state', () => {
	it('shows the live fight: hero HP, items, map and the active battle HUD', () => {
		const payload = payloadFor();
		const state = buildBattleHudState({
			payload,
			hero: { hp: 9, maxHp: 20, attack: 5, defense: 1 },
			inventory: payload.saveState.inventory,
			status: 'Fighting',
			summary: null,
			active
		});

		expect(state).toMatchObject({
			ready: true,
			mapId: 'overworld',
			hp: 9,
			maxHp: 20,
			attack: 5,
			defense: 1,
			heals: 2,
			status: 'Fighting',
			battle: { phase: 'active', summary: null, active }
		});
		expect(state.inventory.consumables).toHaveLength(1);
	});

	it('shows the summary and the saved stats once the result is applied', () => {
		const payload = payloadFor();
		const result: BattleResult = {
			outcome: 'victory',
			sourceMapId: payload.sourceMapId,
			sourceEncounterId: payload.sourceEncounterId,
			sourceEnemyId: payload.sourceEnemyId,
			finalHeroHp: 4,
			inventory: { stacks: [{ itemId: 'field-potion', quantity: 1 }], equipment: [] },
			defeatedUnits: [
				{
					unitId: 'wildwood-wolves-mouth:unit:0',
					unitIndex: 0,
					enemyId: 'forest-wolf',
					xpReward: 5,
					coinReward: 3,
					drops: []
				}
			]
		};
		const application = applyBattleResultToSaveState(payload.saveState, result);
		const state = buildBattleHudState({
			payload,
			applied: application.saveState,
			hero: { hp: 4, maxHp: 20, attack: 5, defense: 1 },
			inventory: result.inventory,
			status: 'Victory',
			summary: application.summary,
			active
		});

		expect(state.battle).toMatchObject({
			phase: 'summary',
			active: null,
			summary: { outcome: 'victory', enemiesDefeated: 1, xpGained: 5, coinsGained: 3 }
		});
		expect(state.wallet.coins).toBe(application.saveState.wallet.coins);
		expect(state.heals).toBe(1);
	});
});

describe('battle item counts', () => {
	it('counts every consumable, but only healing ones as heals', () => {
		const inventory = {
			stacks: [
				{ itemId: 'field-potion', quantity: 2 },
				{ itemId: 'not-an-item', quantity: 5 }
			],
			equipment: []
		};

		expect(countConsumables(inventory)).toBe(2);
		expect(countHealingItems(inventory)).toBe(2);
	});
});

describe('battle HUD state: the bag and the summary details', () => {
	it('lists consumables, equipment (worn or not) and key items, and skips unknown items', () => {
		const payload = payloadFor();
		const saveState = {
			...payload.saveState,
			equipment: { ...payload.saveState.equipment, weapon: 'practice-spear' }
		};
		const state = buildBattleHudState({
			payload: { ...payload, saveState },
			hero: payload.hero,
			inventory: {
				stacks: [
					{ itemId: 'field-potion', quantity: 2 },
					{ itemId: 'meadow-token', quantity: 1 },
					{ itemId: 'not-an-item', quantity: 4 }
				],
				equipment: ['practice-spear', 'ancestral-amulet', 'not-an-item']
			},
			status: 'Fighting',
			summary: null,
			active
		});

		expect(state.inventory.consumables.map((item) => item.itemId)).toEqual(['field-potion']);
		expect(state.inventory.keyItems.map((item) => item.itemId)).toEqual(['meadow-token']);
		expect(state.inventory.equipment.map(({ itemId, equipped }) => [itemId, equipped])).toEqual([
			['practice-spear', true],
			['ancestral-amulet', false]
		]);
		expect(state.inventory.equipped.weapon).toBe('practice-spear');
	});

	it('names the drops, the quests it finished and the progress it made', () => {
		const questId = mainQuestIds[0];
		const quest = getQuest(questId)!;
		const objectiveId = quest.objectives[0]!.id;
		const payload = payloadFor();
		const summary: BattleSummary = {
			outcome: 'victory',
			enemiesDefeated: 2,
			xpGained: 12,
			coinsGained: 7,
			drops: [
				{ itemId: 'field-potion', quantity: 1 },
				{ itemId: 'not-an-item', quantity: 2 }
			],
			leveledUp: true,
			completedQuestIds: [questId, 'not-a-quest'],
			questRewards: [{ questId, title: quest.title, reward: { xp: 10, coins: 5 } }],
			questProgress: [
				{
					questId,
					title: quest.title,
					objectiveId,
					progressLabel: 'Wolves',
					previousProgress: 1,
					currentProgress: 2,
					target: 4
				}
			]
		};
		const state = buildBattleHudState({
			payload,
			hero: payload.hero,
			inventory: payload.saveState.inventory,
			status: 'Victory',
			summary,
			active
		});

		expect(state.battle.summary).toMatchObject({
			outcome: 'victory',
			enemiesDefeated: 2,
			leveledUp: true,
			drops: [
				{ itemId: 'field-potion', quantity: 1 },
				{ itemId: 'not-an-item', name: 'not-an-item', quantity: 2 }
			],
			completedQuestTitles: [expect.any(String)],
			questRewards: [{ title: expect.any(String), rewardSummary: expect.any(String) }],
			questProgress: [
				{
					questId,
					previousProgress: 1,
					currentProgress: 2,
					target: 4,
					progressLabel: expect.any(String)
				}
			]
		});
		expect(state.battle.summary?.completedQuestTitles).toHaveLength(1);
	});

	it('falls back to the opening map for a source map it does not know', () => {
		const payload = { ...payloadFor(), sourceMapId: 'no-such-map' };
		const state = buildBattleHudState({
			payload,
			hero: payload.hero,
			inventory: payload.saveState.inventory,
			status: 'Fighting',
			summary: null,
			active
		});

		expect(state.mapId).toBe(openingMapId);
	});
});

describe('live fight HUD', () => {
	const bag = { stacks: [{ itemId: 'field-potion', quantity: 2 }], equipment: [] };
	const idle = { status: 'idle' } as const;

	function fight(fightId: SnareFightId): SnareBattleState {
		return createSnareBattle(snareFightSetup(fightId));
	}

	function build(state: SnareBattleState) {
		return buildSnareHudActive(state, { inventory: bag, fleeChannel: idle });
	}

	it('lists every foe, living or down, with its HP, name, art and the target', () => {
		const state = fight('wolves-3');
		state.enemies[2]!.hp = 0;
		state.enemies[2]!.defeated = true;
		state.enemies[1]!.hp = 20;

		const result = build(state);

		expect(result.targetUnitId).toBe(state.enemies[0]!.unitId);
		expect(result.enemies).toHaveLength(3);
		expect(result.enemies[1]).toMatchObject({
			unitId: state.enemies[1]!.unitId,
			enemyId: 'forest-wolf',
			name: 'Forest Wolf',
			hp: 20,
			maxHp: 48,
			defeated: false,
			artPath: '/game/assets/heroic-ui/enemies/forest-wolf.png'
		});
		expect(result.enemies[2]).toMatchObject({ hp: 0, defeated: true, status: null });
	});

	it('counts the healing items in the bag and nothing else', () => {
		const state = fight('wolves-2');

		expect(build(state).heals).toBe(2);
		expect(
			buildSnareHudActive(state, { inventory: { stacks: [], equipment: [] }, fleeChannel: idle })
				.heals
		).toBe(0);
	});

	it('reports the flee channel and how far along it is', () => {
		const state = fight('wolves-2');
		state.now = 1_200;

		expect(build(state).flee).toEqual({ status: 'idle', progress: 0 });
		expect(
			buildSnareHudActive(state, { inventory: bag, fleeChannel: startFleeChannel(0) }).flee
		).toEqual({ status: 'channeling', progress: 0.5 });
	});

	describe('foe status', () => {
		it('shows a snare with its time left and the part of it still to run', () => {
			const state = fight('wolves-2');
			const wolf = state.enemies[0]!;
			state.now = 1_000;
			wolf.snaredUntil = state.now + 3_000;

			expect(build(state).enemies[0]!.status).toEqual({
				kind: 'snared',
				msLeft: 3_000,
				ratioLeft: 3_000 / snareTuning.enemies['forest-wolf'].snareMs
			});
			expect(build(state).enemies[1]!.status).toBeNull();
		});

		it("measures a stun by the Boar King's edge stun", () => {
			const state = fight('boar-king');
			state.now = 4_000;
			state.enemies[0]!.stunnedUntil = state.now + 1_000;

			expect(build(state).enemies[0]!.status).toEqual({
				kind: 'stunned',
				msLeft: 1_000,
				ratioLeft: 0.4
			});
		});

		it('shows the snare while both hold, and nothing once they have run out', () => {
			const state = fight('boar-king');
			const boar = state.enemies[0]!;
			state.now = 1_000;
			boar.snaredUntil = 3_000;
			boar.stunnedUntil = 2_000;

			expect(build(state).enemies[0]!.status?.kind).toBe('snared');

			state.now = 3_000;
			expect(build(state).enemies[0]!.status).toBeNull();
		});

		it('keeps the ratio from passing 1 and shows nothing for a foe that is down', () => {
			const state = fight('wolves-2');
			const first = state.enemies[0]!;
			const second = state.enemies[1]!;
			first.snaredUntil = 60_000;
			second.snaredUntil = 5_000;
			second.defeated = true;

			const result = build(state);

			expect(result.enemies[0]!.status?.ratioLeft).toBe(1);
			expect(result.enemies[1]!.status).toBeNull();
		});
	});

	describe('foe traits', () => {
		it('counts Bound rings against the loops it takes to snare', () => {
			const state = fight('boar-king');
			state.enemies[0]!.boundRings = 2;

			expect(build(state).enemies[0]).toMatchObject({
				boundRings: 2,
				loopsToSnare: 3,
				snareProof: false
			});
			expect(build(fight('wolves-2')).enemies[0]).toMatchObject({
				boundRings: 0,
				loopsToSnare: 1
			});
		});

		it('flags the Boar King enraged from phase 2 only', () => {
			const state = fight('boar-king');

			expect(build(state).enemies[0]!.enraged).toBe(false);

			state.enemies[0]!.phase = 2;
			expect(build(state).enemies[0]!.enraged).toBe(true);
		});

		it('flags the Sun Crest captain as proof against the snare', () => {
			const result = build(fight('captain'));

			expect(result.enemies[0]).toMatchObject({ snareProof: true, enraged: false, status: null });
			expect(build(fight('wolves-2')).enemies[0]!.snareProof).toBe(false);
		});
	});

	describe("Grik's stance", () => {
		const { focusEvery } = snareTuning.hero;

		it('runs while he moves and throws while he stands', () => {
			const state = fight('wolves-2');

			state.hero.planted = false;
			expect(build(state).hero.stance).toBe('running');

			state.hero.planted = true;
			expect(build(state).hero.stance).toBe('planted');
		});

		it('is staggered while a hit stops his throws, before anything else', () => {
			const state = fight('wolves-2');
			state.now = 500;
			state.hero.planted = true;
			state.hero.staggeredUntil = 1_000;
			state.lineBlockedUntil = 1_000;

			expect(build(state).hero.stance).toBe('staggered');

			state.now = 1_000;
			state.lineBlockedUntil = 1_500;
			expect(build(state).hero.stance).toBe('line-cut');

			state.now = 1_500;
			expect(build(state).hero.stance).toBe('planted');
		});

		it('shows a cut line over running and planted', () => {
			const state = fight('wolves-2');
			state.now = 100;
			state.lineBlockedUntil = 600;

			state.hero.planted = false;
			expect(build(state).hero.stance).toBe('line-cut');

			state.hero.planted = true;
			expect(build(state).hero.stance).toBe('line-cut');
		});

		it('fills as many Focus pips as the throws since the last doubled one, one fewer than the cycle', () => {
			const state = fight('wolves-2');

			expect(build(state).hero).toMatchObject({ focus: 0, focusSlots: focusEvery - 1 });

			state.hero.focusCount = 2;
			expect(build(state).hero.focus).toBe(2);

			state.hero.focusCount = focusEvery - 1;
			expect(build(state).hero.focus).toBe(focusEvery - 1);

			// The throw that doubles starts a new cycle.
			state.hero.focusCount = focusEvery;
			expect(build(state).hero.focus).toBe(0);

			state.hero.focusCount = focusEvery + 1;
			expect(build(state).hero.focus).toBe(1);
		});
	});
});
