import { describe, expect, it } from 'vitest';

import { coveredHeroLift, fieldCameraZoom } from './field-camera';

describe('fieldCameraZoom', () => {
	it('keeps the default window and smaller ones at 1:1', () => {
		expect(fieldCameraZoom(1280, 720)).toBe(1);
		expect(fieldCameraZoom(1366, 768)).toBe(1);
		expect(fieldCameraZoom(640, 360)).toBe(1);
	});

	it('scales larger windows up so they frame about the same area', () => {
		expect(fieldCameraZoom(1600, 900)).toBe(1.25);
		expect(fieldCameraZoom(1920, 1080)).toBe(1.5);
		expect(fieldCameraZoom(2560, 1440)).toBe(2);
	});

	it('fits the tighter side, so wide and tall windows still frame the whole default view', () => {
		expect(fieldCameraZoom(2560, 1080)).toBe(1.5);
		expect(fieldCameraZoom(1920, 1600)).toBe(1.5);
	});

	it('falls back to 1:1 before the canvas has a size', () => {
		expect(fieldCameraZoom(0, 0)).toBe(1);
		expect(fieldCameraZoom(Number.NaN, 720)).toBe(1);
	});
});

describe('coveredHeroLift', () => {
	const house = { width: 704, height: 576 };
	const overworld = { width: 12288, height: 12288 };
	const view = { width: 1280, height: 720 };
	const bar = { left: 44, right: 1236, top: 516 };
	const lift = (overrides: Partial<Parameters<typeof coveredHeroLift>[0]>) =>
		coveredHeroLift({
			view,
			world: house,
			zoom: 1,
			hero: { x: 280, y: 432 },
			halfSize: 45,
			covers: [bar],
			...overrides
		});

	it('lifts a hero the dialogue hides in a house smaller than the window', () => {
		// On screen at y 504 (bottom edge 549), 33 px under the bar.
		expect(lift({})).toBe(33);
	});

	it('leaves a hero who already stands above it', () => {
		expect(lift({ hero: { x: 160, y: 224 } })).toBe(0);
	});

	it('never moves a hero in the middle of the screen, however tall the dialogue', () => {
		const tall = { left: 44, right: 1236, top: 100 };
		expect(lift({ world: overworld, hero: { x: 6000, y: 6000 }, covers: [tall] })).toBe(0);
	});

	it('lifts a hero held low by the foot of a large map', () => {
		// The camera stops at the map's edge, so he stands at y 660.
		expect(lift({ world: overworld, hero: { x: 6000, y: 12228 } })).toBe(660 + 45 - 516);
	});

	it('ignores a box that is not over him', () => {
		const choices = { left: 868, right: 1236, top: 300 };
		expect(lift({ covers: [choices] })).toBe(0);
	});

	it('measures in screen px when the camera is zoomed', () => {
		// A 1920×1080 window at 1.5: the house is centred and he stands at y 756.
		expect(
			lift({
				view: { width: 1920, height: 1080 },
				zoom: 1.5,
				covers: [{ left: 44, right: 1876, top: 800 }]
			})
		).toBe(756 + 67.5 - 800);
	});
});
