import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { edgeMask } from './layers';
import { TERRAIN_LEGEND, type TerrainGlyph } from './legend';
import {
	AUTOTILE_GLYPHS,
	CORNER_FILL_GLYPHS,
	CORNER_FILL_ROW,
	CORNER_NE,
	CORNER_NW,
	EDGE_N,
	GRASS_PROP_GLYPHS,
	GRID_SEA_TILESET,
	GRID_TILESET,
	MOUNTAIN_GLYPH,
	SINGLE_TILE_GLYPHS,
	TILE_VARIANTS,
	WATER_FRAMES,
	cliffEnd,
	cornerFillSlot,
	overGrass,
	slotFor,
	slotTileId,
	tileIdFor,
	waterTileFrames
} from './tileset';

const legendGlyphs = Object.keys(TERRAIN_LEGEND) as TerrainGlyph[];

describe('grid tileset', () => {
	it('draws every legend glyph from exactly one place in the tileset', () => {
		const placed = [
			...SINGLE_TILE_GLYPHS,
			...AUTOTILE_GLYPHS,
			...GRASS_PROP_GLYPHS,
			MOUNTAIN_GLYPH
		];
		expect(new Set(placed).size).toBe(placed.length);
		expect([...placed].sort()).toEqual([...legendGlyphs].sort());
		for (const glyph of AUTOTILE_GLYPHS) expect(TERRAIN_LEGEND[glyph].autotile, glyph).toBe(true);
		expect(SINGLE_TILE_GLYPHS.length).toBeLessThanOrEqual(GRID_TILESET.slotColumns);
	});

	it('puts singles on row 0 and one row per autotile with the mask as column', () => {
		expect(slotFor('.')).toBe(0);
		expect(slotFor(',', 0)).toBe(16);
		expect(slotFor(',', 15)).toBe(31);
		// A single looks the same whatever its neighbours; a prop on the grass has no slot.
		expect(slotFor('O', 5)).toBe(slotFor('O'));
		expect(() => slotFor('R')).toThrow();
	});

	it('bakes see-through only the slots that fade out into the grass beneath', () => {
		expect(overGrass(',', 15)).toBe(false);
		expect(overGrass(',', EDGE_N)).toBe(true);
		expect(overGrass('#', 15)).toBe(true);
		expect(overGrass('=', EDGE_N)).toBe(false);
		expect(overGrass('.', 0)).toBe(false);
	});

	it('picks the variant inside a slot from the map position', () => {
		const { columns } = GRID_TILESET;
		expect(tileIdFor('.', 0, 0, 0)).toBe(0);
		expect(tileIdFor('.', 0, 3, 2)).toBe(2 * columns + 3);
		expect(tileIdFor('.', 0, TILE_VARIANTS + 3, TILE_VARIANTS * 5 + 2)).toBe(2 * columns + 3);
		// The dirt slot with mask 15 is slot row 1, slot column 15.
		expect(tileIdFor(',', 15, 1, 1)).toBe((TILE_VARIANTS + 1) * columns + 15 * TILE_VARIANTS + 1);
	});

	it('curls a cliff band down at the ends it stops at, but runs on into stairs', () => {
		const ends = (line: string) =>
			[...line].flatMap((glyph, col) =>
				glyph === '#' ? [cliffEnd(edgeMask([line], col, 0, '#'))] : []
			);
		expect(ends('.###.')).toEqual(['west', null, 'east']);
		expect(ends('.#.')).toEqual(['both']);
		expect(ends('.##H##.')).toEqual(['west', null, null, 'east']);
	});

	it('gives every river tile four frames, the first being the tile itself', () => {
		const frames = waterTileFrames();
		const tile = tileIdFor('~', 6, 3, 5);
		expect(frames.get(tile)).toHaveLength(WATER_FRAMES);
		expect(frames.get(tile)![0]).toBe(tile);
		expect(new Set(frames.get(tile)).size).toBe(WATER_FRAMES);
		// Marsh water and the deep sea do not cycle.
		expect(frames.has(tileIdFor(';', 6, 3, 5))).toBe(false);
		const ids = [...frames.values()].flat();
		expect(Math.max(...ids)).toBeLessThan(GRID_TILESET.columns * GRID_TILESET.rows);
	});

	it('packs the corner fills four to a terrain, with the river frames on the row after', () => {
		const { slotColumns } = GRID_TILESET;
		expect(cornerFillSlot(',', CORNER_NE)).toBe(CORNER_FILL_ROW * slotColumns);
		expect(cornerFillSlot(';', CORNER_NW)).toBe(CORNER_FILL_ROW * slotColumns + 15);
		expect(cornerFillSlot('~', CORNER_NE, WATER_FRAMES - 1)).toBe(
			(CORNER_FILL_ROW + 1) * slotColumns + (WATER_FRAMES - 2) * 4
		);
		expect(() => cornerFillSlot(',', CORNER_NE, 1)).toThrow();
		const slots = CORNER_FILL_GLYPHS.flatMap((glyph) =>
			[1, 2, 4, 8].flatMap((open) =>
				Array.from({ length: glyph === '~' ? WATER_FRAMES : 1 }, (_, frame) =>
					cornerFillSlot(glyph, open, frame)
				)
			)
		);
		expect(new Set(slots).size).toBe(slots.length);
		expect(Math.max(...slots)).toBeLessThan(GRID_TILESET.slotColumns * GRID_TILESET.slotRows);
		// The river's corner fills cycle with its other tiles.
		const fill = slotTileId(cornerFillSlot('~', CORNER_NE), 2, 3);
		expect(waterTileFrames().get(fill)).toEqual(
			Array.from({ length: WATER_FRAMES }, (_, frame) =>
				slotTileId(cornerFillSlot('~', CORNER_NE, frame), 2, 3)
			)
		);
	});

	it('ships a tileset image with the declared grid', () => {
		const bytes = readFileSync(resolve('public', `.${GRID_TILESET.path}`));
		expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
		expect(bytes.readUInt32BE(16)).toBe(GRID_TILESET.columns * GRID_TILESET.tileSize);
		expect(bytes.readUInt32BE(20)).toBe(GRID_TILESET.rows * GRID_TILESET.tileSize);
	});

	it('ships the deep sea sheet as a JPEG of the declared grid', async () => {
		const { format, width, height } = await sharp(
			resolve('public', `.${GRID_SEA_TILESET.path}`)
		).metadata();
		expect(format).toBe('jpeg');
		expect(width).toBe(GRID_SEA_TILESET.columns * GRID_TILESET.tileSize);
		expect(height).toBe(GRID_SEA_TILESET.rows * GRID_TILESET.tileSize);
	});

	it('documents every legend glyph in CLAUDE.md', () => {
		const guide = readFileSync(resolve('CLAUDE.md'), 'utf8');
		const documented = [...guide.matchAll(/^\| `(.)` +\|/gm)].map((match) => match[1]);
		expect([...documented].sort()).toEqual([...legendGlyphs].sort());
	});
});
