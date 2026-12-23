import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';

const TEXTURE_SIZE = 512;

/** Registers a square texture drawn in code, once: it outlives scene restarts. */
export function ensureCanvasTexture(
	scene: WorldScene,
	key: string,
	draw: (context: CanvasRenderingContext2D, size: number) => void
) {
	if (typeof document === 'undefined' || scene.textures.exists(key)) return;
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = TEXTURE_SIZE;
	const context = canvas.getContext('2d');
	if (!context) return;
	draw(context, TEXTURE_SIZE);
	scene.textures.addCanvas(key, canvas);
}
