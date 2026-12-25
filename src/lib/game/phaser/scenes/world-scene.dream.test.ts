import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { anchorPoint } from '$lib/game/content/maps/overworld/world';
import { homeBedside } from '$lib/game/content/player';
import { questStateAt } from '$lib/game/core/quests.fixtures';
import type { SaveState } from '$lib/game/save/save-state';
import type { HudCommand, HudState } from '$lib/game/ui-bridge/events';
import { phaserState } from './test-harness/phaser-mock';
import { localeState, storyClientMock } from './test-harness/module-mocks';
import {
	setUpWorldScene,
	tearDownWorldScene,
	flushStoryDialogue
} from './test-harness/scene-harness';

// vitest hoists `vi.mock` only within the file that calls it, so every scene test file repeats
// these calls. The factories and the state they share with the tests live in ./test-harness.
vi.mock('phaser', async () => (await import('./test-harness/phaser-mock')).phaserModule());
vi.mock('$lib/game/story/client', async (importOriginal) =>
	(await import('./test-harness/module-mocks')).storyClientModule(importOriginal)
);
vi.mock('@tauri-apps/plugin-fs', async () =>
	(await import('./test-harness/module-mocks')).tauriFsModule()
);
vi.mock('$lib/game/i18n/store', async () =>
	(await import('./test-harness/module-mocks')).i18nStoreModule()
);
vi.mock('$lib/game/i18n/translate', async () =>
	(await import('./test-harness/module-mocks')).i18nTranslateModule()
);
vi.mock('$lib/game/i18n/content', async () =>
	(await import('./test-harness/module-mocks')).i18nContentModule()
);
vi.mock('$lib/game/content/backgrounds/map-background-registry', async () =>
	(await import('./test-harness/module-mocks')).mapBackgroundRegistryModule()
);

type FadeCamera = {
	once?: (event: string, callback: () => void) => void;
	fadeOut?: (...args: number[]) => void;
	fadeIn?: (...args: number[]) => void;
};

