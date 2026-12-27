import { equipmentSlots, getItem } from '$lib/game/content/items';
import { maps } from '$lib/game/content/maps';
import type { WorldMapDefinition } from '$lib/game/content/maps/types';
import { dreamStart, homeBedside, startingPlayer } from '$lib/game/content/player';
import { getShop } from '$lib/game/content/shops';
import { createEmptyEquipment, type EquipmentState } from '$lib/game/core/equipment';
import { PLAYER_COLLISION_RADIUS } from '$lib/game/core/collision';
import {
	buildMapNavigationObstacles,
	resolveMapNavigationGrid
} from '$lib/game/content/maps/navigation';
import {
	findNearestWalkablePosition,
	isPointInsideAnyRect,
	isPointInsideRect,
	isPositionWalkable,
	type NavigationObstacle,
	type NavigationRect
} from '$lib/game/core/navigation';
import type { InventoryState } from '$lib/game/core/inventory';
import type { ItemDrop } from '$lib/game/core/loot';
import {
	cloneMapExploration,
	createEmptyMapExploration,
	isCellKey,
	type MapExplorationState
} from '$lib/game/core/map-exploration';
import { getXpForLevel } from '$lib/game/core/progression';
import {
	createInitialQuestState,
	createMorningQuestState,
	getStagedProgress,
	type QuestEntryState,
	type QuestState
} from '$lib/game/core/quests';
import { applyStoryGates } from '$lib/game/core/story-gates';
import {
	createInitialShopStockState,
	type ShopStockState,
	type WalletState
} from '$lib/game/core/shop';
import type { Direction } from '$lib/game/core/types';
import {
	getQuest,
	isQuestId,
	type QuestDefinition,
	type QuestEffect
} from '$lib/game/content/quests';
import { collectReferencedSceneIds } from '$lib/game/content/story-references';

export const SAVE_STATE_VERSION = 14 as const;

export type SaveState = {
	version: typeof SAVE_STATE_VERSION;
	mapId: string;
	player: {
		level: number;
		xp: number;
		hp: number;
		attack: number;
		x: number;
		y: number;
		facing: Direction;
	};
	flags: {
		clearedEncounters: string[];
		clearedEncounterUnitCounts: Record<string, number>;
		collectedPickups: string[];
		resolvedEncounterDrops: Record<string, ItemDrop[]>;
	};
	inventory: InventoryState;
	equipment: EquipmentState;
	wallet: WalletState;
	shops: {
		stock: ShopStockState;
	};
	quests: QuestState;
	mapExploration: MapExplorationState;
	seenDiscoveries: string[];
};

const DIRECTIONS: Direction[] = ['up', 'down', 'left', 'right'];
// The strict-rect collision radius expands every rect before testing
// containment, so a tile center outside the raw rect but inside the padded
// rect still traps the player. Normalization tests the same padded bounds.

/** A new run opens in the dream hunt, on the trail east of Sundrop's bridge. */
export function createNewSaveState(): SaveState {
	return {
		version: SAVE_STATE_VERSION,
		mapId: dreamStart.mapId,
		player: {
			level: 1,
			xp: getXpForLevel(1),
			hp: startingPlayer.baseHp,
			attack: startingPlayer.baseAttack,
			x: dreamStart.x,
			y: dreamStart.y,
			facing: dreamStart.facing
		},
		flags: {
			clearedEncounters: [],
			clearedEncounterUnitCounts: {},
			collectedPickups: [],
			resolvedEncounterDrops: {}
		},
		inventory: { stacks: [], equipment: [] },
		equipment: createEmptyEquipment(),
		wallet: { coins: 20 },
		shops: {
			stock: createInitialShopStockState()
		},
		quests: createInitialQuestState(),
		mapExploration: createEmptyMapExploration(),
		seenDiscoveries: []
	};
}

/** A run that starts at the proving morning, past the dream: the dev links and tests. */
export function createMorningSaveState(): SaveState {
	const saveState = createNewSaveState();
	return {
		...saveState,
		mapId: homeBedside.mapId,
		player: {
			...saveState.player,
			x: homeBedside.x,
			y: homeBedside.y,
			facing: homeBedside.facing
		},
		quests: createMorningQuestState()
	};
}

export function serializeSaveState(saveState: SaveState): string {
	return JSON.stringify(saveState);
}

