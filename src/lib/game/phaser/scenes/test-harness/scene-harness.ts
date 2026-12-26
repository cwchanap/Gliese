import { vi } from 'vitest';

import { maps } from '$lib/game/content/maps';
import { overworldMap } from '$lib/game/content/maps/overworld/map';
import type { WorldMapDefinition } from '$lib/game/content/maps/types';
import { applyStoryGates } from '$lib/game/core/story-gates';
import { HUD_COMMAND_EVENT, type HudCommand } from '$lib/game/ui-bridge/events';
import * as questRuntime from '$lib/game/core/quests';
import { questStateAt } from '$lib/game/core/quests.fixtures';
import { createMorningSaveState, type SaveState } from '$lib/game/save/save-state';
import { localeState } from './module-mocks';
import { phaserState } from './phaser-mock';

// Captured before `setUpWorldScene` spies on it, so it keeps building the real morning state.
const createQuestStateWithOpening = questRuntime.createMorningQuestState;

export const borakApproach = { x: 800, y: 184 };
export const mottApproach = { x: 128, y: 392 };
// Open grass inside the southern frontier outline, with nothing to bump into for a few tiles.
export const openGround = { x: 6_416, y: 9_328 };
export const lodgeKeeperApproach = { x: 816, y: 568 };

// World tests render each map as the proving morning gates it.
const openingProgress = questRuntime.getStoryProgress(createQuestStateWithOpening());
export const openingView = (map: WorldMapDefinition) => applyStoryGates(map, openingProgress);

/**
 * A run on the first trial, on the overworld at its spawn. The wolf and toad packs stay away on
 * the proving morning, so anything that needs one out in the field starts here.
 */
export function createTrialSaveState(): SaveState {
	const save = createMorningSaveState();
	return {
		...save,
		mapId: 'overworld',
		player: { ...save.player, ...overworldMap.spawn, facing: overworldMap.spawnDirection },
		quests: questStateAt('meet-lirra-forest')
	};
}

export function installHudCommandTarget() {
	const globalWithWindow = globalThis as typeof globalThis & { window?: EventTarget };
	const hadWindow = Object.prototype.hasOwnProperty.call(globalWithWindow, 'window');
	const previousWindow = globalWithWindow.window;
	const target = new EventTarget();

	Object.defineProperty(globalWithWindow, 'window', {
		configurable: true,
		value: target
	});

	return {
		target,
		dispatch(command: HudCommand) {
			target.dispatchEvent(new CustomEvent(HUD_COMMAND_EVENT, { detail: command }));
		},
		restore() {
			if (hadWindow) {
				Object.defineProperty(globalWithWindow, 'window', {
					configurable: true,
					value: previousWindow
				});
				return;
			}

			Reflect.deleteProperty(globalWithWindow, 'window');
		}
	};
}

export function installLocationSearch(search: string) {
	const previousLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
	Object.defineProperty(globalThis, 'location', {
		configurable: true,
		value: { search }
	});

	return () => {
		if (previousLocation) {
			Object.defineProperty(globalThis, 'location', previousLocation);
		} else {
			Reflect.deleteProperty(globalThis, 'location');
		}
	};
}

export async function flushStoryDialogue() {
	await Promise.resolve();
	await Promise.resolve();
}

export function registerSceneSupportTestMap() {
	maps['scene-support-test'] = {
		id: 'scene-support-test',
		width: 20,
		height: 20,
		spawnDirection: 'right',
		spawn: { x: 96, y: 96 },
		transitions: [
			{
				id: 'scene-support-stair',
				x: 320,
				y: 96,
				toMapId: 'hero-house',
				marker: 'stair',
				arrival: { x: 352, y: 480, facing: 'up' }
			}
		],
		groundPatches: [
			{ id: 'scene-support-path', x: 96, y: 96, width: 160, height: 96, tile: 'pathTile' },
			{ id: 'scene-support-stone', x: 320, y: 96, width: 96, height: 96, tile: 'stoneWallTile' }
		],
		blockers: [
			{ id: 'scene-support-blocker', x: 160, y: 96, width: 32, height: 160, kind: 'ruin-wall' },
			{
				id: 'scene-support-hedge',
				x: 288,
				y: 224,
				width: 128,
				height: 32,
				kind: 'ruin-wall'
			},
			{
				id: 'scene-support-gate',
				x: 224,
				y: 224,
				width: 96,
				height: 32,
				kind: 'future-gate',
				label: 'Future gate'
			}
		],
		combatBounds: [
			{
				id: 'scene-support-combat',
				x: 320,
				y: 320,
				width: 320,
				height: 320,
				encounterIds: ['scene-support-slime'],
				aggroRadius: 120,
				leashRadius: 180
			}
		],
		encounters: [
			{
				id: 'scene-support-slime',
				x: 320,
				y: 320,
				foes: [{ enemyId: 'forest-wolf', lane: 0, rank: 'front' }]
			}
		]
	};
}

export function createSlotCaptureStorage() {
	const store = new Map<string, string>();
	return {
		getItem: vi.fn((key: string) => store.get(key) ?? null),
		removeItem: vi.fn((key: string) => {
			store.delete(key);
		}),
		setItem: vi.fn((key: string, value: string) => {
			store.set(key, value);
		})
	};
}

/** Per-test reset shared by every WorldScene describe: `beforeEach(setUpWorldScene)`. */
export function setUpWorldScene() {
	localeState.activeLocale = 'en';
	localeState.motionReduced = false;
	localeState.preferenceListeners.clear();
	vi.clearAllMocks();
	// World tests start at the proving morning's first objective with the opening scene already
	// played; dream and story-effect tests set up their own quests and effects.
	const morning = () => ({ ...createQuestStateWithOpening(), pendingEffects: [] });
	vi.spyOn(questRuntime, 'createInitialQuestState').mockImplementation(morning);
	vi.spyOn(questRuntime, 'createMorningQuestState').mockImplementation(morning);
	phaserState.reset();
	Object.assign(phaserState.cursorKeys.left, { isDown: false });
	Object.assign(phaserState.cursorKeys.right, { isDown: false });
	Object.assign(phaserState.cursorKeys.up, { isDown: false });
	Object.assign(phaserState.cursorKeys.down, { isDown: false });
	Object.assign(phaserState.wasdKeys.left, { isDown: false });
	Object.assign(phaserState.wasdKeys.right, { isDown: false });
	Object.assign(phaserState.wasdKeys.up, { isDown: false });
	Object.assign(phaserState.wasdKeys.down, { isDown: false });
	Object.assign(phaserState.interactKeys.e, { isDown: false, justDown: false });
	Object.assign(phaserState.interactKeys.space, { isDown: false, justDown: false });
	Object.assign(phaserState.interactKeys.enter, { isDown: false, justDown: false });
	Object.assign(phaserState.playerMarker, { x: 0, y: 0 });
}

/** Per-test cleanup shared by every WorldScene describe: `afterEach(tearDownWorldScene)`. */
export async function tearDownWorldScene() {
	vi.useRealTimers();
	const { resetPlaytime } = await import('$lib/game/save/playtime');
	resetPlaytime();
	delete maps['scene-support-test'];
	delete maps['scene-registry-default-test'];
	delete maps['scene-collision-test'];
	delete maps['scene-navigation-grid-test'];
	delete maps['scene-corner-slide-test'];
	delete maps['area-map-reveal-test'];
}
