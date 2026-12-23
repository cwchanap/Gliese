import type * as Phaser from 'phaser';

import { fogFor } from '$lib/game/content/lighting';
import { getStagedProgress } from '$lib/game/core/quests';
import { motionReduced } from '$lib/game/i18n/store';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { ensureCanvasTexture } from './canvas-texture';

const WISPS_KEY = 'fog-wisps';
const HAZE_KEY = 'fog-haze';
/** A pale colour before the dream's cold grade, which turns it blue-grey. */
const FOG_RGB = '250, 240, 165';
/** Above the tree crowns, under the discovery glints, so the signs stay bright. */
const FOG_DEPTH = 900;
/** How far the wisps run past the view, so a camera shake never shows their edge. */
const MARGIN = 64;
/** Wisps are drawn out sideways, like fog banks. */
const WISP_SCALE = { x: 2.5, y: 1.5 };
/** Drift in world px a second. */
const DRIFT = { x: 16, y: 5 };
/** The least width of the haze around Grik in world px: it covers the view wherever he is in it. */
const HAZE_SIZE = 3_072;
/** Around Grik the haze is clear up to the first radius and closed from the second (world px). */
const CLEARING = { clear: 180, closed: 580 };
const FOG_ALPHA = { light: { wisps: 0.28, haze: 0 }, thick: { wisps: 0.3, haze: 0.9 } };

/**
 * The dream's fog, made in code: a drifting sheet of wisps over the whole view and, once it is
 * thick, a haze that closes in around Grik. Both lie over the canopy.
 */
export class WorldFog {
	private wisps: Phaser.GameObjects.TileSprite | null = null;
	private haze: Phaser.GameObjects.Image | null = null;
	private still = false;
	private driftMs = 0;
	private clockMs = 0;
	private unsubscribe: () => void;

	constructor(private readonly scene: WorldScene) {
		this.unsubscribe = motionReduced.subscribe((reduced) => (this.still = reduced));
	}

	/** Lays, thickens or clears the fog for this map at this point of the story. */
	refresh() {
		const { scene } = this;
		const level = fogFor(scene.mapId, getStagedProgress(scene.run.quests));
		if (!level) {
			this.wisps?.destroy();
			this.haze?.destroy();
			this.wisps = this.haze = null;
			return;
		}
		const alpha = FOG_ALPHA[level];
		this.wisps ??= this.createWisps();
		this.wisps.setAlpha(alpha.wisps);
		if (alpha.haze) {
			this.haze ??= this.createHaze();
			this.haze.setAlpha(alpha.haze);
		} else {
			this.haze?.destroy();
			this.haze = null;
		}
		this.update(this.clockMs);
	}

	/** Keeps the wisps over the view and the clearing on Grik. They drift with the field clock. */
	update(clockMs: number) {
		if (!this.still) this.driftMs += clockMs - this.clockMs;
		this.clockMs = clockMs;
		const { wisps, haze } = this;
		if (!wisps) return;

		const camera = this.scene.cameras.main;
		const width = camera.width + MARGIN * 2;
		const height = camera.height + MARGIN * 2;
		if (wisps.width !== width || wisps.height !== height) {
			wisps.setSize(width, height);
			wisps.setPosition(camera.width / 2, camera.height / 2);
		}
		// The sheet is fixed to the screen; its pattern is fixed to the world, then drifts.
		const seconds = this.driftMs / 1_000;
		wisps.setTilePosition(
			(camera.scrollX - MARGIN - seconds * DRIFT.x) / WISP_SCALE.x,
			(camera.scrollY - MARGIN - seconds * DRIFT.y) / WISP_SCALE.y
		);

		const player = this.scene.player;
		if (!haze || !player) return;
		haze.setPosition(player.x, player.y);
	}

	/** Stops listening; the scene destroys the sheets itself when it restarts or shuts down. */
	detach() {
		this.unsubscribe();
	}

	private createWisps() {
		ensureCanvasTexture(this.scene, WISPS_KEY, drawWisps);
		return this.scene.add
			.tileSprite(0, 0, 1, 1, WISPS_KEY)
			.setScrollFactor(0)
			.setDepth(FOG_DEPTH)
			.setTileScale(WISP_SCALE.x, WISP_SCALE.y);
	}

	private createHaze() {
		ensureCanvasTexture(this.scene, HAZE_KEY, drawHaze);
		const camera = this.scene.cameras.main;
		const zoom = camera.zoomX > 0 ? camera.zoomX : 1;
		const size = hazeSize(camera.width / zoom, camera.height / zoom);
		return this.scene.add.image(0, 0, HAZE_KEY).setDisplaySize(size, size).setDepth(FOG_DEPTH);
	}
}

function hazeSize(viewWidth: number, viewHeight: number) {
	return Math.max(HAZE_SIZE, 2 * Math.hypot(viewWidth, viewHeight));
}

/** Seamless value noise, thinned so the ground shows between the banks. */
function drawWisps(context: CanvasRenderingContext2D, size: number) {
	const octaves = [
		{ cells: 4, weight: 0.55 },
		{ cells: 8, weight: 0.3 },
		{ cells: 16, weight: 0.15 }
	].map((octave, index) => ({ ...octave, values: seededValues(octave.cells ** 2, index + 1) }));
	const image = context.createImageData(size, size);
	const [red, green, blue] = FOG_RGB.split(',').map(Number);
	const smooth = (t: number) => t * t * (3 - 2 * t);

	for (let y = 0; y < size; y += 1) {
		for (let x = 0; x < size; x += 1) {
			let noise = 0;
			for (const { cells, weight, values } of octaves) {
				const u = (x / size) * cells;
				const v = (y / size) * cells;
				const column = Math.floor(u);
				const row = Math.floor(v);
				const tx = smooth(u - column);
				const ty = smooth(v - row);
				const at = (i: number, j: number) => values[(j % cells) * cells + (i % cells)]!;
				const top = at(column, row) * (1 - tx) + at(column + 1, row) * tx;
				const bottom = at(column, row + 1) * (1 - tx) + at(column + 1, row + 1) * tx;
				noise += (top * (1 - ty) + bottom * ty) * weight;
			}
			const density = smooth(Math.min(1, Math.max(0, (noise - 0.3) / 0.4)));
			image.data.set([red!, green!, blue!, density * 255], (y * size + x) * 4);
		}
	}
	context.putImageData(image, 0, 0);
}

/** `count` numbers in 0..1 that are the same every run (mulberry32). */
function seededValues(count: number, seed: number): number[] {
	let state = seed;
	return Array.from({ length: count }, () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), state | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
	});
}

/** A clear middle that closes to solid fog, drawn at the haze's least size. */
function drawHaze(context: CanvasRenderingContext2D, size: number) {
	const middle = size / 2;
	const texels = size / HAZE_SIZE;
	const gradient = context.createRadialGradient(
		middle,
		middle,
		CLEARING.clear * texels,
		middle,
		middle,
		CLEARING.closed * texels
	);
	gradient.addColorStop(0, `rgba(${FOG_RGB}, 0)`);
	gradient.addColorStop(0.5, `rgba(${FOG_RGB}, 0.6)`);
	gradient.addColorStop(1, `rgba(${FOG_RGB}, 1)`);
	context.fillStyle = gradient;
	context.fillRect(0, 0, size, size);
}
