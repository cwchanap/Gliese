import type { MapGridBuilding, MapTileOverlay } from '$lib/game/content/maps/types';
import {
	compileNavigationGrid,
	isWalkable,
	type NavigationGrid,
	type NavigationMaskSource
} from '$lib/game/core/navigation';

import { crownTiles } from './canopy';
import { GRID_TILE_SIZE } from './compile';
import {
	BASE_GLYPH,
	GRASS_GLYPHS,
	TERRAIN_LEGEND,
	isTerrainGlyph,
	type TerrainDefinition,
	type TerrainGlyph
} from './legend';
import {
	CORNER_NE,
	CORNER_NW,
	CORNER_SE,
	CORNER_SW,
	CROWN_GLYPHS,
	DEEP_SEA_LEVELS,
	DEEP_SEA_REACH,
	EDGE_E,
	EDGE_N,
	EDGE_S,
	EDGE_W,
	FLOOR_FULL,
	deepSeaSlot,
	floorSlot,
	mountainRockTileId,
	slotTileId,
	tileIdFor
} from './tileset';

const MOUNTAIN_GLYPH: TerrainGlyph = '^';
const WATER_GLYPH: TerrainGlyph = '~';
const FULL_MASK = EDGE_N | EDGE_E | EDGE_S | EDGE_W;

/** Collision is resolved on half-tile cells, with the same clearance as the interiors. */
export const GRID_NAVIGATION_CELL_SIZE = 16;
export const GRID_NAVIGATION_CLEARANCE = 12;

/**
 * Phaser tile data: one tile id per cell, -1 for an empty cell. `edges` draws over
 * `ground` and under actors: a mountain's ground is varied rock (see
 * `mountainRockTileId`) and its grass edges and foot draw on top. `canopy` is a stack of
 * layers over actors, as many as the most crown pieces one tile draws (see `canopy.ts`).
 */
export interface GridTileLayers {
	readonly ground: number[][];
	readonly edges: number[][];
	readonly canopy: number[][][];
}

/** The terrain with each overlay's cells written over it, in order. */
export function applyTileOverlays(
	terrain: readonly string[],
	overlays: readonly MapTileOverlay[]
): string[] {
	if (overlays.length === 0) return [...terrain];
	const grid = terrain.map((line) => [...line]);
	for (const overlay of overlays) {
		for (const cell of overlay.cells) grid[cell.row]![cell.col] = cell.glyph;
	}
	return grid.map((line) => line.join(''));
}

/** Forest and pine patches up to this many tiles draw as single tree sprites (see `objects.ts`). */
export const LONE_TREE_PATCH_TILES = 3;
const LONE_TREE_GLYPHS = 'TA';

/**
 * Keys (`col,row`) of the forest and pine tiles in patches of at most
 * `LONE_TREE_PATCH_TILES`. Canopy art cut that small is a dark round blob that
 * reads as a pit, so these draw as single trees instead; they still block.
 */
export function loneTreeTiles(terrain: readonly string[]): Set<string> {
	const lone = new Set<string>();
	const seen = new Set<string>();
	for (const [row, line] of terrain.entries()) {
		for (let col = 0; col < line.length; col += 1) {
			const glyph = line[col]!;
			if (!LONE_TREE_GLYPHS.includes(glyph) || seen.has(`${col},${row}`)) continue;
			const patch = [`${col},${row}`];
			seen.add(patch[0]!);
			for (let index = 0; index < patch.length; index += 1) {
				const [c, r] = patch[index]!.split(',').map(Number) as [number, number];
				for (const [nc, nr] of [
					[c + 1, r],
					[c - 1, r],
					[c, r + 1],
					[c, r - 1]
				] as const) {
					const key = `${nc},${nr}`;
					if (terrain[nr]?.[nc] !== glyph || seen.has(key)) continue;
					seen.add(key);
					patch.push(key);
				}
			}
			if (patch.length <= LONE_TREE_PATCH_TILES) for (const key of patch) lone.add(key);
		}
	}
	return lone;
}

