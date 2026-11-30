import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { overworld } from '$lib/game/content/maps/overworld/world';

import { FIRE_LOOP, WATERFALL_LOOP } from '$lib/game/core/field-animation';

import { applyTileOverlays } from './layers';
import { buildGridObjects, GRID_OBJECT_SHEET, GRID_OBJECT_SIZES } from './objects';

describe('grid objects', () => {
	it('stands a building on its footprint and draws its roof over actors', () => {
		const [hut] = buildGridObjects(
			['......', '......', '......'],
			[{ id: 'hut', type: 'goblin-hut', col: 1, row: 0, width: 4, height: 2 }]
		);
		expect(hut).toMatchObject({ frame: 'hut-a', x: 96, y: 74, overheadY: 0 });
		expect(hut!.width).toBe(Math.round(4 * 32 * 1.12));
	});

	it('draws a hut the raid fire covers as burning, with smoke instead of fire tiles', () => {
		const frames = buildGridObjects(
			['&&&&', '&&&&', '...&'],
			[{ id: 'hut', type: 'goblin-hut', col: 0, row: 0, width: 4, height: 2 }]
		).map((object) => object.frame);
		expect(frames).toContain('hut-burning');
		expect(frames.filter((frame) => frame.startsWith('smoke-'))).toHaveLength(1);
		// Only the fire tile outside the footprint gets flames of its own.
		expect(frames.filter((frame) => frame.startsWith('fire-'))).toHaveLength(1);
	});

	it('draws a lone tree on every tile of a clump', () => {
		const frames = buildGridObjects(['Y...', '..YY', '..YY'], []).map((object) => object.frame);
		expect(frames).toHaveLength(5);
		expect(frames).not.toContain('sacred-tree');
	});

	it('draws the sacred tree only where a chunk stamps one', () => {
		const sacred = buildGridObjects(overworld.grid.terrain, overworld.grid.buildings).filter(
			(object) => object.frame === 'sacred-tree'
		);
		expect(sacred).toHaveLength(1);
		const tree = overworld.grid.buildings.find((building) => building.type === 'sacred-tree')!;
		expect(tree.id).toMatch(/^sundrop-/);
	});

	it('runs palisade slices consecutively along a row', () => {
		const frames = buildGridObjects(['PPPP'], []).map((object) => object.frame);
		expect(frames).toEqual(['palisade-0', 'palisade-1', 'palisade-2', 'palisade-3']);
	});

	it('draws a sealed gate as one sprite across its patch, not as palisade slices', () => {
		const objects = buildGridObjects(['PP!!!PP', 'PP!!!PP'], []);
		const gates = objects.filter((object) => object.frame === 'gate');
		expect(gates).toHaveLength(1);
		expect(gates[0]!.x).toBe(3.5 * 32);
		expect(gates[0]!.width).toBe(3 * 32 + 8);
		// Four palisade tiles on each row, none on the gate.
		expect(objects.filter((object) => object.frame.startsWith('palisade-'))).toHaveLength(8);
	});

	it('draws a gate set in a north-south wall from the side', () => {
		const frames = buildGridObjects(['.PP.', '.!!.', '.!!.', '.!!.', '.PP.'], []).map(
			(object) => object.frame
		);
		expect(frames).toContain('gate-side');
		expect(frames).not.toContain('gate');
		// The east mountains gate is the overworld's one gate taller than wide.
		const gates = buildGridObjects(overworld.grid.terrain, overworld.grid.buildings).filter(
			(object) => object.frame.startsWith('gate')
		);
		expect(gates.filter((gate) => gate.frame === 'gate-side')).toHaveLength(1);
		expect(gates.find((gate) => gate.frame === 'gate-side')!.x).toBe(256 * 32);
	});

	it('draws a north-south palisade run from the side, slice by row, and its corner from the front', () => {
		const objects = buildGridObjects(['PPP', 'P..', 'P..', 'P..'], []);
		const at = (col: number, row: number) =>
			objects.find((object) => object.x === col * 32 + 16 && Math.floor(object.y / 32) === row + 1)!
				.frame;
		expect([at(0, 0), at(1, 0), at(2, 0)]).toEqual(['palisade-0', 'palisade-1', 'palisade-2']);
		expect([at(0, 1), at(0, 2), at(0, 3)]).toEqual([
			'palisade-side-1',
			'palisade-side-2',
			'palisade-side-3'
		]);
	});

	it('draws a broken north-south palisade from the side too', () => {
		const frames = buildGridObjects(['./.', './.', './.'], []).map((object) => object.frame);
		expect(frames.every((frame) => frame.startsWith('palisade-broken-side-'))).toBe(true);
		expect(buildGridObjects(['///'], []).map((object) => object.frame)).toEqual([
			'palisade-broken-0',
			'palisade-broken-1',
			'palisade-broken-2'
		]);
	});

	it('loops fire and falls, each fire starting at a frame picked from its position', () => {
		// West to east along the row (the sheet is sorted by y, which the jitter moves).
		const fires = () =>
			buildGridObjects(['&&&&'], [])
				.sort((a, b) => a.x - b.x)
				.map((object) => object.animation!);
		const [first, second] = fires();
		expect(first!.loop).toBe(FIRE_LOOP);
		expect(first!.frames).toHaveLength(FIRE_LOOP.frames);
		expect(first!.frames[0]).toMatch(/^fire-(tall|low)-0$/);
		expect(fires().map((fire) => fire.offset)).toEqual(fires().map((fire) => fire.offset));
		expect(first!.offset).not.toBe(second!.offset);
		const [falls] = buildGridObjects(['VV', 'VV'], []);
		expect(falls!.animation).toMatchObject({
			loop: WATERFALL_LOOP,
			frames: ['waterfall', 'waterfall-1', 'waterfall-2', 'waterfall-3']
		});
	});

	it('draws the Whispering Cave shut until the escape overlay covers it with path', () => {
		const cave = [
			{ id: 'cave', type: 'whispering-cave', col: 1, row: 0, width: 3, height: 2 }
		] as const;
		const day = buildGridObjects(['.....', '.....', '.....'], cave);
		expect(day.map((object) => object.frame)).toEqual(['cave-mouth']);
		const escape = buildGridObjects(['.,,,.', '.,,,.', '.....'], cave);
		expect(escape.map((object) => object.frame)).toEqual(['cave-mouth-open']);
		// Both stand on the same spot at the same size, so they swap in place.
		expect(escape[0]).toMatchObject({ x: day[0]!.x, y: day[0]!.y, width: day[0]!.width });
	});

	it('opens the overworld cave exactly when its escape overlay is live', () => {
		const cave = overworld.grid.buildings.find((building) => building.type === 'whispering-cave')!;
		const frames = (overlays: typeof overworld.overlays) =>
			buildGridObjects(applyTileOverlays(overworld.grid.terrain, overlays), [cave])
				.map((object) => object.frame)
				.filter((frame) => frame.startsWith('cave-mouth'));
		expect(frames([])).toEqual(['cave-mouth']);
		const escape = overworld.overlays.filter((overlay) =>
			overlay.id.endsWith('whispering-cave-open')
		);
		expect(escape).toHaveLength(1);
		expect(frames(escape)).toEqual(['cave-mouth-open']);
	});

	it('has art for every object on the overworld', () => {
		const frames = new Set(
			buildGridObjects(overworld.grid.terrain, overworld.grid.buildings).map(
				(object) => object.frame
			)
		);
		for (const frame of frames) {
			expect(GRID_OBJECT_SIZES[frame], frame).toBeDefined();
		}
		for (const frame of Object.keys(GRID_OBJECT_SIZES)) {
			expect(existsSync(resolve('art/overworld/objects', `${frame}.png`)), frame).toBe(true);
		}
	});

	it('packs the sheet without overlapping frames', () => {
		const frames = Object.values(GRID_OBJECT_SHEET.frames);
		for (const [index, a] of frames.entries()) {
			expect(a.x + a.w).toBeLessThanOrEqual(GRID_OBJECT_SHEET.width);
			expect(a.y + a.h).toBeLessThanOrEqual(GRID_OBJECT_SHEET.height);
			for (const b of frames.slice(index + 1)) {
				const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
				expect(apart).toBe(true);
			}
		}
	});
});
