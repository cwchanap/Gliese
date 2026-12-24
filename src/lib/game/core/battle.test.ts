import { describe, expect, it, vi } from 'vitest';

import { shrineOfAuroraInteriorMap } from '$lib/game/content/maps';
import { anchorPoint } from '$lib/game/content/maps/overworld/world';
import type { QuestReward } from '$lib/game/content/quests';
import { applyExperienceGain } from '$lib/game/core/progression';
import { startingPlayer } from '$lib/game/content/player';
import { createEmptyEquipment } from '$lib/game/core/equipment';
import { deriveEffectiveStats, getHeroBaseStats } from '$lib/game/core/stats';
import { getStoryProgress } from '$lib/game/core/quests';
import { questStateAt } from '$lib/game/core/quests.fixtures';
import {
	createMorningSaveState,
	createNewSaveState,
	normalizePlayerPosition,
	type SaveState
} from '$lib/game/save/save-state';
import {
	applyBattleResultToSaveState,
	buildBattleUnitId,
	buildBattleUnitSourceId,
	groupBattleDrops,
	isFacedFight,
	normalizeBattleEnemyCount,
	rollBattleEnemyCount,
	type BattleResult
} from './battle';

// No shipped lose-battle objective grants items yet, so one regression injects
// a synthetic scripted reward into the real applyQuestEvent result through
// this flag; every other test sees the unmodified delegate.
const scriptedLoseBattleReward = vi.hoisted(() => ({
	current: null as QuestReward | null
}));

vi.mock('$lib/game/core/quests', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/game/core/quests')>();
	return {
		...actual,
		applyQuestEvent: (input: Parameters<typeof actual.applyQuestEvent>[0]) => {
			const result = actual.applyQuestEvent(input);
			if (scriptedLoseBattleReward.current && input.event.type === 'lose-battle') {
				result.rewards.push({
					questId: 'prologue-raid',
					title: 'Synthetic scripted reward',
					reward: scriptedLoseBattleReward.current
				});
			}
			return result;
		}
	};
});