export function buildGridTileLayers(terrain: readonly string[]): GridTileLayers {
	const ground: number[][] = [];
	const edges: number[][] = [];
	const canopyStacks: number[][][] = [];
	const loneTrees = loneTreeTiles(terrain);
	const crowns = crownTiles(terrain, loneTrees);
	const depth = deepSeaLevels(terrain);
	const canopyGround = canopyGrounds(terrain);
	for (const [row, line] of terrain.entries()) {
		const groundRow: number[] = [];
		const edgesRow: number[] = [];
		const canopyRow: number[][] = [];
		for (let col = 0; col < line.length; col += 1) {
			const glyph = terrainGlyphAt(terrain, col, row);
			const definition = TERRAIN_LEGEND[glyph];
			const mask = definition.autotile ? edgeMask(terrain, col, row, glyph) : 0;
			const tile = tileIdFor(glyph, mask, col, row);
			let groundTile = tile;
			let edgesTile = -1;
			const canopy: number[] = [];
			if (definition.layer === 'canopy') {
				const grass = canopyGround[row]![col]!;
				groundTile = tileIdFor(grass, grass === BASE_GLYPH ? 0 : FULL_MASK, col, row);
				if (!isCrownGlyph(glyph)) canopy.push(tile);
				// The floor shows wherever a forest's crowns leave a gap.
				else if (!loneTrees.has(`${col},${row}`))
					edgesTile = slotTileId(floorSlot(FLOOR_FULL), col, row);
			} else if (glyph === MOUNTAIN_GLYPH) {
				groundTile = mountainRockTileId(col, row);
				if (mask !== FULL_MASK) edgesTile = tile;
			} else if (glyph === WATER_GLYPH) {
				// Open sea: deep sea over the river, which shows through as it fades toward the shore.
				const sea = deepSeaTileId(depth, col, row);
				if (sea.opaque) groundTile = sea.tile;
				else edgesTile = sea.tile;
			}
			if (edgesTile < 0 && definition.layer !== 'canopy' && !NO_FLOOR_GLYPHS.includes(glyph)) {
				edgesTile = floorTileId(terrain, loneTrees, col, row);
			}
			const tileCrowns = crowns[row]![col]!;
			canopy.push(...tileCrowns);
			// Under a plain (opaque) canopy tile nothing shows, so the ground and floor stay empty.
			const covered = CROWN_GLYPHS.some((crown) =>
				tileCrowns.includes(tileIdFor(crown, FULL_MASK, col, row))
			);
			groundRow.push(covered ? -1 : groundTile);
			edgesRow.push(covered ? -1 : edgesTile);
			canopyRow.push(canopy);
		}
		ground.push(groundRow);
		edges.push(edgesRow);
		canopyStacks.push(canopyRow);
	}
	let canopyDepth = 1;
	for (const line of canopyStacks)
		for (const stack of line) canopyDepth = Math.max(canopyDepth, stack.length);
	const canopy = Array.from({ length: canopyDepth }, (_, level) =>
		canopyStacks.map((line) => line.map((stack) => stack[level] ?? -1))
	);
	return { ground, edges, canopy };
}

/**
 * The grass each canopy tile stands on, by `[row][col]` (`BASE_GLYPH` elsewhere): the grass
 * nearest it through the canopy, so the ground under a tree line or reed bed runs on from the
 * open ground beside it.
 */
export function canopyGrounds(terrain: readonly string[]): TerrainGlyph[][] {
	const grounds = terrain.map((line) => [...line].map((): TerrainGlyph => BASE_GLYPH));
	const canopy = (col: number, row: number) => {
		const glyph = terrain[row]?.[col];
		return glyph !== undefined && isTerrainGlyph(glyph) && TERRAIN_LEGEND[glyph].layer === 'canopy';
	};
	const seen = terrain.map((line) => new Uint8Array(line.length));
	const queue: [number, number][] = [];
	for (const [row, line] of terrain.entries()) {
		for (let col = 0; col < line.length; col += 1) {
			const glyph = line[col]!;
			if (!(GRASS_GLYPHS as readonly string[]).includes(glyph)) continue;
			grounds[row]![col] = glyph as TerrainGlyph;
			seen[row]![col] = 1;
			queue.push([col, row]);
		}
	}
	for (let index = 0; index < queue.length; index += 1) {
		const [col, row] = queue[index]!;
		for (const [c, r] of [
			[col + 1, row],
			[col - 1, row],
			[col, row + 1],
			[col, row - 1]
		] as const) {
			if (!canopy(c, r) || seen[r]![c]) continue;
			seen[r]![c] = 1;
			grounds[r]![c] = grounds[row]![col]!;
			queue.push([c, r]);
		}
	}
	return grounds;
}

/**
 * How deep each tile's water is, by `[row][col]`: `DEEP_SEA_LEVELS` on water `DEEP_SEA_REACH` or
 * more tiles from any other glyph (counting diagonals), one level less per tile away from that deep
 * water, and 0 on the rest. Rivers and ponds never lie that far from land, so they stay 0.
 */
