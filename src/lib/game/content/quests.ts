import type { ItemDefinition } from '$lib/game/content/items';
import { homeBedside } from '$lib/game/content/player';
import type { Direction } from '$lib/game/core/types';
import { t, type MessageKey } from '$lib/game/i18n/translate';

/** The prologue main quests, in play order. Completing one starts the next. */
export const mainQuestIds = [
	'prologue-dream-hunt',
	'prologue-proving-morning',
	'prologue-trial-tracks',
	'prologue-trial-mistfen',
	'prologue-trial-boar-king',
	'prologue-hunters-name',
	'prologue-raid',
	'prologue-escape'
] as const;

export type QuestId = (typeof mainQuestIds)[number];

/** Story windows that map placements gate on (see `StoryGated` in maps/types.ts). */
export const storyWindows = {
	/** The dream hunt a new run opens in. */
	dream: { quests: ['prologue-dream-hunt'] },
	/** The proving day, from waking up to going to sleep. */
	dayOne: {
		quests: [
			'prologue-proving-morning',
			'prologue-trial-tracks',
			'prologue-trial-mistfen',
			'prologue-trial-boar-king',
			'prologue-hunters-name'
		]
	},
	/** The family dinner and the night after it. */
	evening: {
		objectives: ['share-the-dinner', 'hear-motts-tale', 'walk-lirra-home', 'go-to-sleep']
	},
	/** The raid and the escape that follows: the village is burning. */
	afterRaid: { quests: ['prologue-raid', 'prologue-escape'] }
} as const satisfies Record<
	string,
	{ quests?: readonly QuestId[]; objectives?: readonly string[] }
>;

export type QuestReward = {
	xp?: number;
	coins?: number;
	items?: Array<{ itemId: ItemDefinition['id']; quantity: number }>;
};

/**
 * Presentation that runs once an objective completes (or a quest starts). The
 * world plays effects in order between interactions: a scene is a system
 * dialogue whose prose lives in `story/`, and a move fades the hero to a map
 * position and rests them to full HP (sleeping, entering the tunnel); the fade
 * is black, or white for the dream. `forgetMap` clears the explored map on
 * arrival: what Grik walked in the dream he never walked. The terminal marker ends
 * the prologue: the world shows the completion card after the final scene.
 */
export type QuestEffect =
	| { type: 'play-scene'; sceneId: string }
	| {
			type: 'move-player';
			mapId: string;
			x: number;
			y: number;
			facing: Direction;
			fade?: 'white';
			forgetMap?: true;
	  }
	| { type: 'show-prologue-end' }
	| { type: 'show-chapter-title' };

type ObjectiveBase = {
	id: string;
	descriptionKey: MessageKey;
	progressLabelKey: MessageKey;
	description: string;
	progressLabel: string;
	target: number;
	reward?: QuestReward;
	onComplete?: QuestEffect[];
	/** Where the hero wakes after losing a fight during this objective; the shrine by default. */
	respawn?: { mapId: string; x: number; y: number; facing: Direction };
};

/** Talk to every listed NPC placement (by dialogue id), in any order. */
export type TalkToNpcObjective = ObjectiveBase & { kind: 'talk-to-npc'; npcIds: string[] };

/** Defeat `target` enemy units of one kind on the listed maps. */
export type DefeatEnemyObjective = ObjectiveBase & {
	kind: 'defeat-enemy';
	enemyId: string;
	mapIds: string[];
};

export type CollectItemObjective = ObjectiveBase & {
	kind: 'collect-item';
	sources: Array<{ mapId: string; pickupId: string; itemId: ItemDefinition['id'] }>;
};

/** Examine every listed map discovery, in any order. */
export type InspectObjective = ObjectiveBase & { kind: 'inspect'; discoveryIds: string[] };

/** A scripted battle that completes when the hero falls to this enemy. */
export type LoseBattleObjective = ObjectiveBase & { kind: 'lose-battle'; enemyId: string };

/** The fight against this encounter, which completes however it ends: win, fall or flee. */
export type FaceEnemyObjective = ObjectiveBase & {
	kind: 'face-enemy';
	encounterId: string;
	/** Played instead of `onComplete` when the hero won the fight. */
	onWin?: QuestEffect[];
};

export type QuestObjective =
	| TalkToNpcObjective
	| DefeatEnemyObjective
	| CollectItemObjective
	| InspectObjective
	| LoseBattleObjective
	| FaceEnemyObjective;

