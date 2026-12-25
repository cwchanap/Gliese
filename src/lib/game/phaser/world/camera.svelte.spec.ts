import * as Phaser from 'phaser';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { questStateAt } from '$lib/game/core/quests.fixtures';
import { updatePreferences } from '$lib/game/i18n/store';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';

import { FieldCamera } from './camera';

/** Talking to Mira in the item shop, which scrolls in the smallest window: a bar that takes a
 * 25 px lift, on Phaser's own camera, since its follow smoothing decides where the view is drawn. */
function talkInTheShop() {
	const main = new Phaser.Cameras.Scene2D.Camera(0, 0, 640, 360);
	const dialogue: { session: object | null } = { session: {} };
	const player = { x: 416, y: 360 };
	const scene = {
		mapId: 'item-shop',
		run: { quests: questStateAt('collect-practice-spear') },
		player,
		dialogue,
		cameras: { main },
		scale: { on: () => {}, off: () => {} },
		renderOptions: {}
	} as unknown as WorldScene;
	const open = (lift?: number) => {
		const camera = new FieldCamera(scene, lift);
		camera.attach(832, 640);
		camera.setDialogueCovers([{ left: 22, right: 618, top: 200 }]);
		return camera;
	};
	/** One frame of the game: the scene's update, then the camera's own. Gives the view's top. */
	const frame = (camera: FieldCamera) => {
		camera.keepAboveDialogue(16);
		(main as unknown as { preRender: () => void }).preRender();
		return main.worldView.y;
	};
	return { open, frame, dialogue, player };
}

describe('FieldCamera on a map that scrolls', () => {
	beforeEach(() => updatePreferences({ motion: 'reduced' }));
	afterEach(() => updatePreferences({ motion: 'on' }));

	it('draws the lifted view on the first frame, and the plain one on the first after it closes', () => {
		const { open, frame, dialogue } = talkInTheShop();
		const camera = open();

		expect(frame(camera)).toBeCloseTo(205);
		expect(frame(camera)).toBeCloseTo(205);

		dialogue.session = null;
		expect(frame(camera)).toBeCloseTo(180);
	});

	it('still follows his steps smoothly', () => {
		const { open, frame, player } = talkInTheShop();
		const camera = open();
		frame(camera);

		player.y += 10;
		expect(frame(camera)).toBeCloseTo(205 + 10 * 0.14);
	});

	it('keeps the lifted view when the map is drawn again in place', () => {
		const { open, frame } = talkInTheShop();
		frame(open());

		expect(frame(open(25))).toBeCloseTo(205);
	});
});