describe('battle contracts', () => {
	it('rolls an inclusive 1 to 4 enemy count', () => {
		expect(rollBattleEnemyCount(() => 0)).toBe(1);
		expect(rollBattleEnemyCount(() => 0.999)).toBe(4);
		expect(rollBattleEnemyCount(() => 0.5)).toBe(3);
	});

	it('names enemy units by world encounter and index', () => {
		expect(buildBattleUnitId('raid-soldiers-lane', 2)).toBe('raid-soldiers-lane:unit:2');
		expect(buildBattleUnitSourceId('raid-soldiers-lane', 2)).toBe(
			'encounter:raid-soldiers-lane:unit:2'
		);
	});

	it('clamps battle enemy counts to the supported range', () => {
		expect(normalizeBattleEnemyCount(Number.NaN)).toBe(1);
		expect(normalizeBattleEnemyCount(0)).toBe(1);
		expect(normalizeBattleEnemyCount(25)).toBe(4);
	});

	it('groups repeated item drops for summary display', () => {
		expect(
			groupBattleDrops([
				{ itemId: 'field-potion', quantity: 1 },
				{ itemId: 'field-potion', quantity: 2 },
				{ itemId: 'greater-field-potion', quantity: 1 }
			])
		).toEqual([
			{ itemId: 'field-potion', quantity: 3 },
			{ itemId: 'greater-field-potion', quantity: 1 }
		]);
	});

	function soldierUnits(count: number, drops = [{ itemId: 'field-potion', quantity: 1 }]) {
		return Array.from({ length: count }, (_, unitIndex) => ({
			unitId: `raid-soldiers-lane:unit:${unitIndex}`,
			unitIndex,
			enemyId: 'human-soldier',
			xpReward: 5,
			coinReward: 6,
			drops: unitIndex === 0 ? drops : []
		}));
	}

	function soldierVictory(saveState: SaveState, count: number): BattleResult {
		return {
			outcome: 'victory',
			sourceMapId: 'overworld',
			sourceEncounterId: 'raid-soldiers-lane',
			sourceEnemyId: 'human-soldier',
			finalHeroHp: 14,
			inventory: saveState.inventory,
			defeatedUnits: soldierUnits(count)
		};
	}

	function raidSaveState(): SaveState {
		const save = createMorningSaveState();
		return {
			...save,
			mapId: 'overworld',
			player: { ...save.player, x: 1_200, y: 5_440, facing: 'down' },
			quests: questStateAt('repel-the-soldiers')
		};
	}

	it('applies a victory with per-unit rewards, drops, quest progress, and one cleared marker', () => {
		const saveState = raidSaveState();

		const application = applyBattleResultToSaveState(saveState, soldierVictory(saveState, 3));
		const expected = applyExperienceGain(
			{
				level: saveState.player.level,
				xp: saveState.player.xp,
				hp: 14,
				attack: saveState.player.attack
			},
			15
		);

		const { x, y } = application.saveState.player;
		expect(application.saveState.player).toMatchObject({
			...expected,
			facing: 'down'
		});
		// The input return point is blocked raid terrain, so final normalization
		// nudges it to the nearest walkable spot (checked against the resulting
		// story-gated geometry, like the fled-result regressions below).
		expect(
			normalizePlayerPosition('overworld', saveState.player, application.saveState.quests)
		).not.toEqual(saveState.player);
		expect(
			normalizePlayerPosition(
				'overworld',
				application.saveState.player,
				application.saveState.quests
			)
		).toEqual(application.saveState.player);
		expect(Math.hypot(x - 1_200, y - 5_440)).toBeLessThanOrEqual(128);
		expect(application.saveState.wallet.coins).toBe(saveState.wallet.coins + 18);
		expect(application.saveState.flags.clearedEncounters).toEqual(['raid-soldiers-lane']);
		expect(application.saveState.flags.clearedEncounterUnitCounts).toEqual({
			'raid-soldiers-lane': 3
		});
		expect(application.saveState.flags.resolvedEncounterDrops).toEqual({
			'raid-soldiers-lane': [{ itemId: 'field-potion', quantity: 1 }]
		});
		expect(application.saveState.quests.entries['prologue-raid']).toMatchObject({
			currentObjectiveId: 'repel-the-soldiers',
			progress: 3,
			countedSourceIds: [
				'encounter:raid-soldiers-lane:unit:0',
				'encounter:raid-soldiers-lane:unit:1',
				'encounter:raid-soldiers-lane:unit:2'
			]
		});
		expect(application.summary).toMatchObject({
			outcome: 'victory',
			enemiesDefeated: 3,
			xpGained: 15,
			coinsGained: 18,
			leveledUp: expected.level > saveState.player.level,
			drops: [{ itemId: 'field-potion', quantity: 1 }],
			completedQuestIds: [],
			questRewards: [],
			questProgress: [
				expect.objectContaining({
					questId: 'prologue-raid',
					objectiveId: 'repel-the-soldiers',
					previousProgress: 0,
					currentProgress: 3,
					target: 6
				})
			]
		});
	});

	it('reports a finished objective at its full count and moves the chain on', () => {
		const saveState = raidSaveState();

		const application = applyBattleResultToSaveState(saveState, soldierVictory(saveState, 6));

		expect(getStoryProgress(application.saveState.quests)).toEqual({
			questId: 'prologue-raid',
			objectiveId: 'reach-the-gate'
		});
		expect(application.summary?.questProgress).toEqual([
			expect.objectContaining({ objectiveId: 'repel-the-soldiers', currentProgress: 6, target: 6 })
		]);
	});

	it('does not count the same battle units twice', () => {
		const saveState = raidSaveState();
		const first = applyBattleResultToSaveState(saveState, soldierVictory(saveState, 2));

		const again = applyBattleResultToSaveState(first.saveState, soldierVictory(first.saveState, 2));

		expect(again.saveState.quests.entries['prologue-raid']?.progress).toBe(2);
		expect(again.summary?.questProgress).toEqual([]);
	});

	it('auto-equips a synthetic gear drop and keeps the replaced weapon owned in the returned save', () => {
		const base = raidSaveState();
		const saveState: SaveState = {
			...base,
			inventory: { stacks: [], equipment: ['practice-spear'] },
			equipment: { ...createEmptyEquipment(), weapon: 'practice-spear' }
		};
		// A synthetic drop: no enemy loot table grants hunters-knife, but battle
		// drops must follow the same non-shop auto-equip policy as field rewards.
		const result: BattleResult = {
			...soldierVictory(saveState, 1),
			defeatedUnits: soldierUnits(1, [{ itemId: 'hunters-knife', quantity: 1 }])
		};

		const application = applyBattleResultToSaveState(saveState, result);

		// ATK 4 strictly outranks the equipped spear's ATK 1, so the knife lands
		// worn in the returned save while the spear stays owned in the pack.
		expect(application.saveState.equipment.weapon).toBe('hunters-knife');
		expect(application.saveState.inventory.equipment).toEqual(['practice-spear', 'hunters-knife']);
		expect(application.summary?.drops).toEqual([{ itemId: 'hunters-knife', quantity: 1 }]);
	});

	it('completes a scripted loss and queues its scene when the hero falls to the captain', () => {
		const saveState = { ...createMorningSaveState(), quests: questStateAt('charge-the-captain') };

		const application = applyBattleResultToSaveState(saveState, {
			outcome: 'defeat',
			sourceMapId: 'overworld',
			sourceEncounterId: 'sun-crest-captain',
			sourceEnemyId: 'sun-crest-captain',
			finalHeroHp: 0,
			inventory: saveState.inventory,
			defeatedUnits: []
		});

		expect(application.saveState.mapId).toBe(shrineOfAuroraInteriorMap.id);
		// The scripted loss is the story beat itself: no summary — the queued
		// scene takes over directly.
		expect(application.summary).toBeNull();
		expect(getStoryProgress(application.saveState.quests)).toEqual({
			questId: 'prologue-escape',
			objectiveId: 'wake-in-the-shrine'
		});
		expect(application.saveState.quests.pendingEffects).toEqual([
			{ type: 'play-scene', sceneId: 'prologue.captain-sneers' }
		]);
	});

	it('wakes the hero in the shrine after an ordinary raid loss, without advancing the raid', () => {
		const saveState = raidSaveState();

		const application = applyBattleResultToSaveState(saveState, {
			outcome: 'defeat',
			sourceMapId: 'overworld',
			sourceEncounterId: 'raid-soldiers-lane',
			sourceEnemyId: 'human-soldier',
			finalHeroHp: 0,
			inventory: saveState.inventory,
			defeatedUnits: []
		});

		expect(application.saveState.mapId).toBe(shrineOfAuroraInteriorMap.id);
		// An ordinary loss is not a story beat: the standard defeat summary shows.
		expect(application.summary).toMatchObject({ outcome: 'defeat', enemiesDefeated: 0 });
		expect(getStoryProgress(application.saveState.quests)).toEqual(
			getStoryProgress(saveState.quests)
		);
	});

	it('wakes the hero at the tunnel end after a loss on the escape, clear of the burning village', () => {
		const saveState = {
			...createMorningSaveState(),
			mapId: 'ruins-threshold',
			quests: questStateAt('climb-to-the-ridge')
		};

		const application = applyBattleResultToSaveState(saveState, {
			outcome: 'defeat',
			sourceMapId: 'ruins-threshold',
			sourceEncounterId: 'threshold-crawlers',
			sourceEnemyId: 'tunnel-crawler',
			finalHeroHp: 0,
			inventory: saveState.inventory,
			defeatedUnits: []
		});

		expect(application.saveState.mapId).toBe('ruins-core');
		expect(application.saveState.player).toMatchObject({
			hp: 20,
			x: 5_376,
			y: 3_200,
			facing: 'left'
		});
	});

	it('applies a fled result by restoring the hero at the return position with no rewards', () => {
		const baseState = createMorningSaveState();
		const saveState = {
			...baseState,
			mapId: 'ruins-threshold',
			player: {
				...baseState.player,
				x: 512,
				y: 3_200,
				facing: 'right' as const,
				hp: 6
			}
		};
		const result: BattleResult = {
			outcome: 'fled',
			sourceMapId: 'ruins-threshold',
			sourceEncounterId: 'threshold-crawlers',
			sourceEnemyId: 'tunnel-crawler',
			finalHeroHp: 6,
			inventory: saveState.inventory,
			defeatedUnits: [
				{
					unitId: 'threshold-crawlers:unit:0',
					unitIndex: 0,
					enemyId: 'tunnel-crawler',
					xpReward: 4,
					coinReward: 4,
					drops: [{ itemId: 'field-potion', quantity: 1 }]
				}
			]
		};

		const application = applyBattleResultToSaveState(saveState, result);

		expect(application.summary).toBeNull();
		expect(application.saveState.mapId).toBe('ruins-threshold');
		expect(application.saveState.player).toMatchObject({
			hp: 6,
			x: 512,
			y: 3_200,
			facing: 'right'
		});
		expect(application.saveState.inventory).toEqual(saveState.inventory);
		expect(application.saveState.wallet).toEqual(saveState.wallet);
		expect(application.saveState.flags.clearedEncounters).toEqual([]);
		expect(application.saveState.flags.clearedEncounterUnitCounts).toEqual({});
		expect(application.saveState.flags.resolvedEncounterDrops).toEqual({});
		expect(application.saveState.quests).toEqual(saveState.quests);
		// Fled grants no XP and never levels the hero, even with defeated units carried.
		expect(application.saveState.player).toMatchObject({
			level: saveState.player.level,
			xp: saveState.player.xp
		});
	});

	function mistfenFledResult(encounterId: string): BattleResult {
		return {
			outcome: 'fled',
			sourceMapId: 'overworld',
			sourceEncounterId: encounterId,
			sourceEnemyId: 'mist-toad',
			finalHeroHp: 8,
			inventory: createMorningSaveState().inventory,
			defeatedUnits: []
		};
	}

	// Walkability as normalizePlayerPosition sees it: the story-gated overworld
	// grid and obstacles at the save's own story progress.
	it('keeps a walkable Mistfen return position identical when applying a fled result', () => {
		const reeds = anchorPoint('mistfen-toads-reeds');
		const saveState = {
			...createMorningSaveState(),
			mapId: 'overworld',
			player: { ...createMorningSaveState().player, ...reeds, facing: 'right' as const },
			quests: questStateAt('gather-moonmoss')
		};
		expect(normalizePlayerPosition('overworld', saveState.player, saveState.quests)).toEqual(
			saveState.player
		);

		const application = applyBattleResultToSaveState(
			saveState,
			mistfenFledResult('mistfen-toads-reeds')
		);

		expect(application.saveState.player).toMatchObject({
			x: reeds.x,
			y: reeds.y,
			facing: 'right'
		});
	});

	it('returns to the position captured in the battle-start save', () => {
		const save = createMorningSaveState();
		const reeds = anchorPoint('mistfen-toads-reeds');
		const saveState = {
			...save,
			mapId: 'overworld',
			player: { ...save.player, ...reeds, facing: 'right' as const },
			quests: questStateAt('gather-moonmoss')
		};
		const result = {
			outcome: 'fled',
			sourceMapId: 'overworld',
			sourceEncounterId: 'mistfen-toads-reeds',
			sourceEnemyId: 'mist-toad',
			finalHeroHp: 8,
			inventory: save.inventory,
			defeatedUnits: []
		} as BattleResult;

		const application = applyBattleResultToSaveState(saveState, result);
		expect(application.saveState.player).toMatchObject({ ...reeds, facing: 'right', hp: 8 });
	});

	it('nudges a blocked Mistfen-area return to walkable ground when applying a fled result', () => {
		const pool = anchorPoint('mistfen-toads-pool');
		const stranded = { x: pool.x, y: pool.y + 64 };
		const saveState = {
			...createMorningSaveState(),
			mapId: 'overworld',
			player: { ...createMorningSaveState().player, ...stranded, facing: 'up' as const },
			quests: questStateAt('gather-moonmoss')
		};
		// The old enemy-home offset: two tiles south of the pool pack, inside the
		// pond basin, which the story-gated Mistfen geometry blocks.
		expect(normalizePlayerPosition('overworld', saveState.player, saveState.quests)).not.toEqual(
			saveState.player
		);

		const application = applyBattleResultToSaveState(
			saveState,
			mistfenFledResult('mistfen-toads-pool')
		);

		const { x, y } = application.saveState.player;
		expect(
			normalizePlayerPosition(
				'overworld',
				application.saveState.player,
				application.saveState.quests
			)
		).toEqual(application.saveState.player);
		expect(Math.hypot(x - stranded.x, y - stranded.y)).toBeLessThanOrEqual(128);
	});

	it('applies a defeat result by sending the hero to the Shrine at full effective HP without rewards', () => {
		const saveState = {
			...createMorningSaveState(),
			mapId: 'ruins-threshold',
			player: {
				...createMorningSaveState().player,
				x: 512,
				y: 3_200,
				facing: 'right' as const,
				hp: 6
			}
		};
		const result: BattleResult = {
			outcome: 'defeat',
			sourceMapId: 'ruins-threshold',
			sourceEncounterId: 'threshold-crawlers',
			sourceEnemyId: 'tunnel-crawler',
			finalHeroHp: 0,
			inventory: saveState.inventory,
			defeatedUnits: []
		};

		const application = applyBattleResultToSaveState(saveState, result);

		expect(application.saveState.mapId).toBe(shrineOfAuroraInteriorMap.id);
		expect(application.saveState.player).toMatchObject({
			hp: 20,
			x: shrineOfAuroraInteriorMap.spawn.x,
			y: shrineOfAuroraInteriorMap.spawn.y,
			facing: shrineOfAuroraInteriorMap.spawnDirection
		});
		expect(application.saveState.wallet).toEqual(saveState.wallet);
		expect(application.saveState.flags.clearedEncounters).toEqual([]);
		expect(application.saveState.flags.clearedEncounterUnitCounts).toEqual({});
		expect(application.saveState.flags.resolvedEncounterDrops).toEqual({});
		expect(application.summary).toMatchObject({
			outcome: 'defeat',
			enemiesDefeated: 0,
			xpGained: 0,
			coinsGained: 0,
			drops: []
		});
	});

	it('restores the full level-and-equipment-adjusted max HP on defeat', () => {
		const saveState = {
			...createMorningSaveState(),
			mapId: 'ruins-threshold',
			player: {
				...createMorningSaveState().player,
				level: 5,
				hp: 1
			},
			equipment: { ...createEmptyEquipment(), body: 'stone-mail' }
		};

		const application = applyBattleResultToSaveState(saveState, {
			outcome: 'defeat',
			sourceMapId: 'ruins-threshold',
			sourceEncounterId: 'threshold-crawlers',
			sourceEnemyId: 'tunnel-crawler',
			finalHeroHp: 0,
			inventory: saveState.inventory,
			defeatedUnits: []
		});

		expect(application.saveState.player.hp).toBe(
			deriveEffectiveStats(getHeroBaseStats(saveState.player), saveState.equipment).maxHp
		);
		expect(application.completedQuestIds).toEqual([]);
	});

	it('derives scripted-defeat wake HP from equipment granted by the loss itself', () => {
		scriptedLoseBattleReward.current = { items: [{ itemId: 'stone-mail', quantity: 1 }] };
		try {
			const saveState = {
				...createMorningSaveState(),
				quests: questStateAt('charge-the-captain')
			};

			const application = applyBattleResultToSaveState(saveState, {
				outcome: 'defeat',
				sourceMapId: 'overworld',
				sourceEncounterId: 'sun-crest-captain',
				sourceEnemyId: 'sun-crest-captain',
				finalHeroHp: 0,
				inventory: saveState.inventory,
				defeatedUnits: []
			});

			// The scripted reward mails +6 maxHp into an empty body slot and
			// auto-equips, so the wake-up restore must read the post-grant
			// loadout rather than the pre-reward save equipment.
			expect(application.saveState.equipment.body).toBe('stone-mail');
			expect(application.saveState.inventory.equipment).toContain('stone-mail');
			expect(application.saveState.player.hp).toBe(
				deriveEffectiveStats(getHeroBaseStats(saveState.player), {
					...createEmptyEquipment(),
					body: 'stone-mail'
				}).maxHp
			);
			expect(application.summary).toBeNull();
		} finally {
			scriptedLoseBattleReward.current = null;
		}
	});

	it('surfaces completedQuestIds directly on BattleApplication for a scripted loss without summary', () => {
		const saveState = {
			...createMorningSaveState(),
			mapId: 'overworld',
			quests: questStateAt('charge-the-captain')
		};

		const application = applyBattleResultToSaveState(saveState, {
			outcome: 'defeat',
			sourceMapId: 'overworld',
			sourceEncounterId: 'sun-crest-captain',
			sourceEnemyId: 'sun-crest-captain',
			finalHeroHp: 0,
			inventory: saveState.inventory,
			defeatedUnits: []
		});

		expect(application.summary).toBeNull();
		expect(application.completedQuestIds).toEqual(['prologue-raid']);
	});
});

