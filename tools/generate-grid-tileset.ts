/**
 * Bakes the grid-map tileset from the tile-ready art in `art/overworld/`. The
 * layout (which tile id draws what) lives in `content/maps/grid/tileset.ts`.
 *
 * Every slot is one square of TILE_VARIANTS × TILE_VARIANTS tiles, painted as a
 * single piece: textures are seamless at that size, and terrain edges fade out
 * along a wobble that is also periodic at that size, so a tile always lines up
 * with its neighbours. Where a terrain fades out the slot is see-through: the map
 * draws the grass the tile stands on under it (`overGrass` in `grid/tileset.ts`).
 *
 * The forest and pine canopies are also cut into whole crowns (`cutCrowns`): their pieces fill
 * the tileset's crown row, and where each crown sits goes to `canopy-crowns.generated.json`.
 *
 * It also packs the sprite art in `art/overworld/objects/` into the object sheet
 * (`GRID_OBJECT_SHEET` in `content/maps/grid/objects.ts`).
 *
 *   bun run map:tileset
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';

import { GRASS_GLYPHS } from '$lib/game/content/maps/grid/legend';
import { GRID_OBJECT_SHEET } from '$lib/game/content/maps/grid/objects';
import {
	AUTOTILE_GLYPHS,
	EDGE_E,
	EDGE_N,
	EDGE_S,
	EDGE_W,
	GRID_SEA_TILESET,
	GRID_TILESET,
	MOUNTAIN_ROCK_ROW,
	CORNER_NE,
	CORNER_NW,
	CORNER_SE,
	CORNER_SW,
	CORNER_FILL_GLYPHS,
	CROWN_GLYPHS,
	CROWN_PIECE_CAPACITY,
	cliffEnd,
	cornerFillSlot,
	DEEP_SEA_LEVELS,
	FLOOR_FULL,
	FLOOR_SHAPES,
	crownPieceTileId,
	deepSeaSlot,
	floorSlot,
	mountainEdgeSlot,
	SINGLE_TILE_GLYPHS,
	TILE_VARIANTS,
	WATER_FRAMES,
	slotFor,
	waterFrameSlot
} from '$lib/game/content/maps/grid/tileset';

type Rgba = readonly [number, number, number, number];

interface Picture {
	readonly width: number;
	readonly height: number;
	readonly data: Buffer;
}

const TILE = GRID_TILESET.tileSize;
const PERIOD = TILE * TILE_VARIANTS;
const ART = join(process.cwd(), 'art', 'overworld');

async function load(name: string): Promise<Picture> {
	const { data, info } = await sharp(join(ART, `${name}.png`))
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	return { width: info.width, height: info.height, data };
}

const art = {
	grass: await load('tex-grass'),
	dirt: await load('tex-dirt'),
	water: await load('tex-water'),
	forest: await load('tex-forest'),
	mountain: await load('tex-mountain'),
	sand: await load('tex-sand'),
	marsh: await load('tex-marsh'),
	reeds: await load('tex-reeds'),
	pines: await load('tex-pines'),
	ledge: await load('tex-ledge'),
	highlandGrass: await load('tex-highland-grass'),
	wetMeadow: await load('tex-wet-meadow'),
	deepSea: await load('tex-deep-sea'),
	waterFrames: await Promise.all(
		Array.from({ length: WATER_FRAMES }, (_, frame) =>
			load(frame === 0 ? 'tex-water' : `tex-water-${frame}`)
		)
	),
	cliffFace: await load('cliff-face'),
	cliffEndWest: await load('objects/cliff-end-west'),
	cliffEndEast: await load('objects/cliff-end-east'),
	mountainFoot: await load('mountain-foot'),
	bridgeDeck: await load('bridge-deck'),
	stairs: await load('stairs')
};
for (const name of [
	'grass',
	'dirt',
	'water',
	'forest',
	'mountain',
	'sand',
	'marsh',
	'reeds',
	'pines',
	'ledge',
	'highlandGrass',
	'wetMeadow',
	'deepSea'
] as const) {
	if (art[name].width !== PERIOD || art[name].height !== PERIOD) {
		throw new Error(`art/overworld texture ${name} must be ${PERIOD}×${PERIOD}`);
	}
}
for (const [frame, picture] of art.waterFrames.entries()) {
	if (picture.width !== PERIOD || picture.height !== PERIOD) {
		throw new Error(`water frame ${frame} must be ${PERIOD}×${PERIOD}`);
	}
	if (frame > 0) matchColours(picture, art.waterFrames[0]!);
}
for (const end of [art.cliffEndWest, art.cliffEndEast]) {
	if (end.width !== TILE || end.height !== TILE) {
		throw new Error(`art/overworld/objects/cliff-end-*.png must be ${TILE}×${TILE}`);
	}
}

/**
 * Shifts and scales each colour channel of `picture` to the mean and spread of `reference`'s.
 * The river's later frames lack the haze of `tex-water.png`, so without this the water would
 * brighten and dull once a loop.
 */
function matchColours(picture: Picture, reference: Picture) {
	const stats = ({ data }: Picture, channel: number) => {
		let sum = 0;
		let squares = 0;
		const count = data.length / 4;
		for (let index = channel; index < data.length; index += 4) {
			sum += data[index]!;
			squares += data[index]! * data[index]!;
		}
		const mean = sum / count;
		return { mean, spread: Math.sqrt(squares / count - mean * mean) };
	};
	for (let channel = 0; channel < 3; channel += 1) {
		const from = stats(picture, channel);
		const to = stats(reference, channel);
		for (let index = channel; index < picture.data.length; index += 4) {
			const value = (picture.data[index]! - from.mean) * (to.spread / from.spread) + to.mean;
			picture.data[index] = Math.min(255, Math.max(0, Math.round(value)));
		}
	}
}

