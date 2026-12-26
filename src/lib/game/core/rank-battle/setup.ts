/**
 * The shared setup for every two-squad encounter: the reference point's story progress, XP and
 * gear, the encounter's pack and ally window, and the dream's settings. The field, the dev link
 * and `tools/rank-battle-sim.ts` all build fights through here.
 */
import { maps } from '$lib/game/content/maps';
import type { WorldMapDefinition } from '$lib/game/content/maps/types';
import { mainQuestIds, quests } from '$lib/game/content/quests';
import {
	rankAlliesForProgress,
	rankDreamSettings,
	rankEncounterReferences,
	rankPacks,
	type RankEncounterId
} from '$lib/game/content/rank-battle';
import { isFacedFight } from '$lib/game/core/battle';
import { grantItems } from '$lib/game/core/equipment';
import { applyExperienceGain } from '$lib/game/core/progression';
import { getStoryProgress, type QuestState } from '$lib/game/core/quests';
import type { RankBattleSetup, RankFoeSetup } from '$lib/game/core/rank-battle/battle';
import { deriveEffectiveStats, getHeroBaseStats } from '$lib/game/core/stats';
import type { BattleStartPayload } from '$lib/game/core/battle';
import { createNewSaveState, type SaveState } from '$lib/game/save/save-state';

function questStateAtObjective(objectiveId: string): QuestState {
	const questId = mainQuestIds.find((id) =>
		quests[id].objectives.some((objective) => objective.id === objectiveId)
	);
	if (!questId) throw new Error(`Unknown story objective "${objectiveId}"`);

	const quest = quests[questId];
	const objectiveIndex = quest.objectives.findIndex((objective) => objective.id === objectiveId);
	const entries: QuestState['entries'] = {};
	const completedObjectives: QuestState['completedObjectives'] = {};

	for (const id of mainQuestIds.slice(0, mainQuestIds.indexOf(questId))) {
		const previous = quests[id];
		const last = previous.objectives[previous.objectives.length - 1]!;
		entries[id] = {
			status: 'completed',
			currentObjectiveId: last.id,
			progress: last.target,
			countedSourceIds: []
		};
		completedObjectives[id] = previous.objectives.map((objective) => objective.id);
	}

	entries[questId] = {
		status: 'active',
		currentObjectiveId: objectiveId,
		progress: 0,
		countedSourceIds: []
	};
	completedObjectives[questId] = quest.objectives
		.slice(0, objectiveIndex)
		.map((objective) => objective.id);

	return { entries, completedObjectives, pendingEffects: [] };
}

function mapForEncounter(encounterId: RankEncounterId): WorldMapDefinition {
	const map = Object.values(maps).find((candidate) =>
		candidate.encounters?.some((encounter) => encounter.id === encounterId)
	);
	if (!map) throw new Error(`No map holds encounter "${encounterId}"`);
	return map;
}

/** A save state at the encounter's first-visit reference point, with full HP. */
export function createRankReferenceSaveState(encounterId: RankEncounterId): SaveState {
	const reference = rankEncounterReferences[encounterId];
	const base = createNewSaveState();
	const map = mapForEncounter(encounterId);
	const progression = applyExperienceGain(
		{
			level: base.player.level,
			xp: base.player.xp,
			hp: base.player.hp,
			attack: base.player.attack
		},
		reference.xp
	);
	const granted = grantItems(
		{ inventory: base.inventory, equipment: base.equipment },
		reference.gear.map((itemId) => ({ itemId, quantity: 1 }))
	);
	const stats = deriveEffectiveStats(
		getHeroBaseStats({ level: progression.level, attack: progression.attack }),
		granted.equipment
	);

	return {
		...base,
		mapId: map.id,
		player: {
			...base.player,
			level: progression.level,
			xp: progression.xp,
			hp: stats.maxHp,
			attack: progression.attack,
			x: map.spawn.x,
			y: map.spawn.y
		},
		inventory: granted.inventory,
		equipment: granted.equipment,
		quests: questStateAtObjective(reference.objective)
	};
}

/** The fight a live save would open for this encounter: pack, allies and dream settings. */
export function createRankBattleSetup(
	encounterId: RankEncounterId,
	saveState: SaveState
): RankBattleSetup {
	const pack = rankPacks[encounterId];
	if (!pack) throw new Error(`Unknown rank encounter "${encounterId}"`);

	return createRankBattleSetupForFoes(encounterId, pack, saveState);
}

/** The same setup from a map encounter's own pack. */
export function createRankBattleSetupForFoes(
	encounterId: string,
	foes: readonly RankFoeSetup[],
	saveState: SaveState
): RankBattleSetup {
	const stats = deriveEffectiveStats(getHeroBaseStats(saveState.player), saveState.equipment);
	const faced = isFacedFight(saveState, encounterId);

	return {
		foes: foes.map((foe) => ({ ...foe })),
		allies: rankAlliesForProgress(getStoryProgress(saveState.quests)),
		hero: {
			hp: Math.min(saveState.player.hp, stats.maxHp),
			maxHp: stats.maxHp,
			attack: stats.attack,
			defense: stats.defense
		},
		...(faced ? { settings: { ...rankDreamSettings } } : {})
	};
}

/** The field's or dev link's hand-off to the battle scene: its pack, allies, hero and settings. */
export function createRankBattleStartPayload({
	saveState,
	sourceMapId,
	sourceEncounterId,
	foes
}: {
	saveState: SaveState;
	sourceMapId: string;
	sourceEncounterId: string;
	foes: readonly RankFoeSetup[];
}): BattleStartPayload {
	const setup = createRankBattleSetupForFoes(sourceEncounterId, foes, saveState);
	return {
		saveState,
		sourceMapId,
		sourceEncounterId,
		foes: setup.foes,
		...(setup.allies ? { allies: setup.allies } : {}),
		...(setup.settings ? { settings: setup.settings } : {}),
		hero: setup.hero
	};
}

/** The encounter at its reference point: what the simulator and the dev link open. */
export function createReferenceRankBattleSetup(encounterId: RankEncounterId): RankBattleSetup {
	return createRankBattleSetup(encounterId, createRankReferenceSaveState(encounterId));
}
