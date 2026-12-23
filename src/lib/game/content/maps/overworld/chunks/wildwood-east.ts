import type { GridChunkSource } from '$lib/game/content/maps/grid/compile';
import { storyWindows } from '$lib/game/content/quests';

import { overlayRows } from './overlay';

/**
 * The Wildwood hunting grounds (野林狩獵場), east of Sundrop: the forest edge where Lirra waits,
 * the mouth, the cliff band and its two stairs, the grove, and the sealed road to the eastern
 * mountains. The main line climbs north into wildwood-north.
 */
export const wildwoodEastChunk: GridChunkSource = {
	id: 'wildwood-east',
	anchors: {
		l: 'wildwood-lirra-forest',
		h: 'wildwood-boar-sign-hoofprints',
		m: 'wildwood-wolves-mouth',
		k: 'wildwood-wolves-climb',
		s: 'wildwood-boar-sign-sapling',
		v: 'wildwood-grove-cache',
		e: 'gate-east-mountains',
		x: 'wildwood-thicket-cache',
		a: 'dream-borak-trail',
		b: 'dream-drogg-trail',
		c: 'dream-sign-bedding',
		d: 'dream-sign-web',
		f: 'dream-borak-clearing',
		g: 'dream-drogg-clearing',
		i: 'dream-sign-silence',
		j: 'dream-sign-wind',
		n: 'dream-wolf',
		o: 'dream-borak-rise',
		p: 'dream-drogg-rise',
		q: 'dream-rise-wake'
	},
	terrain: `
TTTTTTTTTTTTTTTTTTTTTTTTTT.,,,,,,TTTTTTTTTTTTTTTTTTTTTTTTTT...^^
TTTTTTTTTTTTTTTTTTTTTTTTTT.,,,,,,TT..TTTT..TTTTTTTTTTTTTTTTT..^^
TTTTTTTTTTTTTTTTTTTTTT.T..s..,,,,,,,,,,,,,TT.TTT.TTTTTTTTTTTTT^^
TTTTTTTTTTT...TTTTTTTTT.......,,,,,,,,,,,,,,,,,,T.TTTTTTTTTTTT^^
TTTTTTTTTT.....TTTTTTTT......,,,,,,,,,,,,,,,,,,,,,TT.TTTTTTTTT^^
TTTTTTTTTTT...TTTTTTTTTT.T.,,,,..T.TTTT,,,,,,,,,,,,,TTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTT,,,,,,...TTTTTT.TTT,,,,,,,TTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTT,,,,k,....TTTTTTTTT..,,,,,,,TTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTT.T,,,qp......TTTTT.T....,,,,,T.TTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTTT,,,,,.TT...TTTTT....TT,,,,,,TTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTTTTo,,,TTTTTTTTTTTTT.TTTTT,,,,.TTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,,TTTTTTTTTTTTTTTTTTT,,,,TTTTTTT^^
############################HHHH####################HHH#######^^
############################HHHH####################HHH#######^^
TTT...TTTTTTTTTTTTTTTTTTTTTT,,,,TTTTTTTTTTTTTTTTTTTT,,,TTTTTTT^^
TT.....TTTTTTTTTTTT...TTTTTT,,,,.TTTTTTTTTTTTTTTTTT.,,,.TTTTTT^^
TTT...TTTTTTTTTTTT.....TTTT,,n,,TTTTTTTTTTTTTTTTTTTT,,,TTTTTTT^^
TTTTTTTTTTTTTTTTTTT...T....,,,,,TTTTTT...TTTTTTTTTTT,,,TTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTT....,,,,,,TTTTT.....TTTTTTTTTT,,,....TTT^^
TTTTTTTTTTTTTTTTTTTTTT.TT.,,,,,,.TTTTT...TTTTTTTTTT.,,,....TTT^^
TTTTTTTTTTTTTTTTTTTTTTTTT,,,,,,TTTTTTTTTTTTTTTTTTTT.,,,..TTTTT^^
TTTTTTTTTTTTTTTTTTTTTTT..,,,,,,TTTTTTTTTTTTTTTTTTTT.,,,..TTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTT,,,,,,TTTTTTTTTTTTTTTTTTTTTT,,,..TTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTT,,,,,,T.TTTTTTTTTTTTTTTTTTTT,,,TTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTT,,,,,,...TTTTTTTTTTTT...TTTTT,,,TTTTTTT^^
TTTTT..TT.TTTTTTTTTTTTT,,,,,,...TTTTTTTTTTT.....TTTT,,,TTTTTTT^^
..TT......T.TTTTTTTTTT,j,,,,.TTTTTTTTTTTTTTT...TTTTT,,,TTTTTTT^^
T.....l....TTTT..TTT.,,,,,,,TTTTTTTTTTTTTTTTTTTTTTT,,,,TTTTTTT^^
,,,,,,,,,,,,,,,f,,.,,,,,,,,TTTTTTTTTTTTTTTTT...TTT.,,,,.TTTTTT^^
a,,,,,,,,,,,h,,,.....,,,,,.TTTTTTTTTT...TTT.....TT.,,,,TTTTTTT^^
,,,,,,,,,,,,,,,...m..,,,,,,TTTTTTTTT.....TTT...TTTT,,,TTTTTTTT^^
,b,,,,,,,,,,,,.g....i,,,,,,,TTTTTTTTT...TTTTTTTTTT.,,,.TTTTTTT^^
T.....c....TTT........T,,,,,,,TT.TTTTTTTTTTTTTTTTTT,,,TTTTTTTT^^
T..........TTTTT....TT..,,,,,,,,T.TTTTTTTTTTTTTTTT.,,,TTTTTTTT^^
TT.........T.TT.TT..TT....,,,,,,,TTTTTTTTTTTTTTTTTT,,,TTTTTTTT^^
TTT..TTT.....TTTTTTTTT.T..T,,,,,,,,TTTTTTTTTTTTTT,,,,,TTTTTTTT^^
TTTTTTTT...d.TTTTTTTTTTTTTTT.,,,,,,,,TTTTTTTTTTT,,,,,,TTTTTTTT^^
TTTTTTTTTTT..TTTTTTTTTTTTTTTT..,,,,,,,,TTTTTTTT,,,,,,,,,TTTT..^^
TTTTTTTTTTT..TTTTTTTTTTTTTTTTT..,,,,,,,,,.TTTT,,,,,,,,,,,,,,..^^
TTTTTTTTTTT.....TTTTTTTTTTTTT.T...,,,,,,,,,TT,,,,,,,,,,,,,,,,,,!
TTTTTTTTTTT......TTTTTTTTTTTTTT.TTTT,,,,,,,,,,,,,,TTT,,,,,,e,,,!
TTTTTTTTTTTTT...TTTTTTTTTT...TTTTTTTTT,,,,.,,,,,,TTTTTTTT,,,,,,!
TTTTTTTTTTTTTT..TTTTTTTTT.....TTTTTTTTTT...,,,,,..T.TTTTTTTTTT^^
TTTTTTTTTTTTTT......TTTTTT...TTTTTTTTTTT...,,,......TTTTTTTTTT^^
TTTTTTTTTTTTTT......TTTTTTTTTTTTTTTTTTTT............TTTTTTTTTT^^
TTTTTTTTTTTTTTTTTT..TTTTTTTTTTTTTTTTTT........v....TTTTTTTTTTT^^
TTTTTTTTTTTTTTTTT.....TTTTTTTTTTTTTTTT.............TTTTT...TTT^^
TTTTTTTTTTTTTTTTT......TTTTTTTTTTTTTTTTT.........TT.TTT.....TT^^
TTTTTTTTTTTTTTTTT..x...TTTTTTTTTTTTTTTTT..TT...TT.TTTTTT...TTT^^
TTTTTTTTTTTTTTTTT......TTTTTTTTTTTTTTTTTTTTTTTTT...TTTTTTTTTTT^^
TTTTTTTTTTTTTTTTT.....TTTTTTTTTTTTTTTTTTTTTTTTT.....TTTTTTTTTT^^
TTTTTTTTTT...TTTTT...TTTTTTTTTTTTTTTTTTTTTTTTTTT...TTTTTTTTTTT^^
TTTTTTTTT.....TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT^^
TTTTTTTTTT...TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT^^
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT^^^
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT^^^
`,
	overlays: [
		{
			// The dream's limits: the south side trail, the south-east fork and the far side of the
			// first rise are forest; a rock stands where Borak sits.
			id: 'dream',
			activeDuring: storyWindows.dream,
			rows: overlayRows(64, 56, [
				// South side trail, past the spider web.
				[9, 38, 6, 2, 'T'],
				// South-east fork.
				[25, 32, 5, 1, 'T'],
				[23, 33, 9, 3, 'T'],
				// East of the rise.
				[35, 0, 3, 4, 'T'],
				[34, 4, 3, 4, 'T'],
				[35, 8, 3, 3, 'T'],
				[27, 9, 1, 2, 'R']
			])
		}
	]
};
