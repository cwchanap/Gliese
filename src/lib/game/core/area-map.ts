import {
	maps,
	overworldMap,
	type MapDiscovery,
	type WorldMapDefinition
} from '$lib/game/content/maps';
import { overworldChunkAt } from '$lib/game/content/maps/overworld/world';
import type { QuestObjective } from '$lib/game/content/quests';
import { AREA_MAP_CELL_SIZE, isWorldPositionRevealed } from '$lib/game/core/map-exploration';
import {
	createInitialQuestState,
	getCurrentObjective,
	getStagedProgress,
	getStoryProgress,
	type QuestState,
	type StoryProgress
} from '$lib/game/core/quests';
import { applyStoryGates } from '$lib/game/core/story-gates';
import { getQuestText } from '$lib/game/i18n/content';
import type { Locale } from '$lib/game/i18n/locales';
import { t, type MessageKey } from '$lib/game/i18n/translate';

export type HudAreaMapMarkerKind = 'building' | 'exit' | 'quest' | 'discovery';

export type HudAreaMapMarker = {
	id: string;
	kind: HudAreaMapMarkerKind;
	x: number;
	y: number;
	label: string;
	emphasis?: boolean;
	knownQuestEntrance?: boolean;
};

export type AreaMapView = {
	x: number;
	y: number;
	width: number;
	height: number;
};

export const AREA_MAP_MARKER_LABEL_DX = 76;
export const AREA_MAP_MARKER_LABEL_DY = 18;
export const AREA_MAP_MARKER_FONT_PX = 104;
export const AREA_MAP_MARKER_EMPHASIS_FONT_PX = 116;
export const AREA_MAP_MARKER_RADIUS_PX = 48;
export const AREA_MAP_MARKER_EMPHASIS_RADIUS_PX = 64;
export const AREA_MAP_PLAYER_RADIUS_PX = 54;

const AREA_MAP_VIEW_MIN_SPAN = AREA_MAP_CELL_SIZE * 12;
const AREA_MAP_VIEW_PADDING = AREA_MAP_CELL_SIZE + AREA_MAP_CELL_SIZE / 2;
const AREA_MAP_SMALL_VIEW_PAD = 32;

export type HudAreaMapState = {
	mapId: string;
	/** Ids of the story overlays live on this map, so the map image shows the same terrain as the field. */
	terrainOverlays?: string[];
	name: string;
	worldWidth: number;
	worldHeight: number;
	cellSize: number;
	revealedCells: string[];
	player: { x: number; y: number };
	markers: HudAreaMapMarker[];
};

export function buildAreaMapState({
	map,
	player,
	revealedCells,
	quests,
	locale,
	seenDiscoveries = []
}: {
	map: WorldMapDefinition;
	player: { x: number; y: number };
	revealedCells: string[];
	quests: QuestState;
	locale: Locale;
	seenDiscoveries?: string[];
}): HudAreaMapState {
	const progress = getStagedProgress(quests);
	// While the field still shows the last quest, the next one marks nothing.
	const objective =
		progress.questId === getStoryProgress(quests).questId ? getCurrentObjective(quests) : null;
	const counted = new Set(quests.entries[progress.questId]?.countedSourceIds ?? []);

	const knownEntrances = knownQuestEntranceIds(map, objective, progress, counted);
	const markerCandidates = [
		...buildTransitionMarkers(map, locale, knownEntrances),
		...buildMainQuestMarkers(map, objective, progress.questId, counted, locale),
		...buildDiscoveryMarkers(map, seenDiscoveries, locale)
	];

	return {
		mapId: map.id,
		terrainOverlays: (map.tileOverlays ?? []).map((overlay) => overlay.id),
		name: getAreaName(locale, map.id, player),
		worldWidth: map.width * 32,
		worldHeight: map.height * 32,
		cellSize: AREA_MAP_CELL_SIZE,
		revealedCells,
		player,
		markers: markerCandidates.filter(
			(marker) =>
				marker.knownQuestEntrance === true ||
				isWorldPositionRevealed({ revealed: revealedCells, x: marker.x, y: marker.y })
		)
	};
}

export function buildInitialAreaMapState(locale: Locale): HudAreaMapState {
	return buildAreaMapState({
		map: overworldMap,
		player: overworldMap.spawn,
		revealedCells: [],
		quests: createInitialQuestState(),
		locale
	});
}

