import type { SnareBattleSetup } from '$lib/game/core/snare-battle/battle';
import type { SnareEnemyId } from '$lib/game/core/snare-battle/tuning';

/** The fights the `?battleTest=` dev link can open, one or more for every enemy, in story order. */
export const snareFightIds = [
	'wolves-2',
	'thornback-boar',
	'toads-2',
	'wolves-3',
	'boar-king',
	'soldiers-2',
	'captain',
	'crawlers-3'
] as const;

/** Legacy `?battleTest=` aliases for old Snare fights whose names are now live encounter ids. */
export const snareFightAliases = ['boar-king-snare'] as const;

export type SnareFightId = (typeof snareFightIds)[number] | (typeof snareFightAliases)[number];

export type SnareFight = {
	enemyId: SnareEnemyId;
	count: number;
	/**
	 * The preset hero: base stats (no gear) at the level Grik has when he first meets
	 * these enemies, on the curve in `content/enemies.ts`.
	 */
	hero: { level: number; maxHp: number; attack: number };
	items: Array<{ itemId: string; quantity: number }>;
	/** Battle backdrop. */
	mapId: string;
};

const boarKingFight: SnareFight = {
	enemyId: 'boar-king',
	count: 1,
	hero: { level: 6, maxHp: 40, attack: 8 },
	items: [{ itemId: 'field-potion', quantity: 3 }],
	mapId: 'overworld'
};

export const snareFights: Record<SnareFightId, SnareFight> = {
	'wolves-2': {
		enemyId: 'forest-wolf',
		count: 2,
		hero: { level: 2, maxHp: 24, attack: 4 },
		items: [],
		mapId: 'overworld'
	},
	'wolves-3': {
		enemyId: 'forest-wolf',
		count: 3,
		hero: { level: 2, maxHp: 24, attack: 4 },
		items: [],
		mapId: 'overworld'
	},
	'thornback-boar': {
		enemyId: 'thornback-boar',
		count: 1,
		hero: { level: 3, maxHp: 28, attack: 5 },
		items: [{ itemId: 'field-potion', quantity: 3 }],
		mapId: 'overworld'
	},
	'toads-2': {
		enemyId: 'mist-toad',
		count: 2,
		hero: { level: 3, maxHp: 28, attack: 5 },
		items: [],
		mapId: 'overworld'
	},
	'boar-king': boarKingFight,
	'boar-king-snare': boarKingFight,
	'soldiers-2': {
		enemyId: 'human-soldier',
		count: 2,
		hero: { level: 6, maxHp: 40, attack: 8 },
		items: [],
		mapId: 'overworld'
	},
	/** The raid's scripted loss: the fight ends in defeat however it goes. */
	captain: {
		enemyId: 'sun-crest-captain',
		count: 1,
		hero: { level: 7, maxHp: 44, attack: 9 },
		items: [],
		mapId: 'overworld'
	},
	'crawlers-3': {
		enemyId: 'tunnel-crawler',
		count: 3,
		hero: { level: 7, maxHp: 44, attack: 9 },
		items: [],
		mapId: 'ruins-threshold'
	}
};

export function isSnareFightId(value: unknown): value is SnareFightId {
	return (
		typeof value === 'string' &&
		((snareFightIds as readonly string[]).includes(value) ||
			(snareFightAliases as readonly string[]).includes(value))
	);
}

/** The fight as `createSnareBattle` takes it: Grik walks in at full HP. */
export function snareFightSetup(fightId: SnareFightId): SnareBattleSetup {
	const fight = snareFights[fightId];

	return {
		enemyId: fight.enemyId,
		count: fight.count,
		hero: { hp: fight.hero.maxHp, maxHp: fight.hero.maxHp, attack: fight.hero.attack, defense: 0 }
	};
}