describe('WorldScene in the dream hunt', () => {
	beforeEach(setUpWorldScene);
	afterEach(tearDownWorldScene);

	/** The dream at `objectiveId`, with Grik standing at `at`. */
	async function dreamScene(
		objectiveId: string,
		at: { x: number; y: number },
		quests = questStateAt(objectiveId)
	) {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudState = vi.spyOn(events, 'emitHudState');
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			dialogue: { session: unknown };
			handleHudCommand: (command: HudCommand) => void;
		};
		const save = createNewSaveState();

		scene.create({
			saveState: {
				...save,
				player: { ...save.player, ...at },
				quests
			}
		});
		Object.assign(phaserState.playerMarker, at);

		return {
			WorldScene,
			scene,
			sceneState,
			lastHud: () => emitHudState.mock.calls.at(-1)![0] as HudState,
			closeDialogue() {
				for (let line = 0; sceneState.dialogue.session && line < 64; line += 1) {
					sceneState.handleHudCommand({ type: 'dialogue-advance' });
				}
			}
		};
	}

	it('tells the HUD what the interact key would reach', async () => {
		const { scene, lastHud } = await dreamScene('read-the-land', anchorPoint('dream-sign-web'));

		scene.update(0, 16);
		expect(lastHud().inReach).toBe('dream-sign-web');

		Object.assign(phaserState.playerMarker, anchorPoint('dream-start'));
		scene.update(16, 16);
		expect(lastHud().inReach).toBeNull();
	});

	it('draws Drogg, and only Drogg, lying down on the rise', async () => {
		await dreamScene('rest-on-the-rise', anchorPoint('dream-rise-wake'));

		const turned = phaserState.imageMarkers
			.filter((marker) => marker.setAngle.mock.calls.length > 0)
			.map((marker) => [marker.frame, ...marker.setAngle.mock.calls[0]!]);
		expect(turned).toEqual([['droggNpc', -90]]);
	});

	const droggAngle = () =>
		phaserState.imageMarkers
			.find((marker) => marker.frame === 'droggNpc')!
			.setAngle.mock.calls.at(-1)![0];

	it('stands Drogg up while a queued scene plays and lays him down once the field is clear', async () => {
		const quests = {
			...questStateAt('rest-on-the-rise'),
			pendingEffects: [{ type: 'play-scene' as const, sceneId: 'prologue.dream-after-wolf' }]
		};
		const { scene, closeDialogue } = await dreamScene(
			'rest-on-the-rise',
			anchorPoint('dream-rise-wake'),
			quests
		);
		expect(droggAngle()).toBe(0);

		scene.update(0, 16);
		await flushStoryDialogue();
		scene.update(16, 16);
		expect(droggAngle()).toBe(0);

		closeDialogue();
		scene.update(32, 16);
		expect(droggAngle()).toBe(-90);
	});

	it('leaves Drogg lying when the queued scene waits behind a move', async () => {
		const { homeBedside } = await import('$lib/game/content/player');
		await dreamScene('rest-on-the-rise', anchorPoint('dream-rise-wake'), {
			...questStateAt('rest-on-the-rise'),
			pendingEffects: [
				{ type: 'move-player' as const, ...homeBedside },
				{ type: 'play-scene' as const, sceneId: 'prologue.opening' }
			]
		});

		expect(droggAngle()).toBe(-90);
	});

	it('leaves Drogg asleep when his own talk opens, until the scene after it', async () => {
		const drogg = anchorPoint('dream-drogg-rise');
		const { scene, sceneState, closeDialogue } = await dreamScene('wake-drogg', {
			x: drogg.x,
			y: drogg.y + 24
		});

		phaserState.interactKeys.e.justDown = true;
		scene.update(0, 16);
		await flushStoryDialogue();
		scene.update(16, 16);
		expect(sceneState.dialogue.session).not.toBeNull();
		expect(droggAngle()).toBe(-90);

		closeDialogue();
		scene.update(32, 16);
		expect(droggAngle()).toBe(0);
	});

	const wisps = () => phaserState.tileSpriteMarkers;
	const hazes = () => phaserState.imageMarkers.filter((marker) => marker.texture === 'fog-haze');

	it('lays a light fog over the hunt and closes it round Grik once he is alone', async () => {
		await dreamScene('face-the-wolf', anchorPoint('dream-start'));
		expect(wisps()).toHaveLength(1);
		expect(hazes()).toHaveLength(0);
		const lightAlpha = wisps()[0]!.alpha!;

		phaserState.reset();
		await dreamScene('find-father-and-drogg', anchorPoint('dream-rise-wake'));
		expect(wisps()[0]!.alpha).toBeGreaterThan(lightAlpha);
		expect(hazes()).toHaveLength(1);
	});

	it.each([
		['drifts the fog with the field clock', false],
		['holds the fog still with reduced motion', true]
	])('%s', async (_, reduced) => {
		localeState.motionReduced = reduced;
		const { scene } = await dreamScene('face-the-wolf', anchorPoint('dream-start'));
		scene.update(0, 100);
		const before = wisps()[0]!.tilePositionX;

		scene.update(100, 100);

		expect(wisps()[0]!.tilePositionX === before).toBe(reduced);
	});

	it.each([
		['rushes a shadow at Grik and shakes the camera as the charge sounds', false],
		['only fades the shadow in with reduced motion', true]
	])('%s', async (_, reduced) => {
		localeState.motionReduced = reduced;
		const quests = questStateAt('follow-the-fog');
		const { scene } = await dreamScene('follow-the-fog', anchorPoint('dream-start'), {
			...quests,
			pendingEffects: [{ type: 'play-scene', sceneId: 'prologue.dream-charge' }]
		});
		const tweens = (scene as unknown as { tweens: { add: ReturnType<typeof vi.fn> } }).tweens;

		scene.update(0, 16);
		await flushStoryDialogue();

		const shadow = phaserState.imageMarkers.find((marker) => marker.texture === 'dream-shadow')!;
		expect(shadow.y).toBeLessThan(anchorPoint('dream-start').y);
		expect(shadow.destroy).not.toHaveBeenCalled();
		const moved = tweens.add.mock.calls.some(
			([config]) => config.targets === shadow && config.y !== undefined
		);
		expect(moved).toBe(!reduced);
		expect(phaserState.mainCamera.shake.mock.calls).toHaveLength(reduced ? 0 : 1);
	});

	it('keeps the dream on screen when a run is continued before the white-out', async () => {
		const audio = await import('$lib/game/phaser/audio');
		const setMusic = vi.spyOn(audio, 'setMusic');
		const { applyQuestEvent } = await import('$lib/game/core/quests');
		const quests = applyQuestEvent({
			state: questStateAt('follow-the-fog'),
			event: { type: 'inspect', discoveryId: 'dream-ending' }
		}).state;

		try {
			const { lastHud } = await dreamScene('follow-the-fog', anchorPoint('dream-ending'), quests);

			// The morning's quest is current, but the trail, its sound and its map have not moved.
			expect(setMusic.mock.calls.at(-1)![1]).toBeNull();
			expect(lastHud().areaMap.terrainOverlays).toContain('wildwood-north-dream');
			expect(lastHud().areaMap.markers.filter((marker) => marker.kind === 'quest')).toEqual([]);
		} finally {
			setMusic.mockRestore();
		}
	});

	it('ends in the fog by itself: three quiet scenes, then a white fade to the bedside', async () => {
		const audio = await import('$lib/game/phaser/audio');
		const playSfx = vi.spyOn(audio, 'playSfx');
		const camera = phaserState.mainCamera as unknown as FadeCamera;
		const original = { once: camera.once, fadeOut: camera.fadeOut, fadeIn: camera.fadeIn };
		let onFadeComplete: (() => void) | undefined;
		camera.once = (event, callback) => {
			if (event === 'camerafadeoutcomplete') onFadeComplete = callback;
		};
		camera.fadeOut = vi.fn();
		camera.fadeIn = vi.fn();

		try {
			const ending = anchorPoint('dream-ending');
			const { WorldScene, scene, lastHud, closeDialogue } = await dreamScene('follow-the-fog', {
				x: ending.x,
				y: ending.y + 200
			});
			const { STORY_FADE_MS } = await import('$lib/game/phaser/world/camera');
			const { getStagedProgress } = await import('$lib/game/core/quests');

			scene.update(0, 16);
			expect(lastHud().quests.main?.questId).toBe('prologue-dream-hunt');
			expect(storyClientMock.getStoryScene).not.toHaveBeenCalled();

			// No key: walking into the circle is enough.
			Object.assign(phaserState.playerMarker, { x: ending.x, y: ending.y + 100 });
			for (let frame = 1; !onFadeComplete && frame <= 8; frame += 1) {
				scene.update(frame * 16, 16);
				await flushStoryDialogue();
				// The morning's quest is already current: none of it shows on the trail.
				expect(lastHud().quests.main).toBeNull();
				closeDialogue();
			}

			expect(storyClientMock.getStoryScene.mock.calls.map(([request]) => request.sceneId)).toEqual([
				'prologue.dream-silence',
				'prologue.dream-horn',
				'prologue.dream-charge'
			]);
			const cues = playSfx.mock.calls.map(([, key]) => key);
			expect(cues).toEqual(expect.arrayContaining(['war-horn', 'dream-charge']));
			expect(cues).not.toContain('quest-complete');
			expect(camera.fadeOut).toHaveBeenCalledWith(
				STORY_FADE_MS,
				255,
				255,
				255,
				expect.any(Function)
			);

			// Mid-fade the move is still owed: a save keeps it, and the field is still the dream's.
			const midFade = scene.saves.buildSaveState().quests;
			expect(midFade.pendingEffects[0]).toMatchObject({ type: 'move-player', fade: 'white' });
			expect(getStagedProgress(midFade).questId).toBe('prologue-dream-hunt');
			expect(scene.saves.buildSaveState().mapExploration).toHaveProperty('overworld');

			onFadeComplete!();
			const payload = vi.mocked(scene.scene.restart).mock.calls.at(-1)![0]!;
			expect(payload).toMatchObject({
				reason: 'story-move',
				fade: 'white',
				status: null,
				saveState: { mapId: homeBedside.mapId, player: { x: homeBedside.x, y: homeBedside.y } }
			});
			const { saveState } = payload as { saveState: SaveState };
			expect(saveState.quests.pendingEffects.map((effect) => effect.type)).not.toContain(
				'move-player'
			);
			// Waking forgets what was walked in the dream.
			expect(saveState.mapExploration).toEqual({});

			new WorldScene().create(payload);
			expect(camera.fadeIn).toHaveBeenCalledWith(
				STORY_FADE_MS,
				255,
				255,
				255,
				expect.any(Function)
			);
		} finally {
			Object.assign(camera, original);
			playSfx.mockRestore();
		}
	});
});
