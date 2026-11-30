import type { MapGridBuilding } from '$lib/game/content/maps/types';
import { FIRE_LOOP, WATERFALL_LOOP, type AnimationLoop } from '$lib/game/core/field-animation';

import { GRID_BUILDING_TYPES, type GridBuildingArt, type GridBuildingType } from './buildings';
import { GRID_TILE_SIZE } from './compile';
import { loneTreeTiles } from './layers';

/**
 * Sprites drawn over a text-grid map: buildings, and props that stand taller than
 * their tile (trees, rocks, the palisade). Each one stands on the bottom edge of its
 * footprint. The part above the footprint's top edge draws over actors, so Grik
 * walks behind roofs and treetops; the rest draws under them.
 *
 * The art lives in `art/overworld/objects/<frame>.png` at the size drawn here, and
 * `bun run map:tileset` packs it into one sheet (`GRID_OBJECT_SHEET`).
 */

/** Art frames `<base>-<from>` to `<base>-<count - 1>`, all at one size. */
const series = (base: string, count: number, size: readonly [number, number], from = 0) =>
	Object.fromEntries(
		Array.from({ length: count - from }, (_, index) => [`${base}-${from + index}`, size])
	);

/** Width and height in px of each piece of object art. */
export const GRID_OBJECT_SIZES: Readonly<Record<string, readonly [number, number]>> = {
	shrine: [251, 241],
	lodge: [394, 262],
	'herb-hut': [215, 210],
	'grik-home': [251, 215],
	forge: [251, 242],
	'hut-a': [215, 237],
	'hut-b': [215, 220],
	'hut-c': [215, 203],
	'small-hut-a': [115, 146],
	'small-hut-b': [115, 121],
	watchtower: [96, 210],
	'sacred-tree': [170, 166],
	'tree-broad': [78, 79],
	'tree-pine': [57, 80],
	'tree-twisted': [74, 80],
	bush: [50, 41],
	boulder: [38, 29],
	rocks: [38, 28],
	totem: [46, 74],
	'drying-rack': [48, 37],
	well: [78, 83],
	'fire-pit': [50, 36],
	garden: [132, 105],
	'dead-tree-a': [89, 104],
	'dead-tree-b': [72, 104],
	'dead-tree-c': [83, 96],
	'dead-tree-d': [63, 84],
	// The falls' first frame is `waterfall`, the rest `waterfall-1` to `waterfall-3`.
	waterfall: [144, 132],
	...series('waterfall', 4, [144, 132], 1),
	'cave-mouth': [192, 130],
	'cave-mouth-open': [192, 130],
	gate: [104, 124],
	'gate-side': [72, 132],
	...series('fire-tall', 4, [44, 55]),
	...series('fire-low', 4, [44, 47]),
	'smoke-a': [108, 216],
	'smoke-b': [118, 224],
	'hut-burning': [215, 236],
	...series('palisade', 14, [32, 66]),
	...series('palisade-broken', 14, [32, 78]),
	...series('palisade-side', 14, [32, 66]),
	...series('palisade-broken-side', 14, [32, 78]),
	// Field markers (`content/maps/markers.ts`), packed on the same sheet.
	cache: [28, 24],
	offering: [30, 26],
	...series('glint', 4, [24, 24])
};

interface TileProp {
	readonly frames: readonly string[];
	readonly drop: number;
	readonly jitter?: number;
	/** Each frame above is the base of a loop of art `<frame>-0` to `<frame>-<frames - 1>`. */
	readonly loop?: AnimationLoop;
}

/**
 * Props drawn on every tile of a glyph: art variants (picked by map position), drop in px,
 * and how far in px each one may shift off the tile centre, so a patch is not a grid.
 */