export function parseSaveState(value: string): SaveState | null {
	try {
		// Saves from older schema versions are rejected, not migrated.
		const parsed: unknown = JSON.parse(value);

		if (!isSaveState(parsed)) {
			return null;
		}

		return {
			...parsed,
			player: normalizePlayerPosition(parsed.mapId, parsed.player, parsed.quests),
			mapExploration: cloneMapExploration(parsed.mapExploration)
		};
	} catch {
		return null;
	}
}

function isSaveState(value: unknown): value is SaveState {
	if (!isRecord(value)) {
		return false;
	}

	const {
		version,
		mapId,
		player,
		flags,
		inventory,
		equipment,
		wallet,
		shops,
		quests,
		mapExploration,
		seenDiscoveries
	} = value;

	// Version and isSaveState must move in lockstep on every schema change. Bumping
	// version without updating isSaveState lets old-shape payloads pass validation.
	if (
		version !== SAVE_STATE_VERSION ||
		typeof mapId !== 'string' ||
		!isRecord(player) ||
		!isRecord(flags) ||
		!isInventoryState(inventory) ||
		!isEquipmentState(equipment, inventory) ||
		!isWalletState(wallet) ||
		!isShopsState(shops) ||
		!isQuestState(quests) ||
		!isMapExplorationState(mapExploration)
	) {
		return false;
	}

	return (
		isNumber(player.level) &&
		isNumber(player.xp) &&
		isNumber(player.hp) &&
		isNumber(player.attack) &&
		isNumber(player.x) &&
		isNumber(player.y) &&
		isFacingDirection(player.facing) &&
		Array.isArray(flags.clearedEncounters) &&
		flags.clearedEncounters.every((entry) => typeof entry === 'string') &&
		isClearedEncounterUnitCounts(flags.clearedEncounterUnitCounts) &&
		Array.isArray(flags.collectedPickups) &&
		flags.collectedPickups.every((entry) => typeof entry === 'string') &&
		isResolvedDrops(flags.resolvedEncounterDrops) &&
		Array.isArray(seenDiscoveries) &&
		seenDiscoveries.every((entry) => typeof entry === 'string')
	);
}

function isMapExplorationState(value: unknown): value is MapExplorationState {
	return (
		isRecord(value) &&
		!Array.isArray(value) &&
		Object.values(value).every(
			(cells) =>
				Array.isArray(cells) && cells.every((cell) => typeof cell === 'string' && isCellKey(cell))
		)
	);
}

function isWalletState(value: unknown): value is WalletState {
	return (
		isRecord(value) && isNumber(value.coins) && Number.isInteger(value.coins) && value.coins >= 0
	);
}

function isShopsState(value: unknown): value is SaveState['shops'] {
	return isRecord(value) && isShopStockState(value.stock);
}

function isShopStockState(value: unknown): value is ShopStockState {
	if (!isRecord(value) || Array.isArray(value)) {
		return false;
	}

	const expectedStockState = createInitialShopStockState();
	const expectedShopIds = Object.keys(expectedStockState);

	if (!hasExactKeys(value, expectedShopIds)) {
		return false;
	}

	return expectedShopIds.every((shopId) => {
		const shop = getShop(shopId);
		const stockById = value[shopId];
		const expectedStockById = expectedStockState[shopId];

		if (
			!shop ||
			!expectedStockById ||
			!isRecord(stockById) ||
			Array.isArray(stockById) ||
			!hasExactKeys(stockById, Object.keys(expectedStockById))
		) {
			return false;
		}

		return Object.entries(stockById).every(([stockId, quantity]) => {
			const stock = shop.stock.find((entry) => entry.id === stockId);

			return (
				stock?.availability.mode === 'finite' &&
				isNumber(quantity) &&
				Number.isInteger(quantity) &&
				quantity >= 0 &&
				quantity <= stock.availability.quantity
			);
		});
	});
}

function isQuestState(value: unknown): value is QuestState {
	if (
		!isRecord(value) ||
		Array.isArray(value) ||
		!isRecord(value.entries) ||
		Array.isArray(value.entries) ||
		!isRecord(value.completedObjectives) ||
		Array.isArray(value.completedObjectives) ||
		!Array.isArray(value.pendingEffects)
	) {
		return false;
	}

	return (
		Object.entries(value.entries).every(([questId, entry]) => {
			const quest = getQuest(questId);
			return quest !== undefined && isQuestEntryState(entry, quest);
		}) &&
		Object.entries(value.completedObjectives).every(([questId, objectiveIds]) => {
			const quest = isQuestId(questId) ? getQuest(questId) : undefined;
			return (
				quest !== undefined &&
				Array.isArray(objectiveIds) &&
				objectiveIds.every(
					(objectiveId) =>
						typeof objectiveId === 'string' &&
						quest.objectives.some((objective) => objective.id === objectiveId)
				)
			);
		}) &&
		value.pendingEffects.every(isQuestEffect)
	);
}