function buildDiscoveryMarkers(
	map: WorldMapDefinition,
	seenDiscoveries: string[],
	locale: Locale
): HudAreaMapMarker[] {
	const seen = new Set(seenDiscoveries);
	return (map.discoveries ?? [])
		.filter(
			(discovery): discovery is MapDiscovery =>
				discovery.revealMarker === true && seen.has(discovery.id)
		)
		.map((discovery) => ({
			id: discovery.id,
			kind: 'discovery' as const,
			x: discovery.x,
			y: discovery.y,
			label: t(locale, discovery.labelKey)
		}));
}

function buildTransitionMarkers(
	map: WorldMapDefinition,
	locale: Locale,
	knownEntrances: ReadonlySet<string>
): HudAreaMapMarker[] {
	return map.transitions
		.filter((transition) => transition.marker !== undefined || transition.showMarker !== false)
		.map((transition) => ({
			id: transition.id,
			kind: 'exit',
			x: transition.x,
			y: transition.y,
			label: getAreaName(locale, transition.toMapId),
			...(knownEntrances.has(transition.id) ? { knownQuestEntrance: true, emphasis: true } : {})
		}));
}

function getObjectiveTargets(
	map: WorldMapDefinition,
	objective: QuestObjective,
	counted: ReadonlySet<string>
): Array<{ id: string; x: number; y: number }> {
	switch (objective.kind) {
		case 'talk-to-npc':
			return (map.npcs ?? []).filter(
				(npc) => objective.npcIds.includes(npc.dialogueId) && !counted.has(`npc:${npc.dialogueId}`)
			);
		case 'inspect':
			return (map.discoveries ?? []).filter(
				(discovery) =>
					objective.discoveryIds.includes(discovery.id) && !counted.has(`discovery:${discovery.id}`)
			);
		case 'collect-item':
			return (map.pickups ?? []).filter(
				(pickup) =>
					objective.sources.some(
						(source) => source.mapId === map.id && source.pickupId === pickup.id
					) && !counted.has(`pickup:${pickup.id}`)
			);
		case 'defeat-enemy':
		case 'lose-battle':
			return (map.encounters ?? []).filter(
				(encounter) =>
					encounter.foes.some((foe) => foe.enemyId === objective.enemyId) &&
					![...counted].some((sourceId) => sourceId.startsWith(`encounter:${encounter.id}:`))
			);
		case 'face-enemy':
			return (map.encounters ?? []).filter((encounter) => encounter.id === objective.encounterId);
	}
}

function knownQuestEntranceIds(
	map: WorldMapDefinition,
	objective: QuestObjective | null,
	progress: StoryProgress,
	counted: ReadonlySet<string>
): ReadonlySet<string> {
	if (!objective || objective.kind !== 'talk-to-npc') return new Set();
	return new Set(
		map.transitions
			.filter((transition) => {
				if (transition.toMapId === 'overworld') return false;
				const destination = maps[transition.toMapId];
				if (!destination) return false;
				const gatedDestination = applyStoryGates(destination, progress);
				return getObjectiveTargets(gatedDestination, objective, counted).length > 0;
			})
			.map((transition) => transition.id)
	);
}

/**
 * Pins the current main objective's targets on this map: the NPCs still to talk
 * to, the discoveries still to examine, the pickups still to gather, and the
 * encounters still to fight. Targets on other maps are left to the journal.
 */
function buildMainQuestMarkers(
	map: WorldMapDefinition,
	objective: QuestObjective | null,
	questId: string,
	counted: ReadonlySet<string>,
	locale: Locale
): HudAreaMapMarker[] {
	if (!objective) return [];

	const label = getQuestText(locale, questId)?.title ?? t(locale, 'ui.quests');

	return getObjectiveTargets(map, objective, counted).map((target) => ({
		id: `${questId}:${objective.id}:${target.id}`,
		kind: 'quest',
		x: target.x,
		y: target.y,
		label,
		emphasis: true
	}));
}

const areaNameKeys = {
	'hero-house': 'content.maps.areas.hero-house',
	'guild-hall': 'content.maps.areas.guild-hall',
	'item-shop': 'content.maps.areas.item-shop',
	'blacksmith-interior': 'content.maps.areas.blacksmith-interior',
	'villager-house-1': 'content.maps.areas.villager-house-1',
	'villager-house-2': 'content.maps.areas.villager-house-2',
	'villager-house-3': 'content.maps.areas.villager-house-3',
	'shrine-of-aurora-interior': 'content.maps.areas.shrine-of-aurora-interior',
	'ruins-threshold': 'content.maps.areas.ruins-threshold',
	'ruins-core': 'content.maps.areas.ruins-core',
	overworld: 'content.maps.areas.overworld'
} as const satisfies Record<keyof typeof maps, MessageKey>;