describe('the dream fight', () => {
	function dreamFight(outcome: BattleResult['outcome'], finalHeroHp: number) {
		const save = createNewSaveState();
		const saveState: SaveState = {
			...save,
			quests: questStateAt('face-the-wolf'),
			player: { ...save.player, hp: 3 },
			inventory: { stacks: [{ itemId: 'field-potion', quantity: 2 }], equipment: [] }
		};
		return {
			saveState,
			application: applyBattleResultToSaveState(saveState, {
				outcome,
				sourceMapId: 'overworld',
				sourceEncounterId: 'dream-wolf',
				sourceEnemyId: 'forest-wolf',
				finalHeroHp,
				// A potion drunk in the fight.
				inventory: { stacks: [{ itemId: 'field-potion', quantity: 1 }], equipment: [] },
				defeatedUnits:
					outcome === 'victory'
						? [
								{
									unitId: 'dream-wolf:unit:0',
									unitIndex: 0,
									enemyId: 'forest-wolf',
									xpReward: 5,
									coinReward: 6,
									drops: []
								}
							]
						: []
			})
		};
	}

	it.each([
		['victory', 8, 'prologue.dream-after-wolf-won'],
		['defeat', 0, 'prologue.dream-after-wolf'],
		['fled', 5, 'prologue.dream-after-wolf']
	] as const)(
		'moves the story on after a %s and costs and pays nothing',
		(outcome, hp, sceneId) => {
			const { saveState, application } = dreamFight(outcome, hp);
			const after = application.saveState;

			expect(getStoryProgress(after.quests).objectiveId).toBe('rest-on-the-rise');
			expect(after.quests.pendingEffects).toEqual([{ type: 'play-scene', sceneId }]);
			expect(application.summary).toBeNull();
			expect(after.mapId).toBe(saveState.mapId);
			expect(after.player).toEqual({ ...saveState.player, hp: startingPlayer.baseHp });
			expect(after.inventory).toEqual(saveState.inventory);
			expect(after.wallet).toEqual(saveState.wallet);
			expect(after.flags).toEqual(saveState.flags);
		}
	);

	it('leaves every other fight to the usual rules', () => {
		const saveState = createMorningSaveState();

		expect(isFacedFight(saveState, 'dream-wolf')).toBe(false);
		expect(isFacedFight({ quests: questStateAt('face-the-wolf') }, 'dream-wolf')).toBe(true);
		expect(isFacedFight({ quests: questStateAt('face-the-wolf') }, 'wildwood-wolves-mouth')).toBe(
			false
		);
	});
});
