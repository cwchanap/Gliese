import { describe, expect, it } from 'vitest';

import { overworld } from '$lib/game/content/maps/overworld/world';

import crownCuts from './canopy-crowns.generated.json';
import { buildGridTileLayers } from './layers';
import {
	CROWN_GLYPHS,
	CROWN_PIECE_CAPACITY,
	GRID_TILESET,
	TILE_VARIANTS,
	crownPieceTileId,
	slotFor,
	tileIdFor
} from './tileset';

const TILE_PX = 32 * 32;

interface Piece {
	readonly glyph: string;
	readonly crown: number;
	readonly dc: number;
	readonly dr: number;
	readonly area: number;
}

/** Every crown piece by its tile id, and by the texture tile it lies on (`glyph:col,row`). */
const pieceByTile = new Map<number, Piece>();
const piecesByVariant = new Map<string, Piece[]>();
for (const glyph of CROWN_GLYPHS) {
	for (const [crown, { home, pieces }] of crownCuts[glyph].entries()) {
		for (const [dc, dr, index, area] of pieces) {
			const piece = { glyph, crown, dc: dc!, dr: dr!, area: area! };
			pieceByTile.set(crownPieceTileId(index!), piece);
			const col = (home[0]! + dc! + TILE_VARIANTS) % TILE_VARIANTS;
			const row = (home[1]! + dr! + TILE_VARIANTS) % TILE_VARIANTS;
			const key = `${glyph}:${col},${row}`;
			piecesByVariant.set(key, [...(piecesByVariant.get(key) ?? []), piece]);
		}
	}
}

/** The crown pieces a canopy tile draws: the piece itself, or all of them for a plain canopy tile. */
function piecesOf(tile: number, col: number, row: number): readonly Piece[] {
	const piece = pieceByTile.get(tile);
	if (piece) return [piece];
	// Reeds draw on the canopy layers too, from their own autotile row.
	const slot =
		Math.floor(tile / GRID_TILESET.columns / TILE_VARIANTS) * GRID_TILESET.slotColumns +
		Math.floor((tile % GRID_TILESET.columns) / TILE_VARIANTS);
	if (
		Math.floor(slot / GRID_TILESET.slotColumns) ===
		Math.floor(slotFor('"') / GRID_TILESET.slotColumns)
	)
		return [];
	const glyph = CROWN_GLYPHS.find((candidate) => tile === tileIdFor(candidate, 15, col, row));
	if (!glyph)
		throw new Error(`canopy tile ${tile} at ${col},${row} is neither a crown nor a canopy`);
	return piecesByVariant.get(`${glyph}:${col % TILE_VARIANTS},${row % TILE_VARIANTS}`)!;
}

/** How many canopy px each tile draws, from the crown pieces on it. */
function coverage(terrain: readonly string[]): number[][] {
	const { canopy } = buildGridTileLayers(terrain);
	return terrain.map((line, row) =>
		[...line].map((_, col) =>
			canopy.reduce((sum, layer) => {
				const tile = layer[row]![col]!;
				if (tile < 0) return sum;
				return sum + piecesOf(tile, col, row).reduce((px, piece) => px + piece.area, 0);
			}, 0)
		)
	);
}

describe('canopy crowns', () => {
	it('cuts every crown into pieces on the 3×3 tiles around its home, each in the crown row', () => {
		const indices = CROWN_GLYPHS.flatMap((glyph) =>
			crownCuts[glyph].flatMap(({ home, pieces }) => {
				expect(home.every((value) => value >= 0 && value < TILE_VARIANTS)).toBe(true);
				return pieces.map(([dc, dr, index, area]) => {
					expect(Math.abs(dc!)).toBeLessThanOrEqual(1);
					expect(Math.abs(dr!)).toBeLessThanOrEqual(1);
					expect(area).toBeGreaterThan(0);
					return index!;
				});
			})
		);
		expect(new Set(indices).size).toBe(indices.length);
		expect(Math.max(...indices)).toBeLessThan(CROWN_PIECE_CAPACITY);
	});

	it('covers each texture tile exactly once with its crowns, so a whole forest has no holes', () => {
		for (const glyph of CROWN_GLYPHS) {
			const own = new Array(TILE_VARIANTS * TILE_VARIANTS).fill(0);
			for (const { home, pieces } of crownCuts[glyph]) {
				for (const [dc, dr, , area] of pieces) {
					const col = (home[0]! + dc! + TILE_VARIANTS) % TILE_VARIANTS;
					const row = (home[1]! + dr! + TILE_VARIANTS) % TILE_VARIANTS;
					own[row * TILE_VARIANTS + col] += area!;
				}
			}
			// The pieces overlap only along the 1px rim that lets two standing crowns meet.
			for (const px of own) {
				expect(px).toBeGreaterThanOrEqual(TILE_PX);
				expect(px).toBeLessThan(TILE_PX * 1.6);
			}
		}
	});

	it('draws a solid forest as the plain canopy, one tile deep', () => {
		const { canopy } = buildGridTileLayers(['TTTTT', 'TTTTT', 'TTTTT', 'TTTTT', 'TTTTT']);
		expect(canopy).toHaveLength(1);
		expect(canopy[0]![2]![2]).toBe(tileIdFor('T', 15, 2, 2));
	});

	it('lets a tree line hang over the ground beside it and leave gaps in its own edge', () => {
		const terrain = [...Array(4).fill('A'.repeat(16)), ...Array(4).fill('.'.repeat(16))];
		const px = coverage(terrain).map((line) => line.reduce((sum, value) => sum + value, 0));
		expect(px[2]).toBeGreaterThanOrEqual(16 * TILE_PX);
		expect(px[3]).toBeLessThan(16 * TILE_PX);
		expect(px[4]).toBeGreaterThan(0);
		// A crown reaches one tile from its home at most.
		expect(px[5]).toBe(0);
	});

	it('keeps crowns off a cliff below the forest, but for a few px of overhang', () => {
		const px = coverage(['TTTTTTTT', 'TTTTTTTT', '########', '........']);
		for (const value of px[2]!) expect(value).toBeLessThan(TILE_PX / 4);
	});

	it('never draws part of a crown on the overworld: each one stands whole or stays out', () => {
		const { canopy } = buildGridTileLayers(overworld.grid.terrain);
		const drawn = new Map<string, number>();
		for (const layer of canopy) {
			for (const [row, line] of layer.entries()) {
				for (const [col, tile] of line.entries()) {
					if (tile < 0) continue;
					for (const piece of piecesOf(tile, col, row)) {
						const key = `${piece.glyph}:${piece.crown}@${col - piece.dc},${row - piece.dr}`;
						drawn.set(key, (drawn.get(key) ?? 0) + 1);
					}
				}
			}
		}
		const { width, height } = overworld;
		const partial = [...drawn].filter(([key, count]) => {
			const [, glyph, crown, homeCol, homeRow] = key.match(/^(.):(\d+)@(-?\d+),(-?\d+)$/)!;
			const onMap = crownCuts[glyph as 'T' | 'A'][Number(crown)]!.pieces.filter(([dc, dr]) => {
				const col = Number(homeCol) + dc!;
				const row = Number(homeRow) + dr!;
				return col >= 0 && row >= 0 && col < width && row < height;
			}).length;
			return count !== onMap;
		});
		expect(drawn.size).toBeGreaterThan(1000);
		expect(partial).toEqual([]);
	});
});
