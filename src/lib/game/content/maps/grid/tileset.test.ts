import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { edgeMask } from './layers';
import { TERRAIN_LEGEND, type TerrainGlyph } from './legend';
import {
	AUTOTILE_GLYPHS,
	GRID_TILESET,
	SINGLE_TILE_GLYPHS,
	TILE_VARIANTS,
	WATER_FRAMES,
	cliffEnd,
	slotFor,
	tileIdFor,
	waterTileFrames
} from './tileset';

const legendGlyphs = Object.keys(TERRAIN_LEGEND) as TerrainGlyph[];

describe('grid tileset', () => {
	it('gives every legend glyph exactly one slot of the right kind', () => {
		const slotted = [...SINGLE_TILE_GLYPHS, ...AUTOTILE_GLYPHS];
		expect(new Set(slotted).size).toBe(slotted.length);
		expect([...slotted].sort()).toEqual([...legendGlyphs].sort());
		for (const glyph of AUTOTILE_GLYPHS) expect(TERRAIN_LEGEND[glyph].autotile, glyph).toBe(true);
		for (const glyph of SINGLE_TILE_GLYPHS)
			expect(TERRAIN_LEGEND[glyph].autotile, glyph).toBe(false);
		expect(SINGLE_TILE_GLYPHS.length).toBeLessThanOrEqual(GRID_TILESET.slotColumns);
	});

	it('keeps slots fixed: singles on row 0, one row per autotile with the mask as column', () => {
		expect(slotFor('.')).toBe(0);
		expect(slotFor(',', 0)).toBe(16);
		expect(slotFor(',', 15)).toBe(31);
		expect(slotFor('O', 5)).toBe(10 * GRID_TILESET.slotColumns + 5);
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

	it('ships a tileset image with the declared grid', () => {
		const bytes = readFileSync(resolve('public', `.${GRID_TILESET.path}`));
		expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
		expect(bytes.readUInt32BE(16)).toBe(GRID_TILESET.columns * GRID_TILESET.tileSize);
		expect(bytes.readUInt32BE(20)).toBe(GRID_TILESET.rows * GRID_TILESET.tileSize);
	});

	it('documents every legend glyph in CLAUDE.md', () => {
		const guide = readFileSync(resolve('CLAUDE.md'), 'utf8');
		const documented = [...guide.matchAll(/^\| `(.)` +\|/gm)].map((match) => match[1]);
		expect([...documented].sort()).toEqual([...legendGlyphs].sort());
	});
});
