import { describe, expect, it } from 'vitest';

import { questStateAt } from '$lib/game/core/quests.fixtures';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';

import { playDreamCharge } from './charge';
import { WorldFog } from './fog';

/** A scene just real enough to draw on: it keeps every canvas registered as a texture. */
function drawingScene() {
	const canvases = new Map<string, HTMLCanvasElement>();
	const sprite: object = new Proxy({}, { get: () => () => sprite });
	const scene = {
		mapId: 'overworld',
		run: { quests: questStateAt('follow-the-fog') },
		player: { x: 0, y: 0 },
		cameras: { main: { width: 1280, height: 720, scrollX: 0, scrollY: 0, shake: () => {} } },
		textures: {
			exists: (key: string) => canvases.has(key),
			addCanvas: (key: string, canvas: HTMLCanvasElement) => canvases.set(key, canvas)
		},
		add: { image: () => sprite, tileSprite: () => sprite },
		tweens: { add: () => {} },
		time: { delayedCall: () => {} }
	} as unknown as WorldScene;
	return { scene, canvases };
}

/** Lays the fog, then drops its reduced-motion subscription. */
function drawFog(scene: WorldScene) {
	const fog = new WorldFog(scene);
	fog.refresh();
	fog.detach();
}

/** The opacity, 0 to 255, at a spot given as fractions of the texture. */
function alphaReader(canvas: HTMLCanvasElement) {
	const { width, height } = canvas;
	const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
	return (x: number, y: number) => {
		const column = Math.min(width - 1, Math.floor(x * width));
		const row = Math.min(height - 1, Math.floor(y * height));
		return data[(row * width + column) * 4 + 3]!;
	};
}

describe('the textures the dream draws in code', () => {
	it('leaves the haze clear on Grik and closes it at the edges', () => {
		const { scene, canvases } = drawingScene();
		drawFog(scene);

		const alpha = alphaReader(canvases.get('fog-haze')!);
		expect(alpha(0.5, 0.5)).toBe(0);
		expect([alpha(0, 0), alpha(1, 0), alpha(0, 1), alpha(1, 1)]).toEqual([255, 255, 255, 255]);
	});

	it('draws wisps with gaps that repeat without a seam', () => {
		const { scene, canvases } = drawingScene();
		drawFog(scene);

		const alpha = alphaReader(canvases.get('fog-wisps')!);
		const steps = Array.from({ length: 64 }, (_, index) => index / 64);
		const field = steps.flatMap((x) => steps.map((y) => alpha(x, y)));
		expect(Math.min(...field)).toBeLessThan(20);
		expect(Math.max(...field)).toBeGreaterThan(200);
		const seams = steps.flatMap((at) => [
			Math.abs(alpha(0, at) - alpha(1, at)),
			Math.abs(alpha(at, 0) - alpha(at, 1))
		]);
		expect(Math.max(...seams)).toBeLessThan(20);
	});

	it('draws the charging shadow as a dark mass with no hard edge', () => {
		const { scene, canvases } = drawingScene();
		playDreamCharge(scene);

		const alpha = alphaReader(canvases.get('dream-shadow')!);
		expect(alpha(0.5, 0.5)).toBeGreaterThan(240);
		const border = Array.from({ length: 65 }, (_, index) => index / 64).flatMap((at) => [
			alpha(at, 0),
			alpha(at, 1),
			alpha(0, at),
			alpha(1, at)
		]);
		expect(Math.max(...border)).toBeLessThan(20);
	});
});