const REFERENCED_SCENE_IDS = new Set(collectReferencedSceneIds());
// The first GLIESE-72 PR head queued this scene after `heed-mott` before its
// wiring was held for the battle swap. Both catalogs still contain it, so a
// checkpoint written by that build remains finishable here.
const COMPATIBLE_UNREFERENCED_SCENE_IDS = new Set(['prologue.why-alone']);

function isQuestEffect(value: unknown): value is QuestEffect {
	if (!isRecord(value)) return false;
	if (value.type === 'show-prologue-end') return true;
	if (value.type === 'show-chapter-title') return true;
	if (value.type === 'play-scene') {
		return (
			typeof value.sceneId === 'string' &&
			(REFERENCED_SCENE_IDS.has(value.sceneId) ||
				COMPATIBLE_UNREFERENCED_SCENE_IDS.has(value.sceneId))
		);
	}
	return (
		value.type === 'move-player' &&
		typeof value.mapId === 'string' &&
		maps[value.mapId] !== undefined &&
		isNumber(value.x) &&
		isNumber(value.y) &&
		isFacingDirection(value.facing) &&
		(value.fade === undefined || value.fade === 'white') &&
		(value.forgetMap === undefined || value.forgetMap === true)
	);
}

function isQuestEntryState(value: unknown, quest: QuestDefinition): value is QuestEntryState {
	if (!isRecord(value) || Array.isArray(value)) {
		return false;
	}

	const objective =
		typeof value.currentObjectiveId === 'string'
			? quest.objectives.find((candidate) => candidate.id === value.currentObjectiveId)
			: undefined;

	return (
		(value.status === 'active' || value.status === 'completed') &&
		objective !== undefined &&
		isNumber(value.progress) &&
		Number.isInteger(value.progress) &&
		value.progress >= 0 &&
		value.progress <= objective.target &&
		Array.isArray(value.countedSourceIds) &&
		value.countedSourceIds.every((sourceId) => typeof sourceId === 'string')
	);
}

/**
 * Clamps a saved player position to the map and nudges it onto walkable ground
 * against the story-gated geometry. Also the battle-result owner's final check,
 * so every post-battle return point is validated before it is saved.
 */
export function normalizePlayerPosition(
	mapId: string,
	player: SaveState['player'],
	quests: QuestState
): SaveState['player'] {
	const sourceMap = maps[mapId];

	if (!sourceMap) {
		return player;
	}

	// Collide against the map as the saved story shows it, like the live world does.
	const map = applyStoryGates(sourceMap, getStagedProgress(quests));

	const x = clamp(player.x, 0, map.width * 32);
	const y = clamp(player.y, 0, map.height * 32);

	const navigationGrid = resolveMapNavigationGrid(map);
	const navigationObstacles = buildMapNavigationObstacles(map, {
		includeInteractableNpcs: false
	});
	const clampedPoint = { x, y };
	if (
		isPositionWalkable(
			navigationGrid,
			navigationObstacles,
			clampedPoint,
			PLAYER_COLLISION_RADIUS,
			'resting-position'
		)
	) {
		return { ...player, x, y };
	}

	const nearest = findNearestWalkablePosition(
		navigationGrid,
		navigationObstacles,
		clampedPoint,
		PLAYER_COLLISION_RADIUS
	);
	if (nearest) {
		return { ...player, x: nearest.x, y: nearest.y };
	}

	// Fallback: map spawn (guaranteed walkable by map validation tests)
	return { ...player, x: map.spawn.x, y: map.spawn.y };
}

interface MapCollisionRect {
	id?: string;
	x: number;
	y: number;
	width: number;
	height: number;
}

export function collectStrictCollisionRects(map: WorldMapDefinition): MapCollisionRect[] {
	const sourceById = new Map<string, MapCollisionRect>(
		(map.blockers ?? []).map((rect) => [rect.id, rect] as const)
	);

	return buildCompatibilityNavigationObstacles(map).flatMap((obstacle) => {
		if (obstacle.shape !== 'rect' || obstacle.movement !== 'strict') {
			return [];
		}
		return [
			{
				...(sourceById.get(obstacle.id) ?? { id: obstacle.id }),
				...toMapCollisionRect(obstacle.bounds)
			}
		];
	});
}