/** A pixel of `picture`, wrapping around its edges. */
function sample(picture: Picture, x: number, y: number): Rgba {
	const px = ((x % picture.width) + picture.width) % picture.width;
	const py = ((y % picture.height) + picture.height) % picture.height;
	const offset = (py * picture.width + px) * 4;
	const { data } = picture;
	return [data[offset]!, data[offset + 1]!, data[offset + 2]!, data[offset + 3]! / 255];
}

/** A see-through pixel: the grass under the tile shows there. */
const CLEAR: Rgba = [0, 0, 0, 0];

/** `top` laid over `bottom` at `amount` (times top's own alpha). */
function over(bottom: Rgba, top: Rgba, amount = 1): Rgba {
	const a = top[3] * amount;
	const below = bottom[3] * (1 - a);
	const alpha = a + below;
	if (alpha <= 0) return CLEAR;
	return [
		(top[0] * a + bottom[0] * below) / alpha,
		(top[1] * a + bottom[1] * below) / alpha,
		(top[2] * a + bottom[2] * below) / alpha,
		alpha
	];
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Smooth noise in [-1, 1], periodic over one slot, so edges run on across tiles and slots. */
function wave(seed: number, t: number): number {
	let sum = 0;
	let norm = 0;
	for (const [index, k] of [1, 2, 3, 5, 8, 13].entries()) {
		const amplitude = 1 / Math.sqrt(k);
		sum += amplitude * Math.sin((2 * Math.PI * k * t) / PERIOD + seed * 2.4 + index * 1.7);
		norm += amplitude;
	}
	return sum / norm;
}

interface EdgeStyle {
	/** How far inside the tile the edge sits, in px. */
	readonly inset: number;
	/** Width of the fade, in px. */
	readonly soft: number;
	/** How far the wobble pushes the edge in and out, in px. */
	readonly wobble: number;
	/** Radius of the rounded corner where two open edges meet, in px. */
	readonly radius: number;
	/**
	 * Whether the corner shrinks to fit a tile that is open on both sides along one of its edges,
	 * to at most half the tile, so the two corners at a path's end round it off together.
	 */
	readonly fit?: boolean;
}

/**
 * How far inside a terrain with edge `mask` the slot pixel (x, y) lies, in px,
 * measured from every edge whose neighbour is not the same terrain.
 */
function edgeDistance(mask: number, x: number, y: number, style: EdgeStyle): number {
	const lx = x % TILE;
	const ly = y % TILE;
	const reach = (open: boolean, from: number, seed: number, along: number) =>
		open ? from - style.inset - style.wobble * wave(seed, along) : Infinity;
	const n = reach(!(mask & EDGE_N), ly, 0, x);
	const s = reach(!(mask & EDGE_S), TILE - 1 - ly, 1, x);
	const w = reach(!(mask & EDGE_W), lx, 2, y);
	const e = reach(!(mask & EDGE_E), TILE - 1 - lx, 3, y);
	let distance = Math.min(n, s, w, e);
	const half = TILE / 2 - style.inset;
	for (const [a, b, across] of [
		[n, w, s !== Infinity || e !== Infinity],
		[n, e, s !== Infinity || w !== Infinity],
		[s, w, n !== Infinity || e !== Infinity],
		[s, e, n !== Infinity || w !== Infinity]
	] as const) {
		const r = style.fit && across ? Math.min(style.radius, half) : style.radius;
		if (a < r && b < r) distance = Math.min(distance, r - Math.hypot(r - a, r - b));
	}
	return distance;
}

/** How much a terrain with edge `mask` covers the slot pixel (x, y): 1 inside, fading to 0 at its edges. */
const coverage = (mask: number, x: number, y: number, style: EdgeStyle) =>
	clamp01(edgeDistance(mask, x, y, style) / style.soft);

const PATH_EDGE: EdgeStyle = { inset: 3, soft: 4, wobble: 2.5, radius: 10 };
/**
 * Path, sand, water and marsh (`CORNER_FILL_GLYPHS`) round their outer corners wide, about an
 * arc around a point `ROUND_CORNER` px in from both edges, which is the same point for the bank and
 * the water, so a river's bank keeps its width around a bend. With the corner fills rounding the
 * inner corners, a diagonal of one-tile steps then reads as a slope.
 */
const ROUND_CORNER = 23;
const round = (style: Omit<EdgeStyle, 'radius' | 'fit'>): EdgeStyle => ({
	...style,
	radius: ROUND_CORNER - style.inset,
	fit: true
});
const ROUND_PATH_EDGE = round({ inset: 3, soft: 4, wobble: 2.5 });
const BANK_EDGE = round({ inset: 1, soft: 3, wobble: 2 });
const WATER_EDGE = round({ inset: 4, soft: 2, wobble: 2 });
const FOREST_EDGE: EdgeStyle = { inset: 1, soft: 3, wobble: 3, radius: 12 };
const MOUNTAIN_EDGE: EdgeStyle = { inset: 1, soft: 3, wobble: 3, radius: 12 };
/** Under the mountain foot the rock stops halfway down the tile, so grass shows below the scree. */
const MOUNTAIN_FOOT_EDGE: EdgeStyle = { inset: 16, soft: 6, wobble: 3, radius: 12 };
const CLIFF_END: EdgeStyle = { inset: 0, soft: 3, wobble: 1.5, radius: 0 };
const STRAIGHT_EDGE: EdgeStyle = { inset: 0, soft: 1, wobble: 0, radius: 0 };

const BANK: Rgba = [96, 74, 46, 1];
const CLIFF_TOP: Rgba = [70, 58, 34, 1];
const RAIL: Rgba = [74, 48, 26, 1];
const RAIL_TOP: Rgba = [140, 98, 58, 1];

/** Soot over the dirt where the raid burns. */
const SOOT: Rgba = [34, 24, 20, 1];

const grass = (x: number, y: number) => sample(art.grass, x, y);
const dirt = (x: number, y: number) => sample(art.dirt, x, y);
const marsh = (x: number, y: number) => sample(art.marsh, x, y);

/**
 * Props drawn as sprites over their tile (see `objects.ts`) bake as the ground they stand on; the
 * forest and pines bake their plain canopy.
 */
function paintSingle(glyph: (typeof SINGLE_TILE_GLYPHS)[number], x: number, y: number): Rgba {
	const lx = x % TILE;
	const ly = y % TILE;
	switch (glyph) {
		case '.':
			return grass(x, y);
		case 'H': // the steps alone: the grass shows between them
			return sample(art.stairs, lx, ly);
		case '*':
		case 'O': // the well stands in the dirt of the village square
		case '!': // the sealed gate's rockfall lies across the road
			return dirt(x, y);
		case 'D': // a dead tree stands in the marsh, which joins it on every side
			return marsh(x, y);
		case 'V': // the waterfall sprite covers its patch; the river runs on under it
			return sample(art.water, x, y);
		case '&': // flames and the broken palisade stand on scorched earth, darkest in the middle
		case '/':
			return over(dirt(x, y), SOOT, 0.5 * Math.max(0, 1 - Math.hypot(lx - 15.5, ly - 15.5) / 22));
		case 'T':
			return sample(art.forest, x, y);
		case 'A':
			return sample(art.pines, x, y);
	}
}

/** Smooth value noise in [0, 1] on a lattice of `cell` px, periodic over one slot. */
function valueNoise(seed: number, x: number, y: number, cell: number): number {
	const cells = PERIOD / cell;
	const corner = (i: number, j: number) => {
		let hash =
			Math.imul((i + cells) % cells, 374_761_393) ^ Math.imul((j + cells) % cells, 668_265_263);
		hash = Math.imul(hash ^ Math.imul(seed + 1, 1_274_126_177), 1_103_515_245);
		hash = Math.imul(hash ^ (hash >>> 15), 2_246_822_519);
		return ((hash ^ (hash >>> 13)) >>> 0) / 0xffffffff;
	};
	const fx = x / cell;
	const fy = y / cell;
	const i = Math.floor(fx);
	const j = Math.floor(fy);
	const smooth = (t: number) => t * t * (3 - 2 * t);
	const u = smooth(fx - i);
	const v = smooth(fy - j);
	const top = corner(i, j) + (corner(i + 1, j) - corner(i, j)) * u;
	const bottom = corner(i, j + 1) + (corner(i + 1, j + 1) - corner(i, j + 1)) * u;
	return top + (bottom - top) * v;
}

/**
 * How far the forest floor reaches from forest on each side of an open tile, in px. It reaches
 * furthest south of a forest, where the trees' shade falls, and least north of it.
 */
const FLOOR_REACH = { fromN: 22, fromS: 12, fromSide: 17 };

/**
 * How close the open tile's pixel is to the forest around it, as a share of the floor's reach:
 * 0 at the forest's tile edge, 1 or more where the floor has faded out. `shape` is a
 * `FLOOR_SHAPES` entry (`sides | corners << 4`); FLOOR_FULL is under the forest tiles.
 */
function floorReach(shape: number, x: number, y: number): number {
	if (shape === FLOOR_FULL) return 0;
	const cx = (x % TILE) + 0.5;
	const cy = (y % TILE) + 0.5;
	const { fromN, fromS, fromSide } = FLOOR_REACH;
	const sides = shape & 15;
	const corners = shape >> 4;
	let reach = Infinity;
	if (sides & EDGE_N) reach = Math.min(reach, cy / fromN);
	if (sides & EDGE_S) reach = Math.min(reach, (TILE - cy) / fromS);
	if (sides & EDGE_W) reach = Math.min(reach, cx / fromSide);
	if (sides & EDGE_E) reach = Math.min(reach, (TILE - cx) / fromSide);
	if (corners & CORNER_NE) reach = Math.min(reach, Math.hypot((TILE - cx) / fromSide, cy / fromN));
	if (corners & CORNER_NW) reach = Math.min(reach, Math.hypot(cx / fromSide, cy / fromN));
	if (corners & CORNER_SE)
		reach = Math.min(reach, Math.hypot((TILE - cx) / fromSide, (TILE - cy) / fromS));
	if (corners & CORNER_SW) reach = Math.min(reach, Math.hypot(cx / fromSide, (TILE - cy) / fromS));
	return reach;
}

/**
 * The forest floor at `reach` (see `floorReach`): the trees' shade on the ground, deepening toward
 * the forest. The reach is nudged by noise so the fade does not follow the tiles.
 */
function floorPixel(x: number, y: number, reach: number): Rgba {
	const nudged = reach * (0.8 + 0.4 * valueNoise(21, x, y, 16));
	const near = clamp01(1 - nudged);
	return [24, 42, 8, 0.46 * near * near * (3 - 2 * near)];
}

/** Water (`picture`) with edge `mask`, inside a muddy bank that fades out into the grass under it. */
function paintWater(picture: Picture, mask: number, x: number, y: number): Rgba {
	const bank = over(CLEAR, BANK, coverage(mask, x, y, BANK_EDGE));
	return over(bank, sample(picture, x, y), coverage(mask, x, y, WATER_EDGE));
}

/**
 * The distances (as `edgeDistance`) at px (x, y) of a corner fill whose open tile is `open` (see
 * `CORNER_FILL_ROW`): `base` from the straight edge the tile under the px draws itself, and
 * `filled` from that edge rounded around the corner. Null on the tile across the corner from the
 * open one, which runs on to the corner unbroken, so the fill draws nothing there.
 *
 * Mirrored so the open tile is the north-west one, the edges facing it are the north-east tile's
 * west edge and the south-west tile's north edge. They would meet square inside the south-east
 * tile; the fill joins them with a quarter circle centred near the open tile's middle, as wide as
 * fits in the fill's tile, so it meets each straight edge where the fill's tile ends. The curve
 * passes a little way over the open tile's corner, as a slope would.
 */
function cornerFillDistances(open: number, x: number, y: number, style: EdgeStyle) {
	const half = TILE / 2;
	const east = (open & (CORNER_NE | CORNER_SE)) !== 0;
	const south = (open & (CORNER_SE | CORNER_SW)) !== 0;
	const u = east ? TILE - 1 - (x % TILE) : x % TILE;
	const v = south ? TILE - 1 - (y % TILE) : y % TILE;
	if (u >= half && v >= half) return null;
	// The fill is drawn half a tile up and left of the tiles, so its px lies on map px (x, y) - half.
	const vertical = u - half - style.inset - style.wobble * wave(east ? 3 : 2, y - half);
	const horizontal = v - half - style.inset - style.wobble * wave(south ? 1 : 0, x - half);
	const r = half + style.inset - style.wobble;
	let filled = Math.max(vertical, horizontal);
	if (-vertical < r && -horizontal < r) {
		filled = Math.max(filled, Math.hypot(r + vertical, r + horizontal) - r);
	}
	// The open tile draws none of this terrain.
	const base = u < half ? (v < half ? -Infinity : horizontal) : vertical;
	return { base, filled };
}

/**
 * What to lay over `base` so it shows `filled`. A fill only adds terrain, so this is see-through
 * wherever the tile below already draws what the fill would.
 */
function difference(base: Rgba, filled: Rgba): Rgba {
	const below = base[3];
	const want = filled[3];
	if (below < 0.98) {
		// alpha + below·(1 - alpha) = want, and the colours add up the same way.
		const alpha = (want - below) / (1 - below);
		if (alpha * 255 < 0.5) return CLEAR;
		const channel = (index: number) =>
			Math.min(
				255,
				Math.max(0, (want * filled[index]! - below * (1 - alpha) * base[index]!) / alpha)
			);
		return [channel(0), channel(1), channel(2), alpha];
	}
	// Over a tile that hides the grass: the least alpha that turns its colour into the filled one.
	let alpha = 0;
	for (let index = 0; index < 3; index += 1) {
		const from = base[index]!;
		const to = filled[index]!;
		if (to > from) alpha = Math.max(alpha, (to - from) / (255 - from));
		if (to < from) alpha = Math.max(alpha, (from - to) / from);
	}
	if (alpha * 255 < 0.5) return CLEAR;
	const channel = (index: number) => base[index]! + (filled[index]! - base[index]!) / alpha;
	return [channel(0), channel(1), channel(2), alpha];
}

/** The corner fill of `glyph` whose open tile is `open`, in river frame `frame` (see `CORNER_FILL_ROW`). */
function paintCornerFill(
	glyph: (typeof CORNER_FILL_GLYPHS)[number],
	open: number,
	frame: number,
	x: number,
	y: number
): Rgba {
	const mapX = x - TILE / 2;
	const mapY = y - TILE / 2;
	const layers: [EdgeStyle, Rgba][] =
		glyph === ',' || glyph === ':'
			? [[ROUND_PATH_EDGE, sample(glyph === ',' ? art.dirt : art.sand, mapX, mapY)]]
			: [
					[BANK_EDGE, BANK],
					[WATER_EDGE, sample(glyph === '~' ? art.waterFrames[frame]! : art.marsh, mapX, mapY)]
				];
	let base = CLEAR;
	let filled = CLEAR;
	for (const [style, colour] of layers) {
		const distances = cornerFillDistances(open, x, y, style);
		if (!distances) return CLEAR;
		base = over(base, colour, clamp01(distances.base / style.soft));
		filled = over(filled, colour, clamp01(distances.filled / style.soft));
	}
	return difference(base, filled);
}

/**
 * The deep sea at `level` with `lowerCorners` one level lower (see `GRID_SEA_TILESET`): the deep sea
 * texture over open river (frame 0, which these tiles hold still), as opaque as the depth, which
 * runs bilinearly between the corners.
 */
function paintDeepSea(level: number, lowerCorners: number, x: number, y: number): Rgba {
	const depth = (corner: number) => (lowerCorners & corner ? level - 1 : level) / DEEP_SEA_LEVELS;
	const u = ((x % TILE) + 0.5) / TILE;
	const v = ((y % TILE) + 0.5) / TILE;
	const north = depth(CORNER_NW) + (depth(CORNER_NE) - depth(CORNER_NW)) * u;
	const south = depth(CORNER_SW) + (depth(CORNER_SE) - depth(CORNER_SW)) * u;
	return over(sample(art.water, x, y), sample(art.deepSea, x, y), north + (south - north) * v);
}

function paintAutotile(
	glyph: (typeof AUTOTILE_GLYPHS)[number],
	mask: number,
	x: number,
	y: number
): Rgba {
	const fade = (picture: Picture, style = PATH_EDGE) =>
		over(CLEAR, sample(picture, x, y), coverage(mask, x, y, style));
	switch (glyph) {
		case ',':
			return fade(art.dirt, ROUND_PATH_EDGE);
		case ':':
			return fade(art.sand, ROUND_PATH_EDGE);
		case '_':
			return fade(art.ledge);
		case "'":
			return fade(art.highlandGrass);
		case '+':
			return fade(art.wetMeadow);
		case '~':
			return paintWater(art.water, mask, x, y);
		case ';':
			return paintWater(art.marsh, mask, x, y);
		case '"': {
			// Canopy layer: the reeds alone, fading out over the grass ground tile.
			const [r, g, b] = sample(art.reeds, x, y);
			return [r, g, b, coverage(mask, x, y, FOREST_EDGE)];
		}
		case '#': {
			// Every cliff tile shows the rock face, so blocked ground never draws as grass. Where the
			// band stops (no cliff or stairs to the west or east) the face curls down into the ground
			// (`cliff-end-*.png`); a one-tile ledge takes the west end's curl on its west half and the
			// east end's on its east half. A band more than one tile deep stands as tiers of face, one
			// per row, each shifted along the strip so its rocks do not line up with the tier below.
			const lx = x % TILE;
			const ly = y % TILE;
			const end = cliffEnd(mask);
			if (end === 'both') {
				const half = lx < TILE / 2 ? art.cliffEndWest : art.cliffEndEast;
				return sample(half, (lx * 2) % TILE, ly);
			}
			if (end === 'west') return sample(art.cliffEndWest, lx, ly);
			if (end === 'east') return sample(art.cliffEndEast, lx, ly);
			const tier = Math.floor(y / TILE);
			return over(over(CLEAR, CLIFF_TOP, 0.3), sample(art.cliffFace, x + tier * 101, ly));
		}
		case '=': {
			const lx = x % TILE;
			const ly = y % TILE;
			// The deck art runs east-west; a bridge that only runs north-south turns it.
			const northSouth = (mask & (EDGE_E | EDGE_W)) === 0 && (mask & (EDGE_N | EDGE_S)) !== 0;
			const planks = northSouth ? sample(art.bridgeDeck, ly, lx) : sample(art.bridgeDeck, lx, ly);
			// A log rail along every side that does not run on into more bridge or path.
			const toSide = edgeDistance(mask, x, y, STRAIGHT_EDGE);
			if (toSide < 1) return RAIL_TOP;
			if (toSide < 3) return RAIL;
			return over(sample(art.water, x, y), planks);
		}
	}
}

/**
 * The mountain's edges with edge `mask` over `grass` (see `MOUNTAIN_EDGE_ROW`): the rock itself
 * is on the ground layer (`mountainRock`), so this is the grass where the rock fades out, and on
 * an open south side the mountain foot, a rock face standing on the grass, all over transparent
 * rock.
 */
function paintMountainEdge(grass: Picture, mask: number, x: number, y: number): Rgba {
	if (mask & EDGE_S) {
		const [r, g, b] = sample(grass, x, y);
		return [r, g, b, 1 - coverage(mask, x, y, MOUNTAIN_EDGE)];
	}
	const rockCover = coverage(mask, x, y, MOUNTAIN_FOOT_EDGE);
	const foot = sample(art.mountainFoot, x, y % TILE);
	const footCover = foot[3] * coverage(mask | EDGE_N | EDGE_S, x, y, CLIFF_END);
	// Laid over rock, this gives foot over (rock fading to grass), as one layer.
	const alpha = 1 - rockCover * (1 - footCover);
	if (alpha <= 0) return CLEAR;
	const grassShare = (1 - rockCover) * (1 - footCover);
	const [gr, gg, gb] = sample(grass, x, y);
	return [
		(foot[0] * footCover + gr * grassShare) / alpha,
		(foot[1] * footCover + gg * grassShare) / alpha,
		(foot[2] * footCover + gb * grassShare) / alpha,
		alpha
	];
}

/**
 * How each of the two Wang edge kinds samples the mountain art: kind 1 mirrors it and
 * shifts it, so its ridges cross the other kind's instead of lining up in one lattice.
 */
const rockKind = (kind: number, x: number, y: number) =>
	kind ? sample(art.mountain, 131 - x, y + 83) : sample(art.mountain, x, y);

/**
 * Wang tile `wang` of mountain rock (see `MOUNTAIN_ROCK_ROW`): near each edge the art
 * is sampled at that edge kind's offset, so it runs on into any block whose touching
 * edge has the same kind, and inside the tile the four edges' samples blend, each
 * weighted by how close its edge is.
 */
function mountainRock(wang: number, x: number, y: number): Rgba {
	const kinds = [wang & EDGE_N, wang & EDGE_E, wang & EDGE_S, wang & EDGE_W].map((bit) =>
		bit ? 1 : 0
	);
	const distances = [y, PERIOD - 1 - x, PERIOD - 1 - y, x];
	let r = 0;
	let g = 0;
	let b = 0;
	let total = 0;
	for (let edge = 0; edge < 4; edge += 1) {
		const weight = 1 / (distances[edge]! + 0.5) ** 6;
		const [sr, sg, sb] = rockKind(kinds[edge]!, x, y);
		r += sr * weight;
		g += sg * weight;
		b += sb * weight;
		total += weight;
	}
	return [r / total, g / total, b / total, 1];
}

/**
 * How a canopy is cut into crowns: its light is blurred over `seedBlur` px and every brightest
 * spot within `window` px is a crown's top; the dark ground between them gets a crown every
 * `spacing` px; each crown then grows downhill over the light blurred by `floodBlur` px, so the
 * crowns meet in the dark gaps between trees. Crowns smaller than `MIN_CROWN_AREA` px join a
 * neighbour.
 */
const CROWN_CUTS = {
	T: { picture: art.forest, seedBlur: 3, window: 8, floodBlur: 1, spacing: 16 },
	A: { picture: art.pines, seedBlur: 4, window: 11, floodBlur: 2, spacing: 18 }
} as const satisfies Record<(typeof CROWN_GLYPHS)[number], unknown>;
const MIN_CROWN_AREA = 150;

interface CrownPiece {
	/** Tile offset from the crown's home tile, -1 to 1. */
	readonly dc: number;
	readonly dr: number;
	/** Which px of the tile are the crown's, row-major. */
	readonly mask: Uint8Array;
	readonly area: number;
}

interface Crown {
	/** The texture tile (0-7, 0-7) holding the crown's middle: the crown draws when it is forest. */
	readonly home: readonly [number, number];
	readonly pieces: readonly CrownPiece[];
}

const wrapPx = (value: number) => ((value % PERIOD) + PERIOD) % PERIOD;
/** The shortest signed distance from `a` to `b` around one slot. */
const around = (a: number, b: number, period = PERIOD) =>
	((((b - a) % period) + period + period / 2) % period) - period / 2;

/** `values` blurred over `radius` px each way, three box passes (close to a gaussian), wrapping. */
function blurred(values: Float32Array, radius: number): Float32Array {
	let map = values;
	for (let pass = 0; pass < 3 * Math.sign(radius); pass += 1) {
		for (const horizontal of [true, false]) {
			const next = new Float32Array(map.length);
			for (let y = 0; y < PERIOD; y += 1) {
				for (let x = 0; x < PERIOD; x += 1) {
					let sum = 0;
					for (let d = -radius; d <= radius; d += 1) {
						sum += horizontal ? map[y * PERIOD + wrapPx(x + d)]! : map[wrapPx(y + d) * PERIOD + x]!;
					}
					next[y * PERIOD + x] = sum / (2 * radius + 1);
				}
			}
			map = next;
		}
	}
	return map;
}

/** A max-heap of px indices by priority. */
class Queue {
	private readonly items: { priority: number; index: number; crown: number }[] = [];
	get size() {
		return this.items.length;
	}
	push(priority: number, index: number, crown: number) {
		const { items } = this;
		items.push({ priority, index, crown });
		for (let at = items.length - 1; at > 0; ) {
			const parent = (at - 1) >> 1;
			if (items[parent]!.priority >= items[at]!.priority) break;
			[items[parent], items[at]] = [items[at]!, items[parent]!];
			at = parent;
		}
	}
	pop() {
		const { items } = this;
		const top = items[0]!;
		const last = items.pop()!;
		if (items.length === 0) return top;
		items[0] = last;
		for (let at = 0; ; ) {
			const left = 2 * at + 1;
			let largest = at;
			if (left < items.length && items[left]!.priority > items[largest]!.priority) largest = left;
			if (left + 1 < items.length && items[left + 1]!.priority > items[largest]!.priority)
				largest = left + 1;
			if (largest === at) break;
			[items[largest], items[at]] = [items[at]!, items[largest]!];
			at = largest;
		}
		return top;
	}
}

/**
 * The canopy texture cut into whole crowns that each lie within the 3×3 tiles around their home
 * tile, so the map can decide from the terrain alone whether each crown stands (`canopy.ts`).
 */
function cutCrowns(cut: (typeof CROWN_CUTS)[keyof typeof CROWN_CUTS]): Crown[] {
	const { picture } = cut;
	const size = PERIOD * PERIOD;
	const light = new Float32Array(size);
	for (let index = 0; index < size; index += 1) {
		const [r, g, b] = [0, 1, 2].map((channel) => picture.data[index * 4 + channel]!);
		light[index] = 0.299 * r! + 0.587 * g! + 0.114 * b!;
	}
	const tops = blurred(light, cut.seedBlur);
	const flow = blurred(light, cut.floodBlur);

	const seeds: [number, number][] = [];
	for (let y = 0; y < PERIOD; y += 1) {
		for (let x = 0; x < PERIOD; x += 1) {
			const value = tops[y * PERIOD + x]!;
			let top = true;
			for (let dy = -cut.window; dy <= cut.window && top; dy += 1) {
				for (let dx = -cut.window; dx <= cut.window && top; dx += 1) {
					if ((dx === 0 && dy === 0) || dx * dx + dy * dy > cut.window * cut.window) continue;
					const other = tops[wrapPx(y + dy) * PERIOD + wrapPx(x + dx)]!;
					// Ties go to the first px in reading order.
					if (other > value || (other === value && (dy < 0 || (dy === 0 && dx < 0)))) top = false;
				}
			}
			if (top) seeds.push([x, y]);
		}
	}
	// The dark ground between the lit crowns: a crown at the px furthest from any crown, until
	// none is `spacing` px away.
	const nearest = new Float32Array(size).fill(Infinity);
	const addDistances = ([sx, sy]: [number, number]) => {
		for (let y = 0; y < PERIOD; y += 1) {
			for (let x = 0; x < PERIOD; x += 1) {
				const distance = Math.hypot(around(sx, x), around(sy, y));
				if (distance < nearest[y * PERIOD + x]!) nearest[y * PERIOD + x] = distance;
			}
		}
	};
	seeds.forEach(addDistances);
	for (;;) {
		let furthest = 0;
		for (let index = 1; index < size; index += 1) {
			if (nearest[index]! > nearest[furthest]!) furthest = index;
		}
		if (nearest[furthest]! < cut.spacing) break;
		const seed: [number, number] = [furthest % PERIOD, Math.floor(furthest / PERIOD)];
		seeds.push(seed);
		addDistances(seed);
	}

	const tileOf = (px: number) => Math.floor(px / TILE);
	let homes = seeds.map(([x, y]) => [tileOf(x), tileOf(y)] as [number, number]);
	let windowed = false;
	const fits = (crown: number, x: number, y: number) =>
		!windowed ||
		(Math.abs(around(homes[crown]![0], tileOf(x), TILE_VARIANTS)) <= 1 &&
			Math.abs(around(homes[crown]![1], tileOf(y), TILE_VARIANTS)) <= 1);
	const label = new Int32Array(size);
	const flood = () => {
		label.fill(-1);
		const queue = new Queue();
		seeds.forEach(([x, y], crown) => {
			if (!fits(crown, x, y)) return;
			label[y * PERIOD + x] = crown;
			queue.push(Infinity, y * PERIOD + x, crown);
		});
		while (queue.size > 0) {
			const { index, crown } = queue.pop();
			const x = index % PERIOD;
			const y = Math.floor(index / PERIOD);
			for (const [nx, ny] of [
				[wrapPx(x + 1), y],
				[wrapPx(x - 1), y],
				[x, wrapPx(y + 1)],
				[x, wrapPx(y - 1)]
			] as const) {
				const next = ny * PERIOD + nx;
				if (label[next]! >= 0 || !fits(crown, nx, ny)) continue;
				label[next] = crown;
				queue.push(flow[next]!, next, crown);
			}
		}
		// A px the window cut off from every crown that reached it joins the nearest that fits.
		for (let index = 0; index < size; index += 1) {
			if (label[index]! >= 0) continue;
			const x = index % PERIOD;
			const y = Math.floor(index / PERIOD);
			let best = Infinity;
			seeds.forEach(([sx, sy], crown) => {
				const distance = Math.hypot(around(sx, x), around(sy, y));
				if (distance < best && fits(crown, x, y)) {
					best = distance;
					label[index] = crown;
				}
			});
		}
	};
	// Grow freely first to find where each crown's middle lies, and home it on that tile.
	flood();
	const sums = seeds.map(() => ({ x: 0, y: 0, count: 0 }));
	for (let index = 0; index < size; index += 1) {
		const crown = label[index]!;
		const [sx, sy] = seeds[crown]!;
		sums[crown]!.x += around(sx, index % PERIOD);
		sums[crown]!.y += around(sy, Math.floor(index / PERIOD));
		sums[crown]!.count += 1;
	}
	homes = seeds.map(([sx, sy], crown) => {
		const { x, y, count } = sums[crown]!;
		return [tileOf(wrapPx(sx + Math.round(x / count))), tileOf(wrapPx(sy + Math.round(y / count)))];
	});
	windowed = true;
	flood();

	// Crowns too small to read as a tree join the neighbour they share the most border with.
	for (let pass = 0; pass < 4; pass += 1) {
		const members = seeds.map((): number[] => []);
		for (let index = 0; index < size; index += 1) members[label[index]!]!.push(index);
		for (const [crown, own] of members.entries()) {
			if (own.length === 0 || own.length >= MIN_CROWN_AREA) continue;
			const border = new Map<number, number>();
			for (const index of own) {
				const x = index % PERIOD;
				const y = Math.floor(index / PERIOD);
				for (const next of [
					y * PERIOD + wrapPx(x + 1),
					y * PERIOD + wrapPx(x - 1),
					wrapPx(y + 1) * PERIOD + x,
					wrapPx(y - 1) * PERIOD + x
				]) {
					const other = label[next]!;
					if (other !== crown) border.set(other, (border.get(other) ?? 0) + 1);
				}
			}
			const target = [...border]
				.sort((a, b) => b[1] - a[1])
				.map(([other]) => other)
				.find((other) =>
					own.every((index) => fits(other, index % PERIOD, Math.floor(index / PERIOD)))
				);
			if (target === undefined) continue;
			for (const index of own) label[index] = target;
			members[target]!.push(...own);
			own.length = 0;
		}
	}

	const crowns: Crown[] = [];
	for (const [crown, [hc, hr]] of homes.entries()) {
		const mine = new Uint8Array(size);
		for (let index = 0; index < size; index += 1) if (label[index] === crown) mine[index] = 1;
		if (!mine.includes(1)) continue;
		const ownTiles = new Set<number>();
		for (let index = 0; index < size; index += 1) {
			if (mine[index])
				ownTiles.add(tileOf(Math.floor(index / PERIOD)) * 8 + tileOf(index % PERIOD));
		}
		// One px wider all round (on the tiles it already covers), so two crowns that both stand
		// meet without a seam.
		const grown = mine.slice();
		for (let index = 0; index < size; index += 1) {
			if (mine[index]) continue;
			const x = index % PERIOD;
			const y = Math.floor(index / PERIOD);
			const touches =
				mine[y * PERIOD + wrapPx(x + 1)] ||
				mine[y * PERIOD + wrapPx(x - 1)] ||
				mine[wrapPx(y + 1) * PERIOD + x] ||
				mine[wrapPx(y - 1) * PERIOD + x];
			if (touches && ownTiles.has(tileOf(y) * 8 + tileOf(x))) grown[index] = 1;
		}
		const pieces: CrownPiece[] = [];
		for (let dr = -1; dr <= 1; dr += 1) {
			for (let dc = -1; dc <= 1; dc += 1) {
				const left = wrapPx((hc + dc) * TILE);
				const top = wrapPx((hr + dr) * TILE);
				const mask = new Uint8Array(TILE * TILE);
				let area = 0;
				for (let y = 0; y < TILE; y += 1) {
					for (let x = 0; x < TILE; x += 1) {
						if (!grown[(top + y) * PERIOD + left + x]) continue;
						mask[y * TILE + x] = 1;
						area += 1;
					}
				}
				if (area > 0) pieces.push({ dc, dr, mask, area });
			}
		}
		crowns.push({ home: [hc, hr], pieces });
	}
	return crowns;
}

const width = GRID_TILESET.columns * TILE;
const height = GRID_TILESET.rows * TILE;
const pixels = Buffer.alloc(width * height * 4);
/** The sea sheet: the same 16 slots a row, but only the deep sea's rows. */
const seaHeight = GRID_SEA_TILESET.rows * TILE;
const seaPixels = Buffer.alloc(width * seaHeight * 4);

/** Paints one slot of `sheet`; both sheets share the main sheet's width. */
function paintSlot(slot: number, paint: (x: number, y: number) => Rgba, sheet = pixels) {
	const left = (slot % GRID_TILESET.slotColumns) * PERIOD;
	const top = Math.floor(slot / GRID_TILESET.slotColumns) * PERIOD;
	for (let y = 0; y < PERIOD; y += 1) {
		for (let x = 0; x < PERIOD; x += 1) {
			const [r, g, b, a] = paint(x, y);
			const offset = ((top + y) * width + left + x) * 4;
			// A see-through pixel keeps no colour, which the PNG stores for next to nothing.
			const alpha = Math.round(a * 255);
			sheet[offset] = alpha ? Math.round(r) : 0;
			sheet[offset + 1] = alpha ? Math.round(g) : 0;
			sheet[offset + 2] = alpha ? Math.round(b) : 0;
			sheet[offset + 3] = alpha;
		}
	}
}

for (const glyph of SINGLE_TILE_GLYPHS) {
	paintSlot(slotFor(glyph), (x, y) => paintSingle(glyph, x, y));
}
for (const glyph of AUTOTILE_GLYPHS) {
	for (let mask = 0; mask < 16; mask += 1) {
		paintSlot(slotFor(glyph, mask), (x, y) => paintAutotile(glyph, mask, x, y));
	}
}
const grassArt = {
	'.': art.grass,
	"'": art.highlandGrass,
	'+': art.wetMeadow
} as const satisfies Record<(typeof GRASS_GLYPHS)[number], Picture>;
for (const grass of GRASS_GLYPHS) {
	for (let mask = 0; mask < 16; mask += 1) {
		paintSlot(mountainEdgeSlot(mask, grass), (x, y) =>
			paintMountainEdge(grassArt[grass], mask, x, y)
		);
	}
}
for (const shape of [...FLOOR_SHAPES, FLOOR_FULL]) {
	paintSlot(floorSlot(shape === FLOOR_FULL ? FLOOR_FULL : shape & 15, shape >> 4), (x, y) =>
		floorPixel(x, y, floorReach(shape, x, y))
	);
}
for (let wang = 0; wang < 16; wang += 1) {
	paintSlot(MOUNTAIN_ROCK_ROW * GRID_TILESET.slotColumns + wang, (x, y) =>
		mountainRock(wang, x, y)
	);
}
for (let level = 1; level <= DEEP_SEA_LEVELS; level += 1) {
	for (let lower = 0; lower < 16; lower += 1) {
		paintSlot(deepSeaSlot(level, lower), (x, y) => paintDeepSea(level, lower, x, y), seaPixels);
	}
}
for (let frame = 1; frame < WATER_FRAMES; frame += 1) {
	for (let mask = 0; mask < 16; mask += 1) {
		paintSlot(waterFrameSlot(frame, mask), (x, y) =>
			paintWater(art.waterFrames[frame]!, mask, x, y)
		);
	}
}
for (const glyph of CORNER_FILL_GLYPHS) {
	for (const open of [CORNER_NE, CORNER_SE, CORNER_SW, CORNER_NW]) {
		for (let frame = 0; frame < (glyph === '~' ? WATER_FRAMES : 1); frame += 1) {
			paintSlot(cornerFillSlot(glyph, open, frame), (x, y) =>
				paintCornerFill(glyph, open, frame, x, y)
			);
		}
	}
}

// The crown pieces, in `CROWN_GLYPHS` order, and where each crown sits for `canopy.ts`.
const crownTable: Record<string, { home: readonly [number, number]; pieces: number[][] }[]> = {};
let pieceCount = 0;
for (const glyph of CROWN_GLYPHS) {
	const { picture } = CROWN_CUTS[glyph];
	crownTable[glyph] = cutCrowns(CROWN_CUTS[glyph]).map(({ home, pieces }) => ({
		home,
		pieces: pieces.map(({ dc, dr, mask, area }) => {
			const index = pieceCount;
			pieceCount += 1;
			if (index >= CROWN_PIECE_CAPACITY) throw new Error('the crown row is full');
			const id = crownPieceTileId(index);
			const left = (id % GRID_TILESET.columns) * TILE;
			const top = Math.floor(id / GRID_TILESET.columns) * TILE;
			const sourceLeft = wrapPx((home[0] + dc) * TILE);
			const sourceTop = wrapPx((home[1] + dr) * TILE);
			for (let y = 0; y < TILE; y += 1) {
				for (let x = 0; x < TILE; x += 1) {
					if (!mask[y * TILE + x]) continue;
					const [r, g, b] = sample(picture, sourceLeft + x, sourceTop + y);
					const offset = ((top + y) * width + left + x) * 4;
					pixels[offset] = r;
					pixels[offset + 1] = g;
					pixels[offset + 2] = b;
					pixels[offset + 3] = 255;
				}
			}
			return [dc, dr, index, area];
		})
	}));
}
const out = join(process.cwd(), 'public', GRID_TILESET.path);
mkdirSync(dirname(out), { recursive: true });
await sharp(pixels, { raw: { width, height, channels: 4 } })
	.png({ compressionLevel: 9, adaptiveFiltering: true })
	.toFile(out);
console.log(`wrote ${out} (${width}×${height})`);
const seaOut = join(process.cwd(), 'public', GRID_SEA_TILESET.path);
await sharp(seaPixels, { raw: { width, height: seaHeight, channels: 4 } })
	.removeAlpha()
	.jpeg({ quality: GRID_SEA_TILESET.quality, chromaSubsampling: '4:4:4', mozjpeg: true })
	.toFile(seaOut);
console.log(`wrote ${seaOut} (${width}×${seaHeight})`);

// The crown cuts index into the tileset, so they are written only once the tileset is.
const crownsOut = join(
	process.cwd(),
	'src/lib/game/content/maps/grid/canopy-crowns.generated.json'
);
writeFileSync(
	crownsOut,
	`{\n${CROWN_GLYPHS.map(
		(glyph) =>
			`\t"${glyph}": [\n${crownTable[glyph]!.map((crown) => `\t\t${JSON.stringify(crown)}`).join(',\n')}\n\t]`
	).join(',\n')}\n}\n`
);
console.log(
	`wrote ${crownsOut} (${CROWN_GLYPHS.map((glyph) => `${crownTable[glyph]!.length} ${glyph}`).join(', ')} crowns, ${pieceCount} pieces)`
);

// The object sheet: every piece of object art, at the position `GRID_OBJECT_SHEET` gives it.
const sheetOut = join(process.cwd(), 'public', GRID_OBJECT_SHEET.path);
const pieces = await Promise.all(
	Object.entries(GRID_OBJECT_SHEET.frames).map(async ([frame, { x, y, w, h }]) => {
		const input = join(ART, 'objects', `${frame}.png`);
		const { width: actualWidth, height: actualHeight } = await sharp(input).metadata();
		if (actualWidth !== w || actualHeight !== h) {
			throw new Error(`art/overworld/objects/${frame}.png must be ${w}×${h}`);
		}
		return { input, left: x, top: y };
	})
);
await sharp({
	create: {
		width: GRID_OBJECT_SHEET.width,
		height: GRID_OBJECT_SHEET.height,
		channels: 4,
		background: { r: 0, g: 0, b: 0, alpha: 0 }
	}
})
	.composite(pieces)
	.png({ compressionLevel: 9 })
	.toFile(sheetOut);
console.log(`wrote ${sheetOut} (${GRID_OBJECT_SHEET.width}×${GRID_OBJECT_SHEET.height})`);
