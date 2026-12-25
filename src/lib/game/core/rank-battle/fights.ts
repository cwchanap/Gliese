import type { RankBattleSetup } from '$lib/game/core/rank-battle/battle';

/** The playtest fights the `?battleTest=` dev link can open. No live encounter starts them. */
export const rankFightIds = ['ranks-wolves', 'ranks-mixed', 'ranks-alone'] as const;
export type RankFightId = (typeof rankFightIds)[number];

export type RankFight = {
	foes: RankBattleSetup['foes'];
	/** Drogg stands in. */
	ally: boolean;
	/** The preset hero: base stats at that level, on the curve in `content/enemies.ts`. */
	hero: { level: number; maxHp: number; attack: number };
	items: Array<{ itemId: string; quantity: number }>;
	/** Battle backdrop. */
	mapId: string;
};

const twoWolves: RankBattleSetup['foes'] = [
	{ enemyId: 'forest-wolf', lane: 0, rank: 'front' },
	{ enemyId: 'forest-wolf', lane: 2, rank: 'front' }
];

export const rankFights: Record<RankFightId, RankFight> = {
	'ranks-wolves': {
		foes: twoWolves,
		ally: true,
		hero: { level: 2, maxHp: 24, attack: 4 },
		items: [],
		mapId: 'overworld'
	},
	'ranks-mixed': {
		foes: [
			{ enemyId: 'thornback-boar', lane: 1, rank: 'front' },
			{ enemyId: 'forest-wolf', lane: 0, rank: 'front' },
			{ enemyId: 'mist-toad', lane: 1, rank: 'back' },
			{ enemyId: 'mist-toad', lane: 2, rank: 'back' }
		],
		ally: true,
		hero: { level: 3, maxHp: 28, attack: 5 },
		items: [{ itemId: 'field-potion', quantity: 3 }],
		mapId: 'overworld'
	},
	'ranks-alone': {
		foes: twoWolves,
		ally: false,
		hero: { level: 2, maxHp: 24, attack: 4 },
		items: [],
		mapId: 'overworld'
	}
};

export function isRankFightId(value: unknown): value is RankFightId {
	return typeof value === 'string' && (rankFightIds as readonly string[]).includes(value);
}

/** The fight as `createRankBattle` takes it: Grik walks in at full HP. */
export function rankFightSetup(fightId: RankFightId): RankBattleSetup {
	const { foes, ally, hero } = rankFights[fightId];

	return {
		foes,
		ally,
		hero: { hp: hero.maxHp, maxHp: hero.maxHp, attack: hero.attack, defense: 0 }
	};
}
