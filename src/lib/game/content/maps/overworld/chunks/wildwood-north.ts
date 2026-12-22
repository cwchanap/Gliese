import type { GridChunkSource } from '$lib/game/content/maps/grid/compile';
import { storyWindows } from '$lib/game/content/quests';

import { overlayRows } from './overlay';

/**
 * The north Wildwood (野林北端): the corridor from Sundrop's north gate to the Silverpine gate,
 * the river down from the Silverpine falls, the thornback boar's clearing beyond the brook,
 * the Whispering Cave under the rim, and the ridge plateau that overlooks Sundrop. The bridge and
 * the west trail close the loop back to the corridor.
 */
const WIDTH = 128;
const HEIGHT = 48;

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
		j: 'wildwood-woodcutter',
		y: 'wildwood-stream-cache',
		f: 'dream-footprints',
		e: 'dream-ending'
	},
	terrain: `
^^^^^^^^^^^^^^^^^^^^^^^^^^^^PP,,,PP^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^VV^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
^^^^^^^^^^^^^^^^^^^^^^^^^^^^PP,,,PP^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^VV^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
^^TTTT...TTTTTTTTTTTTTTTTTTT,,,,,,,.TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT~~TTTTTTTTTTTTTTTTTTTTTTT###########CCC###########^^
TTTTT.....TTTTTTTTTTTTTTTTTT,,,,,,,TTTTT##########################TTTTTTTTTT~~TTTTTTTTTTTTTTTTTTTTTTT###########CCC###########^^
TTTTTT...T...TTTTTTTTTTTTTTT,,,,,,,TTTTT##########################TTTTTTTTTT~~TTTTTTTTTTTTTTTTTTTTTTT###########,c,###########^^
TTTTTTTTT.....TTTTTTTTTTTTTT,,,,,,,.TTTTTTT......RR........TTTTTTTTTTTTTTTTT~~TTTTTTTTTTTTTTTT...TTTTTTTTTTTTT..,,,.TTTTTTTTTT^^
TTTTTTTTTT...TTTTTTTTTTTTTT,,,,,,TTTTTTTTTT......R.....R....TTTTTTTTTTTTTTTT~~TTTTTTTTTTTTT..T...TTTTTTTTTTT.TT,,,,TTTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTT..,,,,,,TTTTTTTTTTT..TTTT.......Y.......TTTTT.TTTT.T~~TTT.TTTTT.TTT..........T.TTTTTT,,,,a,TTTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTT,,,,,,T.TTTTTTTTT...TTTT.......,,,,,,,,,,,,,,,,,,,,==,,,,,,,,,,................T.T.,,.........TTTTTTT^^
TTTTTT...TTTTTTTTTTTTTTT,,,,,,TTTTTTTTTTT....TTTT.......,,,,,,,,,,,,,,,,,,,,==,,,,,,,,,,.................,,,,...........TTTTTT^^
TTTTT.....TTTTTTTTTTTTT,,,,,,TTTTTTTTTTTT........,,,,,,,,,......,,,,,,,,,,,,==,,,,,,,,,,..............,,,,,,.d.........TTTTTTT^^
TTTTTT...TTTTTTTTTTTT.,,,,,,TTTTTTTTTTTTTTT......,,,,,,,,,.......TTT..,,,TTT~~..TT..TT................,,,,,,,.........w..TTTTT^^
TTTTTTTTTTTTTT...TTTTT,,,,TTTTTTTTTTTTTTTTT.......,,......TTT...TTTT.T,,,TTT~~TTTTTT.........,b,,.....,,,,,TTT.............TTT^^
TTTTTTTTTTTTTT.....TT.,,,,TTTTTTTTTTTTTTTTTTT.....,,......TTT...TTTTT,,,,.TT~~TTTTTT.........,,,,,.......TT.T.TT...........TTT^^
TTTTTTTTTTTTTTT..T.TTT,,,TTTTTTTTTTTTTTTTTTTT.....,,......TTT...TTTT.,,,,.T~~~TTTTTTTT.......,,,,,........TTTTTTTT.T.......TTT^^
TTTTTTTTTTTT.T..TTTTTT,,,TTTTTTTTTTTTTTTTTTTT.....,,r..R......TTTTTTT,,,,TT~~~TTTTTTTT.......,,,,,,.....T.TTTTTTTTT......TTTTT^^
TTTTTTTTTTTT....T.TTTT,,,.TTTTTTTTTTTTTTTTTTTT........Y.......TTTTTTT,,,.T~~~TTTTTTTTT.T.....,,,,,,,....TTTTTTTTTTTT.T..T.TTTT^^
TTTTTTTTTTTT.......TTT,,,.TTTTTTTTTTTTTTTTTTTTTT..R.......TTTTTTTT...,,,.~~~TTTTTTTTTTTT.T....,,,,,,.T.TTTTTTTTTTTTTTTT.TTTTTT^^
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
TTTTTTTTTTTTTTTTTTTTTTT.....TT,,,,,,,,,,,,,,...............~~~~TTTTTTT.....TT.....TTTTTTTTTTTTT.,,,,.TTTTTTTTTTTTTTTTT...TTTTT^^
TTTTTTTTTTTTTTTTTTTTTTT....TT.,,,,,,,,,,,,,,,..............~~~TTTTTTTTT...TTTT...TTTTTTTTTTTTTTT,,,,T..T.TTTTTTTTTTTT.....TTTT^^
TTTTTTTTTTTTTTTTTTTTTT.....TTT,,,,,,,,,,,,...T.......T....~~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,,.....TTTTTTTTTTTTT...TTTTT^^
TTTTTTTTTTTTTTTTTTTTTTT...TT..,,,TT.T.TTTT.TT............~~~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,,,T..T.TTTTTTTTTTTTTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTTTT..,,,.TTTTTTTTTTTTT.TTT.....~~~~TTTTTTTTTTTTTTTTTTTTTTTTT...TTTTTTT,,e,,.TTTTTTTTTTTTTTTTTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTT....,,,TTTTTTTTT...TTTTTTT....~~~...TTTTTTTTTTTTTTTTTTTTTT.....TTT...,,,,,TTTTTTT...TTTTTTTTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTT....,,,TTTTTTTT.....TTTTT....~~~.....TTTTTTTT...TTTTTTTTT.....TTTT...,,,,,TTTTTT.....TTTTTTTTTTTTTTT^^
TTTTTTTTT...TTTTTTTTTTTTTTTTTT,,,TTTTTTTTT...TTTTT....~~~.....TTTTTTTT.....TTTTTTT.....TTTTTTTT,,,,TTTTTTTT...TTTTTTTTTTTTTT..^^
TTTTTTTT.....TTTT...TTTTTTTTTT,,,TTTTTTTTTTTTTTTT....~~~~...TTTTTTTTTTT...TTTTTTTTT...TTTTTTT.,,,,,TTTTTTTTTTTTTTTTTTTTTTTT...^^
TT..TTTTT...TTTT.....TT...TTTT,,,TTTTTTTTTTTTTT......~~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,,,.TTTTTTTTTTTTTTTTTTTTTTTT..^^
TT...TTTTTTTTTTTT...TT.....TTT,,,.TTTTTTTTTTTT......~~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT.T,,,,,TTTTTTTTTTTTTTTTTTTTTTTTTTT^^
TT..TTTTTTTTTTTTTTTTTTT...TTT.,,,TTT...TTTTTTT..y...~~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,,,TTTTTTTTTTTTTTTTTTT...TTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTTTTT.,,,TT.....TTTTTT......~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT.T,,f,,TTTTTTTTTTTTTTTTTT.....TTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,TTT...TTTTTTTT...TT~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT.T.,,,,,,.TTTTTTTTTTTTTTTTTT...TTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,TTTTTTTTTTTTTTTTTTT~~TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT...,,,,,,.TTTTTTTTTTTTTTTTTTTTTTTTT..^^
`,
	overlays: [
		{
			// The tunnel mouth opens on the escape: path under the cave swaps in its open art.
			id: 'whispering-cave-open',
			activeDuring: { quests: ['prologue-escape'] },
			rows: overlayRows(WIDTH, HEIGHT, [[112, 2, 3, 2, ',']])
		},
		{
			// The dream trail ends here, a few tiles past where the hunt breaks.
			id: 'dream',
			activeDuring: storyWindows.dream,
			rows: overlayRows(WIDTH, HEIGHT, [
				[94, 27, 4, 3, 'T'],
				[98, 28, 4, 3, 'T']
			])
		}
	]
};
