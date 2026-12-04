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
	CORNER_FILL_GLYPHS,
	CROWN_GLYPHS,
	DEEP_SEA_LEVELS,
	DEEP_SEA_REACH,
	EDGE_E,
	EDGE_N,
	EDGE_S,
	EDGE_W,
	FLOOR_FULL,
	GRASS_PROP_GLYPHS,
	MOUNTAIN_GLYPH,
	cornerFillSlot,
	deepSeaTileId,
	floorSlot,
	grassTileId,
	mountainEdgeSlot,
	mountainRockTileId,
	overGrass,
	slotTileId,
	tileIdFor
} from './tileset';

const WATER_GLYPH: TerrainGlyph = '~';
const SAND_GLYPH: TerrainGlyph = ':';
const FULL_MASK = EDGE_N | EDGE_E | EDGE_S | EDGE_W;

/** Collision is resolved on half-tile cells, with the same clearance as the interiors. */
export const GRID_NAVIGATION_CELL_SIZE = 16;
export const GRID_NAVIGATION_CLEARANCE = 12;

/**
 * Phaser tile data: one tile id per cell, -1 for an empty cell. Every `ground` tile is opaque:
 * the grass the cell stands on, or a terrain that fills its tile. `terrain` draws over it the
 * terrains that fade out into that grass (a path's edge, a river bank, a cliff; see
 * `overGrass`). `edges` draws over both and under actors: a mountain's ground is varied rock
 * (see `mountainRockTileId`) and its grass edges and foot draw on top, and the forest floor
 * shades the ground around a forest. `canopy` is a stack of layers over actors, as many as the
 * most crown pieces one tile draws (see `canopy.ts`).
 *
 * `corners` is one row and column larger and lies half a tile up and left of the others, so its
 * cell (col, row) is centred on the corner the tiles (col - 1, row - 1) and (col, row) share. It
 * draws over `terrain` the fills that round the inner corners of path, sand, water and marsh
 * (`cornerFills`).
 */