const TILE_PROPS: Readonly<Record<string, TileProp>> = {
	Y: {
		frames: ['tree-broad', 'tree-broad', 'tree-pine', 'tree-pine', 'tree-twisted', 'bush'],
		drop: 4
	},
	R: { frames: ['boulder', 'rocks'], drop: 0 },
	I: { frames: ['totem'], drop: 2 },
	X: { frames: ['drying-rack'], drop: 2 },
	'*': { frames: ['fire-pit'], drop: 6 },
	D: { frames: ['dead-tree-a', 'dead-tree-b', 'dead-tree-c', 'dead-tree-d'], drop: 4 },
	'&': {
		frames: ['fire-tall', 'fire-tall', 'fire-low', 'fire-low'],
		drop: 4,
		jitter: 5,
		loop: FIRE_LOOP
	}
};

/** The tree a forest or pine tile draws as when its patch is too small for canopy art. */
const LONE_TREE_PROPS: Readonly<Record<string, TileProp>> = {
	T: { frames: ['tree-broad', 'tree-broad', 'tree-twisted'], drop: 4 },
	A: { frames: ['tree-pine'], drop: 4 }
};

/**
 * Walls cut from a seamless strip, one slice per tile (`slices` per repeat): the palisade, and
 * the palisade the raid broke through. A wall running north to south draws the side view of the
 * strip (`<frame>-side-<slice>`), whose slices run on down a column.
 */
const STRIPS: Readonly<Record<string, { frame: string; slices: number; drop: number }>> = {
	P: { frame: 'palisade', slices: 14, drop: 4 },
	'/': { frame: 'palisade-broken', slices: 14, drop: 0 }
};

/** The glyphs a wall runs on into: either palisade, and the sealed gate set in it. */
const WALL_GLYPHS = 'P/!';

/**
 * True for a wall tile in a north-south run: wall above or below it and none to its west or
 * east. Corners and east-west runs draw the front of the strip.
 */
function runsNorthSouth(terrain: readonly string[], col: number, row: number): boolean {
	const wall = (c: number, r: number) => WALL_GLYPHS.includes(terrain[r]?.[c] ?? '.');
	return (wall(col, row - 1) || wall(col, row + 1)) && !wall(col - 1, row) && !wall(col + 1, row);
}

/** A prop that loops through its art (see `core/field-animation.ts`). */
export interface GridObjectAnimation {
	readonly frames: readonly string[];
	readonly loop: AnimationLoop;
	/** How many frames ahead of the clock it runs, so neighbours do not move in step. */
	readonly offset: number;
}

export interface GridObject {
	/** The art drawn first; an animated object then follows `animation`. */
	readonly frame: string;
	/** Centre of the sprite's bottom edge, in map px. */
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly height: number;
	/** Map y in px: the part of the sprite above it draws over actors, the rest under them. */
	readonly overheadY: number;
	readonly animation?: GridObjectAnimation;
}

interface Box {
	readonly col: number;
	readonly row: number;
	readonly width: number;
	readonly height: number;
}

