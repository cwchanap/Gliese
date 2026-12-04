import { describe, expect, it } from 'vitest';

import { isWalkable } from '$lib/game/core/navigation';

import {
	applyTileOverlays,
	buildGridNavigationGrid,
	buildGridTileLayers,
	cornerFills,
	deepSeaLevels,
	edgeMask,
	findUnreachablePoints,
	grassUnder,
	loneTreeTiles
} from './layers';
import {
	CORNER_NE,
	CORNER_NW,
	CORNER_SE,
	CORNER_SW,
	DEEP_SEA_LEVELS,
	EDGE_E,
	EDGE_N,
	EDGE_S,
	EDGE_W,
	FLOOR_FULL,
	FLOOR_SHAPES,
	cornerFillSlot,
	deepSeaTileId,
	floorSlot,
	grassTileId,
	mountainEdgeSlot,
	mountainRockTileId,
	slotTileId,
	tileIdFor
} from './tileset';

const tileCentre = (col: number, row: number) => ({ x: col * 32 + 16, y: row * 32 + 16 });

describe('edgeMask', () => {
	it('joins the same terrain and the map edge, and draws an edge elsewhere', () => {
		const terrain = ['~~.', '~~.', '...'];
		expect(edgeMask(terrain, 0, 0, '~')).toBe(EDGE_N | EDGE_E | EDGE_S | EDGE_W);
		expect(edgeMask(terrain, 1, 1, '~')).toBe(EDGE_N | EDGE_W);
	});

	it('joins the glyphs a terrain connects to', () => {
		// The path runs onto the bridge, and the water runs under it.
		const terrain = ['.,.', '~=~', '.,.'];
		expect(edgeMask(terrain, 1, 0, ',')).toBe(EDGE_N | EDGE_S);
		expect(edgeMask(terrain, 1, 1, '=')).toBe(EDGE_N | EDGE_S);
		expect(edgeMask(terrain, 0, 1, '~')).toBe(EDGE_E | EDGE_W);
	});
});

