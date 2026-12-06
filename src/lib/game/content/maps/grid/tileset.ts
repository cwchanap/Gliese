import { BASE_GLYPH, GRASS_GLYPHS, type TerrainGlyph } from './legend';

/**
 * Fixed tile ids for the grid-map tileset image (`GRID_TILESET.path`).
 *
 * The image is a sheet of slots, 16 wide. Row 0 holds the single-tile
 * terrains, one per column in `SINGLE_TILE_GLYPHS` order: terrains that look the same
 * whatever their neighbours, and the forest and pine canopies, which only use their plain
 * texture (a tree line draws whole crowns instead, see `CROWN_ROW`). Every other autotile
 * terrain owns a full row after that, in `AUTOTILE_GLYPHS` order, and its column is the edge
 * mask: N = 1, E = 2, S = 4, W = 8, with a bit set when that neighbour is the same terrain (so
 * column 15 is the fully surrounded centre tile and column 0 an isolated tile).
 *
 * Each slot is a square of `TILE_VARIANTS` × `TILE_VARIANTS` tiles cut from one
 * continuous piece of art, and the map tile at (col, row) draws variant
 * (col % TILE_VARIANTS, row % TILE_VARIANTS). Ground textures therefore repeat
 * every `TILE_VARIANTS` tiles instead of every tile.
 *
 * Where a terrain fades out into the grass around it, its slot is see-through, and the map
 * draws the grass the tile stands on under it (`overGrass`, `layers.ts`), so a path in
 * Silverpine fades into highland grass and one in Sundrop into grass from the same slot.
 *
 * `bun run map:tileset` bakes the whole sheet from these lists, so changing them only needs a
 * rebake: maps store glyphs, never tile ids.
 */
export const SINGLE_TILE_GLYPHS = [
	'.',
	'H',
	'!',
	'*',
	'&',
	'D',
	'V',
	'/',
	'T',
	'A',
	'O'
] as const satisfies readonly TerrainGlyph[];

export const AUTOTILE_GLYPHS = [
	',',
	':',
	'~',
	'=',
	'#',
	';',
	'"',
	'_',
	"'",
	'+'
] as const satisfies readonly TerrainGlyph[];

/**
 * Props drawn as sprites (see `objects.ts`) that stand on the grass: their tile is the grass
 * the cell stands on, so they need no slot of their own.
 */
export const GRASS_PROP_GLYPHS = [
	'Y',
	'R',
	'I',
	'X',
	'P',
	'%'
] as const satisfies readonly TerrainGlyph[];

/** The mountain draws its rock and its edges from rows of its own (`MOUNTAIN_EDGE_ROW`). */
export const MOUNTAIN_GLYPH = '^' satisfies TerrainGlyph;

export const EDGE_N = 1;
export const EDGE_E = 2;
export const EDGE_S = 4;
export const EDGE_W = 8;
const FULL_MASK = EDGE_N | EDGE_E | EDGE_S | EDGE_W;

export const TILE_VARIANTS = 8;

const SLOT_COLUMNS = 16;

/**
 * Terrains whose edge tiles fade out into the grass beneath them, and those whose every tile
 * shows grass (the cliff's top, between the stairs' steps).
 */
const FADES_AT_EDGES = ",:~;_'+";
const ALWAYS_OVER_GRASS = '#H';

/**
 * Whether the slot of `glyph` with edge `mask` is see-through, so the map draws the grass under
 * it. A highland grass or wet meadow tile fades into the base grass; every other one into the
 * grass the cell stands on.
 */
export function overGrass(glyph: TerrainGlyph, mask: number): boolean {
	return (
		ALWAYS_OVER_GRASS.includes(glyph) || (FADES_AT_EDGES.includes(glyph) && mask !== FULL_MASK)
	);
}

/** The grass slot drawn under a see-through tile, or as the tile of a prop that stands on it. */
export function grassTileId(grass: TerrainGlyph, col: number, row: number): number {
	return tileIdFor(grass, grass === BASE_GLYPH ? 0 : FULL_MASK, col, row);
}

/**
 * The mountain's edges, one row per grass (`GRASS_GLYPHS` order): the grass where the rock fades
 * out and, on an open south side, the mountain foot, all over transparent rock. They draw on
 * the `edges` layer over the rock (`MOUNTAIN_ROCK_ROW`); the grass is the one the mountain
 * stands on, which cannot show through from under the rock.
 */
export const MOUNTAIN_EDGE_ROW = 1 + AUTOTILE_GLYPHS.length;