/** Every object on the map, sorted from north to south so later ones draw in front. */
export function buildGridObjects(
	terrain: readonly string[],
	buildings: readonly MapGridBuilding[]
): GridObject[] {
	const objects: GridObject[] = [];
	const variants = new Map<GridBuildingType, number>();
	// Tiles under a burning building: its own art shows the flames.
	const burnt = new Set<string>();
	for (const building of buildings) {
		const art: GridBuildingArt = GRID_BUILDING_TYPES[building.type];
		const index = variants.get(building.type) ?? 0;
		variants.set(building.type, index + 1);
		const burning = art.burning !== undefined && covers(terrain, building, '&');
		const opened = art.opened !== undefined && covers(terrain, building, ',');
		const sprite = standing(
			burning ? art.burning! : opened ? art.opened! : art.frames[index % art.frames.length]!,
			building,
			art.drop,
			{ width: building.width * GRID_TILE_SIZE * art.scale }
		);
		objects.push(sprite);
		if (!burning) continue;
		objects.push(smokeRising(sprite, index));
		for (let row = building.row; row < building.row + building.height; row += 1) {
			for (let col = building.col; col < building.col + building.width; col += 1) {
				burnt.add(`${col},${row}`);
			}
		}
	}

	for (const box of components(terrain, 'O')) {
		objects.push(standing('well', box, 6, { width: box.width * GRID_TILE_SIZE + 14 }));
	}
	for (const box of components(terrain, 'V')) {
		// The falls pour over the cliff band and splash into the river below it.
		const frames = ['waterfall', 'waterfall-1', 'waterfall-2', 'waterfall-3'];
		objects.push({
			...standing(frames[0]!, box, 12, { width: box.width * GRID_TILE_SIZE * 1.5 }),
			animation: {
				frames,
				loop: WATERFALL_LOOP,
				offset: variantIndex(box.col, box.row, frames.length)
			}
		});
	}
	for (const box of components(terrain, '!')) {
		// A sealed gate is one piece across its patch, a little wider than the tiles it shuts. A
		// patch taller than it is wide is set in a north-south wall, so it shows the gate's side.
		const frame = box.height > box.width ? 'gate-side' : 'gate';
		objects.push(standing(frame, box, 6, { width: box.width * GRID_TILE_SIZE + 8 }));
	}
	for (const box of components(terrain, '%')) {
		objects.push(
			standing('garden', box, 4, {
				width: box.width * GRID_TILE_SIZE + 4,
				height: box.height * GRID_TILE_SIZE + 10
			})
		);
	}

	const loneTrees = loneTreeTiles(terrain);
	for (const [row, line] of terrain.entries()) {
		for (let col = 0; col < line.length; col += 1) {
			const glyph = line[col]!;
			const tile = { col, row, width: 1, height: 1 };
			const strip = STRIPS[glyph];
			if (strip) {
				// Consecutive slices along a row (or down a column for the side view), so a wall reads
				// as one strip.
				const frame = runsNorthSouth(terrain, col, row)
					? `${strip.frame}-side-${(row + 3 * col) % strip.slices}`
					: `${strip.frame}-${(col + 3 * row) % strip.slices}`;
				objects.push(standing(frame, tile, strip.drop));
				continue;
			}
			const prop = loneTrees.has(`${col},${row}`) ? LONE_TREE_PROPS[glyph] : TILE_PROPS[glyph];
			if (!prop || burnt.has(`${col},${row}`)) continue;
			const variant = prop.frames[variantIndex(col, row, prop.frames.length)]!;
			const frames = prop.loop
				? Array.from({ length: prop.loop.frames }, (_, index) => `${variant}-${index}`)
				: [variant];
			const object = standing(frames[0]!, tile, prop.drop);
			const jitter = prop.jitter ?? 0;
			objects.push({
				...object,
				x: object.x + (variantIndex(row, col, 2 * jitter + 1) - jitter),
				y: object.y + (variantIndex(col + 7, row, jitter + 1) - jitter),
				...(prop.loop
					? { animation: { frames, loop: prop.loop, offset: loopOffset(col, row, frames.length) } }
					: {})
			});
		}
	}

	return objects.sort((a, b) => a.y - b.y || a.x - b.x);
}

/**
 * A sprite centred on a footprint and standing `drop` px below its bottom edge.
 * Without a size it is drawn at the art's own size; with only a width, its height
 * follows the art's aspect.
 */
function standing(
	frame: string,
	footprint: {
		readonly col: number;
		readonly row: number;
		readonly width: number;
		readonly height: number;
	},
	drop: number,
	size: { readonly width?: number; readonly height?: number } = {}
): GridObject {
	const art = GRID_OBJECT_SIZES[frame];
	if (!art) throw new Error(`no object art "${frame}"`);
	const width = Math.round(size.width ?? art[0]);
	return {
		frame,
		x: (footprint.col + footprint.width / 2) * GRID_TILE_SIZE,
		y: (footprint.row + footprint.height) * GRID_TILE_SIZE + drop,
		width,
		height: Math.round(size.height ?? (width * art[1]) / art[0]),
		overheadY: footprint.row * GRID_TILE_SIZE
	};
}

