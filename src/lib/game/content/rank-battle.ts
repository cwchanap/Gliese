import type { StoryWindow } from '$lib/game/content/maps/types';
import type { BattleStageId } from '$lib/game/content/assets';
import type { StoryProgress } from '$lib/game/core/quests';
import type { RankBattleSettings, RankFoeSetup } from '$lib/game/core/rank-battle/battle';
import type { Lane, Rank } from '$lib/game/core/rank-battle/board';
import type { RankAllyId, RankEnemyId } from '$lib/game/core/rank-battle/tuning';
import { isActiveInStory } from '$lib/game/core/story-gates';

/** Every prologue encounter, in story order. */
export const rankEncounterIds = [
	'dream-wolf',
	'wildwood-wolves-mouth',
	'wildwood-wolves-climb',
	'wildwood-wolves-crossing',
	'wildwood-wolves-cave',
	'thornback-boar',
	'mistfen-toads-entry',
	'mistfen-toads-curve',
	'mistfen-toads-reeds',
	'mistfen-toads-pool',
	'mistfen-toads-gate',
	'silverpine-wolves-corridor',
	'silverpine-wolves-bridge',
	'silverpine-wolves-falls',
	'silverpine-wolves-terrace',
	'boar-king',
	'raid-soldiers-lane',
	'raid-soldiers-street',
	'raid-soldiers-forge',
	'sun-crest-captain',
	'threshold-crawlers',
	'core-crawlers'
] as const;

export type RankEncounterId = (typeof rankEncounterIds)[number];

export function isRankEncounterId(value: unknown): value is RankEncounterId {
	return typeof value === 'string' && (rankEncounterIds as readonly string[]).includes(value);
}

const foe = (
	enemyId: RankEnemyId,
	lane: Lane,
	rank: Rank,
	overrides: Pick<RankFoeSetup, 'hp' | 'damage'> = {}
): RankFoeSetup => ({ enemyId, lane, rank, ...overrides });

/** Mistfen and Silverpine wolves are bigger than the Wildwood ones. */
const grownWolf = (lane: Lane, rank: Rank) =>
	foe('forest-wolf', lane, rank, { hp: 200, damage: 8 });

/**
 * The 22 packs, keyed by encounter. The first foe is the trail's beast: it gives the fight its
 * name, music and plate order. Lane 0 is near, 1 the middle lane, 2 the far lane.
 */
export const rankPacks: Record<RankEncounterId, readonly RankFoeSetup[]> = {
	'dream-wolf': [foe('forest-wolf', 1, 'front', { hp: 140, damage: 4 })],
	'wildwood-wolves-mouth': [foe('forest-wolf', 0, 'front'), foe('forest-wolf', 2, 'front')],
	'wildwood-wolves-climb': [foe('forest-wolf', 1, 'front'), foe('forest-wolf', 1, 'back')],
	'wildwood-wolves-crossing': [foe('forest-wolf', 2, 'front'), foe('forest-wolf', 0, 'back')],
	'wildwood-wolves-cave': [foe('forest-wolf', 0, 'front'), foe('forest-wolf', 1, 'front')],
	'thornback-boar': [foe('thornback-boar', 1, 'front'), foe('forest-wolf', 2, 'front')],
	'mistfen-toads-entry': [foe('mist-toad', 1, 'back'), grownWolf(1, 'front')],
	'mistfen-toads-curve': [foe('mist-toad', 2, 'back'), grownWolf(0, 'front')],
	'mistfen-toads-reeds': [
		foe('mist-toad', 1, 'back'),
		foe('mist-toad', 2, 'back'),
		grownWolf(1, 'front')
	],
	'mistfen-toads-pool': [foe('mist-toad', 0, 'back'), grownWolf(2, 'front')],
	'mistfen-toads-gate': [foe('mist-toad', 1, 'back'), grownWolf(0, 'front')],
	'silverpine-wolves-corridor': [
		grownWolf(0, 'front'),
		grownWolf(1, 'front'),
		grownWolf(2, 'front')
	],
	'silverpine-wolves-bridge': [grownWolf(0, 'front'), grownWolf(2, 'front'), grownWolf(1, 'back')],
	'silverpine-wolves-falls': [
		grownWolf(1, 'front'),
		grownWolf(2, 'front'),
		foe('mist-toad', 1, 'back')
	],
	'silverpine-wolves-terrace': [
		grownWolf(0, 'front'),
		grownWolf(2, 'front'),
		foe('mist-toad', 1, 'back')
	],
	'boar-king': [foe('boar-king', 1, 'front')],
	'raid-soldiers-lane': [foe('human-soldier', 0, 'front'), foe('human-soldier', 2, 'front')],
	'raid-soldiers-street': [foe('human-soldier', 1, 'front'), foe('human-soldier', 1, 'back')],
	'raid-soldiers-forge': [foe('human-soldier', 0, 'front'), foe('human-soldier', 1, 'front')],
	'sun-crest-captain': [foe('sun-crest-captain', 1, 'front')],
	'threshold-crawlers': [
		foe('tunnel-crawler', 0, 'front'),
		foe('tunnel-crawler', 2, 'front'),
		foe('tunnel-crawler', 1, 'back')
	],
	'core-crawlers': [
		foe('tunnel-crawler', 0, 'front'),
		foe('tunnel-crawler', 1, 'front'),
		foe('tunnel-crawler', 2, 'front')
	]
};

export type RankAllyWindow = {
	window: StoryWindow;
	allies: readonly RankAllyId[];
};

/** Each encounter's stage painting (`battleStageAssets` key): the Wildwood clearing, the Mistfen
 * marsh, the Silverpine ridge, burning Sundrop, or the old tunnel. */