describe('buildGridTileLayers', () => {
	it('puts canopy terrain above grass, with the forest floor under it and beside it', () => {
		const layers = buildGridTileLayers(['.TT', 'RTT', '~..']);
		// A forest tile under the plain canopy shows nothing beneath it, so it draws no ground.
		const plain = (col: number, row: number) =>
			layers.canopy.some((canopy) => canopy[row]![col] === tileIdFor('T', 15, col, row));
		const unlessPlain = (tile: number, col: number, row: number) => (plain(col, row) ? -1 : tile);
		expect(layers.ground).toEqual([
			[
				tileIdFor('.', 0, 0, 0),
				unlessPlain(tileIdFor('.', 0, 1, 0), 1, 0),
				unlessPlain(tileIdFor('.', 0, 2, 0), 2, 0)
			],
			[
				// The rock is a sprite (see `objects.ts`) standing on the grass.
				tileIdFor('.', 0, 0, 1),
				unlessPlain(tileIdFor('.', 0, 1, 1), 1, 1),
				unlessPlain(tileIdFor('.', 0, 2, 1), 2, 1)
			],
			// The river's bank fades into the grass under it.
			[tileIdFor('.', 0, 0, 2), tileIdFor('.', 0, 1, 2), tileIdFor('.', 0, 2, 2)]
		]);
		expect(layers.terrain).toEqual([
			[-1, -1, -1],
			[-1, -1, -1],
			[tileIdFor('~', EDGE_S | EDGE_W, 0, 2), -1, -1]
		]);
		// The floor lies under the forest, where its crowns leave gaps, and on the ground beside
		// it, the river included.
		const floor = (sides: number, col: number, row: number) =>
			slotTileId(floorSlot(sides), col, row);
		const forestFloor = (col: number, row: number) =>
			unlessPlain(floor(FLOOR_FULL, col, row), col, row);
		expect(layers.edges).toEqual([
			[floor(EDGE_E, 0, 0), forestFloor(1, 0), forestFloor(2, 0)],
			[floor(EDGE_E, 0, 1), forestFloor(1, 1), forestFloor(2, 1)],
			[slotTileId(floorSlot(0, CORNER_NE), 0, 2), floor(EDGE_N, 1, 2), floor(EDGE_N, 2, 2)]
		]);
		// The crowns stand over the forest tiles, all of them on the canopy layers.
		for (const [col, row] of [
			[1, 0],
			[2, 0],
			[1, 1],
			[2, 1]
		] as const) {
			expect(layers.canopy.some((canopy) => canopy[row]![col]! >= 0)).toBe(true);
		}
	});

	it('draws no ground or floor under the plain canopy inside a forest', () => {
		const terrain = Array.from({ length: 9 }, () => 'TTTTTTTTT');
		const layers = buildGridTileLayers(terrain);
		expect(layers.canopy.some((canopy) => canopy[4]![4] === tileIdFor('T', 15, 4, 4))).toBe(true);
		expect(layers.ground[4]![4]).toBe(-1);
		expect(layers.edges[4]![4]).toBe(-1);
	});

	it('keeps one forest floor shape per set of forest neighbours that reach the tile', () => {
		// A corner next to a forest side adds nothing: the side's floor already covers it.
		expect(floorSlot(EDGE_N, CORNER_NE | CORNER_NW)).toBe(floorSlot(EDGE_N));
		expect(floorSlot(EDGE_N, CORNER_SE)).not.toBe(floorSlot(EDGE_N));
		expect(FLOOR_SHAPES).toHaveLength(46);
	});

	it('draws a forest or pine patch of up to three tiles as single trees, with no canopy', () => {
		const terrain = ['TT..A', '.....', 'TT.AA', 'TT.A.'];
		expect([...loneTreeTiles(terrain)].sort()).toEqual(['0,0', '1,0', '3,2', '3,3', '4,0', '4,2']);
		const layers = buildGridTileLayers(terrain);
		for (const canopy of layers.canopy) expect(canopy[0]).toEqual([-1, -1, -1, -1, -1]);
		expect(layers.canopy.some((canopy) => canopy[2]![0]! >= 0)).toBe(true);
	});

	it('draws mountains as varied rock with their edges on the layer above', () => {
		const terrain = ['^^^', '^^^', '...'];
		const layers = buildGridTileLayers(terrain);
		expect(layers.ground[0]).toEqual([0, 1, 2].map((col) => mountainRockTileId(col, 0)));
		// The surrounded tile has no edge to draw; the bottom row shows the mountain foot.
		expect(layers.edges[0]![1]).toBe(-1);
		expect(layers.edges[1]![1]).toBe(
			slotTileId(mountainEdgeSlot(EDGE_N | EDGE_E | EDGE_W, '.'), 1, 1)
		);
		expect(layers.edges[2]).toEqual([-1, -1, -1]);
		// The edges take the grass the mountain stands on.
		const highland = buildGridTileLayers(['^^^', '^^^', "'''"]);
		expect(highland.edges[1]![1]).toBe(
			slotTileId(mountainEdgeSlot(EDGE_N | EDGE_E | EDGE_W, "'"), 1, 1)
		);
	});

	it('draws a terrain that fades out over the grass it stands on', () => {
		const terrain = ["''''", "',,'", "',,'", '....'];
		const layers = buildGridTileLayers(terrain);
		// The path's edge tiles lie over highland grass on the terrain layer.
		expect(layers.ground[1]![1]).toBe(grassTileId("'", 1, 1));
		expect(layers.terrain[1]![1]).toBe(tileIdFor(',', edgeMask(terrain, 1, 1, ','), 1, 1));
		// Highland grass runs up to the path and only fades into the base grass below it.
		expect(edgeMask(terrain, 0, 1, "'")).toBe(EDGE_N | EDGE_E | EDGE_S | EDGE_W);
		expect(layers.ground[0]![0]).toBe(grassTileId("'", 0, 0));
		expect(layers.terrain[0]![0]).toBe(-1);
		expect(edgeMask(terrain, 0, 2, "'")).toBe(EDGE_N | EDGE_E | EDGE_W);
		expect(layers.ground[2]![0]).toBe(grassTileId('.', 0, 2));
		expect(layers.terrain[2]![0]).toBe(tileIdFor("'", EDGE_N | EDGE_E | EDGE_W, 0, 2));
	});

	it('draws a terrain that fills its tile on the ground, with nothing over it', () => {
		const layers = buildGridTileLayers([',,,', ',,,', ',,,']);
		expect(layers.ground[1]![1]).toBe(tileIdFor(',', 15, 1, 1));
		expect(layers.terrain[1]![1]).toBe(-1);
	});

	it('draws the same terrain with a different variant on each tile', () => {
		const layers = buildGridTileLayers(['.'.repeat(9)]);
		expect(new Set(layers.ground[0]!.slice(0, 8)).size).toBe(8);
		expect(layers.ground[0]![8]).toBe(layers.ground[0]![0]);
	});
});