/**
 * The row after the mountain edges holds 16 Wang tiles of mountain rock. Every mountain
 * tile draws its rock from them, so peaks do not repeat on a fixed 8-tile lattice:
 * the map is cut into 8×8-tile blocks, each block edge gets one of two kinds from
 * its position, and a block draws the Wang tile whose four edges match.
 */
export const MOUNTAIN_ROCK_ROW = MOUNTAIN_EDGE_ROW + GRASS_GLYPHS.length;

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
 * The canopies cut into whole crowns (see `canopy.ts`): the forest and pine slots on row 0 hold
 * the plain texture, and a tree line draws the crowns around it whole.
 */
export const CROWN_GLYPHS = ['T', 'A'] as const satisfies readonly TerrainGlyph[];
/**
 * The row after the floor holds the crown pieces: each piece is one 32px tile, the part of one
 * crown that lies on one tile, packed row by row (`crownPieceTileId`).
 */
export const CROWN_ROW = FLOOR_ROW + Math.ceil((FLOOR_SHAPES.length + 1) / SLOT_COLUMNS);
export const CROWN_PIECE_CAPACITY = SLOT_COLUMNS * TILE_VARIANTS * TILE_VARIANTS;

/**
 * River water `~` animates: frame 0 is its autotile row, and frames 1 to `WATER_FRAMES - 1` are
 * the rows after the crowns, each with the same 16 edge masks.
 */
export const WATER_FRAMES = 4;
export const WATER_FRAME_ROW = CROWN_ROW + 1;

/**
 * Inner corners. Where three tiles of path, sand, water or marsh meet one tile that is neither
 * (nor a terrain it joins), the terrain's edge turns a corner; on its own each tile's edge would
 * turn it square, so a diagonal of one-tile steps would show every step. A corner fill rounds it:
 * one 32px tile drawn half a tile up and left of its own grid, so it is centred on the corner
 * and lies over the corners of all four tiles (`GridTileLayers.corners`). It adds the terrain
 * between their straight edges and a quarter circle around the open tile, and draws nothing on
 * the open tile itself. The outer corners need no fill: each tile's own edge already rounds them.
 *
 * `CORNER_FILL_ROW` holds the fills in `CORNER_FILL_GLYPHS` order, four to a terrain, one per
 * open tile (`CORNER_NE` to `CORNER_NW`, the corner's tile that is open); the row after it
 * holds river water's frames 1 to `WATER_FRAMES - 1` the same way.
 */
export const CORNER_FILL_GLYPHS = [',', ':', '~', ';'] as const satisfies readonly TerrainGlyph[];
export const CORNER_FILL_ROW = WATER_FRAME_ROW + WATER_FRAMES - 1;
const SLOT_ROWS = CORNER_FILL_ROW + 2;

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

/**
 * Open sea: water `DEEP_SEA_REACH` or more tiles from land draws the deep sea texture, and the
 * tiles between it and the shore fade from it to the river, so the coast keeps its shallows.
 * Every water tile has a depth level from 0 (river) to `DEEP_SEA_LEVELS` (deep sea), and so does
 * every tile corner (the lowest of the four tiles around it); a tile's deep sea fades between its
 * corners. A tile at level `L` has corners at `L` or `L - 1`, so the sea sheet holds one row per
 * level of deep sea over open river: row `L - 1`, column the corners at `L - 1` (`CORNER_*` bits).
 * Column 0 of the last row is the deep sea alone. The river under them is frame 0 and does not
 * animate, so the sea adds no tiles on top of the ground.
 *
 * Each of these slots blends the two textures its own way, so unlike the other rows they share
 * nothing a PNG can reuse, and they cost 6 MB there. They live in a JPEG of their own, under a
 * third of that and alike to the eye; their tile ids follow the main sheet's (`firstId`), so the
 * ground layer draws from both sheets.
 */
export const DEEP_SEA_REACH = 4;
export const DEEP_SEA_LEVELS = DEEP_SEA_REACH - 1;

export const GRID_SEA_TILESET = {
	key: 'grid-sea',
	path: '/game/assets/overworld/sea.jpg',
	quality: 92,
	firstId: GRID_TILESET.columns * GRID_TILESET.rows,
	columns: SLOT_COLUMNS * TILE_VARIANTS,
	rows: DEEP_SEA_LEVELS * TILE_VARIANTS
} as const;