export const rankStages: Record<RankEncounterId, BattleStageId> = {
	'dream-wolf': 'wildwood',
	'wildwood-wolves-mouth': 'wildwood',
	'wildwood-wolves-climb': 'wildwood',
	'wildwood-wolves-crossing': 'wildwood',
	'wildwood-wolves-cave': 'wildwood',
	'thornback-boar': 'wildwood',
	'mistfen-toads-entry': 'mistfen',
	'mistfen-toads-curve': 'mistfen',
	'mistfen-toads-reeds': 'mistfen',
	'mistfen-toads-pool': 'mistfen',
	'mistfen-toads-gate': 'mistfen',
	'silverpine-wolves-corridor': 'silverpine',
	'silverpine-wolves-bridge': 'silverpine',
	'silverpine-wolves-falls': 'silverpine',
	'silverpine-wolves-terrace': 'silverpine',
	'boar-king': 'silverpine',
	'raid-soldiers-lane': 'sundrop',
	'raid-soldiers-street': 'sundrop',
	'raid-soldiers-forge': 'sundrop',
	'sun-crest-captain': 'sundrop',
	'threshold-crawlers': 'tunnel',
	'core-crawlers': 'tunnel'
};

/** Who fights beside Grik, by story window; the first ally is the card's first slot. */
export const rankAllyWindows: readonly RankAllyWindow[] = [
	{ window: { objectives: ['face-the-wolf'] }, allies: ['drogg', 'borak'] },
	{
		window: {
			objectives: [
				'read-boar-signs',
				'defeat-thornback-boar',
				'gather-moonmoss',
				'rest-at-the-pond'
			]
		},
		allies: ['lirra']
	},
	{
		window: {
			objectives: ['track-the-boar-king', 'talk-to-drogg-falls', 'defeat-boar-king']
		},
		allies: ['drogg']
	}
];

export function rankAlliesForProgress(progress: StoryProgress): RankAllyId[] {
	const row = rankAllyWindows.find(({ window }) =>
		isActiveInStory({ activeDuring: window }, progress)
	);
	return row ? [...row.allies] : [];
}

export type RankEncounterReference = {
	/** The objective whose story progress the first visit starts from. */
	objective: string;
	/** Total XP Grik has earned before the fight. */
	xp: number;
	/** Quest gear Grik owns and has auto-equipped by then. */
	gear: readonly string[];
};

const amuletAndSpear = ['ancestral-amulet', 'practice-spear'] as const;
const amuletAndKnife = ['ancestral-amulet', 'hunters-knife'] as const;

/** The first visit along the story road: objective, XP before, and quest gear. */
export const rankEncounterReferences: Record<RankEncounterId, RankEncounterReference> = {
	'dream-wolf': { objective: 'face-the-wolf', xp: 0, gear: [] },
	'wildwood-wolves-mouth': { objective: 'meet-lirra-forest', xp: 0, gear: amuletAndSpear },
	'wildwood-wolves-climb': { objective: 'read-boar-signs', xp: 4, gear: amuletAndSpear },
	'wildwood-wolves-crossing': { objective: 'read-boar-signs', xp: 8, gear: amuletAndSpear },
	'wildwood-wolves-cave': { objective: 'read-boar-signs', xp: 12, gear: amuletAndSpear },
	'thornback-boar': { objective: 'defeat-thornback-boar', xp: 16, gear: amuletAndSpear },
	'mistfen-toads-entry': { objective: 'meet-lirra-mistfen', xp: 28, gear: amuletAndSpear },
	'mistfen-toads-curve': { objective: 'gather-moonmoss', xp: 32, gear: amuletAndSpear },
	'mistfen-toads-reeds': { objective: 'gather-moonmoss', xp: 36, gear: amuletAndSpear },
	'mistfen-toads-pool': { objective: 'gather-moonmoss', xp: 42, gear: amuletAndSpear },
	'mistfen-toads-gate': { objective: 'gather-moonmoss', xp: 46, gear: amuletAndSpear },
	'silverpine-wolves-corridor': {
		objective: 'meet-drogg-north-gate',
		xp: 56,
		gear: amuletAndSpear
	},
	'silverpine-wolves-bridge': { objective: 'track-the-boar-king', xp: 62, gear: amuletAndSpear },
	'silverpine-wolves-falls': { objective: 'track-the-boar-king', xp: 68, gear: amuletAndSpear },
	'silverpine-wolves-terrace': { objective: 'track-the-boar-king', xp: 74, gear: amuletAndSpear },
	'boar-king': { objective: 'defeat-boar-king', xp: 80, gear: amuletAndSpear },
	'raid-soldiers-lane': { objective: 'repel-the-soldiers', xp: 110, gear: amuletAndKnife },
	'raid-soldiers-street': { objective: 'repel-the-soldiers', xp: 120, gear: amuletAndKnife },
	'raid-soldiers-forge': { objective: 'repel-the-soldiers', xp: 130, gear: amuletAndKnife },
	'sun-crest-captain': { objective: 'charge-the-captain', xp: 140, gear: amuletAndKnife },
	'threshold-crawlers': { objective: 'climb-to-the-ridge', xp: 140, gear: amuletAndKnife },
	'core-crawlers': { objective: 'climb-to-the-ridge', xp: 149, gear: amuletAndKnife }
};

/** The dream wolf's settings, turned on by the existing faced-fight check. */
export const rankDreamSettings: RankBattleSettings = {
	startingNerve: 1,
	ordersEnabled: false,
	lesson: true,
	halfHpUntilSnared: true,
	allyDamage: 1
};
