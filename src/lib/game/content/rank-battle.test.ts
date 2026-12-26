import { describe, expect, it } from 'vitest';

import { getItem } from '$lib/game/content/items';
import { maps } from '$lib/game/content/maps';
import { mainQuestIds, quests } from '$lib/game/content/quests';
import {
	isRankEncounterId,
	rankAlliesForProgress,
	rankAllyWindows,
	rankDreamSettings,
	rankEncounterIds,
	rankEncounterReferences,
	rankPacks,
	type RankEncounterId
} from '$lib/game/content/rank-battle';
import { rankTuning, type RankEnemyId } from '$lib/game/core/rank-battle/tuning';

const expectedPacks: Record<RankEncounterId, Array<[RankEnemyId, 0 | 1 | 2, 'front' | 'back']>> = {
	'dream-wolf': [['forest-wolf', 1, 'front']],
	'wildwood-wolves-mouth': [
		['forest-wolf', 0, 'front'],
		['forest-wolf', 2, 'front']
	],
	'wildwood-wolves-climb': [
		['forest-wolf', 1, 'front'],
		['forest-wolf', 1, 'back']
	],
	'wildwood-wolves-crossing': [
		['forest-wolf', 2, 'front'],
		['forest-wolf', 0, 'back']
	],
	'wildwood-wolves-cave': [
		['forest-wolf', 0, 'front'],
		['forest-wolf', 1, 'front']
	],
	'thornback-boar': [
		['thornback-boar', 1, 'front'],
		['forest-wolf', 2, 'front']
	],
	'mistfen-toads-entry': [
		['mist-toad', 1, 'back'],
		['forest-wolf', 1, 'front']
	],
	'mistfen-toads-curve': [
		['mist-toad', 2, 'back'],
		['forest-wolf', 0, 'front']
	],
	'mistfen-toads-reeds': [
		['mist-toad', 1, 'back'],
		['mist-toad', 2, 'back'],
		['forest-wolf', 1, 'front']
	],
	'mistfen-toads-pool': [
		['mist-toad', 0, 'back'],
		['forest-wolf', 2, 'front']
	],
	'mistfen-toads-gate': [
		['mist-toad', 1, 'back'],
		['forest-wolf', 0, 'front']
	],
	'silverpine-wolves-corridor': [
		['forest-wolf', 0, 'front'],
		['forest-wolf', 1, 'front'],
		['forest-wolf', 2, 'front']
	],
	'silverpine-wolves-bridge': [
		['forest-wolf', 0, 'front'],
		['forest-wolf', 2, 'front'],
		['forest-wolf', 1, 'back']
	],
	'silverpine-wolves-falls': [
		['forest-wolf', 1, 'front'],
		['forest-wolf', 2, 'front'],
		['mist-toad', 1, 'back']
	],
	'silverpine-wolves-terrace': [
		['forest-wolf', 0, 'front'],
		['forest-wolf', 2, 'front'],
		['mist-toad', 1, 'back']
	],
	'boar-king': [['boar-king', 1, 'front']],
	'raid-soldiers-lane': [
		['human-soldier', 0, 'front'],
		['human-soldier', 2, 'front']
	],
	'raid-soldiers-street': [
		['human-soldier', 1, 'front'],
		['human-soldier', 1, 'back']
	],
	'raid-soldiers-forge': [
		['human-soldier', 0, 'front'],
		['human-soldier', 1, 'front']
	],
	'sun-crest-captain': [['sun-crest-captain', 1, 'front']],
	'threshold-crawlers': [
		['tunnel-crawler', 0, 'front'],
		['tunnel-crawler', 2, 'front'],
		['tunnel-crawler', 1, 'back']
	],
	'core-crawlers': [
		['tunnel-crawler', 0, 'front'],
		['tunnel-crawler', 1, 'front'],
		['tunnel-crawler', 2, 'front']
	]
};

const expectedReferences: Record<
	RankEncounterId,
	{ objective: string; xp: number; gear: string[] }
