import { get } from 'svelte/store';

import { motionReduced } from '$lib/game/i18n/store';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { ensureCanvasTexture } from './canvas-texture';

const SHADOW_KEY = 'dream-shadow';
/** Above the fog, under the discovery glints. */
const SHADOW_DEPTH = 950;
/** `dream-charge` cuts to silence here. */
const CHARGE_MS = 1_500;
/** The camera starts to shake as the hooves reach him. */
const SHAKE_AT_MS = 950;
/** Where the shadow comes from and ends, as distances north of Grik and sizes in world px. */
const FAR = { north: 470, width: 280, height: 220 };
const NEAR = { north: 20, width: 1100, height: 860 };
/** The lumps of the shadow's mass: centre and radius as fractions of the texture. */
const LUMPS = [
	[0.5, 0.56, 0.42],
	[0.36, 0.44, 0.3],
	[0.66, 0.41, 0.27],
	[0.5, 0.32, 0.25],
	[0.27, 0.63, 0.22],
	[0.75, 0.65, 0.2]
] as const;

/**
 * The end of the dream: something huge and black comes out of the fog from the north. The story
 * does not say what it is, so it is only a soft mass, with no outline to read. It is on him when the
 * sound cuts, and stays over him until the white-out moves the story home and restarts the scene.
 * With reduced motion it only fades in where it would have arrived.
 */
export function playDreamCharge(scene: WorldScene) {
	const player = scene.player;
	if (!player) return;
	ensureCanvasTexture(scene, SHADOW_KEY, drawShadow);
	const still = get(motionReduced);
	const from = still ? NEAR : FAR;
	const shadow = scene.add
		.image(player.x, player.y - from.north, SHADOW_KEY)
		.setDisplaySize(from.width, from.height)
		.setDepth(SHADOW_DEPTH)
		.setAlpha(0);

	scene.tweens.add({ targets: shadow, alpha: 0.95, duration: still ? CHARGE_MS : 450 });
	if (!still) {
		scene.tweens.add({
			targets: shadow,
			y: player.y - NEAR.north,
			displayWidth: NEAR.width,
			displayHeight: NEAR.height,
			duration: CHARGE_MS,
			ease: 'Quad.easeIn'
		});
		scene.time.delayedCall(SHAKE_AT_MS, () =>
			scene.cameras.main.shake(CHARGE_MS - SHAKE_AT_MS, 0.01)
		);
	}
}

function drawShadow(context: CanvasRenderingContext2D, size: number) {
	for (const [x, y, radius] of LUMPS) {
		const gradient = context.createRadialGradient(
			x * size,
			y * size,
			0,
			x * size,
			y * size,
			radius * size
		);
		gradient.addColorStop(0, 'rgba(3, 2, 6, 0.95)');
		gradient.addColorStop(0.55, 'rgba(3, 2, 6, 0.75)');
		gradient.addColorStop(1, 'rgba(3, 2, 6, 0)');
		context.fillStyle = gradient;
		context.fillRect(0, 0, size, size);
	}
}