/** Slot index (row-major on the 16-wide slot sheet) of a glyph; `mask` only matters for autotiles. */
export function slotFor(glyph: TerrainGlyph, mask = 0): number {
	const column = (SINGLE_TILE_GLYPHS as readonly string[]).indexOf(glyph);
	if (column >= 0) return column;
	const row = (AUTOTILE_GLYPHS as readonly string[]).indexOf(glyph);
	if (row >= 0) return (row + 1) * SLOT_COLUMNS + mask;
	throw new Error(`glyph "${glyph}" has no tileset slot`);
}

/** Slot of the mountain's edges with edge `mask`, over `grass`. */
export function mountainEdgeSlot(mask: number, grass: TerrainGlyph): number {
	const row = (GRASS_GLYPHS as readonly string[]).indexOf(grass);
	if (row < 0) throw new Error(`"${grass}" is not a grass`);
	return (MOUNTAIN_EDGE_ROW + row) * SLOT_COLUMNS + mask;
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

/**
 * Which end of a cliff band a `#` tile with edge `mask` is: where no cliff or stairs lies to its
 * west or east, the rock face curls down into the ground there (`cliff-end-*.png`).
 */
export function cliffEnd(mask: number): 'west' | 'east' | 'both' | null {
	const west = !(mask & EDGE_W);
	const east = !(mask & EDGE_E);
	if (west && east) return 'both';
	return west ? 'west' : east ? 'east' : null;
}

/**
 * Slot on the sea sheet (`GRID_SEA_TILESET`) of the deep sea at `level` (1 to `DEEP_SEA_LEVELS`)
 * with `lowerCorners` one level lower.
 */
export function deepSeaSlot(level: number, lowerCorners: number): number {
	if (level < 1 || level > DEEP_SEA_LEVELS) throw new Error(`no deep sea level ${level}`);
	return (level - 1) * SLOT_COLUMNS + lowerCorners;
}

/** Tile id of the deep sea at `level` with `lowerCorners` one level lower, drawn at map tile (col, row). */
export function deepSeaTileId(
	level: number,
	lowerCorners: number,
	col: number,
	row: number
): number {
	return GRID_SEA_TILESET.firstId + slotTileId(deepSeaSlot(level, lowerCorners), col, row);
}

const OPEN_CORNERS = [CORNER_NE, CORNER_SE, CORNER_SW, CORNER_NW] as const;

/**
 * Slot of the corner fill of `glyph` whose open tile is `open` (a `CORNER_*` bit), in water
 * animation frame `frame` (river water only).
 */
export function cornerFillSlot(
	glyph: (typeof CORNER_FILL_GLYPHS)[number],
	open: number,
	frame = 0
): number {
	const corner = (OPEN_CORNERS as readonly number[]).indexOf(open);
	if (corner < 0) throw new Error(`no open corner ${open}`);
	if (frame === 0)
		return CORNER_FILL_ROW * SLOT_COLUMNS + CORNER_FILL_GLYPHS.indexOf(glyph) * 4 + corner;
	if (glyph !== '~') throw new Error(`only river water animates, not "${glyph}"`);
	return (CORNER_FILL_ROW + 1) * SLOT_COLUMNS + (frame - 1) * 4 + corner;
}

/** Slot of river water with edge `mask` in animation frame `frame`. */
export function waterFrameSlot(frame: number, mask: number): number {
	return frame === 0 ? slotFor('~', mask) : (WATER_FRAME_ROW + frame - 1) * SLOT_COLUMNS + mask;
}

/**
 * Every river tile id the ground, terrain and corner layers can hold, with the ids of its frames in
 * order (frame 0 is the id itself), so the field can cycle them (see `WorldTerrain.renderTileGrid`).
 */
export function waterTileFrames(): Map<number, number[]> {
	const frames = new Map<number, number[]>();
	for (let mask = 0; mask < 16; mask += 1) {
		for (let row = 0; row < TILE_VARIANTS; row += 1) {
			for (let col = 0; col < TILE_VARIANTS; col += 1) {
				const ids = Array.from({ length: WATER_FRAMES }, (_, frame) =>
					slotTileId(waterFrameSlot(frame, mask), col, row)
				);
				frames.set(ids[0]!, ids);
			}
		}
	}
	for (const open of OPEN_CORNERS) {
		for (let row = 0; row < TILE_VARIANTS; row += 1) {
			for (let col = 0; col < TILE_VARIANTS; col += 1) {
				const ids = Array.from({ length: WATER_FRAMES }, (_, frame) =>
					slotTileId(cornerFillSlot('~', open, frame), col, row)
				);
				frames.set(ids[0]!, ids);
			}
		}
	}
	return frames;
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
