import { startingPlayer } from '$lib/game/content/player';
import {
	cloneMapExploration,
	createEmptyMapExploration,
	type MapExplorationState
} from '$lib/game/core/map-exploration';
import type { ProgressionState } from '$lib/game/core/progression';
import { cloneQuestState, createInitialQuestState, type QuestState } from '$lib/game/core/quests';
import {
	createInitialShopStockState,
	type ShopStockState,
	type WalletState
} from '$lib/game/core/shop';
import { deriveEffectiveStats, getHeroBaseStats, type EffectiveStats } from '$lib/game/core/stats';
import { createNewSaveState, type SaveState } from '$lib/game/save/save-state';

/**
 * Everything about the run that becomes the save (`WorldSaves.buildSaveState` adds the
 * hero's position, facing and the story queue's in-flight cue). Built from the save in
 * `create()`, so a restart starts from the snapshot, not from the last scene's fields.
 */
export type RunState = {
	quests: QuestState;
	inventory: SaveState['inventory'];
	equipment: SaveState['equipment'];
	wallet: WalletState;
	shopStock: ShopStockState;
	playerProgress: ProgressionState;
	clearedEncounterIds: Set<string>;
	clearedEncounterUnitCounts: Record<string, number>;
	collectedPickupIds: Set<string>;
	seenDiscoveryIds: Set<string>;
	resolvedEncounterDrops: SaveState['flags']['resolvedEncounterDrops'];
	mapExploration: MapExplorationState;
};

export function cloneInventory(inventory: SaveState['inventory']): SaveState['inventory'] {
	return {
		stacks: inventory.stacks.map((stack) => ({ ...stack })),
		equipment: [...inventory.equipment]
	};
}

export function cloneResolvedEncounterDrops(
	resolvedEncounterDrops: SaveState['flags']['resolvedEncounterDrops']
): SaveState['flags']['resolvedEncounterDrops'] {
	return Object.fromEntries(
		Object.entries(resolvedEncounterDrops).map(([encounterId, drops]) => [
			encounterId,
			drops.map((drop) => ({ ...drop }))
		])
	);
}

export function cloneShopStockState(shopStockState: ShopStockState): ShopStockState {
	return Object.fromEntries(
		Object.entries(shopStockState).map(([shopId, stockById]) => [shopId, { ...stockById }])
	);
}

/** The run a save describes; without a save, a new run. */
export function createRunState(save: SaveState | undefined): RunState {
	// A new run starts from the defaults of a fresh save; build them once.
	const source = save ?? createNewSaveState();
	return {
		// Story gates read the quest state, so it is the first thing a scene needs.
		quests: cloneQuestState(save?.quests ?? createInitialQuestState()),
		inventory: cloneInventory(source.inventory),
		equipment: { ...source.equipment },
		wallet: { ...source.wallet },
		shopStock: cloneShopStockState(save?.shops.stock ?? createInitialShopStockState()),
		playerProgress: {
			level: save?.player.level ?? 1,
			xp: save?.player.xp ?? 0,
			hp: save?.player.hp ?? startingPlayer.baseHp,
			attack: save?.player.attack ?? startingPlayer.baseAttack
		},
		clearedEncounterIds: new Set(save?.flags.clearedEncounters ?? []),
		clearedEncounterUnitCounts: { ...(save?.flags.clearedEncounterUnitCounts ?? {}) },
		collectedPickupIds: new Set(save?.flags.collectedPickups ?? []),
		seenDiscoveryIds: new Set(save?.seenDiscoveries ?? []),
		resolvedEncounterDrops: cloneResolvedEncounterDrops(save?.flags.resolvedEncounterDrops ?? {}),
		mapExploration: cloneMapExploration(save?.mapExploration ?? createEmptyMapExploration())
	};
}

/** The hero's stats with the equipped gear applied. */
export function effectiveStats(run: RunState): EffectiveStats {
	return deriveEffectiveStats(getHeroBaseStats(run.playerProgress), run.equipment);
}