/** True when every tile of a footprint is `glyph` (a story overlay painted over it). */
function covers(terrain: readonly string[], box: Box, glyph: string): boolean {
	for (let row = box.row; row < box.row + box.height; row += 1) {
		for (let col = box.col; col < box.col + box.width; col += 1) {
			if (terrain[row]?.[col] !== glyph) return false;
		}
	}
	return true;
}

/**
 * A smoke plume rising from behind a burning roof. It stands well above the roof's
 * base, so the roof draws in front of its foot. All of it draws under actors, so it
 * never hides Grik or the soldiers in the street north of the hut.
 */
function smokeRising(roof: GridObject, variant: number): GridObject {
	const frame = variant % 2 === 0 ? 'smoke-a' : 'smoke-b';
	const [width, height] = GRID_OBJECT_SIZES[frame]!;
	const y = Math.round(roof.y - roof.height * 0.7);
	const x = roof.x + Math.round(roof.width * 0.1);
	return { frame, x, y, width, height, overheadY: y - height };
}

/** A stable pseudo-random variant for a tile, so neighbouring props differ. */
function variantIndex(col: number, row: number, count: number): number {
	return (((col * 73_856_093) ^ (row * 19_349_663)) >>> 0) % count;
}

/** Where in its loop an animated tile prop starts, picked from its position. */
export function loopOffset(col: number, row: number, frames: number): number {
	let hash = Math.imul(col, 0x27d4eb2d) ^ Math.imul(row, 0x165667b1);
	hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
	return ((hash ^ (hash >>> 12)) >>> 0) % frames;
}

/** The 4-connected groups of a glyph, with their bounding boxes. */
function components(terrain: readonly string[], glyph: string): Box[] {
	const seen = new Set<string>();
	const boxes: Box[] = [];
	for (const [row, line] of terrain.entries()) {
		for (let col = 0; col < line.length; col += 1) {
			if (line[col] !== glyph || seen.has(`${col},${row}`)) continue;
			const cells: [number, number][] = [];
			const queue: [number, number][] = [[col, row]];
			seen.add(`${col},${row}`);
			while (queue.length > 0) {
				const [c, r] = queue.pop()!;
				cells.push([c, r]);
				for (const [nc, nr] of [
					[c + 1, r],
					[c - 1, r],
					[c, r + 1],
					[c, r - 1]
				] as const) {
					if (terrain[nr]?.[nc] !== glyph || seen.has(`${nc},${nr}`)) continue;
					seen.add(`${nc},${nr}`);
					queue.push([nc, nr]);
				}
			}
			const cols = cells.map(([c]) => c);
			const rows = cells.map(([, r]) => r);
			const left = Math.min(...cols);
			const top = Math.min(...rows);
			boxes.push({
				col: left,
				row: top,
				width: Math.max(...cols) - left + 1,
				height: Math.max(...rows) - top + 1
			});
		}
	}
	return boxes;
}

/** Width of the packed object sheet; rows of art fill it left to right, tallest first. */
const SHEET_WIDTH = 1024;

/** Where each piece of art sits on the packed sheet. */
function packSheet(sizes: Readonly<Record<string, readonly [number, number]>>) {
	const frames: Record<string, { x: number; y: number; w: number; h: number }> = {};
	const order = Object.entries(sizes).sort(
		([a, [, ah]], [b, [, bh]]) => bh - ah || a.localeCompare(b)
	);
	let x = 0;
	let y = 0;
	let rowHeight = 0;
	for (const [frame, [w, h]] of order) {
		if (x + w > SHEET_WIDTH) {
			x = 0;
			y += rowHeight;
			rowHeight = 0;
		}
		frames[frame] = { x, y, w, h };
		x += w;
		rowHeight = Math.max(rowHeight, h);
	}
	return { frames, width: SHEET_WIDTH, height: y + rowHeight };
}

const sheet = packSheet(GRID_OBJECT_SIZES);

export const GRID_OBJECT_SHEET = {
	key: 'grid-objects',
	path: '/game/assets/overworld/objects.png',
	width: sheet.width,
	height: sheet.height,
	frames: sheet.frames
} as const;