export interface GridTileLayers {
	readonly ground: number[][];
	readonly terrain: number[][];
	readonly corners: number[][];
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
	const terrainLayer: number[][] = [];
	const edges: number[][] = [];
	const canopyStacks: number[][][] = [];
	const loneTrees = loneTreeTiles(terrain);
	const crowns = crownTiles(terrain, loneTrees);
	const depth = deepSeaLevels(terrain);
	const grasses = grassUnder(terrain);
	for (const [row, line] of terrain.entries()) {
		const groundRow: number[] = [];
		const terrainRow: number[] = [];
		const edgesRow: number[] = [];
		const canopyRow: number[][] = [];
		for (let col = 0; col < line.length; col += 1) {
			const glyph = terrainGlyphAt(terrain, col, row);
			const definition = TERRAIN_LEGEND[glyph];
			const mask = definition.autotile ? edgeMask(terrain, col, row, glyph) : 0;
			const grass = grasses[row]![col]!;
			const sea = glyph === WATER_GLYPH ? seaTileAt(depth, col, row) : -1;
			let groundTile: number;
			let terrainTile = -1;
			let edgesTile = -1;
			const canopy: number[] = [];
			if (definition.layer === 'canopy') {
				groundTile = grassTileId(grass, col, row);
				const tile = tileIdFor(glyph, mask, col, row);
				if (!isCrownGlyph(glyph)) canopy.push(tile);
				// The floor shows wherever a forest's crowns leave a gap.
				else if (!loneTrees.has(`${col},${row}`))
					edgesTile = slotTileId(floorSlot(FLOOR_FULL), col, row);
			} else if ((GRASS_PROP_GLYPHS as readonly string[]).includes(glyph)) {
				groundTile = grassTileId(grass, col, row);
			} else if (glyph === MOUNTAIN_GLYPH) {
				groundTile = mountainRockTileId(col, row);
				if (mask !== FULL_MASK) edgesTile = slotTileId(mountainEdgeSlot(mask, grass), col, row);
			} else if (sea >= 0) {
				// Open sea: deep sea baked over the river, fading back to it toward the shore.
				groundTile = sea;
			} else if (overGrass(glyph, mask)) {
				// A grass only fades into the base grass; everything else into the grass it stands on,
				// and the sea into the beach.
				const under = (GRASS_GLYPHS as readonly string[]).includes(glyph) ? BASE_GLYPH : grass;
				groundTile = onBeach(terrain, col, row, glyph)
					? tileIdFor(SAND_GLYPH, FULL_MASK, col, row)
					: grassTileId(under, col, row);
				terrainTile = tileIdFor(glyph, mask, col, row);
			} else {
				groundTile = tileIdFor(glyph, mask, col, row);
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
			terrainRow.push(covered ? -1 : terrainTile);
			edgesRow.push(covered ? -1 : edgesTile);
			canopyRow.push(canopy);
		}
		ground.push(groundRow);
		terrainLayer.push(terrainRow);
		edges.push(edgesRow);
		canopyStacks.push(canopyRow);
	}
	let canopyDepth = 1;
	for (const line of canopyStacks)
		for (const stack of line) canopyDepth = Math.max(canopyDepth, stack.length);
	const canopy = Array.from({ length: canopyDepth }, (_, level) =>
		canopyStacks.map((line) => line.map((stack) => stack[level] ?? -1))
	);
	const corners = cornerFills(terrain).map((line, row) =>
		line.map((fill, col) =>
			fill ? slotTileId(cornerFillSlot(fill.glyph, fill.open), col, row) : -1
		)
	);
	return { ground, terrain: terrainLayer, corners, edges, canopy };
}

/** An inner corner of `glyph` whose open tile is `open` (a `CORNER_*` bit). */
export interface CornerFill {
	readonly glyph: (typeof CORNER_FILL_GLYPHS)[number];
	readonly open: number;
}

/**
 * The inner corners, by tile corner: entry (col, row) is the corner the tiles (col - 1, row - 1)
 * and (col, row) share, so the grid is one larger each way. A corner is inner where three of its
 * tiles are one of `CORNER_FILL_GLYPHS` and the fourth neither that glyph nor one it joins; a
 * corner of the map is never inner, since the terrain runs on off the map.
 */
export function cornerFills(terrain: readonly string[]): (CornerFill | null)[][] {
	const height = terrain.length;
	const width = terrain[0]?.length ?? 0;
	const fills: (CornerFill | null)[][] = [];
	for (let row = 0; row <= height; row += 1) {
		const line: (CornerFill | null)[] = [];
		for (let col = 0; col <= width; col += 1) {
			const around = [
				[col, row - 1, CORNER_NE],
				[col, row, CORNER_SE],
				[col - 1, row, CORNER_SW],
				[col - 1, row - 1, CORNER_NW]
			] as const;
			let fill: CornerFill | null = null;
			for (const glyph of CORNER_FILL_GLYPHS) {
				const open = around.filter(([c, r]) => terrain[r]?.[c] !== glyph);
				if (open.length !== 1) continue;
				const [c, r, corner] = open[0]!;
				const connects = (TERRAIN_LEGEND[glyph] as TerrainDefinition).connects ?? '';
				const other = terrain[r]?.[c];
				if (other !== undefined && !connects.includes(other)) fill = { glyph, open: corner };
				break;
			}
			line.push(fill);
		}
		fills.push(line);
	}
	return fills;
}

/**
 * The grass each tile stands on, by `[row][col]`: a grass tile's own glyph, and for every other
 * tile the grass nearest it (`BASE_GLYPH` where there is none). A tree line or reed bed stands on
 * the grass nearest it through the canopy, so its ground runs on from the open ground beside it;
 * the open ground (a path, sand) on the grass nearest it over open ground; and what blocks (a
 * cliff, a river, rock) on the grass of the ground nearest it, so a grass never reaches across a
 * mountain range into the region beyond. Open ground no grass reaches keeps `BASE_GLYPH`.
 */
export function grassUnder(terrain: readonly string[]): TerrainGlyph[][] {
	const grounds = terrain.map((line) => [...line].map((): TerrainGlyph => BASE_GLYPH));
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
	/** Breadth-first from every tile found so far, into the tiles `enters` lets it. */
	const spread = (enters: (definition: TerrainDefinition) => boolean) => {
		for (let index = 0; index < queue.length; index += 1) {
			const [col, row] = queue[index]!;
			for (const [c, r] of [
				[col + 1, row],
				[col - 1, row],
				[col, row + 1],
				[col, row - 1]
			] as const) {
				const glyph = terrain[r]?.[c];
				if (glyph === undefined || seen[r]![c] || !isTerrainGlyph(glyph)) continue;
				if (!enters(TERRAIN_LEGEND[glyph])) continue;
				seen[r]![c] = 1;
				grounds[r]![c] = grounds[row]![col]!;
				queue.push([c, r]);
			}
		}
	};
	spread((definition) => definition.layer === 'canopy');
	spread((definition) => !definition.blocks);
	spread((definition) => definition.blocks);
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
 * The deep sea tile for the water at (col, row), which replaces the river on the ground layer, or
 * -1 where the tile is all river. A corner's level is the lowest of the four tiles around it.
 */
function seaTileAt(levels: readonly (readonly number[])[], col: number, row: number): number {
	const level = levels[row]![col]!;
	if (level === 0) return -1;
	const at = (c: number, r: number) => levels[r]?.[c] ?? level;
	const corner = (dc: number, dr: number) =>
		Math.min(level, at(col + dc, row), at(col, row + dr), at(col + dc, row + dr));
	const lower =
		(corner(1, -1) < level ? CORNER_NE : 0) |
		(corner(1, 1) < level ? CORNER_SE : 0) |
		(corner(-1, 1) < level ? CORNER_SW : 0) |
		(corner(-1, -1) < level ? CORNER_NW : 0);
	// The first level with every corner lower is river all over.
	if (level === 1 && lower === 15) return -1;
	return deepSeaTileId(level, lower, col, row);
}

/**
 * Whether the water at (col, row) washes onto a beach: at least as many of the sides it fades out
 * at are sand as are not. Its edge then fades into sand, as the sand runs on under the water, not
 * into the grass beyond the beach.
 */
function onBeach(terrain: readonly string[], col: number, row: number, glyph: TerrainGlyph) {
	if (glyph !== WATER_GLYPH) return false;
	const mask = edgeMask(terrain, col, row, glyph);
	let sand = 0;
	let other = 0;
	for (const [bit, c, r] of [
		[EDGE_N, col, row - 1],
		[EDGE_E, col + 1, row],
		[EDGE_S, col, row + 1],
		[EDGE_W, col - 1, row]
	] as const) {
		if (mask & bit) continue;
		if (terrain[r]?.[c] === SAND_GLYPH) sand += 1;
		else other += 1;
	}
	return sand > 0 && sand >= other;
}

/**
 * Ground the forest floor does not spread onto: cliffs, mountains, the falls and the crossings
 * over them. It does shade water and marsh, so a bank beside a forest darkens with the tree line
 * instead of staying bright in tile-sized steps.
 */
const NO_FLOOR_GLYPHS = '#^V=HD';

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
 * list, or the map edge (so terrain runs off the map without a border). Highland grass and wet
 * meadow join everything but the base grass, since every other terrain draws its own edge over
 * them.
 */
export function edgeMask(
	terrain: readonly string[],
	col: number,
	row: number,
	glyph: TerrainGlyph
): number {
	const connects = (TERRAIN_LEGEND[glyph] as TerrainDefinition).connects ?? '';
	// A grass other than the base one fades only into the base grass (see `GRASS_GLYPHS`).
	const grass = glyph !== BASE_GLYPH && (GRASS_GLYPHS as readonly string[]).includes(glyph);
	const joins = (neighbour: string | undefined) =>
		grass
			? neighbour !== BASE_GLYPH
			: neighbour === undefined || neighbour === glyph || connects.includes(neighbour);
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