export type QuestDefinition = {
	id: QuestId;
	titleKey: MessageKey;
	descriptionKey: MessageKey;
	title: string;
	description: string;
	objectives: QuestObjective[];
	reward: QuestReward;
	onStart?: QuestEffect[];
	/** Completing it plays no quest-complete sound and shows no toast. */
	silentCompletion?: true;
};

// Talk and inspect targets derive from their id lists; lose-battle and face-enemy are always 1.
type ObjectiveSource<T extends QuestObjective> = T extends { kind: 'defeat-enemy' | 'collect-item' }
	? Omit<T, 'description' | 'progressLabel' | 'descriptionKey' | 'progressLabelKey'>
	: Omit<T, 'description' | 'progressLabel' | 'descriptionKey' | 'progressLabelKey' | 'target'>;

type QuestObjectiveSource =
	| ObjectiveSource<TalkToNpcObjective>
	| ObjectiveSource<DefeatEnemyObjective>
	| ObjectiveSource<CollectItemObjective>
	| ObjectiveSource<InspectObjective>
	| ObjectiveSource<LoseBattleObjective>
	| ObjectiveSource<FaceEnemyObjective>;

type QuestDefinitionSource = Omit<
	QuestDefinition,
	'title' | 'description' | 'titleKey' | 'descriptionKey' | 'objectives'
> & {
	objectives: QuestObjectiveSource[];
};

const scene = (sceneId: string): QuestEffect => ({ type: 'play-scene', sceneId });

/** Beside where Drogg lay on the dream's first rise; matches the `dream-rise-wake` anchor. */
export const dreamRiseWake = { mapId: 'overworld', x: 7_120, y: 6_160, facing: 'up' } as const;

/** The far end of the old tunnel, where Grik comes to after it collapses behind him. */
const tunnelEnd = { mapId: 'ruins-core', x: 5_376, y: 3_200, facing: 'left' } as const;

/** Just south of Grik's door on the overworld; matches `overworldDoorArrival('hero-house')`. */
export const grikDoorstep = { mapId: 'overworld', x: 4_464, y: 7_312, facing: 'down' } as const;