> = {
	'dream-wolf': { objective: 'face-the-wolf', xp: 0, gear: [] },
	'wildwood-wolves-mouth': {
		objective: 'meet-lirra-forest',
		xp: 0,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'wildwood-wolves-climb': {
		objective: 'read-boar-signs',
		xp: 4,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'wildwood-wolves-crossing': {
		objective: 'read-boar-signs',
		xp: 8,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'wildwood-wolves-cave': {
		objective: 'read-boar-signs',
		xp: 12,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'thornback-boar': {
		objective: 'defeat-thornback-boar',
		xp: 16,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'mistfen-toads-entry': {
		objective: 'meet-lirra-mistfen',
		xp: 28,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'mistfen-toads-curve': {
		objective: 'gather-moonmoss',
		xp: 32,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'mistfen-toads-reeds': {
		objective: 'gather-moonmoss',
		xp: 36,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'mistfen-toads-pool': {
		objective: 'gather-moonmoss',
		xp: 42,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'mistfen-toads-gate': {
		objective: 'gather-moonmoss',
		xp: 46,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'silverpine-wolves-corridor': {
		objective: 'meet-drogg-north-gate',
		xp: 56,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'silverpine-wolves-bridge': {
		objective: 'track-the-boar-king',
		xp: 62,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'silverpine-wolves-falls': {
		objective: 'track-the-boar-king',
		xp: 68,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'silverpine-wolves-terrace': {
		objective: 'track-the-boar-king',
		xp: 74,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'boar-king': {
		objective: 'defeat-boar-king',
		xp: 80,
		gear: ['ancestral-amulet', 'practice-spear']
	},
	'raid-soldiers-lane': {
		objective: 'repel-the-soldiers',
		xp: 110,
		gear: ['ancestral-amulet', 'hunters-knife']
	},
	'raid-soldiers-street': {
		objective: 'repel-the-soldiers',
		xp: 120,
		gear: ['ancestral-amulet', 'hunters-knife']
	},
	'raid-soldiers-forge': {
		objective: 'repel-the-soldiers',
		xp: 130,
		gear: ['ancestral-amulet', 'hunters-knife']
	},
	'sun-crest-captain': {
		objective: 'charge-the-captain',
		xp: 140,
		gear: ['ancestral-amulet', 'hunters-knife']
	},
	'threshold-crawlers': {
		objective: 'climb-to-the-ridge',
		xp: 140,
		gear: ['ancestral-amulet', 'hunters-knife']
	},
	'core-crawlers': {
		objective: 'climb-to-the-ridge',
		xp: 149,
		gear: ['ancestral-amulet', 'hunters-knife']
	}
};

function expectedAlliesFor(objectiveId: string | null): string[] {
	if (objectiveId === 'face-the-wolf') return ['drogg', 'borak'];
	if (
		['read-boar-signs', 'defeat-thornback-boar', 'gather-moonmoss', 'rest-at-the-pond'].includes(
			objectiveId ?? ''
		)
	) {
		return ['lirra'];
	}
	if (
		['track-the-boar-king', 'talk-to-drogg-falls', 'defeat-boar-king'].includes(objectiveId ?? '')
	) {
		return ['drogg'];
	}
	return [];
}

describe('rank packs', () => {
	it('has the 22 live encounters, each with its pack in the planned spots', () => {
		const liveIds = Object.values(maps)
			.flatMap((map) => (map.encounters ?? []).map((encounter) => encounter.id))
			.sort();

		expect(rankEncounterIds).toHaveLength(22);
		expect([...rankEncounterIds].sort()).toEqual(liveIds);
		expect(isRankEncounterId('dream-wolf')).toBe(true);
		expect(isRankEncounterId('unknown-fight')).toBe(false);
		expect(isRankEncounterId('mist-toad')).toBe(false);

		for (const encounterId of rankEncounterIds) {
			const pack = rankPacks[encounterId];
			const spots = pack.map(({ lane, rank }) => `${lane}:${rank}`);
			expect(pack.length, encounterId).toBeGreaterThanOrEqual(1);
			expect(pack.length, encounterId).toBeLessThanOrEqual(4);
			expect(new Set(spots).size, encounterId).toBe(spots.length);
			expect(
				pack.map(({ enemyId, lane, rank }) => [enemyId, lane, rank]),
				encounterId
			).toEqual(expectedPacks[encounterId]);
			for (const foe of pack) expect(rankTuning.foes[foe.enemyId], encounterId).toBeDefined();
		}
	});

	it('sets the dream and grown wolf overrides on their packs only', () => {
		expect(rankPacks['dream-wolf']).toEqual([
			{ enemyId: 'forest-wolf', lane: 1, rank: 'front', hp: 140, damage: 4 }
		]);

		for (const encounterId of rankEncounterIds) {
			for (const foe of rankPacks[encounterId]) {
				if (foe.enemyId !== 'forest-wolf') continue;
				const grown = encounterId.startsWith('mistfen-') || encounterId.startsWith('silverpine-');
				expect(foe, `${encounterId} wolf override`).toMatchObject(
					grown
						? { hp: 200, damage: 8 }
						: encounterId === 'dream-wolf'
							? { hp: 140, damage: 4 }
							: {}
				);
				if (!grown && encounterId !== 'dream-wolf') {
					expect(foe.hp).toBeUndefined();
					expect(foe.damage).toBeUndefined();
				}
			}
		}
	});
});

describe('rank allies', () => {
	it('returns who fights beside Grik for every story objective', () => {
		for (const questId of mainQuestIds) {
			for (const objective of quests[questId].objectives) {
				expect(
					rankAlliesForProgress({ questId, objectiveId: objective.id }),
					`${questId}/${objective.id}`
				).toEqual(expectedAlliesFor(objective.id));
			}
		}
		expect(rankAlliesForProgress({ questId: 'prologue-escape', objectiveId: null })).toEqual([]);
	});

	it('keeps its window objectives unique and real', () => {
		const known = new Set(
			mainQuestIds.flatMap((questId) => quests[questId].objectives.map((objective) => objective.id))
		);
		const listed = rankAllyWindows.flatMap((row) => row.window.objectives ?? []);

		expect(new Set(listed).size).toBe(listed.length);
		for (const objectiveId of listed) expect(known.has(objectiveId), objectiveId).toBe(true);
	});
});

describe('rank encounter references', () => {
	it('has the planned first-visit objective, XP and gear for every encounter', () => {
		for (const encounterId of rankEncounterIds) {
			const reference = rankEncounterReferences[encounterId];
			expect({ ...reference, gear: [...reference.gear] }, encounterId).toEqual(
				expectedReferences[encounterId]
			);
			const objectiveIds = mainQuestIds.flatMap((questId) =>
				quests[questId].objectives.map((objective) => objective.id)
			);
			expect(objectiveIds, encounterId).toContain(reference.objective);
			for (const itemId of reference.gear) {
				expect(getItem(itemId)?.type, `${encounterId} ${itemId}`).toBe('equipment');
			}
		}
	});
});

describe('the dream settings', () => {
	it('matches the dream wolf row', () => {
		expect(rankDreamSettings).toEqual({
			startingNerve: 1,
			ordersEnabled: false,
			lesson: true,
			halfHpUntilSnared: true,
			allyDamage: 1
		});
	});
});
