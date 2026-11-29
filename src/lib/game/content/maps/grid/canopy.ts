import crownCuts from './canopy-crowns.generated.json';
import { CROWN_GLYPHS, TILE_VARIANTS, crownPieceTileId, tileIdFor } from './tileset';

/**
 * The forest and pine canopies, drawn as whole crowns so a tree line never shows part of a tree.
 *
 * `bun run map:tileset` cuts each canopy texture into crowns (`cutCrowns` in
 * `tools/generate-grid-tileset.ts`). Every crown has a home tile, the texture tile holding its
 * middle, and lies within the 3×3 tiles around it; the part on each of those tiles is one
 * piece in the tileset's crown row (`crownPieceTileId`). On the map, a crown stands when its
 * home tile is forest (or pines) and stays out otherwise, whole either way: a tree line follows
 * the outlines of the trees, which hang over the open ground beside it or leave gaps.
 */

type CrownGlyph = (typeof CROWN_GLYPHS)[number];

/** One crown: its home tile in the texture, and its pieces as `[dc, dr, piece index, px]`. */
interface CrownCut {
	readonly home: readonly number[];
	readonly pieces: readonly (readonly number[])[];
}

const CROWNS: Readonly<Record<CrownGlyph, readonly CrownCut[]>> = crownCuts;

/** Terrain a crown does not hang over: cliff faces, the stairs in them, and the falls. */
const NO_OVERHANG_GLYPHS = '#HV';
/** A crown with more than this share of its px over such terrain stays out, so the edge reads. */
const MAX_OVERHANG_SHARE = 0.12;

const FULL_MASK = 15;
const NO_TILES: readonly number[] = [];

interface PlacedPiece {
	readonly crown: number;
	/** Offset of the piece's tile from its crown's home tile. */
	readonly dc: number;
	readonly dr: number;
	readonly tile: number;
}

/** For each tile variant (`row % 8 * 8 + col % 8`), the pieces of `glyph`'s crowns on it. */
function piecesByVariant(glyph: CrownGlyph): readonly (readonly PlacedPiece[])[] {
	const byVariant = Array.from({ length: TILE_VARIANTS * TILE_VARIANTS }, (): PlacedPiece[] => []);
	for (const [crown, { home, pieces }] of CROWNS[glyph].entries()) {
		for (const [dc, dr, index] of pieces) {
			const col = (home[0]! + dc! + TILE_VARIANTS) % TILE_VARIANTS;
			const row = (home[1]! + dr! + TILE_VARIANTS) % TILE_VARIANTS;
			byVariant[row * TILE_VARIANTS + col]!.push({
				crown,
				dc: dc!,
				dr: dr!,
				tile: crownPieceTileId(index!)
			});
		}
	}
	return byVariant;
}

const PIECES_BY_VARIANT: Readonly<Record<CrownGlyph, readonly (readonly PlacedPiece[])[]>> = {
	T: piecesByVariant('T'),
	A: piecesByVariant('A')
};

/**
 * The canopy tiles each map tile draws, bottom to top: the plain texture (`T` or `A` centre
 * slot) where every crown on the tile stands, otherwise the pieces of the crowns that do.
 * `loneTrees` (see `loneTreeTiles`) draw as sprites, so no crown has its home there.
 */
export function crownTiles(
	terrain: readonly string[],
	loneTrees: ReadonlySet<string>
): (readonly number[])[][] {
	const height = terrain.length;
	const width = terrain[0]?.length ?? 0;
	// Off the map, the terrain runs on as it is at the edge.
	const at = (col: number, row: number) =>
		Math.min(height - 1, Math.max(0, row)) * width + Math.min(width - 1, Math.max(0, col));
	const overhangBlocked = new Uint8Array(width * height);
	const forest: Record<CrownGlyph, Uint8Array> = {
		T: new Uint8Array(width * height),
		A: new Uint8Array(width * height)
	};
	for (const [row, line] of terrain.entries()) {
		for (let col = 0; col < width; col += 1) {
			const glyph = line[col]!;
			if (NO_OVERHANG_GLYPHS.includes(glyph)) overhangBlocked[row * width + col] = 1;
			if (glyph === 'T' || glyph === 'A') {
				if (!loneTrees.has(`${col},${row}`)) forest[glyph][row * width + col] = 1;
			}
		}
	}
	const stands = (glyph: CrownGlyph, crown: number, homeCol: number, homeRow: number) => {
		if (!forest[glyph][at(homeCol, homeRow)]) return false;
		let over = 0;
		let total = 0;
		for (const [dc, dr, , area] of CROWNS[glyph][crown]!.pieces) {
			total += area!;
			if (overhangBlocked[at(homeCol + dc!, homeRow + dr!)]) over += area!;
		}
		return over <= total * MAX_OVERHANG_SHARE;
	};
	// Crowns only reach the tiles next to their home, so a tile with no forest around draws none.
	const near = new Uint8Array(width * height);
	for (let row = 0; row < height; row += 1) {
		for (let col = 0; col < width; col += 1) {
			if (!forest.T[row * width + col] && !forest.A[row * width + col]) continue;
			for (let r = Math.max(0, row - 1); r <= Math.min(height - 1, row + 1); r += 1) {
				for (let c = Math.max(0, col - 1); c <= Math.min(width - 1, col + 1); c += 1) {
					near[r * width + c] = 1;
				}
			}
		}
	}
	return terrain.map((line, row) =>
		Array.from({ length: line.length }, (_, col) => {
			if (!near[row * width + col]) return NO_TILES;
			const tiles: number[] = [];
			const variant = (row % TILE_VARIANTS) * TILE_VARIANTS + (col % TILE_VARIANTS);
			for (const glyph of CROWN_GLYPHS) {
				const pieces = PIECES_BY_VARIANT[glyph][variant]!;
				const standing = pieces.filter(({ crown, dc, dr }) =>
					stands(glyph, crown, col - dc, row - dr)
				);
				if (standing.length === 0) continue;
				if (standing.length === pieces.length) tiles.push(tileIdFor(glyph, FULL_MASK, col, row));
				else tiles.push(...standing.map(({ tile }) => tile));
			}
			return tiles;
		})
	);
}
