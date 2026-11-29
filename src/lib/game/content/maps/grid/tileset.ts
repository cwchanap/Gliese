import { TERRAIN_LEGEND, type TerrainGlyph } from './legend';

/**
 * Fixed tile ids for the grid-map tileset image (`GRID_TILESET.path`).
 *
 * The image is a sheet of slots, 16 wide. Row 0 holds the single-tile
 * terrains, one per column in `SINGLE_TILE_GLYPHS` order. Every autotile
 * terrain owns a full row after that, in `AUTOTILE_GLYPHS` order, and its
 * column is the edge mask: N = 1, E = 2, S = 4, W = 8, with a bit set when
 * that neighbour is the same terrain (so column 15 is the fully surrounded
 * centre tile and column 0 an isolated tile).
 *
 * Each slot is a square of `TILE_VARIANTS` × `TILE_VARIANTS` tiles cut from one
 * continuous piece of art, and the map tile at (col, row) draws variant
 * (col % TILE_VARIANTS, row % TILE_VARIANTS). Ground textures therefore repeat
 * every `TILE_VARIANTS` tiles instead of every tile.
 *
 * Both lists are append-only: art is drawn against these positions, so
 * reordering them would scramble every map.
 */
export const SINGLE_TILE_GLYPHS = [
	'.',
	'Y',
	'H',
	'!',
	'R',
	'*',
	'I',
	'X',
	'&',
	'D',
	'V',
	'/'
] as const satisfies readonly TerrainGlyph[];

export const AUTOTILE_GLYPHS = [
	',',
	':',
	'T',
	'~',
	'=',
	'#',
	'^',
	'P',
	'%',
	'O',
	';',
	'"',
	'A',
	'_'
] as const satisfies readonly TerrainGlyph[];

export const EDGE_N = 1;
export const EDGE_E = 2;
export const EDGE_S = 4;
export const EDGE_W = 8;

export const TILE_VARIANTS = 8;

const SLOT_COLUMNS = 16;

/**
 * The row after the autotiles holds 16 Wang tiles of mountain rock. Every mountain
 * tile draws its rock from them, so peaks do not repeat on a fixed 8-tile lattice:
 * the map is cut into 8×8-tile blocks, each block edge gets one of two kinds from
 * its position, and a block draws the Wang tile whose four edges match. The
 * mountain's own autotile row then only holds its edges (grass and the mountain
 * foot over transparent rock), drawn on the `edges` layer above the rock.
 */
export const MOUNTAIN_ROCK_ROW = 1 + AUTOTILE_GLYPHS.length;

/** Corner bits of the forest floor's neighbour masks: NE = 1, SE = 2, SW = 4, NW = 8. */
export const CORNER_NE = 1;
export const CORNER_SE = 2;
export const CORNER_SW = 4;
export const CORNER_NW = 8;

/**
 * The forest floor: shade and undergrowth on the ground around a forest, drawn on the `edges`
 * layer under actors and fading out within one tile, so a tree line sinks into the grass. An
 * open tile's floor depends on which neighbours are forest. A corner only counts when neither
 * side next to it does (a side reaches further), which leaves 46 shapes; the 47th slot is the
 * full floor under a forest tile, which shows through the gaps between its crowns (a tile under
 * the opaque plain canopy draws none).
 */
export const FLOOR_ROW = MOUNTAIN_ROCK_ROW + 1;
/** Corner bits, as `sides | corners << 4`, that each side hides. */
const HIDDEN_CORNERS = [
	[EDGE_N, (CORNER_NE | CORNER_NW) << 4],
	[EDGE_E, (CORNER_NE | CORNER_SE) << 4],
	[EDGE_S, (CORNER_SE | CORNER_SW) << 4],
	[EDGE_W, (CORNER_SW | CORNER_NW) << 4]
] as const;
function floorShape(sides: number, corners: number): number {
	let shape = sides | (corners << 4);
	for (const [side, hidden] of HIDDEN_CORNERS) if (sides & side) shape &= ~hidden;
	return shape;
}
/** Every floor shape (`sides | corners << 4`) in slot order; `FLOOR_FULL` is the last. */
export const FLOOR_SHAPES: readonly number[] = [
	...new Set(
		Array.from({ length: 255 }, (_, index) => floorShape((index + 1) & 15, (index + 1) >> 4))
	)
].sort((a, b) => a - b);
export const FLOOR_FULL = -1;

/**
 * The canopies cut into whole crowns (see `canopy.ts`): the forest and pine autotile rows only
 * use their centre slot, the plain texture, and a tree line draws the crowns around it whole.
 */