const questDefinitions: Record<QuestId, QuestDefinitionSource> = {
	'prologue-dream-hunt': {
		id: 'prologue-dream-hunt',
		silentCompletion: true,
		objectives: [
			{ id: 'catch-up-with-father', kind: 'talk-to-npc', npcIds: ['dream-borak-trail'] },
			{
				id: 'read-the-land',
				kind: 'inspect',
				discoveryIds: [
					'dream-sign-wind',
					'dream-sign-web',
					'dream-sign-bedding',
					'dream-sign-silence'
				]
			},
			// The lesson is its own step, so the wolf only appears once Drogg has given it.
			{ id: 'learn-the-snare', kind: 'talk-to-npc', npcIds: ['dream-drogg-clearing'] },
			{
				id: 'face-the-wolf',
				kind: 'face-enemy',
				encounterId: 'dream-wolf',
				onComplete: [scene('prologue.dream-after-wolf')],
				onWin: [scene('prologue.dream-after-wolf-won')]
			},
			{ id: 'rest-on-the-rise', kind: 'talk-to-npc', npcIds: ['dream-borak-rise'] },
			{
				id: 'wake-drogg',
				kind: 'talk-to-npc',
				npcIds: ['dream-drogg-rise'],
				// The pair walk into the fog: the white-out re-renders the rise without them.
				onComplete: [
					scene('prologue.dream-into-the-fog'),
					{ type: 'move-player', ...dreamRiseWake, fade: 'white' }
				]
			},
			{ id: 'find-father-and-drogg', kind: 'inspect', discoveryIds: ['dream-footprints'] },
			{
				id: 'follow-the-fog',
				kind: 'inspect',
				discoveryIds: ['dream-ending'],
				onComplete: [
					scene('prologue.dream-silence'),
					scene('prologue.dream-horn'),
					scene('prologue.dream-charge'),
					{ type: 'move-player', ...homeBedside, fade: 'white', forgetMap: true }
				]
			}
		],
		reward: {}
	},
	'prologue-proving-morning': {
		id: 'prologue-proving-morning',
		onStart: [scene('prologue.opening')],
		objectives: [
			{
				id: 'put-on-hunting-gear',
				kind: 'inspect',
				discoveryIds: ['home-gear-hooks']
			},
			{
				id: 'read-father-desk',
				kind: 'inspect',
				discoveryIds: ['home-father-desk']
			},
			{
				id: 'eat-breakfast',
				kind: 'inspect',
				discoveryIds: ['home-breakfast-table']
			},
			{
				id: 'talk-to-mott',
				kind: 'talk-to-npc',
				npcIds: ['mott-hearth'],
				reward: { items: [{ itemId: 'ancestral-amulet', quantity: 1 }] }
			},
			{
				id: 'talk-to-drogg-door',
				kind: 'talk-to-npc',
				npcIds: ['drogg-door'],
				onComplete: [
					{ type: 'move-player', ...grikDoorstep },
					scene('prologue.morning-narration'),
					{ type: 'show-chapter-title' }
				]
			},
			{
				id: 'collect-practice-spear',
				kind: 'talk-to-npc',
				npcIds: ['oren'],
				reward: { items: [{ itemId: 'practice-spear', quantity: 1 }] }
			},
			{
				id: 'collect-herb-pouch',
				kind: 'talk-to-npc',
				npcIds: ['mira'],
				reward: { items: [{ itemId: 'field-potion', quantity: 3 }] }
			},
			{ id: 'report-to-borak', kind: 'talk-to-npc', npcIds: ['borak'] }
		],
		reward: { coins: 10 }
	},
	'prologue-trial-tracks': {
		id: 'prologue-trial-tracks',
		objectives: [
			{ id: 'meet-lirra-forest', kind: 'talk-to-npc', npcIds: ['lirra-forest'] },
			{
				id: 'read-boar-signs',
				kind: 'inspect',
				discoveryIds: ['boar-sign-hoofprints', 'boar-sign-sapling', 'boar-sign-tusk-scrape']
			},
			{
				id: 'defeat-thornback-boar',
				kind: 'defeat-enemy',
				target: 1,
				enemyId: 'thornback-boar',
				mapIds: ['overworld'],
				onComplete: [scene('prologue.sun-arrow')]
			},
			{ id: 'report-first-trial', kind: 'talk-to-npc', npcIds: ['borak'] }
		],
		reward: { xp: 4, coins: 15 }
	},
	'prologue-trial-mistfen': {
		id: 'prologue-trial-mistfen',
		objectives: [
			{ id: 'ask-mira-about-stores', kind: 'talk-to-npc', npcIds: ['mira'] },
			{ id: 'meet-lirra-mistfen', kind: 'talk-to-npc', npcIds: ['lirra-mistfen'] },
			{
				id: 'gather-moonmoss',
				kind: 'collect-item',
				target: 4,
				sources: [1, 2, 3, 4].map((index) => ({
					mapId: 'overworld',
					pickupId: `mistfen-moonmoss-${index}`,
					itemId: 'moonmoss'
				}))
			},
			{ id: 'rest-at-the-pond', kind: 'inspect', discoveryIds: ['mistfen-pond-rest'] },
			{ id: 'deliver-moonmoss', kind: 'talk-to-npc', npcIds: ['mira'] }
		],
		reward: { xp: 6, coins: 20 }
	},
	'prologue-trial-boar-king': {
		id: 'prologue-trial-boar-king',
		objectives: [
			{ id: 'meet-drogg-north-gate', kind: 'talk-to-npc', npcIds: ['drogg-north-gate'] },
			{ id: 'track-the-boar-king', kind: 'inspect', discoveryIds: ['boar-king-trail'] },
			{ id: 'talk-to-drogg-falls', kind: 'talk-to-npc', npcIds: ['drogg-falls'] },
			{
				id: 'defeat-boar-king',
				kind: 'defeat-enemy',
				target: 1,
				enemyId: 'boar-king',
				mapIds: ['overworld'],
				onComplete: [
					scene('prologue.boar-king-felled'),
					// Drogg carries the boar home: fade to Borak's desk in the lodge.
					{ type: 'move-player', mapId: 'guild-hall', x: 800, y: 200, facing: 'up' }
				]
			}
		],
		reward: { xp: 10 }
	},
	'prologue-hunters-name': {
		id: 'prologue-hunters-name',
		objectives: [
			{
				id: 'report-boar-king',
				kind: 'talk-to-npc',
				npcIds: ['borak'],
				reward: { coins: 60, items: [{ itemId: 'hunters-knife', quantity: 1 }] }
			},
			{
				id: 'share-the-dinner',
				kind: 'talk-to-npc',
				npcIds: ['tikka-home', 'drogg-home', 'borak-home']
			},
			{ id: 'hear-motts-tale', kind: 'talk-to-npc', npcIds: ['mott-hearth'] },
			{
				id: 'walk-lirra-home',
				kind: 'talk-to-npc',
				npcIds: ['lirra-herb-hut'],
				reward: { items: [{ itemId: 'sun-stamped-arrow', quantity: 1 }] }
			},
			{
				id: 'go-to-sleep',
				kind: 'inspect',
				discoveryIds: ['grik-bed'],
				onComplete: [scene('prologue.nightfall'), { type: 'move-player', ...homeBedside }]
			}
		],
		reward: {}
	},
	'prologue-raid': {
		id: 'prologue-raid',
		onStart: [scene('prologue.raid-wakes')],
		objectives: [
			{
				id: 'heed-mott',
				kind: 'talk-to-npc',
				npcIds: ['mott-hearth'],
				onComplete: [scene('prologue.why-alone')]
			},
			{
				id: 'repel-the-soldiers',
				kind: 'defeat-enemy',
				target: 6,
				enemyId: 'human-soldier',
				mapIds: ['overworld']
			},
			{ id: 'reach-the-gate', kind: 'talk-to-npc', npcIds: ['borak-gate'] },
			{ id: 'find-drogg', kind: 'talk-to-npc', npcIds: ['drogg-well'] },
			{
				id: 'charge-the-captain',
				kind: 'lose-battle',
				enemyId: 'sun-crest-captain',
				onComplete: [scene('prologue.captain-sneers')]
			}
		],
		reward: {}
	},
	'prologue-escape': {
		id: 'prologue-escape',
		objectives: [
			{
				id: 'wake-in-the-shrine',
				kind: 'talk-to-npc',
				npcIds: ['mott-shrine'],
				onComplete: [
					scene('prologue.tunnel-seals'),
					// The tunnel collapses behind Grik: he comes to at its far end.
					{ type: 'move-player', ...tunnelEnd }
				]
			},
			{
				id: 'climb-to-the-ridge',
				kind: 'inspect',
				discoveryIds: ['ridge-overlook'],
				// The burning village is cut off now, so a lost fight ends back at the tunnel's end.
				respawn: tunnelEnd,
				onComplete: [
					scene('prologue.the-vow'),
					scene('prologue.chapter-one'),
					{ type: 'show-prologue-end' }
				]
			}
		],
		reward: {}
	}
};