describe('inner corners', () => {
	/** Every inner corner, as `col,row glyph open`. */
	const filled = (terrain: readonly string[]) =>
		cornerFills(terrain).flatMap((line, row) =>
			line.flatMap((fill, col) => (fill ? [`${col},${row} ${fill.glyph} ${fill.open}`] : []))
		);

	it('fills the inside corner of an L-shaped path, on its corner tile', () => {
		// The path turns at tile (1, 0): its inner corner is that tile's south-west corner, where the
		// grass at (0, 1) is the open tile, south-west of the corner.
		const terrain = [',,.', '.,.', '.,.'];
		expect(filled(terrain)).toEqual([`1,1 , ${CORNER_SW}`]);
		const layers = buildGridTileLayers(terrain);
		expect(layers.corners).toHaveLength(terrain.length + 1);
		expect(layers.corners[0]).toHaveLength(terrain[0]!.length + 1);
		expect(layers.corners[1]![1]).toBe(slotTileId(cornerFillSlot(',', CORNER_SW), 1, 1));
		expect(layers.corners.flat().filter((tile) => tile >= 0)).toHaveLength(1);
	});

	it('rounds every step of a diagonal, from either side', () => {
		const stairs = ['~~~...', '.~~~..', '..~~~.', '...~~~'];
		expect(filled(stairs)).toEqual([
			`1,1 ~ ${CORNER_SW}`,
			`3,1 ~ ${CORNER_NE}`,
			`2,2 ~ ${CORNER_SW}`,
			`4,2 ~ ${CORNER_NE}`,
			`3,3 ~ ${CORNER_SW}`,
			`5,3 ~ ${CORNER_NE}`
		]);
	});

	it('leaves a lone tile, straight runs and corners with no open tile as they were', () => {
		// A lone tile rounds all four of its own corners and needs no fill.
		expect(filled(['...', '.:.', '...'])).toEqual([]);
		expect(buildGridTileLayers(['...', '.:.', '...']).terrain[1]![1]).toBe(tileIdFor(':', 0, 1, 1));
		// A straight path and a full block draw the same tiles as ever, with no fills.
		const straight = ['...', ',,,', '...'];
		expect(filled(straight)).toEqual([]);
		expect(buildGridTileLayers(straight).terrain[1]![1]).toBe(
			tileIdFor(',', EDGE_E | EDGE_W, 1, 1)
		);
		expect(filled(['~~~', '~~~', '~~~'])).toEqual([]);
		// Two tiles meeting only at a corner are not an inner corner.
		expect(filled([';.', '.;'])).toEqual([]);
	});

	it('leaves a corner whose fourth tile the terrain joins', () => {
		// The path runs onto the bridge, and the sand into the sea: neither turns a corner there.
		expect(filled([',,', ',='])).toEqual([]);
		expect(filled([':~', '::'])).toEqual([]);
		// The map edge joins every terrain, so a corner of the map is never an inner corner.
		expect(filled([',,', ',,'])).toEqual([]);
	});

	it('fades the sea into the beach it washes onto, and a river into the grass', () => {
		const beach = ['~~::', '~~::', '~~::'];
		const layers = buildGridTileLayers(beach);
		expect(layers.terrain[1]![1]).toBe(tileIdFor('~', EDGE_N | EDGE_S | EDGE_W, 1, 1));
		expect(layers.ground[1]![1]).toBe(tileIdFor(':', 15, 1, 1));
		const bank = buildGridTileLayers(['~~..', '~~..', '~~..']);
		expect(bank.ground[1]![1]).toBe(grassTileId('.', 1, 1));
	});
});

describe('deep sea', () => {
	// A coast on the west edge, then open water out to the east.
	const coast = Array.from({ length: 12 }, () => '.' + '~'.repeat(11));

	it('goes deep four tiles out and fades back to river over the three tiles before', () => {
		const levels = deepSeaLevels(coast)[6]!;
		// Land, then river one tile out, then the fade, deep from four tiles out.
		expect(levels.slice(0, 7)).toEqual([
			0,
			0,
			1,
			2,
			DEEP_SEA_LEVELS,
			DEEP_SEA_LEVELS,
			DEEP_SEA_LEVELS
		]);
	});

	it('keeps river water next to land, and draws the deep sea on the ground further out', () => {
		const layers = buildGridTileLayers(coast);
		const river = (col: number, row: number) =>
			tileIdFor('~', edgeMask(coast, col, row, '~'), col, row);
		// One tile out: the river texture.
		expect(layers.ground[6]![1]).toBe(tileIdFor('.', 0, 1, 6));
		expect(layers.terrain[6]![1]).toBe(river(1, 6));
		// The fade (baked over the river) and the deep sea replace the river, with nothing on top.
		expect(layers.ground[6]![3]).toBe(deepSeaTileId(2, CORNER_NW | CORNER_SW, 3, 6));
		expect(layers.ground[6]![8]).toBe(deepSeaTileId(DEEP_SEA_LEVELS, 0, 8, 6));
		for (const col of [1, 3, 8]) expect(layers.edges[6]![col]).toBe(-1);
		for (const col of [3, 8]) expect(layers.terrain[6]![col]).toBe(-1);
	});

	it('leaves a three-wide river and a pond as river', () => {
		const river = Array.from({ length: 10 }, () => '..~~~..');
		expect(
			deepSeaLevels(river)
				.flat()
				.every((level) => level === 0)
		).toBe(true);
		const pond = ['.......', '.~~~~~.', '.~~~~~.', '.~~~~~.', '.~~~~~.', '.~~~~~.', '.......'];
		expect(
			deepSeaLevels(pond)
				.flat()
				.every((level) => level === 0)
		).toBe(true);
	});
});

