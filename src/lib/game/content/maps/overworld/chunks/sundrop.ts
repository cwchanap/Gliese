import { storyWindows } from '$lib/game/content/quests';
import type { GridChunkSource } from '$lib/game/content/maps/grid/compile';

import { overlayRows } from './overlay';

/**
 * Sundrop village (晴滴村), the Wildwood's goblin hold: an ellipse of clearing inside a palisade
 * ring, a cliff terrace to the north, and four gates (north, west, east, south). Doors and story
 * points are anchors on the dirt paths.
 */
export const sundropChunk: GridChunkSource = {
	id: 'sundrop',
	anchors: {
		s: 'sundrop-shrine-door',
		l: 'sundrop-lodge-door',
		m: 'sundrop-herb-hut-door',
		g: 'sundrop-grik-home-door',
		z: 'sundrop-drogg-home-door',
		f: 'sundrop-forge-door',
		a: 'sundrop-neighbor-hut-1-door',
		b: 'sundrop-neighbor-hut-2-door',
		c: 'sundrop-neighbor-hut-3-door',
		k: 'sundrop-hidden-chest',
		d: 'sundrop-drogg-north-gate',
		p: 'sundrop-borak-south-gate',
		q: 'sundrop-drogg-well',
		v: 'sundrop-sun-crest-captain',
		t: 'sundrop-tikka-captive',
		r: 'sundrop-lirra-captive',
		h: 'sundrop-raid-soldiers-lane',
		i: 'sundrop-raid-soldiers-street',
		j: 'sundrop-raid-soldiers-forge',
		e: 'sundrop-wanderer',
		n: 'sundrop-woodcutter',
		o: 'sundrop-pilgrim',
		u: 'sundrop-crier',
		w: 'sundrop-market-cache',
		y: 'dream-start'
	},
	buildings: {
		S: 'shrine',
		L: 'hunters-lodge',
		M: 'herb-hut',
		G: 'home',
		F: 'forge',
		'1': 'goblin-hut',
		'2': 'goblin-hut',
		'3': 'goblin-hut',
		N: 'small-hut',
		W: 'watchtower',
		E: 'sacred-tree'
	},
	terrain: `
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,.TTTTTTTTTTTTTTTTTTT~~TTTTTTTTT
TTTTTTTTTTTTTTTTTTTTTTTTTTTTT.,,,.TTTTTTTTTTTTTTTTTTT~~TTTTTTTTT
TTTTTTTTTTTTTTTTTTTTTTTTTTTTT.,,,.TTTTTTTTTTTTTTTTTTTT~~TTTTTTTT
TTTTTTTTTTTTTTPPPPPPPPPPPPPPPP,,,PPPPPPPPPPPPPPPPPTTTT~~TTTTTTTT
TTTTTTTTTTTPPPP...Y.YYY.NNN...,,,..WW.....R......PPPPT~~TTTTTTTT
TTTTTTTTTPPP....Y.......NNN.I.,,,.IWW...LLLLLLLLLLL.PP~~TTTTTTTT
TTTTTTTTPP.........Y....NNN..,,,,.......LLLLLLLLLLL...~~TTTTTTTT
TTTTTTTPPSSSSSSS.Y....k......,,d,.Y..XY.LLLLLLLLLLL...~~PTTTTTTT
TTTTTTPPYSSSSSSS..EE.,,......,,,,.......LLLLLLLLLLL.X.~~PPTTTTTT
TTTTTPP..SSSSSSSY.EE.,.......,,,....RX..LLLLLLLLLLL...~~.PPTTTTT
TTTTTP.Y.SSSSSSS...o.,...R...,,,........LLLLLLLLLLL..Y~~..PTTTTT
TTTTTP..RSSSSSSS.....,.......,,,,............l.....Y..~~..PTTTTT
TTTTPP......s,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,.......~~..PPTTTT
TTTTP...Y.......,,,,,,,,,,,,..,,,,,,,,...............~~....PTTTT
TTTTP#######,,,,,,,.......,,,,,,,..............Y.####VV####PTTTT
TTTTP.......#...,,,...........,,,.............R..#...~~....PTTTT
TTTTP.NNN...####HHH#######....,,,.....############..~~..Y.YPTTTT
TTTTP.NNN.......,.,......#####HHH######.............~~.....PTTTT
TTTTP.NNN.....Y.,,,.Y.........,,,..........YY.Y.....~~Y.Y..PTTTT
TTTTPR....Y.....,,.%%%%.......,,,..YNNN..RYY.YY..RR.~~.....PTTTT
TTTTP..MMMMMM..,,,.%%%%.Y.....,,,...NNN..Y.YYY.Y....~~.....PTTTT
TTTTP..MMMMMM..,,..%%%%.......,,,,..NNN...Y.Y...YY.Y~~..R..PTTTT
TTTTP..MMMMMM.,,,..%%%%.....,,,v,,,,..........Y...Y.~~.YYY.PTTTT
TTTTPWWMMMMMM.,.,..........,,t,,,,r,,......R..u...YY~~.....PTTTT
TTTTPWWMMMMMM.,.,.......w..,,,,,,,,,,...e.Y........Y~~.Y...PTTTT
TTTTP..,,,m,,,,.,..,,,,,,,,,,,,OO,,,,.....Y.Y.....Y.~~.....PTTTT
,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,OO,,,,,,,.....Y....Y.~~.....PTTTT
,,,,,,,,,,,,,,,,,,,,,,,,,i,,,,,,,q,,,,,,,,,..........~~..Y.PTTTT
,,,,,,,,,,,.,,,,,,,,,......,,,,,,,,,,,,,,,,,,,,......~~....PTTTT
TTTTP....,,................,,*,,,,,,,.,,,,,,,,,,,,,,,,==,,,,,,,,
TTTTP%%%.,,.................,,,,,,,,....,,,,,j,,,,,,,,==,y,,,,,,
TTTTP%%%.,,.Y...111111....Y...,,,,...........,,,,,,,,,==,,,,,,,,
TTTTP%%%,,,.....111111........,,,..Y..................~~...PTTTT
TTTTP%%%.,,.....111111....Y...,,,....R................~~...PTTTT
TTTTP...,,,.....111111..Y.YY.,,,,............FFFFFFF.Y~~...PTTTT
TTTTP....,,,.......a.....YY..,,,,..Y....Y....FFFFFFF..~~...PTTTT
TTTTP.....,,,......,....YY.Y.,,,,.Y....22222.FFFFFFF..~~..YPTTTT
TTTTP.....,,,,,,,,.,.Y...YY..,,,,......22222XFFFFFFF..~~.Y.PTTTT
TTTTP...GGGGGGG,h,,,....Y..Y.,,,,.Y....22222.FFFFFFF..~~...PTTTT
TTTTP...GGGGGGG..,,,,.........,,,......22222XFFFFFFF..~~...PTTTT
TTTTP...GGGGGGG..,,,,,,,,,,,,,,,,,.Y...22222....f..Y..~~WW.PTTTT
TTTTP.Y.GGGGGGG..,..,,,.,..,,,,,,,......b.......,...Y~~.WW.PTTTT
TTTTPYR.GGGGGGG..,....,,,,,,,.,,,,....,,........,...Y~~....PTTTT
TTTTPP.....g,z,,,,..Y..........,,,,,,,,,,,,,,,,,,.Y..~~...PPTTTT
TTTTTP.......,..n..........NNN.,,,,,.................~~Y..PTTTTT
TTTTTP..............333333.NNN.,,,,...NNN.Y......Y..~~....PTTTTT
TTTTTPP.....NNN.....333333.NNN.,,,,...NNN.R......Y.~~.Y..PPTTTTT
TTTTTTPP....NNN.....333333......,,,.R.NNN.........~~....PPTTTTTT
TTTTTTTPP...NNN..Y.R333333......,,,.WW......Y....~~....PPTTTTTTT
TTTTTTTTPP.....YY..Y...c,,,,,,,,,p,.WW..........~~Y...PPTTTTTTTT
TTTTTTTTTPPP.........Y..........,,,............~~...PPPTTTTTTTTT
TTTTTTTTTTTPPPP....R......Y.....,,,.....Y.....~~.PPPPTTTTTTTTTTT
TTTTTTTTTTTTTTPPPPPPPPPPPPPPPPPP,,,PPPPPPPPPPP~~PPTTTTTTTTTTTTTT
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT.,,,.TTTTTTTTTT~~TTTTTTTTTTTTTTTT
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT.,,,.TTTTTTTTTT~~TTTTTTTTTTTTTTTT
TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT,,,.TTTTTTTTTT~~TTTTTTTTTTTTTTTT
`,
	overlays: [
		{
			id: 'raid',
			activeDuring: storyWindows.afterRaid,
			rows: `
----------------------------------------------------------------
----------------------------------------------------------------
-----------------------------&&&&&------------------------------
-----------------------------&&&&&------------------------------
---------------------------&-&&&&&------------------------------
---------------------------X------------------------------------
---------------------------&------------------------------------
---------------------------X------------------------------------
---------------------------&------------------------------------
---------------------------X------------------------------------
---------------------------&------------------------------------
---------------------------X------------------------------------
---------------------------&------------------------------------
---------------------------X------------------------------------
---------------------------&------------------------------------
---------------------------X------------------------------------
---------------------------&-&&&&&------------------------------
-----------------------------&&&&&------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
---&&&----------------------------------------------------------
---&&&----------------------------------------------------------
---&&&----------------------------------------------------------
----/----------------------------------------------------&&&----
----/&&&-------------------------------------------------&&&----
----/&&&--------&&&&&&-----------------------------------&&&----
----/&&&--------&&&&&&------------------------------------------
----/&&&--------&&&&&&------------&&----------------------------
----------------&&&&&&------------&&----------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
--------------------&&&&&&--------------------------------------
--------------------&&&&&&--------------------------------------
--------------------&&&&&&--------------------------------------
--------------------&&&&&&--------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
--------------------------------&&&-----------------------------
----------------------------////&&&////-------------------------
----------------------------------------------------------------
----------------------------------------------------------------
----------------------------------------------------------------
`
		},
		{
			// The dream keeps Grik on the hunting trail: the bridge home is shut, and so is the
			// grass strip between the river and the palisade.
			id: 'dream',
			activeDuring: storyWindows.dream,
			rows: overlayRows(64, 56, [
				[54, 29, 2, 3, '!'],
				[56, 25, 3, 2, 'T'],
				[57, 27, 2, 1, 'T'],
				[57, 32, 2, 1, 'T'],
				[56, 33, 3, 2, 'T']
			])
		}
	]
};