export const quests = addEnglishQuestText(questDefinitions);

export const questList: QuestDefinition[] = mainQuestIds.map((questId) => quests[questId]);

export function getQuest(questId: string): QuestDefinition | undefined {
	return (quests as Record<string, QuestDefinition>)[questId];
}

export function isQuestId(questId: string): questId is QuestId {
	return getQuest(questId) !== undefined;
}

/** Every scene id quest content plays; story_check requires each to exist. */
export function collectQuestSceneIds(
	definitions: readonly QuestDefinition[] = questList
): string[] {
	return definitions.flatMap((quest) =>
		[
			...(quest.onStart ?? []),
			...quest.objectives.flatMap((objective) => [
				...(objective.onComplete ?? []),
				...(objective.kind === 'face-enemy' ? (objective.onWin ?? []) : [])
			])
		]
			.filter((effect) => effect.type === 'play-scene')
			.map((effect) => effect.sceneId)
	);
}

function objectiveTarget(objective: QuestObjectiveSource): number {
	switch (objective.kind) {
		case 'talk-to-npc':
			return objective.npcIds.length;
		case 'inspect':
			return objective.discoveryIds.length;
		case 'lose-battle':
		case 'face-enemy':
			return 1;
		default:
			return objective.target;
	}
}

function addEnglishQuestText(
	definitions: Record<QuestId, QuestDefinitionSource>
): Record<QuestId, QuestDefinition> {
	return Object.fromEntries(
		Object.entries(definitions).map(([questId, quest]) => {
			const titleKey = `content.quests.${questId}.title` as MessageKey;
			const descriptionKey = `content.quests.${questId}.description` as MessageKey;
			return [
				questId,
				{
					...quest,
					titleKey,
					descriptionKey,
					title: t('en', titleKey),
					description: t('en', descriptionKey),
					objectives: quest.objectives.map((objective) => {
						const prefix = `content.quests.${questId}.objectives.${objective.id}`;
						const objectiveDescriptionKey = `${prefix}.description` as MessageKey;
						const progressLabelKey = `${prefix}.progressLabel` as MessageKey;
						return {
							...objective,
							target: objectiveTarget(objective),
							descriptionKey: objectiveDescriptionKey,
							progressLabelKey,
							description: t('en', objectiveDescriptionKey),
							progressLabel: t('en', progressLabelKey)
						};
					})
				}
			];
		})
	) as Record<QuestId, QuestDefinition>;
}