export function deepSeaLevels(terrain: readonly string[]): number[][] {
	const height = terrain.length;
	const width = terrain[0]?.length ?? 0;
	const water = (col: number, row: number) => terrain[row]?.[col] === WATER_GLYPH;
	/** Breadth-first over the water's 8 neighbours; tiles `last` away go no further. */
	const sweep = (distance: number[][], queue: [number, number][], last: number) => {
		for (let index = 0; index < queue.length; index += 1) {
			const [col, row] = queue[index]!;
			const next = distance[row]![col]! + 1;
			if (next > last) continue;
			for (let dr = -1; dr <= 1; dr += 1) {
				for (let dc = -1; dc <= 1; dc += 1) {
					const c = col + dc;
					const r = row + dr;
					if (!water(c, r) || distance[r]![c]! >= 0) continue;
					distance[r]![c] = next;
					queue.push([c, r]);
				}
			}
		}
	};
	const grid = () => Array.from({ length: height }, () => Array<number>(width).fill(-1));
	const fromLand = grid();
	const land: [number, number][] = [];
	for (let row = 0; row < height; row += 1) {
		for (let col = 0; col < width; col += 1) {
			if (water(col, row)) continue;
			fromLand[row]![col] = 0;
			land.push([col, row]);
		}
	}
	sweep(fromLand, land, DEEP_SEA_REACH - 1);
	// The water the first sweep left is the deep sea; the fade spreads from it.
	const fromDeep = grid();
	const deep: [number, number][] = [];
	for (let row = 0; row < height; row += 1) {
		for (let col = 0; col < width; col += 1) {
			if (!water(col, row) || fromLand[row]![col]! >= 0) continue;
			fromDeep[row]![col] = 0;
			deep.push([col, row]);
		}
	}
	sweep(fromDeep, deep, DEEP_SEA_LEVELS - 1);
	return fromDeep.map((line) =>
		line.map((distance) => (distance < 0 ? 0 : DEEP_SEA_LEVELS - distance))
	);
}

/**
 * The deep sea on the water tile at (col, row): `opaque` when it covers the whole tile (it then
 * replaces the river on the ground layer), otherwise a fade over the river for the `edges` layer,
 * or -1 where the tile is all river. A corner's level is the lowest of the four tiles around it.
 */
function deepSeaTileId(
	levels: readonly (readonly number[])[],
	col: number,
	row: number
): { readonly tile: number; readonly opaque: boolean } {
	const level = levels[row]![col]!;
	if (level === 0) return { tile: -1, opaque: false };
	const at = (c: number, r: number) => levels[r]?.[c] ?? level;
	const corner = (dc: number, dr: number) =>
		Math.min(level, at(col + dc, row), at(col, row + dr), at(col + dc, row + dr));
	const lower =
		(corner(1, -1) < level ? CORNER_NE : 0) |
		(corner(1, 1) < level ? CORNER_SE : 0) |
		(corner(-1, 1) < level ? CORNER_SW : 0) |
		(corner(-1, -1) < level ? CORNER_NW : 0);
	// The first level with every corner lower is river all over.
	if (level === 1 && lower === 15) return { tile: -1, opaque: false };
	return {
		tile: slotTileId(deepSeaSlot(level, lower), col, row),
		opaque: level === DEEP_SEA_LEVELS && lower === 0
	};
}

/** Ground the forest floor does not spread onto: water, cliffs and the crossings over them. */
const NO_FLOOR_GLYPHS = '~;#^V=HD';

const isCrownGlyph = (glyph: string): glyph is (typeof CROWN_GLYPHS)[number] =>
	(CROWN_GLYPHS as readonly string[]).includes(glyph);

/** The forest floor spreading onto the open tile at (col, row) from the forest around it, or -1. */
function floorTileId(
	terrain: readonly string[],
	loneTrees: ReadonlySet<string>,
	col: number,
	row: number
): number {
	const forestAt = (c: number, r: number) =>
		isCrownGlyph(terrain[r]?.[c] ?? '') && !loneTrees.has(`${c},${r}`);
	const sides =
		(forestAt(col, row - 1) ? EDGE_N : 0) |
		(forestAt(col + 1, row) ? EDGE_E : 0) |
		(forestAt(col, row + 1) ? EDGE_S : 0) |
		(forestAt(col - 1, row) ? EDGE_W : 0);
	const corners =
		(forestAt(col + 1, row - 1) ? CORNER_NE : 0) |
		(forestAt(col + 1, row + 1) ? CORNER_SE : 0) |
		(forestAt(col - 1, row + 1) ? CORNER_SW : 0) |
		(forestAt(col - 1, row - 1) ? CORNER_NW : 0);
	return sides || corners ? slotTileId(floorSlot(sides, corners), col, row) : -1;
}

/**
 * Which neighbours an autotile joins: the same glyph, a glyph in its `connects`
 * list, or the map edge (so terrain runs off the map without a border).
 */
export function edgeMask(
	terrain: readonly string[],
	col: number,
	row: number,
	glyph: TerrainGlyph
): number {
	const connects = (TERRAIN_LEGEND[glyph] as TerrainDefinition).connects ?? '';
	const joins = (neighbour: string | undefined) =>
		neighbour === undefined || neighbour === glyph || connects.includes(neighbour);
	return (
		(joins(neighbourAt(terrain, col, row - 1)) ? EDGE_N : 0) |
		(joins(neighbourAt(terrain, col + 1, row)) ? EDGE_E : 0) |
		(joins(neighbourAt(terrain, col, row + 1)) ? EDGE_S : 0) |
		(joins(neighbourAt(terrain, col - 1, row)) ? EDGE_W : 0)
	);
}