describe('highland grass and wet meadow', () => {
	it('walks like grass and blends into it at the edge', () => {
		for (const glyph of ["'", '+'] as const) {
			const terrain = ['....', `.${glyph}${glyph}.`, `.${glyph}${glyph}.`, '....'];
			const grid = buildGridNavigationGrid('test', terrain, []);
			expect(isWalkable(grid, tileCentre(1, 1).x, tileCentre(1, 1).y), glyph).toBe(true);
			// Grass on its north and west sides: the tile fades into it over the grass tile.
			expect(edgeMask(terrain, 1, 1, glyph), glyph).toBe(EDGE_E | EDGE_S);
			const layers = buildGridTileLayers(terrain);
			expect(layers.ground[1]![1]).toBe(tileIdFor('.', 0, 1, 1));
			expect(layers.terrain[1]![1]).toBe(tileIdFor(glyph, EDGE_E | EDGE_S, 1, 1));
		}
	});

	it('runs on under the pines and reeds beside it', () => {
		const grounds = grassUnder(["''AA", "''AA", '..TT', '++""']);
		expect(grounds[0]!.slice(2)).toEqual(["'", "'"]);
		expect(grounds[2]!.slice(2)).toEqual(['.', '.']);
		expect(grounds[3]!.slice(2)).toEqual(['+', '+']);
	});

	it('lies under the paths, banks and cliffs nearest it, but never across a mountain range', () => {
		const grounds = grassUnder(["'',,..", "'',,..", '^^^^^^', '^^^^^^', '##....']);
		expect(grounds[0]!.slice(2, 4)).toEqual(["'", '.']);
		// The cliffs below the range stand on the grass beside them, not the highland grass above.
		expect(grounds[4]!.slice(0, 2)).toEqual(['.', '.']);
		expect(grounds[2]![0]).toBe("'");
		expect(grounds[3]![5]).toBe('.');
		// Open ground with no grass of its own keeps the base grass, not one from across the range.
		expect(grassUnder(["'^^,,", "'^^,,"])[0]!.slice(3)).toEqual(['.', '.']);
	});
});

describe('applyTileOverlays', () => {
	it('writes overlay cells over the terrain without changing the source', () => {
		const terrain = ['...', '...'];
		const result = applyTileOverlays(terrain, [
			{ id: 'a', cells: [{ col: 0, row: 0, glyph: '~' }] },
			{
				id: 'b',
				cells: [
					{ col: 0, row: 0, glyph: '&' },
					{ col: 2, row: 1, glyph: 'T' }
				]
			}
		]);
		expect(result).toEqual(['&..', '..T']);
		expect(terrain).toEqual(['...', '...']);
	});
});

describe('buildGridNavigationGrid', () => {
	it('blocks blocking terrain and building footprints', () => {
		const grid = buildGridNavigationGrid(
			'test',
			['....', '.~..', '....', '....'],
			[{ id: 'hut', type: 'goblin-hut', col: 2, row: 2, width: 2, height: 2 }]
		);
		expect(grid.widthCells).toBe(8);
		expect(isWalkable(grid, tileCentre(3, 0).x, tileCentre(3, 0).y)).toBe(true);
		expect(isWalkable(grid, tileCentre(1, 1).x, tileCentre(1, 1).y)).toBe(false);
		expect(isWalkable(grid, tileCentre(3, 3).x, tileCentre(3, 3).y)).toBe(false);
	});

	it('lets the player through a two-tile gap but not a one-tile gap', () => {
		const east = [{ name: 'east', ...tileCentre(4, 0) }];
		const twoTileGap = buildGridNavigationGrid(
			'test',
			['..T..', '..T..', '.....', '.....', '..T..', '..T..'],
			[]
		);
		expect(findUnreachablePoints(twoTileGap, tileCentre(0, 0), east)).toEqual([]);

		const oneTileGap = buildGridNavigationGrid(
			'test',
			['..T..', '..T..', '.....', '..T..', '..T..'],
			[]
		);
		expect(findUnreachablePoints(oneTileGap, tileCentre(0, 0), east)).toEqual(['east']);
	});
});