export const CROWN_GLYPHS = ['T', 'A'] as const satisfies readonly TerrainGlyph[];
/**
 * The row after the floor holds the crown pieces: each piece is one 32px tile, the part of one
 * crown that lies on one tile, packed row by row (`crownPieceTileId`).
 */
export const CROWN_ROW = FLOOR_ROW + Math.ceil((FLOOR_SHAPES.length + 1) / SLOT_COLUMNS);
export const CROWN_PIECE_CAPACITY = SLOT_COLUMNS * TILE_VARIANTS * TILE_VARIANTS;
const SLOT_ROWS = CROWN_ROW + 1;

export const GRID_TILESET = {
	key: 'grid-tiles',
	path: '/game/assets/overworld/tiles.png',
	tileSize: 32,
	slotColumns: SLOT_COLUMNS,
	slotRows: SLOT_ROWS,
	/** Tiles per image row and column, which is how Phaser counts tile ids. */
	columns: SLOT_COLUMNS * TILE_VARIANTS,
	rows: SLOT_ROWS * TILE_VARIANTS
} as const;

/** Slot index (row-major on the 16-wide slot sheet) of a glyph; `mask` only matters for autotiles. */
export function slotFor(glyph: TerrainGlyph, mask = 0): number {
	if (TERRAIN_LEGEND[glyph].autotile) {
		const row = (AUTOTILE_GLYPHS as readonly string[]).indexOf(glyph);
		if (row < 0) throw new Error(`autotile glyph "${glyph}" has no tileset row`);
		return (row + 1) * SLOT_COLUMNS + mask;
	}
	const column = (SINGLE_TILE_GLYPHS as readonly string[]).indexOf(glyph);
	if (column < 0) throw new Error(`glyph "${glyph}" has no tileset column`);
	return column;
}

/**
 * Slot of the forest floor over an open tile with forest on its `sides` and `corners`, or under a
 * forest tile (`FLOOR_FULL`).
 */
export function floorSlot(sides: number, corners = 0): number {
	const index =
		sides === FLOOR_FULL ? FLOOR_SHAPES.length : FLOOR_SHAPES.indexOf(floorShape(sides, corners));
	if (index < 0) throw new Error(`no forest floor without forest (${sides}, ${corners})`);
	return FLOOR_ROW * SLOT_COLUMNS + index;
}

/** Tile id for a glyph with edge `mask` drawn at map tile (col, row). */
export function tileIdFor(glyph: TerrainGlyph, mask: number, col: number, row: number): number {
	return slotTileId(slotFor(glyph, mask), col, row);
}

/** Tile id of crown piece `index` (see `CROWN_ROW`). */
export function crownPieceTileId(index: number): number {
	const perRow = GRID_TILESET.columns;
	return (CROWN_ROW * TILE_VARIANTS + Math.floor(index / perRow)) * perRow + (index % perRow);
}

/** Tile id of slot `slot` drawn at map tile (col, row). */
export function slotTileId(slot: number, col: number, row: number): number {
	const tileRow = Math.floor(slot / SLOT_COLUMNS) * TILE_VARIANTS + (row % TILE_VARIANTS);
	const tileCol = (slot % SLOT_COLUMNS) * TILE_VARIANTS + (col % TILE_VARIANTS);
	return tileRow * GRID_TILESET.columns + tileCol;
}

/** Which of the two edge kinds a block edge gets: 1 or 0, stable for its position. */
function edgeKind(seed: number, a: number, b: number): number {
	let hash =
		(Math.imul(a, 374_761_393) + Math.imul(b, 668_265_263) + Math.imul(seed, 1_274_126_177)) | 0;
	hash = Math.imul(hash ^ (hash >>> 13), 1_274_126_177);
	return ((hash ^ (hash >>> 16)) >>> 8) & 1;
}

/** Wang tile index (N = 1, E = 2, S = 4, W = 8 when that edge is kind 1) of an 8×8-tile block. */
export function mountainRockWangIndex(blockCol: number, blockRow: number): number {
	return (
		edgeKind(1, blockCol, blockRow) |
		(edgeKind(2, blockCol + 1, blockRow) << 1) |
		(edgeKind(1, blockCol, blockRow + 1) << 2) |
		(edgeKind(2, blockCol, blockRow) << 3)
	);
}

/** Tile id of the mountain rock drawn at map tile (col, row). */
export function mountainRockTileId(col: number, row: number): number {
	const wang = mountainRockWangIndex(
		Math.floor(col / TILE_VARIANTS),
		Math.floor(row / TILE_VARIANTS)
	);
	const tileRow = MOUNTAIN_ROCK_ROW * TILE_VARIANTS + (row % TILE_VARIANTS);
	const tileCol = wang * TILE_VARIANTS + (col % TILE_VARIANTS);
	return tileRow * GRID_TILESET.columns + tileCol;
}
