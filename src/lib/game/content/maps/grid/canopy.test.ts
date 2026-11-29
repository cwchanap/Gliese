import { join } from 'node:path';

import sharp from 'sharp';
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

const TILE = GRID_TILESET.tileSize;
const TILE_PX = TILE * TILE;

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

	it('cuts the baked canopy into crowns with no holes, each piece a copy of the plain canopy', async () => {
		const { data, info } = await sharp(join(process.cwd(), 'public', GRID_TILESET.path))
			.ensureAlpha()
			.raw()
			.toBuffer({ resolveWithObject: true });
		expect([info.width, info.height]).toEqual([
			GRID_TILESET.columns * TILE,
			GRID_TILESET.rows * TILE
		]);
		const pixel = (tile: number, x: number, y: number) => {
			const left = (tile % GRID_TILESET.columns) * TILE;
			const top = Math.floor(tile / GRID_TILESET.columns) * TILE;
			const offset = ((top + y) * info.width + left + x) * 4;
			return data.subarray(offset, offset + 4);
		};
		const textureSize = TILE_VARIANTS * TILE;
		const wrong: string[] = [];
		for (const glyph of CROWN_GLYPHS) {
			const covered = new Uint8Array(textureSize * textureSize);
			for (const { home, pieces } of crownCuts[glyph]) {
				for (const [dc, dr, index, area] of pieces) {
					const col = (home[0]! + dc! + TILE_VARIANTS) % TILE_VARIANTS;
					const row = (home[1]! + dr! + TILE_VARIANTS) % TILE_VARIANTS;
					const plain = tileIdFor(glyph, 15, col, row);
					let opaque = 0;
					for (let y = 0; y < TILE; y += 1) {
						for (let x = 0; x < TILE; x += 1) {
							const piece = pixel(crownPieceTileId(index!), x, y);
							if (piece[3] === 0) continue;
							opaque += 1;
							if (!piece.equals(pixel(plain, x, y)))
								wrong.push(`${glyph} piece ${index} at ${x},${y}`);
							covered[(row * TILE + y) * textureSize + col * TILE + x] = 1;
						}
					}
					if (opaque !== area) wrong.push(`${glyph} piece ${index} has ${opaque}px, not ${area}`);
				}
			}
			// Pieces of neighbouring crowns overlap along a 1px rim, but no px is left out.
			expect(covered.every((value) => value === 1)).toBe(true);
		}
		expect(wrong.slice(0, 5)).toEqual([]);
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
