/** A rectangle of one glyph, in the chunk's own tiles. */
export type OverlayPatch = readonly [
	col: number,
	row: number,
	width: number,
	height: number,
	glyph: string
];

/** Overlay rows as big as the chunk: the patches set their rectangles, the rest keeps the terrain. */
export function overlayRows(
	width: number,
	height: number,
	patches: readonly OverlayPatch[]
): string {
	const rows = Array.from({ length: height }, () => Array<string>(width).fill('-'));
	for (const [col, row, patchWidth, patchHeight, glyph] of patches) {
		for (let y = row; y < row + patchHeight; y += 1) {
			rows[y]!.fill(glyph, col, col + patchWidth);
		}
	}
	return rows.map((line) => line.join('')).join('\n');
}