type AreaNameMapId = keyof typeof areaNameKeys;

/** Localized names for the built regions; both Wildwood chunks share one label. */
const regionNameKeys = {
	sundrop: 'content.maps.regions.sundrop',
	'wildwood-north': 'content.maps.regions.wildwood',
	'wildwood-east': 'content.maps.regions.wildwood',
	silverpine: 'content.maps.regions.silverpine',
	mistfen: 'content.maps.regions.mistfen'
} as const satisfies Record<string, MessageKey>;

export function getAreaName(
	locale: Locale,
	mapId: string,
	point?: { x: number; y: number }
): string {
	const key = areaNameKeys[mapId as AreaNameMapId];
	if (key && mapId === 'overworld' && point) {
		const chunk = overworldChunkAt(point);
		const regionKey = chunk ? regionNameKeys[chunk.id as keyof typeof regionNameKeys] : undefined;
		if (regionKey) return t(locale, regionKey);
	}
	return key ? t(locale, key) : mapId;
}

/** Stable per-frame region identifier: the placed chunk id on the overworld, the map id elsewhere. */
export function getRegionId(mapId: string, point: { x: number; y: number }): string {
	if (mapId !== 'overworld') return mapId;
	return overworldChunkAt(point)?.id ?? mapId;
}

export function clampedLocalMapView({
	centerX,
	centerY,
	width,
	height,
	worldWidth,
	worldHeight
}: {
	centerX: number;
	centerY: number;
	width: number;
	height: number;
	worldWidth: number;
	worldHeight: number;
}): AreaMapView {
	const x =
		width >= worldWidth
			? (worldWidth - width) / 2
			: Math.min(Math.max(centerX - width / 2, 0), worldWidth - width);
	const y =
		height >= worldHeight
			? (worldHeight - height) / 2
			: Math.min(Math.max(centerY - height / 2, 0), worldHeight - height);
	return {
		x,
		y,
		width,
		height
	};
}

/**
 * Marker glyphs (dots, labels, player pin) are authored in world units tuned
 * for a view at least AREA_MAP_VIEW_MIN_SPAN across. A room-sized map frames
 * its whole world, so the same constants would render oversized and clip at
 * the frame edge; scale them by the world's ratio to that span instead.
 */
export function areaMapMarkerScale(
	areaMap: Pick<HudAreaMapState, 'worldWidth' | 'worldHeight'>
): number {
	return Math.min(1, Math.max(areaMap.worldWidth, areaMap.worldHeight) / AREA_MAP_VIEW_MIN_SPAN);
}

