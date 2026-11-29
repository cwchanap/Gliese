/**
 * Bakes the grid-map tileset from the tile-ready art in `art/overworld/`. The
 * layout (which tile id draws what) lives in `content/maps/grid/tileset.ts`.
 *
 * Every slot is one square of TILE_VARIANTS × TILE_VARIANTS tiles, painted as a
 * single piece: textures are seamless at that size, and terrain edges fade to
 * the grass underneath along a wobble that is also periodic at that size, so a
 * tile always lines up with its neighbours.
 *
 * It also packs the sprite art in `art/overworld/objects/` into the object sheet
 * (`GRID_OBJECT_SHEET` in `content/maps/grid/objects.ts`).
 *
 *   bun run map:tileset
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';

import { GRID_OBJECT_SHEET } from '$lib/game/content/maps/grid/objects';
import {
	AUTOTILE_GLYPHS,
	EDGE_E,
	EDGE_N,
	EDGE_S,
	EDGE_W,
	GRID_TILESET,
	MOUNTAIN_ROCK_ROW,
	CORNER_NE,
	CORNER_NW,
	CORNER_SE,
	CORNER_SW,
	FLOOR_FULL,
	FLOOR_SHAPES,
	FRINGE_GLYPHS,
	floorSlot,
	fringeSlot,
	SINGLE_TILE_GLYPHS,
	TILE_VARIANTS,
	slotFor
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
	cliffFace: await load('cliff-face'),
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
	'ledge'
] as const) {
	if (art[name].width !== PERIOD || art[name].height !== PERIOD) {
		throw new Error(`art/overworld/tex-${name}.png must be ${PERIOD}×${PERIOD}`);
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

/** `top` laid over `bottom` at `amount` (times top's own alpha). */
function over(bottom: Rgba, top: Rgba, amount = 1): Rgba {
	const a = top[3] * amount;
	return [
		bottom[0] + (top[0] - bottom[0]) * a,
		bottom[1] + (top[1] - bottom[1]) * a,
		bottom[2] + (top[2] - bottom[2]) * a,
		bottom[3] + (1 - bottom[3]) * a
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

/**
 * A tree line seen along one edge: a row of round crowns of uneven size, some standing back
 * in the forest tile and some hanging out over the open tile beyond. Gives how far the
 * outline reaches past the tile edge at each px (negative: it sits inside the forest tile),
 * periodic over one slot so it runs on across tiles; the open tile's fringe reads the same
 * profile, so the two halves of a crown meet.
 */
const crownProfiles = new Map<number, Float32Array>();
function crownExtent(seed: number, t: number): number {
	let profile = crownProfiles.get(seed);
	if (!profile) {
		profile = new Float32Array(PERIOD).fill(-14);
		let state = 977 + seed * 7919;
		const random = () => (state = (state * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
		for (let centre = 0; centre < PERIOD; ) {
			const radius = 8 + random() ** 1.6 * 14;
			const tip = -4 + random() * 17; // how far past the tile edge the crown reaches
			for (let d = -Math.floor(radius); d <= radius; d += 1) {
				const at = (((Math.round(centre) + d) % PERIOD) + PERIOD) % PERIOD;
				const reach = tip - radius + Math.sqrt(radius * radius - d * d);
				profile[at] = Math.max(profile[at]!, reach);
			}
			centre += radius * (0.75 + random() * 0.7);
		}
		crownProfiles.set(seed, profile);
	}
	return profile[((Math.round(t) % PERIOD) + PERIOD) % PERIOD]!;
}

interface EdgeStyle {
	/** The edge is a row of leaf clumps (canopies only). */
	readonly lobes?: boolean;
	/** How far inside the tile the edge sits, in px. */
	readonly inset: number;
	/** Width of the fade, in px. */
	readonly soft: number;
	/** How far the wobble pushes the edge in and out, in px. */
	readonly wobble: number;
	/** Radius of the rounded corner where two open edges meet, in px. */
	readonly radius: number;
}

/**
 * How far inside a terrain with edge `mask` the slot pixel (x, y) lies, in px,
 * measured from every edge whose neighbour is not the same terrain.
 */
function edgeDistance(mask: number, x: number, y: number, style: EdgeStyle): number {
	const lx = x % TILE;
	const ly = y % TILE;
	const reach = (open: boolean, from: number, seed: number, along: number) =>
		open
			? from -
				style.inset -
				style.wobble * wave(seed, along) -
				(style.lobes ? -crownExtent(seed, along) : 0)
			: Infinity;
	const n = reach(!(mask & EDGE_N), ly, 0, x);
	const s = reach(!(mask & EDGE_S), TILE - 1 - ly, 1, x);
	const w = reach(!(mask & EDGE_W), lx, 2, y);
	const e = reach(!(mask & EDGE_E), TILE - 1 - lx, 3, y);
	let distance = Math.min(n, s, w, e);
	const r = style.radius;
	for (const [a, b] of [
		[n, w],
		[n, e],
		[s, w],
		[s, e]
	] as const) {
		if (a < r && b < r) distance = Math.min(distance, r - Math.hypot(r - a, r - b));
	}
	return distance;
}

/** How much a terrain with edge `mask` covers the slot pixel (x, y): 1 inside, fading to 0 at its edges. */
const coverage = (mask: number, x: number, y: number, style: EdgeStyle) =>
	clamp01(edgeDistance(mask, x, y, style) / style.soft);

const PATH_EDGE: EdgeStyle = { inset: 3, soft: 4, wobble: 2.5, radius: 10 };
const BANK_EDGE: EdgeStyle = { inset: 1, soft: 3, wobble: 2, radius: 10 };
const WATER_EDGE: EdgeStyle = { inset: 4, soft: 2, wobble: 2, radius: 10 };
const FOREST_EDGE: EdgeStyle = { inset: 1, soft: 3, wobble: 3, radius: 12 };
const CANOPY_EDGE: EdgeStyle = { inset: 0, soft: 1.2, wobble: 0, radius: 0, lobes: true };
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

/** Props drawn as sprites over their tile (see `objects.ts`) bake as the ground they stand on. */
function paintSingle(glyph: (typeof SINGLE_TILE_GLYPHS)[number], x: number, y: number): Rgba {
	const lx = x % TILE;
	const ly = y % TILE;
	switch (glyph) {
		case 'H':
			return over(grass(x, y), sample(art.stairs, lx, ly));
		case '*':
		case '!': // the sealed gate's rockfall lies across the road
			return dirt(x, y);
		case 'D': // a dead tree stands in the marsh, which joins it on every side
			return marsh(x, y);
		case 'V': // the waterfall sprite covers its patch; the river runs on under it
			return sample(art.water, x, y);
		case '&': // flames and the broken palisade stand on scorched earth, darkest in the middle
		case '/':
			return over(dirt(x, y), SOOT, 0.5 * Math.max(0, 1 - Math.hypot(lx - 15.5, ly - 15.5) / 22));
		default:
			return grass(x, y);
	}
}

/**
 * How lit a canopy is at each px, from -1 (the darkest gaps) to 1 (the brightest leaves), blurred
 * over `blur` px so an edge follows whole crowns rather than single needles. Periodic over a slot.
 */
function leafMap(picture: Picture, blur: number): Float32Array {
	const size = picture.width;
	let map = new Float32Array(size * size);
	for (let index = 0; index < map.length; index += 1) {
		map[index] =
			picture.data[index * 4]! + picture.data[index * 4 + 1]! + picture.data[index * 4 + 2]!;
	}
	// Two box blurs each way: close enough to a gaussian.
	for (let pass = 0; pass < 2 * Math.sign(blur); pass += 1) {
		for (const horizontal of [true, false]) {
			const next = new Float32Array(map.length);
			for (let y = 0; y < size; y += 1) {
				for (let x = 0; x < size; x += 1) {
					let sum = 0;
					for (let d = -blur; d <= blur; d += 1) {
						const sx = horizontal ? (x + d + size) % size : x;
						const sy = horizontal ? y : (y + d + size) % size;
						sum += map[sy * size + sx]!;
					}
					next[y * size + x] = sum / (2 * blur + 1);
				}
			}
			map = next;
		}
	}
	const sorted = [...map].sort((a, b) => a - b);
	const at = (share: number) => sorted[Math.floor(share * (sorted.length - 1))]!;
	const median = at(0.5);
	const spread = (at(0.9) - at(0.1)) / 2;
	return map.map((value) => Math.max(-1, Math.min(1, (value - median) / spread)));
}

/**
 * How each canopy's edge breaks up: how far past the crowns' outline its lit parts reach (and its
 * gaps stop short), in px, and over how many px its light is blurred first. Broadleaf edges follow
 * single leaves; pine edges follow whole trees, since single needles read as a torn edge.
 */
const LEAF_EDGES = new Map<
	Picture,
	{ reach: number; leaves: Float32Array; tips?: readonly [number, number, number] }
>([
	[art.forest, { reach: 4, leaves: leafMap(art.forest, 0) }],
	// Pine tips catch the light in a warmer green, which meets the grass instead of a blue wall.
	[art.pines, { reach: 10, leaves: leafMap(art.pines, 7), tips: [1.3, 1.12, 0.7] }]
]);

/**
 * A canopy pixel `inside` px within the crowns' outline. Near the outline, lit leaves reach a
 * few px further out than the dark gaps between them, so the edge breaks up along the leaves of
 * the art instead of a drawn line. Beyond it is nothing: the forest floor on the layer below shows.
 */
function canopyPixel(canopy: Picture, x: number, y: number, inside: number): Rgba {
	const edge = LEAF_EDGES.get(canopy)!;
	if (inside <= -edge.reach) return [0, 0, 0, 0];
	const size = canopy.width;
	const leaf = edge.leaves[(((y % size) + size) % size) * size + (((x % size) + size) % size)]!;
	const reach = inside + edge.reach * leaf;
	if (reach <= 0) return [0, 0, 0, 0];
	const [r, g, b] = sample(canopy, x, y);
	const shade = 0.8 + 0.2 * clamp01(inside / 6);
	const tip = edge.tips ? 1 - clamp01(inside / 12) : 0;
	const [tr, tg, tb] = edge.tips ?? [1, 1, 1];
	return [
		r * shade * (1 + (tr - 1) * tip),
		g * shade * (1 + (tg - 1) * tip),
		b * shade * (1 + (tb - 1) * tip),
		clamp01(reach / 1.2)
	];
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
 * `FLOOR_SHAPES` entry (`sides | corners << 4`); FLOOR_FULL is under a forest tile's own edge.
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

/** Seeds of a forest tile's own N, S, W and E edge profiles (see `edgeDistance`). */
const SEED_N = 0;
const SEED_S = 1;
const SEED_W = 2;
const SEED_E = 3;

/**
 * An open tile under the crowns of the forest on its `sides`: each side's crowns reach in as
 * far as the forest tile's facing edge says, and an inner corner between two forest sides
 * fills in round.
 */
function fringeInside(sides: number, x: number, y: number): number {
	const lx = x % TILE;
	const ly = y % TILE;
	const beyond = { n: -Infinity, e: -Infinity, s: -Infinity, w: -Infinity };
	if (sides & EDGE_N) beyond.n = crownExtent(SEED_S, x) - ly;
	if (sides & EDGE_S) beyond.s = crownExtent(SEED_N, x) - (TILE - 1 - ly);
	if (sides & EDGE_W) beyond.w = crownExtent(SEED_E, y) - lx;
	if (sides & EDGE_E) beyond.e = crownExtent(SEED_W, y) - (TILE - 1 - lx);
	let inside = Math.max(beyond.n, beyond.e, beyond.s, beyond.w);
	const R = 11;
	for (const [a, b] of [
		[beyond.n, beyond.w],
		[beyond.n, beyond.e],
		[beyond.s, beyond.w],
		[beyond.s, beyond.e]
	] as const) {
		const p = -a;
		const q = -b;
		if (p > 0 && q > 0 && p < R && q < R) inside = Math.max(inside, Math.hypot(R - p, R - q) - R);
	}
	return inside;
}

/**
 * An open tile touched only at its `corners` by forest: the crowns that hang past the forest's
 * corner, an ellipse joining the fringes of the two tiles beside it.
 */
function cornerInside(corners: number, x: number, y: number): number {
	const lx = x % TILE;
	const ly = y % TILE;
	const left = x - lx;
	const top = y - ly;
	let inside = -Infinity;
	const add = (dx: number, dy: number, across: number, down: number) => {
		if (across <= 0 || down <= 0) return;
		const m = Math.hypot(dx / across, dy / down);
		inside = Math.max(inside, (1 - m) * Math.min(across, down));
	};
	if (corners & CORNER_NE)
		add(TILE - 1 - lx, ly, crownExtent(SEED_W, top), crownExtent(SEED_S, left + TILE));
	if (corners & CORNER_NW) add(lx, ly, crownExtent(SEED_E, top), crownExtent(SEED_S, left));
	if (corners & CORNER_SE)
		add(
			TILE - 1 - lx,
			TILE - 1 - ly,
			crownExtent(SEED_W, top + TILE),
			crownExtent(SEED_N, left + TILE)
		);
	if (corners & CORNER_SW)
		add(lx, TILE - 1 - ly, crownExtent(SEED_E, top + TILE), crownExtent(SEED_N, left));
	return inside;
}

function paintAutotile(
	glyph: (typeof AUTOTILE_GLYPHS)[number],
	mask: number,
	x: number,
	y: number
): Rgba {
	switch (glyph) {
		case ',':
			return over(grass(x, y), dirt(x, y), coverage(mask, x, y, PATH_EDGE));
		case ':':
			return over(grass(x, y), sample(art.sand, x, y), coverage(mask, x, y, PATH_EDGE));
		case '_':
			return over(grass(x, y), sample(art.ledge, x, y), coverage(mask, x, y, PATH_EDGE));
		case '^': {
			// Only the mountain's edges: the rock itself is on the ground layer (`mountainRock`), so
			// this is grass where the rock fades out, and on an open south side the mountain foot,
			// a rock face standing on the grass, all over transparent rock.
			if (mask & EDGE_S) {
				const [r, g, b] = grass(x, y);
				return [r, g, b, 1 - coverage(mask, x, y, MOUNTAIN_EDGE)];
			}
			const rockCover = coverage(mask, x, y, MOUNTAIN_FOOT_EDGE);
			const foot = sample(art.mountainFoot, x, y % TILE);
			const footCover = foot[3] * coverage(mask | EDGE_N | EDGE_S, x, y, CLIFF_END);
			// Laid over rock, this gives foot over (rock fading to grass), as one layer.
			const alpha = 1 - rockCover * (1 - footCover);
			if (alpha <= 0) return [0, 0, 0, 0];
			const grassShare = (1 - rockCover) * (1 - footCover);
			const [gr, gg, gb] = grass(x, y);
			return [
				(foot[0] * footCover + gr * grassShare) / alpha,
				(foot[1] * footCover + gg * grassShare) / alpha,
				(foot[2] * footCover + gb * grassShare) / alpha,
				alpha
			];
		}
		case '~':
		case ';': {
			const water = glyph === '~' ? sample(art.water, x, y) : marsh(x, y);
			const bank = over(grass(x, y), BANK, coverage(mask, x, y, BANK_EDGE));
			return over(bank, water, coverage(mask, x, y, WATER_EDGE));
		}
		case 'T':
		case 'A':
		case '"': {
			// Canopy layer: the forest, pines or reeds alone, fading out over the grass ground tile.
			const canopy = { T: art.forest, A: art.pines, '"': art.reeds }[glyph];
			const [r, g, b] = sample(canopy, x, y);
			if (glyph === '"') return [r, g, b, coverage(mask, x, y, FOREST_EDGE)];
			return canopyPixel(canopy, x, y, edgeDistance(mask, x, y, CANOPY_EDGE));
		}
		case '#': {
			// Every cliff tile shows the rock face, ending where the band ends, so blocked ground
			// never draws as grass. A band more than one tile deep stands as tiers of face, one per
			// row, each shifted along the strip so its rocks do not line up with the tier below.
			const top = over(grass(x, y), CLIFF_TOP, 0.3 * coverage(mask, x, y, CLIFF_END));
			const ends = coverage(mask | EDGE_N | EDGE_S, x, y, CLIFF_END);
			const tier = Math.floor(y / TILE);
			return over(top, sample(art.cliffFace, x + tier * 101, y % TILE), ends);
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
		case 'O': // the well stands in the dirt of the village square
			return dirt(x, y);
		case 'P':
		case '%':
			return grass(x, y);
	}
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

const width = GRID_TILESET.columns * TILE;
const height = GRID_TILESET.rows * TILE;
const pixels = Buffer.alloc(width * height * 4);

function paintSlot(slot: number, paint: (x: number, y: number) => Rgba) {
	const left = (slot % GRID_TILESET.slotColumns) * PERIOD;
	const top = Math.floor(slot / GRID_TILESET.slotColumns) * PERIOD;
	for (let y = 0; y < PERIOD; y += 1) {
		for (let x = 0; x < PERIOD; x += 1) {
			const [r, g, b, a] = paint(x, y);
			const offset = ((top + y) * width + left + x) * 4;
			pixels[offset] = Math.round(r);
			pixels[offset + 1] = Math.round(g);
			pixels[offset + 2] = Math.round(b);
			pixels[offset + 3] = Math.round(a * 255);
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
for (const glyph of FRINGE_GLYPHS) {
	const canopy = glyph === 'T' ? art.forest : art.pines;
	for (let mask = 1; mask < 16; mask += 1) {
		paintSlot(fringeSlot(glyph, 'side', mask), (x, y) =>
			canopyPixel(canopy, x, y, fringeInside(mask, x, y))
		);
		paintSlot(fringeSlot(glyph, 'corner', mask), (x, y) =>
			canopyPixel(canopy, x, y, cornerInside(mask, x, y))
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

const out = join(process.cwd(), 'public', GRID_TILESET.path);
mkdirSync(dirname(out), { recursive: true });
await sharp(pixels, { raw: { width, height, channels: 4 } })
	.png({ compressionLevel: 9 })
	.toFile(out);
console.log(`wrote ${out} (${width}×${height})`);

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
