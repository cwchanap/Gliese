import type { GridChunkSource } from '$lib/game/content/maps/grid/compile';

/**
 * The north Wildwood (野林北端): the corridor from Sundrop's north gate to the Silverpine gate,
 * the river down from the Silverpine falls, the thornback boar's clearing beyond the brook,
 * the Whispering Cave under the rim, and the ridge plateau that overlooks Sundrop. The bridge and
 * the west trail close the loop back to the corridor.
 */
const WIDTH = 128;
const HEIGHT = 48;

/** An overlay as big as the chunk that sets one rectangle to `glyph` and keeps the rest. */
function patch(col: number, row: number, width: number, height: number, glyph: string): string {
	return Array.from({ length: HEIGHT }, (_, y) =>
		Array.from({ length: WIDTH }, (_, x) =>
			x >= col && x < col + width && y >= row && y < row + height ? glyph : '-'
		).join('')
	).join('\n');
}

export const wildwoodNorthChunk: GridChunkSource = {
	id: 'wildwood-north',
	buildings: { C: 'whispering-cave' },
	anchors: {
		c: 'wildwood-whispering-cave',
		a: 'wildwood-cave-arrival',
		d: 'wildwood-cave-danger',
		w: 'wildwood-wolves-cave',
		b: 'wildwood-thornback-boar',
		t: 'wildwood-boar-sign-tusk-scrape',
		x: 'wildwood-wolves-crossing',
		r: 'wildwood-ridge-overlook',
		j: 'wildwood-woodcutter'
	},
	terrain: `
^^^^^^^^^^^^^^^^^^^^^^^^^^^^PP,,,PP^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^~~^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
^^^^^^^^^^^^^^^^^^^^^^^^^^^^PP,,,PP^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^~~^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
^^TTTT...TTTTTTTTTTTTTTTTTTT,,,,,,,.TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT~~TTTTTTTTTTTTTTTTTTTTTTT###########CCC###########^^
TTTTT.....TTTTTTTTTTTTTTTTTT,,,,,,,TTTTT##########################TTTTTTTTTT~~TTTTTTTTTTTTTTTTTTTTTTT###########CCC###########^^
TTTTTT...T...TTTTTTTTTTTTTTT,,,,,,,TTTTT##########################TTTTTTTTTT~~TTTTTTTTTTTTTTTTTTTTTTT###########,c,###########^^
TTTTTTTTT.....TTTTTTTTTTTTTT,,,,,,,.TTTTTTTT....................TTTTTTTTTTTT~~TTTTTTTTTTTTTTTT...TTTTTTTTTTTTT..,,,.TTTTTTTTTT^^
TTTTTTTTTT...TTTTTTTTTTTTTT,,,,,,TTTTTTTTTTT....................TTTTTTTTTTTT~~TTTTTTTTTTTTT..T...TTTTTTTTTTT.TT,,,,TTTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTT..,,,,,,TTTTTTTTTTT.....................TTTTT.TTTT.T~~TTT.TTTTT.TTT..........T.TTTTTT,,,,a,TTTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTT,,,,,,T.TTTTTTTTT.......Y.....RR.......,,,,,,,,,,,,==,,,,,,,,,,................T.T.,,.........TTTTTTT^^
TTTTTT...TTTTTTTTTTTTTTT,,,,,,TTTTTTTTTTT.....Y.....R...........,,,,,,,,,,,,==,,,,,,,,,,.................,,,,...........TTTTTT^^
TTTTT.....TTTTTTTTTTTTT,,,,,,TTTTTTTTTTTT.............Y.........,,,,,,,,,,,,==,,,,,,,,,,..............,,,,,,.d.........TTTTTTT^^
TTTTTT...TTTTTTTTTTTT.,,,,,,TTTTTTTTTTTTT..........Y.............TTT..,,,TTT~~..TT..TT................,,,,,,,.........w..TTTTT^^
TTTTTTTTTTTTTT...TTTTT,,,,TTTTTTTTTTTTTTTTT..R..R............Y...TTT.T,,,TTT~~TTTTTT.........,b,,.....,,,,,TTT.............TTT^^
TTTTTTTTTTTTTT.....TT.,,,,TTTTTTTTTTTTTTTT......................TTTTT,,,,.TT~~TTTTTT.........,,,,,.......TT.T.TT...........TTT^^
TTTTTTTTTTTTTTT..T.TTT,,,TTTTTTTTTTTTTTTTT......................TTTT.,,,,.T~~~TTTTTTTT.......,,,,,........TTTTTTTT.T.......TTT^^
TTTTTTTTTTTT.T..TTTTTT,,,TTTTTTTTTTTTTTTTTT.....R...r.....R...TTTTTTT,,,,TT~~~TTTTTTTT.......,,,,,,.....T.TTTTTTTTT......TTTTT^^
TTTTTTTTTTTT....T.TTTT,,,.TTTTTTTTTTTTTTTTTT...................TTTTTT,,,.T~~~TTTTTTTTT.T.....,,,,,,,....TTTTTTTTTTTT.T..T.TTTT^^
TTTTTTTTTTTT.......TTT,,,.TTTTTTTTTTTTTTTTTT...................TTT...,,,.~~~TTTTTTTTTTTT.T....,,,,,,.T.TTTTTTTTTTTTTTTT.TTTTTT^^
TTTTTTTTTTTTTT......TT,,,TTTTTTTTTTTTTTT##########################...,,,T~~~T~~~TTTTTTTTTT..TTT,,t,,.TTTTTTTTTTTTTTTTTTTTTTTTT^^
TTTTTTTTTTTTTT..T.....,,,TTTTTTTTTTTTTTT##########################.,,,,,~~~TT~~~~~~TTTTTTTTTTTT,,,,,.TTTTTTTTTTTTTTTTTTTTTTTTT^^
TTTTTTTTTTTTTTTTT.....,,,TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,,,,~~~TTTT~~~~~~~TTTTTTTT.T,,,,TTTTTTTTTTTTTTTTTTTTTTTT..^^
TTTTTTTTTTTTTTTTT..T..,,,TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT...TTT.T,,,,,,~~~TTTTTTTT~~~~~~~~TTTTTT,,x,TTTTTTTTTTTTTTTTTTTTTTT...^^
TTTTTTTTTTTTTTTTTTTTTT,,,,TTTTTTTTTTTTTTTTTTTTTTTTTTTT.......TT.,,,,,,~~~TTTTTTTTTTTT~~~~~~~~~TT,,,,TTTTTTTTTTTTTTT...TTTTTT..^^
TTTTTTTTTTTTTTTTTTTTTT,,,,,TTTTTTTTTTTTTTTTTTTTTTTTTT.......TTT,,,,,,~~~TTTTTT...TTTTTTT~~~~~~~====,TTTTTTTTTTTTTT.....TTTTTTT^^
TTTTTTTTTTTTTTTTTTTTT.T,,,,,TTTTT...TTTTTTTTTTTTTTTTTT...TTTTT,,,,,,~~~TTTTTT.....TTTTTTTTT..~~=======~TTTTTTTTTTTT...TTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTT,,,,,,TTT.....TTTTTTTTTTTTTTTTTTTTTTTT,,,,,,~~~TTTTTTTT...TTTTTTTTT.....T,=====~~~~~TTTTTTTTTTTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTT..,,,,,.TTT....TTTTTTTTTTTTTTTTTTTTTT,,,,,,,~~~TTTTTTTTTTTTTTTTTTTTTT...T.,,,,T=~~~~~~~~~~TTTTTTTTTT...T^^
TTTTTTTTTTTTTTTTTTTTTTTTT,,,,,T.T.....TTTTTTTTTTTTTTTTTTT,,,,,,,T~~~TTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,,TTTTTT~~~~~~~~~~TTTTT.....^^
TTTTTTTTTTT...TTTTTTTTTTTT,,,,,T.T...TTTTTTTTTTTTTTTTTT,,,,,,,,,~~~..TTTT...T...TTTTTTTTTTTTTTT.,,,,TTTTT...TT~~~~~~~~~~TT...T^^
TTTTTTTTTT.....TTTTTTTTTTT,,,,,,TTTTTTTTTTTTTTTTTTTTT,,,,,,,,,T~~~....TT.........TTTTTTTTTTTTTTT,,,,TTTT.....TTTTT~~~~~~~~~~TT^^
TTTTTTTTTTT...TTTTTTTTTTTTT,,,,,TTTTTTTTT.T.T..TT.T,,,,,,,,,T.~~~T...TTTT...T...TTTTTTTTTTTTTTTT,,,,TTTTT...TTTTTTTTTT~~~~~~~~^^
TTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,,,TTTTTTTTT...........,,,,,TT.~~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT.,,,,.TTTTTTTTTTTTTTTTTTTTT~~~~^^
TTTTTTTTTTTTTTTTTTTTTTTT...T.,,,,.TTTTT.,,,,,....j....,TT.TT~~~~TTTTTTT...TTTT...TTTTTTTTTTTTTTT,,,,.TTTTTTTTTTTTTTTTTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTT.....TT,,,,,,,,,,,,,,............T..~~~~TTTTTTT.....TT.....TTTTTTTTTTTTT.,,,,.TTTTTTTTTTTTTTTTT...TTTTT^^
TTTTTTTTTTTTTTTTTTTTTTT....TT.,,,,,,,,,,,,,,,........TTT...~~~TTTTTTTTT...TTTT...TTTTTTTTTTTTTTT,,,,T..T.TTTTTTTTTTTT.....TTTT^^
TTTTTTTTTTTTTTTTTTTTTT.....TTT,,,,,,,,,,,,...T.......TTTT.~~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,,.....TTTTTTTTTTTTT...TTTTT^^
TTTTTTTTTTTTTTTTTTTTTTT...TT..,,,TT.T.TTTT.TT.........TTT~~~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,,,T..T.TTTTTTTTTTTTTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTTTT..,,,.TTTTTTTTTTTTT.TTT.T.TT~~~~TTTTTTTTTTTTTTTTTTTTTTTTT...TTTTTTT,,,,,.TTTTTTTTTTTTTTTTTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTT....,,,TTTTTTTTT...TTTTTTTTTTT~~~...TTTTTTTTTTTTTTTTTTTTTT.....TTT...,,,,,TTTTTTT...TTTTTTTTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTT....,,,TTTTTTTT.....TTTTTTTTT~~~.....TTTTTTTT...TTTTTTTTT.....TTTT...,,,,,TTTTTT.....TTTTTTTTTTTTTTT^^
TTTTTTTTT...TTTTTTTTTTTTTTTTTT,,,TTTTTTTTT...TTTTTTTTT~~~.....TTTTTTTT.....TTTTTTT.....TTTTTTTT,,,,TTTTTTTT...TTTTTTTTTTTTTT..^^
TTTTTTTT.....TTTT...TTTTTTTTTT,,,TTTTTTTTTTTTTTTTTTTT~~~~...TTTTTTTTTTT...TTTTTTTTT...TTTTTTT.,,,,,TTTTTTTTTTTTTTTTTTTTTTTT...^^
TT..TTTTT...TTTT.....TT...TTTT,,,TTTTTTTTTTTTTT...TTT~~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,,,.TTTTTTTTTTTTTTTTTTTTTTTT..^^
TT...TTTTTTTTTTTT...TT.....TTT,,,.TTTTTTTTTTTT.....T~~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT.T,,,,,TTTTTTTTTTTTTTTTTTTTTTTTTTT^^
TT..TTTTTTTTTTTTTTTTTTT...TTT.,,,TTT...TTTTTTTT...TT~~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,,,TTTTTTTTTTTTTTTTTTT...TTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTTTTT.,,,TT.....TTTTTT.....T~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT.T,,,,,TTTTTTTTTTTTTTTTTT.....TTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,TTT...TTTTTTTT...TT~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT.T.,,,,,,.TTTTTTTTTTTTTTTTTT...TTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,TTTTTTTTTTTTTTTTTTT~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT...,,,,,,.TTTTTTTTTTTTTTTTTTTTTTTTT..^^
`,
	overlays: [
		{
			// The tunnel mouth opens on the escape: path under the cave swaps in its open art.
			id: 'whispering-cave-open',
			activeDuring: { quests: ['prologue-escape'] },
			rows: patch(112, 2, 3, 2, ',')
		}
	]
};