export function areaMapLocalView(areaMap: HudAreaMapState): AreaMapView {
	if (
		areaMap.worldWidth <= AREA_MAP_VIEW_MIN_SPAN &&
		areaMap.worldHeight <= AREA_MAP_VIEW_MIN_SPAN
	) {
		// The whole room is the frame; grow it past the world rect only as far
		// as needed so every scaled marker dot and its label stay inside the
		// viewBox on both axes instead of clipping at the frame edge.
		const scale = areaMapMarkerScale(areaMap);
		const pad = AREA_MAP_SMALL_VIEW_PAD * scale;
		let minX = 0;
		let minY = 0;
		let maxX = areaMap.worldWidth;
		let maxY = areaMap.worldHeight;
		for (const marker of areaMap.markers) {
			const fontPx =
				(marker.emphasis ? AREA_MAP_MARKER_EMPHASIS_FONT_PX : AREA_MAP_MARKER_FONT_PX) * scale;
			const radius =
				(marker.emphasis ? AREA_MAP_MARKER_EMPHASIS_RADIUS_PX : AREA_MAP_MARKER_RADIUS_PX) * scale;
			const labelDy = AREA_MAP_MARKER_LABEL_DY * scale;
			minX = Math.min(minX, marker.x - radius - pad);
			maxX = Math.max(
				maxX,
				marker.x + radius + pad,
				marker.x + markerLabelExtent(marker, scale) + pad
			);
			minY = Math.min(minY, marker.y - radius - pad, marker.y + labelDy - fontPx - pad);
			maxY = Math.max(maxY, marker.y + radius + pad, marker.y + labelDy + fontPx * 0.4 + pad);
		}
		return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
	}

	const focusPoints = [
		{ x: areaMap.player.x, y: areaMap.player.y },
		...areaMap.markers
			.filter(
				(marker) =>
					marker.knownQuestEntrance === true ||
					marker.kind === 'quest' ||
					marker.kind === 'discovery' ||
					marker.kind === 'building'
			)
			.flatMap((marker) => [
				{ x: marker.x, y: marker.y },
				{ x: marker.x + markerLabelExtent(marker), y: marker.y }
			])
	];
	const minX = Math.min(...focusPoints.map((point) => point.x)) - AREA_MAP_VIEW_PADDING;
	const maxX = Math.max(...focusPoints.map((point) => point.x)) + AREA_MAP_VIEW_PADDING;
	const minY = Math.min(...focusPoints.map((point) => point.y)) - AREA_MAP_VIEW_PADDING;
	const maxY = Math.max(...focusPoints.map((point) => point.y)) + AREA_MAP_VIEW_PADDING;
	const span = Math.min(
		Math.max(AREA_MAP_VIEW_MIN_SPAN, maxX - minX, maxY - minY),
		Math.max(areaMap.worldWidth, areaMap.worldHeight)
	);

	if (span >= areaMap.worldWidth && span >= areaMap.worldHeight) {
		return {
			x: 0,
			y: 0,
			width: areaMap.worldWidth,
			height: areaMap.worldHeight
		};
	}

	return clampedLocalMapView({
		centerX: (minX + maxX) / 2,
		centerY: (minY + maxY) / 2,
		width: span,
		height: span,
		worldWidth: areaMap.worldWidth,
		worldHeight: areaMap.worldHeight
	});
}

export function areaMapMarkersInView(
	markers: readonly HudAreaMapMarker[],
	view: AreaMapView
): HudAreaMapMarker[] {
	return markers.filter(
		(marker) =>
			marker.x >= view.x &&
			marker.x <= view.x + view.width &&
			marker.y >= view.y &&
			marker.y <= view.y + view.height
	);
}

/**
 * Derives menu-focus grid coordinates for visible area-map markers.
 *
 * Rows are partitioned into bands across the local mapView geometry so that
 * markers at distinct vertical heights receive separate focus rows, allowing
 * vertical navigation (Up/Down) to reach them without grouping by consecutive
 * y-gaps. Within each row band, markers are ordered horizontally by x.
 *
 * @param markers - Visible markers within the local view.
 * @param view - The active local area-map view boundaries.
 * @param bandCount - Number of row bands to partition the view height into (default: 10).
 * @returns A mapping from marker ID to its assigned focus row and column.
 */
export function areaMapMarkerFocusCoords(
	markers: readonly HudAreaMapMarker[],
	view: AreaMapView,
	bandCount = 10
): Record<string, { row: number; column: number }> {
	const coords: Record<string, { row: number; column: number }> = {};
	if (markers.length === 0) return coords;

	const rowBand = Math.max(1, view.height / bandCount);
	const rowBuckets = new Map<number, HudAreaMapMarker[]>();

	for (const marker of markers) {
		const row = Math.max(0, Math.floor((marker.y - view.y) / rowBand));
		const bucket = rowBuckets.get(row);
		if (bucket) {
			bucket.push(marker);
		} else {
			rowBuckets.set(row, [marker]);
		}
	}

	for (const [row, bucket] of rowBuckets) {
		bucket.sort((a, b) => a.x - b.x || a.id.localeCompare(b.id));
		for (let column = 0; column < bucket.length; column++) {
			coords[bucket[column].id] = { row, column };
		}
	}

	return coords;
}

export function markerLabelExtent(marker: HudAreaMapMarker, scale = 1): number {
	const fontPx = marker.emphasis ? AREA_MAP_MARKER_EMPHASIS_FONT_PX : AREA_MAP_MARKER_FONT_PX;
	let widthEm = 0;
	for (const char of marker.label) {
		const code = char.charCodeAt(0);
		widthEm += code > 255 ? 1.0 : 0.55;
	}
	return (AREA_MAP_MARKER_LABEL_DX + Math.ceil(widthEm * fontPx)) * scale;
}