export function buildGridNavigationSource(
	mapId: string,
	terrain: readonly string[],
	buildings: readonly MapGridBuilding[]
): NavigationMaskSource {
	const scale = GRID_TILE_SIZE / GRID_NAVIGATION_CELL_SIZE;
	const blocked = terrain.map((line, row) =>
		[...line].map((_, col) => TERRAIN_LEGEND[terrainGlyphAt(terrain, col, row)].blocks)
	);
	for (const building of buildings) {
		for (let row = building.row; row < building.row + building.height; row += 1) {
			for (let col = building.col; col < building.col + building.width; col += 1) {
				blocked[row]![col] = true;
			}
		}
	}
	const rows = blocked.flatMap((line) => {
		const cells = line.map((isBlocked) => (isBlocked ? '#' : '.').repeat(scale)).join('');
		return Array<string>(scale).fill(cells);
	});
	return {
		id: `${mapId}-grid-navigation`,
		mapId,
		cellSizePx: GRID_NAVIGATION_CELL_SIZE,
		widthCells: (terrain[0]?.length ?? 0) * scale,
		heightCells: terrain.length * scale,
		clearancePx: GRID_NAVIGATION_CLEARANCE,
		rows
	};
}

export function buildGridNavigationGrid(
	mapId: string,
	terrain: readonly string[],
	buildings: readonly MapGridBuilding[]
): NavigationGrid {
	return compileNavigationGrid(buildGridNavigationSource(mapId, terrain, buildings));
}

/**
 * The navigation cells the player can walk to from `from`, flood-filling the navigation
 * grid (so gaps narrower than two tiles count as closed): 1 per reached cell, row-major.
 */
export function floodReachableCells(
	grid: NavigationGrid,
	from: { readonly x: number; readonly y: number }
): Uint8Array {
	const size = grid.cellSizePx;
	const reached = new Uint8Array(grid.widthCells * grid.heightCells);
	const walkable = (col: number, row: number) =>
		col >= 0 &&
		row >= 0 &&
		col < grid.widthCells &&
		row < grid.heightCells &&
		isWalkable(grid, col * size + size / 2, row * size + size / 2);
	const start = { col: Math.floor(from.x / size), row: Math.floor(from.y / size) };
	const queue = walkable(start.col, start.row) ? [start] : [];
	if (queue.length > 0) reached[start.row * grid.widthCells + start.col] = 1;
	for (let index = 0; index < queue.length; index += 1) {
		const cell = queue[index]!;
		for (const [dc, dr] of [
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1]
		] as const) {
			const col = cell.col + dc;
			const row = cell.row + dr;
			if (!walkable(col, row) || reached[row * grid.widthCells + col]) continue;
			reached[row * grid.widthCells + col] = 1;
			queue.push({ col, row });
		}
	}
	return reached;
}

/**
 * Names of the points the player cannot walk to from `from` (see `floodReachableCells`).
 * A point counts as reached when a reached cell centre lies within `reachPx` of it.
 */
export function findUnreachablePoints(
	grid: NavigationGrid,
	from: { readonly x: number; readonly y: number },
	points: readonly { readonly name: string; readonly x: number; readonly y: number }[],
	reachPx = 24
): string[] {
	const size = grid.cellSizePx;
	const reached = floodReachableCells(grid, from);
	const radius = Math.ceil(reachPx / size);
	return points
		.filter((point) => {
			const centre = { col: Math.floor(point.x / size), row: Math.floor(point.y / size) };
			for (let row = centre.row - radius; row <= centre.row + radius; row += 1) {
				for (let col = centre.col - radius; col <= centre.col + radius; col += 1) {
					if (row < 0 || col < 0 || row >= grid.heightCells || col >= grid.widthCells) continue;
					if (!reached[row * grid.widthCells + col]) continue;
					const dx = col * size + size / 2 - point.x;
					const dy = row * size + size / 2 - point.y;
					if (dx * dx + dy * dy <= reachPx * reachPx) return false;
				}
			}
			return true;
		})
		.map((point) => point.name);
}

function neighbourAt(terrain: readonly string[], col: number, row: number): string | undefined {
	return terrain[row]?.[col];
}

function terrainGlyphAt(terrain: readonly string[], col: number, row: number): TerrainGlyph {
	const glyph = terrain[row]![col]!;
	if (!isTerrainGlyph(glyph))
		throw new Error(`row ${row} col ${col}: unknown terrain glyph "${glyph}"`);
	return glyph;
}