export function isInsideAnyCollisionRect(
	x: number,
	y: number,
	rects: MapCollisionRect[],
	padding: number
): boolean {
	return isPointInsideAnyRect({ x, y }, rects.map(toNavigationRect), padding);
}

export function isInsideCollisionRect(
	x: number,
	y: number,
	rect: MapCollisionRect,
	padding: number
): boolean {
	return isPointInsideRect({ x, y }, toNavigationRect(rect), padding);
}

function buildCompatibilityNavigationObstacles(
	map: WorldMapDefinition
): readonly NavigationObstacle[] {
	return buildMapNavigationObstacles(
		map.navigationGridOwnedSources ? { ...map, navigationGridOwnedSources: undefined } : map,
		{ includeInteractableNpcs: false }
	);
}

function toNavigationRect(rect: MapCollisionRect): NavigationRect {
	return {
		left: rect.x - rect.width / 2,
		right: rect.x + rect.width / 2,
		top: rect.y - rect.height / 2,
		bottom: rect.y + rect.height / 2
	};
}

function toMapCollisionRect(rect: NavigationRect): MapCollisionRect {
	return {
		x: (rect.left + rect.right) / 2,
		y: (rect.top + rect.bottom) / 2,
		width: rect.right - rect.left,
		height: rect.bottom - rect.top
	};
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max);
}

function isInventoryState(value: unknown): value is InventoryState {
	if (!isRecord(value) || !Array.isArray(value.stacks) || !Array.isArray(value.equipment)) {
		return false;
	}

	return (
		value.stacks.every(
			(stack) =>
				isRecord(stack) &&
				typeof stack.itemId === 'string' &&
				isStackableItemId(stack.itemId) &&
				isPositiveIntegerQuantity(stack.quantity)
		) && value.equipment.every((itemId) => typeof itemId === 'string' && isEquipmentItemId(itemId))
	);
}

function isEquipmentState(value: unknown, inventory: InventoryState): value is EquipmentState {
	if (!isRecord(value)) {
		return false;
	}

	const keys = Object.keys(value);

	if (
		keys.length !== equipmentSlots.length ||
		!keys.every((slot) => equipmentSlots.includes(slot as (typeof equipmentSlots)[number]))
	) {
		return false;
	}

	return equipmentSlots.every((slot) => {
		const itemId = value[slot];

		if (itemId === null) {
			return true;
		}

		const item = typeof itemId === 'string' ? getItem(itemId) : undefined;

		return (
			item?.type === 'equipment' &&
			item.slot === slot &&
			inventory.equipment.includes(itemId as string)
		);
	});
}

function isResolvedDrops(value: unknown): value is Record<string, ItemDrop[]> {
	if (!isRecord(value) || Array.isArray(value)) {
		return false;
	}

	return Object.values(value).every(
		(drops) =>
			Array.isArray(drops) &&
			drops.every(
				(drop) =>
					isRecord(drop) &&
					typeof drop.itemId === 'string' &&
					getItem(drop.itemId) !== undefined &&
					isPositiveIntegerQuantity(drop.quantity)
			)
	);
}

function isClearedEncounterUnitCounts(value: unknown): value is Record<string, number> {
	if (!isRecord(value) || Array.isArray(value)) {
		return false;
	}

	return Object.values(value).every(
		(count) => typeof count === 'number' && Number.isInteger(count) && count >= 1
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}

function hasExactKeys(value: Record<string, unknown>, expectedKeys: string[]): boolean {
	const keys = Object.keys(value);

	return (
		keys.length === expectedKeys.length &&
		expectedKeys.every((key) => Object.prototype.hasOwnProperty.call(value, key))
	);
}

function isNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

function isPositiveIntegerQuantity(value: unknown): value is number {
	return isNumber(value) && Number.isInteger(value) && value >= 1;
}

function isFacingDirection(value: unknown): value is Direction {
	return typeof value === 'string' && DIRECTIONS.includes(value as Direction);
}

function isStackableItemId(itemId: string): boolean {
	return getItem(itemId)?.stackable === true;
}

function isEquipmentItemId(itemId: string): boolean {
	return getItem(itemId)?.type === 'equipment';
}
