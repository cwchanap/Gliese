import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { maps } from '$lib/game/content/maps';
import type { SaveState } from '$lib/game/save/save-state';
import type { HudCommand } from '$lib/game/ui-bridge/events';
import { overworldMap } from '$lib/game/content/maps/overworld/map';
import { phaserState } from './test-harness/phaser-mock';
import {
	setUpWorldScene,
	tearDownWorldScene,
	mottApproach,
	lodgeKeeperApproach,
	installLocationSearch,
	flushStoryDialogue,
	registerSceneSupportTestMap,
	createSlotCaptureStorage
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

describe('WorldScene', () => {
	beforeEach(setUpWorldScene);
	afterEach(tearDownWorldScene);

	function registerAreaMapRevealTestMap() {
		maps['area-map-reveal-test'] = {
			id: 'area-map-reveal-test',
			width: 30,
			height: 12,
			spawnDirection: 'right',
			spawn: { x: 340, y: 320 },
			transitions: []
		};
	}

	it('mutates fog exploration in memory on movement but writes no save', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const slots = await import('$lib/game/save/slots');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			saves: {
				buildSaveState: () => {
					mapExploration: Record<string, string[]>;
				};
			};
		};
		const memoryStorage = {
			getItem: vi.fn(() => null),
			removeItem: vi.fn(),
			setItem: vi.fn()
		};
		registerAreaMapRevealTestMap();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({
				saveState: {
					...createMorningSaveState(),
					mapId: 'area-map-reveal-test',
					player: { ...createMorningSaveState().player, x: 340, y: 320 },
					mapExploration: {}
				}
			});
			memoryStorage.setItem.mockClear();

			phaserState.cursorKeys.right.isDown = true;
			scene.update(0, 1_000);

			// Exploration mutated in memory and republished, but no autosave.
			expect(memoryStorage.setItem).not.toHaveBeenCalled();
			expect(slots.loadSaveSlots(memoryStorage).slots[0]).toBeNull();
			expect(sceneState.saves.buildSaveState().mapExploration['area-map-reveal-test']).toContain(
				'5,2'
			);
			expect(emitHudStateSpy).toHaveBeenLastCalledWith(
				expect.objectContaining({
					areaMap: expect.objectContaining({
						revealedCells: expect.arrayContaining(['5,2'])
					})
				})
			);
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	it('autosaves the arrival state after a completed map transition', async () => {
		const slots = await import('$lib/game/save/slots');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();
		registerSceneSupportTestMap();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({ mapId: 'scene-support-test' });
			// Boot-time autosave lands after the first render (Phaser RENDER event, thumbnail timing).
			scene.events.emit('render');
			Object.assign(phaserState.playerMarker, { x: 320, y: 96 });
			scene.update(0, 16);

			expect(scene.scene.restart).toHaveBeenCalledWith({
				saveState: expect.objectContaining({ mapId: 'hero-house' }),
				reason: 'transition'
			});

			const restartPayload = vi.mocked(scene.scene.restart).mock.calls.at(-1)?.[0];
			if (!restartPayload) throw new Error('Expected transition restart payload');

			const autosaveAfterBoot = slots.loadSaveSlots(memoryStorage).slots[0];
			expect(autosaveAfterBoot?.state.mapId).toBe('scene-support-test');

			// The arrival scene rewrites the autosave slot with the arrival state.
			const arrivalScene = new WorldScene();
			arrivalScene.create(restartPayload);
			arrivalScene.events.emit('render');

			const autosave = slots.loadSaveSlots(memoryStorage).slots[0];
			expect(autosave?.kind).toBe('autosave');
			expect(autosave?.state.mapId).toBe('hero-house');
			expect(memoryStorage.setItem).toHaveBeenCalledTimes(2);
			expect(memoryStorage.setItem).toHaveBeenCalledWith(
				slots.SAVE_SLOTS_STORAGE_KEY,
				expect.any(String)
			);
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	it('writes Slot 0 when a new run becomes ready, with Grik on the dream trail', async () => {
		const slots = await import('$lib/game/save/slots');
		const { dreamStart } = await import('$lib/game/content/player');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({ reason: 'new', saveState: null });
			// Boot-time autosave lands after the first render (Phaser RENDER event, thumbnail timing).
			scene.events.emit('render');

			expect(memoryStorage.setItem).toHaveBeenCalledTimes(1);
			expect(memoryStorage.setItem).toHaveBeenCalledWith(
				slots.SAVE_SLOTS_STORAGE_KEY,
				expect.any(String)
			);
			const autosave = slots.loadSaveSlots(memoryStorage).slots[0];
			expect(autosave?.kind).toBe('autosave');
			expect(autosave?.state.mapId).toBe(dreamStart.mapId);
			expect(autosave?.state.player).toMatchObject({ x: dreamStart.x, y: dreamStart.y });
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	it('never writes save slots during a ?startMap= dev run', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const restoreLocation = installLocationSearch('?startMap=overworld');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({ reason: 'new', saveState: null });
			scene.events.emit('render');
			(scene as unknown as { handleHudCommand: (command: HudCommand) => void }).handleHudCommand({
				type: 'save-slot',
				slot: 1
			});

			expect(memoryStorage.setItem).not.toHaveBeenCalled();
			expect(emitHudStateSpy).toHaveBeenLastCalledWith(
				expect.objectContaining({ status: 'Could not save' })
			);
		} finally {
			emitHudStateSpy.mockRestore();
			restoreLocation();
			storage.setSaveStorage(undefined);
		}
	});

	it('never writes save slots when boot data disables writes for a diagnostics fallback run', async () => {
		const slots = await import('$lib/game/save/slots');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			const { createMorningSaveState } = await import('$lib/game/save/save-state');
			scene.create({ reason: 'new', saveState: null, saveWritesDisabled: true });
			scene.events.emit('render');
			// World restarts omit the boot-only marker; the scene-level guard must
			// outlive them or the first transition would replace the protected slot.
			scene.create({ reason: 'transition', saveState: createMorningSaveState() });
			scene.events.emit('render');
			(scene as unknown as { handleHudCommand: (command: HudCommand) => void }).handleHudCommand({
				type: 'save-slot',
				slot: 1
			});

			expect(memoryStorage.setItem).not.toHaveBeenCalled();
			expect(slots.loadSaveSlots(memoryStorage).slots).toEqual([null, null, null]);
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	it('keeps saving when ?startMap= names no registered map', async () => {
		const slots = await import('$lib/game/save/slots');
		const restoreLocation = installLocationSearch('?startMap=nowhere');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({ reason: 'new', saveState: null });
			scene.events.emit('render');
			(scene as unknown as { handleHudCommand: (command: HudCommand) => void }).handleHudCommand({
				type: 'save-slot',
				slot: 1
			});

			await vi.waitFor(() => {
				const saved = slots.loadSaveSlots(memoryStorage).slots;
				expect(saved[0]?.kind).toBe('autosave');
				expect(saved[1]?.kind).toBe('manual');
			});
		} finally {
			restoreLocation();
			storage.setSaveStorage(undefined);
		}
	});

	it('persists elapsed wall-clock playtime and the save timestamp in slot records', async () => {
		const slots = await import('$lib/game/save/slots');
		const { resetPlaytime } = await import('$lib/game/save/playtime');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-09-04T12:00:00.000Z'));
		try {
			resetPlaytime();
			scene.create({ reason: 'new', saveState: null });
			scene.events.emit('render');

			vi.advanceTimersByTime(96_000);
			(scene as unknown as { handleHudCommand: (command: HudCommand) => void }).handleHudCommand({
				type: 'save-slot',
				slot: 1
			});

			const saved = slots.loadSaveSlots(memoryStorage).slots;
			expect(saved[0]).toMatchObject({
				kind: 'autosave',
				savedAt: '2026-09-04T12:00:00.000Z',
				playtimeSeconds: 0
			});
			expect(saved[1]).toMatchObject({
				kind: 'manual',
				savedAt: '2026-09-04T12:01:36.000Z',
				playtimeSeconds: 96
			});
		} finally {
			vi.useRealTimers();
			resetPlaytime();
			storage.setSaveStorage(undefined);
		}
	});

	it('accumulates resumed playtime from the persisted base without double-counting', async () => {
		const slots = await import('$lib/game/save/slots');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { resetPlaytime } = await import('$lib/game/save/playtime');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-09-04T12:00:00.000Z'));
		try {
			resetPlaytime(96);
			scene.create({ reason: 'resume', saveState: createMorningSaveState() });
			scene.events.emit('render');

			vi.advanceTimersByTime(30_000);
			(scene as unknown as { handleHudCommand: (command: HudCommand) => void }).handleHudCommand({
				type: 'save-slot',
				slot: 1
			});

			expect(slots.loadSaveSlots(memoryStorage).slots[1]?.playtimeSeconds).toBe(126);
		} finally {
			vi.useRealTimers();
			resetPlaytime();
			storage.setSaveStorage(undefined);
		}
	});

	it('leaves the playtime tracker on the real clock for subsequent slot writes', async () => {
		const slots = await import('$lib/game/save/slots');
		const { getPlaytimeSeconds } = await import('$lib/game/save/playtime');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({ reason: 'new', saveState: null });
			scene.events.emit('render');
			(scene as unknown as { handleHudCommand: (command: HudCommand) => void }).handleHudCommand({
				type: 'save-slot',
				slot: 1
			});

			const saved = slots.loadSaveSlots(memoryStorage).slots;
			expect(getPlaytimeSeconds()).toBeGreaterThanOrEqual(0);
			expect(getPlaytimeSeconds()).toBeLessThan(3_600);
			expect(saved[0]?.playtimeSeconds).toBeLessThan(3_600);
			expect(saved[1]?.playtimeSeconds).toBeLessThan(3_600);
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	it('reports save failure on the HUD when the adapter flush does not confirm the write', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = {
			...createSlotCaptureStorage(),
			flush: vi.fn(async () => false)
		};

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({ reason: 'new', saveState: null });
			scene.events.emit('render');
			emitHudStateSpy.mockClear();

			(scene as unknown as { handleHudCommand: (command: HudCommand) => void }).handleHudCommand({
				type: 'save-slot',
				slot: 1
			});
			await vi.waitFor(() => {
				expect(emitHudStateSpy).toHaveBeenLastCalledWith(
					expect.objectContaining({ status: 'Could not save' })
				);
			});
		} finally {
			emitHudStateSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('reports save failure on the HUD when the manual slot write fails', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		// A valid empty envelope on read, a hard failure on write: the quota
		// retry also fails, so writeSaveSlot throws through to the HUD status.
		const memoryStorage = {
			getItem: vi.fn(() => JSON.stringify({ version: 1, slots: [null, null, null] })),
			removeItem: vi.fn(),
			setItem: vi.fn(() => {
				throw new DOMException('quota exceeded', 'QuotaExceededError');
			})
		};

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({ reason: 'new', saveState: null });
			emitHudStateSpy.mockClear();

			(scene as unknown as { handleHudCommand: (command: HudCommand) => void }).handleHudCommand({
				type: 'save-slot',
				slot: 1
			});
			await vi.waitFor(() => {
				expect(emitHudStateSpy).toHaveBeenLastCalledWith(
					expect.objectContaining({ status: 'Could not save' })
				);
			});
		} finally {
			emitHudStateSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('defers the autosave write to the renderer post-render tick for the thumbnail', async () => {
		const slots = await import('$lib/game/save/slots');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);

		// Give the mocked renderer a post-render hook so the scene has to wait
		// for a completed frame before writing — the contract that replaces
		// preserveDrawingBuffer.
		const postrenderCallbacks: Array<() => void> = [];
		const rendererOnce = vi.fn((event: string, callback: () => void) => {
			if (event === 'postrender') postrenderCallbacks.push(callback);
		});
		const renderer = phaserState.renderer as { once?: unknown };
		const originalOnce = renderer.once;
		renderer.once = rendererOnce;
		try {
			scene.create({ reason: 'new', saveState: null });
			scene.events.emit('render');

			expect(rendererOnce).toHaveBeenCalledWith('postrender', expect.any(Function));
			expect(memoryStorage.setItem).not.toHaveBeenCalled();

			for (const callback of postrenderCallbacks.splice(0)) {
				callback();
			}

			expect(memoryStorage.setItem).toHaveBeenCalledWith(
				slots.SAVE_SLOTS_STORAGE_KEY,
				expect.any(String)
			);
		} finally {
			renderer.once = originalOnce;
			storage.setSaveStorage(undefined);
		}
	});

	it('still writes the autosave after a same-update scene switch, without capturing the foreign canvas', async () => {
		const slots = await import('$lib/game/save/slots');
		const thumbnail = await import('$lib/game/save/thumbnail');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);

		const postrenderCallbacks: Array<() => void> = [];
		const rendererOnce = vi.fn((event: string, callback: () => void) => {
			if (event === 'postrender') postrenderCallbacks.push(callback);
		});
		const renderer = phaserState.renderer as { once?: unknown };
		const originalOnce = renderer.once;
		renderer.once = rendererOnce;
		const captureSpy = vi
			.spyOn(thumbnail, 'captureSaveThumbnail')
			.mockReturnValue('data:image/jpeg;base64,QUJD');
		const sceneInternals = scene as unknown as {
			saves: {
				writeAutosave: (state: unknown) => void;
				buildSaveState: () => never;
			};
		};
		try {
			scene.create({ reason: 'new', saveState: null });
			scene.events.emit('render');
			expect(postrenderCallbacks.length).toBe(1);

			// The battle scene took over before this frame rendered: WorldScene
			// queued the autosave, then startBattle shut it down in the same update.
			scene.events.emit('shutdown');

			for (const callback of postrenderCallbacks.splice(0)) {
				callback();
			}

			// The autosave must still land ...
			expect(memoryStorage.setItem).toHaveBeenCalledWith(
				slots.SAVE_SLOTS_STORAGE_KEY,
				expect.any(String)
			);
			// ... but the canvas — now owned by the battle scene — must not be
			// captured, and its per-map cache must not be poisoned.
			expect(captureSpy).not.toHaveBeenCalled();

			// Control: with the scene alive, the same deferred write captures.
			sceneInternals.saves.writeAutosave(sceneInternals.saves.buildSaveState());
			for (const callback of postrenderCallbacks.splice(0)) {
				callback();
			}
			expect(captureSpy).toHaveBeenCalledTimes(1);
		} finally {
			captureSpy.mockRestore();
			renderer.once = originalOnce;
			storage.setSaveStorage(undefined);
		}
	});

	it('does not serialize the save state for commands that cannot mutate it', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({ reason: 'new', saveState: null });
			scene.events.emit('render');

			const sceneState = scene as unknown as {
				handleHudCommand: (command: HudCommand) => void;
			};
			const stringifySpy = vi.spyOn(JSON, 'stringify');
			try {
				// pause/resume only flip runtime flags — no save payload can
				// change, so the before/after serialization must not run.
				sceneState.handleHudCommand({ type: 'pause-game' });
				sceneState.handleHudCommand({ type: 'resume-game' });
				expect(stringifySpy).not.toHaveBeenCalled();
			} finally {
				stringifySpy.mockRestore();
			}
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	it('reuses the slot thumbnail while the map is unchanged', async () => {
		const slots = await import('$lib/game/save/slots');
		const thumbnail = await import('$lib/game/save/thumbnail');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		const captureSpy = vi
			.spyOn(thumbnail, 'captureSaveThumbnail')
			.mockReturnValue('data:image/jpeg;base64,AAAA');
		try {
			scene.create({
				reason: 'new',
				saveState: null
			});
			scene.events.emit('render');

			// A second autosave on the same map reuses the capture instead of
			// re-encoding the canvas on the game loop.
			const sceneState = scene as unknown as {
				handleHudCommand: (command: HudCommand) => void;
				run: {
					inventory: { stacks: Array<{ itemId: string; quantity: number }> };
					playerProgress: { hp: number };
				};
			};
			sceneState.run.playerProgress.hp = 1;
			sceneState.run.inventory.stacks.push({ itemId: 'field-potion', quantity: 1 });
			sceneState.handleHudCommand({ type: 'use-item', itemId: 'field-potion' });

			expect(memoryStorage.setItem).toHaveBeenCalledTimes(2);
			expect(captureSpy).toHaveBeenCalledTimes(1);
			expect(slots.loadSaveSlots(memoryStorage).slots[0]?.thumbnail).toBe(
				'data:image/jpeg;base64,AAAA'
			);
		} finally {
			captureSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('saves at once on a story move, and takes the preview when the fade has cleared', async () => {
		const slots = await import('$lib/game/save/slots');
		const storage = await import('$lib/game/save/storage');
		const thumbnail = await import('$lib/game/save/thumbnail');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);
		const captureSpy = vi
			.spyOn(thumbnail, 'captureSaveThumbnail')
			.mockReturnValue('data:image/jpeg;base64,AAAA');
		const camera = phaserState.mainCamera as unknown as Record<string, unknown>;
		const original = { once: camera.once, fadeIn: camera.fadeIn, fadeEffect: camera.fadeEffect };
		const fadeEffect = { isRunning: false };
		let onFadeComplete: (() => void) | undefined;
		Object.assign(camera, {
			fadeEffect,
			fadeIn: vi.fn(() => (fadeEffect.isRunning = true)),
			once: (event: string, callback: () => void) => {
				if (event === 'camerafadeincomplete') onFadeComplete = callback;
			}
		});
		const autosave = () => slots.loadSaveSlots(memoryStorage).slots[0];

		try {
			scene.create({ reason: 'story-move', fade: 'white', saveState: createMorningSaveState() });
			scene.events.emit('render');
			expect(autosave()).not.toBeNull();
			expect(autosave()?.thumbnail).toBeUndefined();
			expect(captureSpy).not.toHaveBeenCalled();

			// What happens during the fade is in the save that brings the preview.
			scene.run.playerProgress.hp = 7;
			fadeEffect.isRunning = false;
			onFadeComplete!();
			expect(autosave()?.thumbnail).toBe('data:image/jpeg;base64,AAAA');
			expect(autosave()?.state.player.hp).toBe(7);
		} finally {
			Object.assign(camera, original);
			captureSpy.mockRestore();
			storage.setSaveStorage(undefined);
		}
	});

	it('writes Slot 0 when a HUD command mutates inventory or equipment', async () => {
		const slots = await import('$lib/game/save/slots');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({
				saveState: {
					...createMorningSaveState(),
					player: { ...createMorningSaveState().player, hp: 10 },
					inventory: { stacks: [{ itemId: 'field-potion', quantity: 1 }], equipment: [] },
					equipment: { weapon: null, head: null, body: null, hands: null, accessory: null }
				}
			});
			memoryStorage.setItem.mockClear();

			// Use-item mutation: writes.
			sceneState.handleHudCommand({ type: 'use-item', itemId: 'field-potion' });
			expect(memoryStorage.setItem).toHaveBeenCalledTimes(1);
			const autosave = slots.loadSaveSlots(memoryStorage).slots[0];
			expect(autosave?.state.player.hp).toBeGreaterThan(10);

			memoryStorage.setItem.mockClear();

			// Pure dialogue navigation with no SaveState change writes nothing.
			sceneState.handleHudCommand({ type: 'dialogue-close' });
			expect(memoryStorage.setItem).not.toHaveBeenCalled();
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	it('writes Slot 0 when a pickup is newly collected', async () => {
		const slots = await import('$lib/game/save/slots');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({ mapId: 'ruins-threshold' });
			memoryStorage.setItem.mockClear();

			Object.assign(phaserState.playerMarker, { x: 2_048, y: 4_800 });
			scene.update(0, 16);

			expect(memoryStorage.setItem).toHaveBeenCalledTimes(1);
			const autosave = slots.loadSaveSlots(memoryStorage).slots[0];
			expect(autosave?.state.flags.collectedPickups).toContain('ruins-threshold-salve');
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	it('writes Slot 0 when a discovery is newly seen', async () => {
		const slots = await import('$lib/game/save/slots');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();
		const discovery = (overworldMap.discoveries ?? []).find(
			(candidate) => candidate.id === 'wildwood-cave-danger'
		);
		expect(discovery).toBeDefined();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({ mapId: 'overworld' });
			memoryStorage.setItem.mockClear();

			Object.assign(phaserState.playerMarker, { x: discovery!.x, y: discovery!.y });
			phaserState.interactKeys.e.justDown = true;
			scene.update(0, 16);
			// Its description is on screen and unread: nothing is saved yet.
			expect(memoryStorage.setItem).not.toHaveBeenCalled();

			scene.handleHudCommand({ type: 'dialogue-close' });

			expect(memoryStorage.setItem).toHaveBeenCalledTimes(1);
			const autosave = slots.loadSaveSlots(memoryStorage).slots[0];
			expect(autosave?.state.seenDiscoveries).toContain('wildwood-cave-danger');
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	/** Grik beside Mott at the hearth, about to talk for the `talk-to-mott` objective and amulet. */
	async function createMottTalkScene() {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const save = createMorningSaveState();
		const scene = new WorldScene();
		scene.create({
			saveState: {
				...save,
				mapId: 'hero-house',
				player: { ...save.player, facing: 'up' },
				quests: questStateAt('talk-to-mott')
			}
		});
		Object.assign(phaserState.playerMarker, mottApproach);
		return scene;
	}

	async function talkToMott(scene: Awaited<ReturnType<typeof createMottTalkScene>>) {
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();
		expect(scene.dialogue.session).not.toBeNull();
	}

	function readToEnd(scene: Awaited<ReturnType<typeof createMottTalkScene>>) {
		for (let line = 0; scene.dialogue.session && line < 64; line += 1) {
			scene.handleHudCommand({ type: 'dialogue-advance' });
		}
		expect(scene.dialogue.session).toBeNull();
	}

	const completedObjectives = (state: SaveState | undefined) =>
		state?.quests.completedObjectives['prologue-proving-morning'] ?? [];
	const amulets = (state: SaveState | undefined) =>
		state?.inventory.equipment.filter((itemId) => itemId === 'ancestral-amulet').length;

	it('writes a talk to Slot 0 when the conversation ends, not when it opens', async () => {
		const slots = await import('$lib/game/save/slots');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);
		try {
			const scene = await createMottTalkScene();
			memoryStorage.setItem.mockClear();

			await talkToMott(scene);
			scene.handleHudCommand({ type: 'dialogue-advance' });
			expect(memoryStorage.setItem).not.toHaveBeenCalled();

			readToEnd(scene);
			expect(memoryStorage.setItem).toHaveBeenCalledTimes(1);
			const state = slots.loadSaveSlots(memoryStorage).slots[0]?.state;
			expect(completedObjectives(state)).toContain('talk-to-mott');
			expect(amulets(state)).toBe(1);
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	it('writes no slot partway through a talk, so Continue lands before it and pays it once', async () => {
		const slots = await import('$lib/game/save/slots');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);
		try {
			const scene = await createMottTalkScene();
			await talkToMott(scene);
			memoryStorage.setItem.mockClear();

			// Everything that saves while a talk is open: an autosave and a manual slot.
			await expect(scene.saves.writeAutosave(scene.saves.buildSaveState())).resolves.toBe(
				'skipped'
			);
			scene.handleHudCommand({ type: 'save-slot', slot: 1 });
			expect(memoryStorage.setItem).not.toHaveBeenCalled();
			expect(scene.hud.lastPublishedStatus).toEqual({ key: 'status.saveFailed', params: {} });

			// Quit here: the last save is from before the talk, which can simply be had again.
			const replay = await createMottTalkScene();
			await talkToMott(replay);
			readToEnd(replay);
			const state = slots.loadSaveSlots(memoryStorage).slots[0]?.state;
			expect(amulets(state)).toBe(1);
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	it('writes a talk that ends through a shop when the shop opens', async () => {
		const slots = await import('$lib/game/save/slots');
		const storage = await import('$lib/game/save/storage');
		const memoryStorage = createSlotCaptureStorage();
		storage.setSaveStorage(memoryStorage);
		try {
			const { WorldScene } = await import('./WorldScene');
			const scene = new WorldScene();
			scene.create({ mapId: 'guild-hall' });
			Object.assign(phaserState.playerMarker, lodgeKeeperApproach);
			memoryStorage.setItem.mockClear();
			phaserState.interactKeys.e.justDown = true;
			scene.update(16, 16);
			await flushStoryDialogue();
			expect(memoryStorage.setItem).not.toHaveBeenCalled();

			scene.handleHudCommand({ type: 'dialogue-choose', choiceId: 'shop' });

			expect(scene.dialogue.openShopId).toBe('guild-quartermaster');
			expect(memoryStorage.setItem).toHaveBeenCalledTimes(1);
			expect(slots.loadSaveSlots(memoryStorage).slots[0]?.state.mapId).toBe('guild-hall');
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	it('keeps a story scene owed until it is read, then saves it as consumed', async () => {
		const slots = await import('$lib/game/save/slots');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const memoryStorage = createSlotCaptureStorage();

		const storage = await import('$lib/game/save/storage');
		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({
				saveState: {
					...createMorningSaveState(),
					mapId: 'overworld',
					quests: {
						...questStateAt('report-boar-king'),
						pendingEffects: [{ type: 'play-scene', sceneId: 'prologue.boar-king-felled' }]
					}
				}
			});
			memoryStorage.setItem.mockClear();
			const scenes = [{ type: 'play-scene', sceneId: 'prologue.boar-king-felled' }];
			const savedScenes = () =>
				slots.loadSaveSlots(memoryStorage).slots[0]?.state.quests.pendingEffects;

			scene.update(0, 16);
			await flushStoryDialogue();
			expect(scene.dialogue.session).not.toBeNull();
			// On screen but unread: nothing written, and a snapshot still owes it.
			expect(memoryStorage.setItem).not.toHaveBeenCalled();
			expect(scene.saves.buildSaveState().quests.pendingEffects).toEqual(scenes);
			scene.handleHudCommand({ type: 'save-slot', slot: 1 });
			expect(slots.loadSaveSlots(memoryStorage).slots[1]?.state.quests.pendingEffects).toEqual(
				scenes
			);
			memoryStorage.setItem.mockClear();

			while (scene.dialogue.session) scene.handleHudCommand({ type: 'dialogue-advance' });
			expect(memoryStorage.setItem).toHaveBeenCalledTimes(1);
			expect(savedScenes()).toEqual([]);
		} finally {
			storage.setSaveStorage(undefined);
		}
	});
});
