import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { guildHallMap, maps } from '$lib/game/content/maps';
import type { WorldMapDefinition } from '$lib/game/content/maps/types';
import { NPC_PACK_COLLISION_RADIUS, PLAYER_COLLISION_RADIUS } from '$lib/game/core/collision';
import { compileNavigationGrid } from '$lib/game/core/navigation';
import {
	PLAYER_MOVEMENT_DIAGNOSTIC_EVENT,
	type PlayerMovementDiagnostic
} from '$lib/game/phaser/player-movement-diagnostics';
import { overworldMap } from '$lib/game/content/maps/overworld/map';
import { caveArrival, overworldDoorArrival } from '$lib/game/content/maps/overworld/places';
import { anchorPoint, overworld } from '$lib/game/content/maps/overworld/world';
import { phaserState } from './test-harness/phaser-mock';
import {
	setUpWorldScene,
	tearDownWorldScene,
	openGround,
	installHudCommandTarget,
	installLocationSearch,
	registerSceneSupportTestMap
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

	function registerSceneCollisionTestMap() {
		maps['scene-collision-test'] = {
			id: 'scene-collision-test',
			width: 20,
			height: 20,
			spawnDirection: 'right',
			spawn: { x: 64, y: 64 },
			transitions: [],
			blockers: [],
			interiorProps: [],
			npcs: []
		};
	}

	function registerSceneNavigationGridTestMap() {
		maps['scene-navigation-grid-test'] = {
			id: 'scene-navigation-grid-test',
			width: 8,
			height: 4,
			spawnDirection: 'right',
			spawn: { x: 80, y: 48 },
			transitions: [],
			navigationGrid: compileNavigationGrid({
				id: 'scene-navigation-grid-test-authored',
				mapId: 'scene-navigation-grid-test',
				cellSizePx: 32,
				widthCells: 8,
				heightCells: 4,
				clearancePx: 0,
				// A full-height wall, so the corner slide has no way around it.
				rows: ['...#....', '...#....', '...#....', '...#....']
			})
		};
	}

	/** A 32px lane through a wall (x 80-112, y 32-80), with `transitions` placed on the ground around it. */
	function registerSceneCornerSlideTestMap(transitions: WorldMapDefinition['transitions'] = []) {
		maps['scene-corner-slide-test'] = {
			id: 'scene-corner-slide-test',
			width: 6,
			height: 4,
			spawnDirection: 'down',
			spawn: { x: 116, y: 24 },
			transitions,
			navigationGrid: compileNavigationGrid({
				id: 'scene-corner-slide-test-authored',
				mapId: 'scene-corner-slide-test',
				cellSizePx: 16,
				widthCells: 12,
				heightCells: 8,
				clearancePx: 0,
				rows: [
					'............',
					'............',
					'#####..#####',
					'#####..#####',
					'#####..#####',
					'............',
					'............',
					'............'
				]
			})
		};
	}

	it('moves the player marker using the current input state', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: overworldMap.id });
		Object.assign(phaserState.playerMarker, openGround);
		phaserState.cursorKeys.right.isDown = true;

		scene.update(0, 1000);

		expect(phaserState.playerMarker.x).toBe(openGround.x + 60);
		expect(phaserState.playerMarker.y).toBe(openGround.y);
	});

	it('moves the player marker using WASD input state', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: overworldMap.id });
		Object.assign(phaserState.playerMarker, openGround);
		phaserState.wasdKeys.down.isDown = true;

		scene.update(0, 1000);

		expect(phaserState.playerMarker.x).toBe(openGround.x);
		expect(phaserState.playerMarker.y).toBe(openGround.y + 60);
	});

	it('clamps the player marker within the world bounds during movement', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		registerSceneSupportTestMap();
		scene.create({ mapId: 'scene-support-test' });
		Object.assign(phaserState.playerMarker, { x: 13, y: 13 });
		phaserState.cursorKeys.left.isDown = true;
		phaserState.cursorKeys.up.isDown = true;

		scene.update(0, 1000);

		expect(phaserState.playerMarker.x).toBe(12);
		expect(phaserState.playerMarker.y).toBe(12);
	});

	it('blocks movement through a map blocker in the scene harness', async () => {
		const { WorldScene } = await import('./WorldScene');
		registerSceneCollisionTestMap();
		maps['scene-collision-test']!.blockers = [
			{ id: 'scene-collision-blocker', x: 160, y: 64, width: 32, height: 32, kind: 'ruin-wall' }
		];
		const scene = new WorldScene();

		scene.create({ mapId: 'scene-collision-test' });
		Object.assign(phaserState.playerMarker, { x: 128, y: 64 });
		phaserState.cursorKeys.right.isDown = true;

		scene.update(0, 250);

		expect(phaserState.playerMarker.x).toBeCloseTo(132, 1);
		expect(phaserState.playerMarker.y).toBe(64);
	});

	it('blocks entry into and allows an embedded player to escape an interior prop', async () => {
		const { WorldScene } = await import('./WorldScene');
		registerSceneCollisionTestMap();
		maps['scene-collision-test']!.interiorProps = [
			{
				id: 'scene-collision-prop',
				x: 160,
				y: 64,
				width: 64,
				height: 64,
				frameName: 'table',
				collision: {
					id: 'scene-collision-prop-bounds',
					x: 160,
					y: 64,
					width: 64,
					height: 64
				}
			}
		];
		const scene = new WorldScene();

		scene.create({ mapId: 'scene-collision-test' });
		Object.assign(phaserState.playerMarker, { x: 100, y: 64 });
		phaserState.cursorKeys.right.isDown = true;

		scene.update(0, 250);

		expect(phaserState.playerMarker.x).toBeCloseTo(116, 1);
		expect(phaserState.playerMarker.y).toBe(64);

		Object.assign(phaserState.playerMarker, { x: 160, y: 64 });
		phaserState.cursorKeys.right.isDown = false;
		phaserState.cursorKeys.left.isDown = true;

		scene.update(250, 250);

		expect(phaserState.playerMarker).toMatchObject({ x: 100, y: 64 });
	});

	it('blocks entry into an interactable NPC in the scene harness', async () => {
		const { WorldScene } = await import('./WorldScene');
		registerSceneCollisionTestMap();
		maps['scene-collision-test']!.npcs = [{ ...guildHallMap.npcs![0]!, x: 160, y: 64 }];
		const scene = new WorldScene();

		scene.create({ mapId: 'scene-collision-test' });
		Object.assign(phaserState.playerMarker, { x: 128, y: 64 });
		phaserState.cursorKeys.right.isDown = true;

		scene.update(0, 250);

		expect(phaserState.playerMarker.x).toBeCloseTo(131, 1);
		expect(phaserState.playerMarker.y).toBe(64);
	});

	it('resolves diagonal movement X-then-Y around a scene obstacle', async () => {
		const { WorldScene } = await import('./WorldScene');
		registerSceneCollisionTestMap();
		maps['scene-collision-test']!.blockers = [
			{ id: 'scene-diagonal-blocker', x: 160, y: 96, width: 32, height: 32, kind: 'ruin-wall' }
		];
		const scene = new WorldScene();

		scene.create({ mapId: 'scene-collision-test' });
		Object.assign(phaserState.playerMarker, { x: 128, y: 100 });
		phaserState.cursorKeys.right.isDown = true;
		phaserState.cursorKeys.up.isDown = true;

		scene.update(0, 250);

		expect(phaserState.playerMarker.x).toBeCloseTo(132, 1);
		expect(phaserState.playerMarker.y).toBeCloseTo(57.573593128807154);
	});

	it('consumes an authored map grid and prevents a large step through an authored wall', async () => {
		const { WorldScene } = await import('./WorldScene');
		registerSceneNavigationGridTestMap();
		const scene = new WorldScene();

		scene.create({ mapId: 'scene-navigation-grid-test' });
		Object.assign(phaserState.playerMarker, { x: 80, y: 48 });
		phaserState.cursorKeys.right.isDown = true;

		scene.update(0, 250);

		expect(phaserState.playerMarker.x).toBeCloseTo(96, 1);
		expect(phaserState.playerMarker.y).toBe(48);
	});

	it('slides a straight push toward a lane that is a few pixels off', async () => {
		const { WorldScene } = await import('./WorldScene');
		registerSceneCornerSlideTestMap();
		const scene = new WorldScene();

		scene.create({ mapId: 'scene-corner-slide-test' });
		Object.assign(phaserState.playerMarker, { x: 116, y: 30 });
		phaserState.cursorKeys.down.isDown = true;

		scene.update(0, 16);

		// One 3.84px step, spent entirely sideways: the lane is 5px west.
		expect(phaserState.playerMarker.x).toBeCloseTo(116 - 3.84);
		expect(phaserState.playerMarker.y).toBe(30);
	});

	it('does not slide the player into the trigger zone of a door beside the push', async () => {
		const { WorldScene } = await import('./WorldScene');
		registerSceneCornerSlideTestMap([
			{
				id: 'scene-slide-door',
				x: 84,
				y: 30,
				toMapId: 'hero-house',
				arrival: { x: 352, y: 480, facing: 'up' }
			}
		]);
		const scene = new WorldScene();

		scene.create({ mapId: 'scene-corner-slide-test' });
		Object.assign(phaserState.playerMarker, { x: 116, y: 30 });
		phaserState.cursorKeys.down.isDown = true;

		// The door is 32px away; the slide would end 28px from it, inside its 30px trigger zone.
		scene.update(0, 16);

		expect(phaserState.playerMarker.x).toBe(116);
		expect(phaserState.playerMarker.y).toBeCloseTo(32, 1);
		expect(scene.scene.restart).not.toHaveBeenCalled();
	});

	it('emits exact movement diagnostic coordinates and blocked state', async () => {
		const restoreLocation = installLocationSearch('?movementDiagnostics=on');
		const target = installHudCommandTarget();
		const diagnostics: PlayerMovementDiagnostic[] = [];
		target.target.addEventListener(PLAYER_MOVEMENT_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<PlayerMovementDiagnostic>).detail);
		});
		try {
			const { WorldScene } = await import('./WorldScene');
			registerSceneCollisionTestMap();
			maps['scene-collision-test']!.blockers = [
				{ id: 'scene-diagnostic-blocker', x: 160, y: 64, width: 32, height: 32, kind: 'ruin-wall' }
			];
			const scene = new WorldScene();

			scene.create({ mapId: 'scene-collision-test' });
			Object.assign(phaserState.playerMarker, { x: 128, y: 64 });
			phaserState.cursorKeys.right.isDown = true;
			scene.update(0, 250);

			Object.assign(phaserState.playerMarker, { x: 128, y: 200 });
			scene.update(250, 250);

			expect(diagnostics).toHaveLength(2);
			expect(diagnostics[0]).toMatchObject({
				mapId: 'scene-collision-test',
				previousPosition: { x: 128, y: 64 },
				requestedPosition: { x: 188, y: 64 },
				resolvedPosition: { y: 64 },
				blocked: true
			});
			expect(diagnostics[0]!.resolvedPosition.x).toBeCloseTo(132, 1);
			expect(diagnostics[1]).toEqual({
				mapId: 'scene-collision-test',
				previousPosition: { x: 128, y: 200 },
				requestedPosition: { x: 188, y: 200 },
				resolvedPosition: { x: 188, y: 200 },
				blocked: false
			});
		} finally {
			target.restore();
			restoreLocation();
		}
	});

	it('emits a movement diagnostic with blocked true and sideways resolved position during a corner slide', async () => {
		const restoreLocation = installLocationSearch('?movementDiagnostics=on');
		const target = installHudCommandTarget();
		const diagnostics: PlayerMovementDiagnostic[] = [];
		target.target.addEventListener(PLAYER_MOVEMENT_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<PlayerMovementDiagnostic>).detail);
		});
		try {
			const { WorldScene } = await import('./WorldScene');
			registerSceneCornerSlideTestMap();
			const scene = new WorldScene();

			scene.create({ mapId: 'scene-corner-slide-test' });
			Object.assign(phaserState.playerMarker, { x: 116, y: 30 });
			phaserState.cursorKeys.down.isDown = true;
			scene.update(0, 16);

			expect(diagnostics).toHaveLength(1);
			expect(diagnostics[0]!).toMatchObject({
				mapId: 'scene-corner-slide-test',
				previousPosition: { x: 116, y: 30 },
				blocked: true
			});
			expect(diagnostics[0]!.requestedPosition.x).toBe(116);
			expect(diagnostics[0]!.requestedPosition.y).toBeCloseTo(30 + (240 * 16) / 1000);
			expect(diagnostics[0]!.resolvedPosition.x).toBeCloseTo(116 - (240 * 16) / 1000);
			expect(diagnostics[0]!.resolvedPosition.y).toBe(30);
		} finally {
			target.restore();
			restoreLocation();
		}
	});

	it('keeps the destroy listener count bounded across restarts with diagnostics off', async () => {
		const restoreLocation = installLocationSearch('');
		const target = installHudCommandTarget();
		try {
			const { WorldScene } = await import('./WorldScene');
			const scene = new WorldScene();

			for (let restart = 0; restart < 4; restart += 1) {
				scene.create({ mapId: restart % 2 === 0 ? 'overworld' : 'guild-hall' });
				expect(scene.events.listenerCount('destroy')).toBeLessThanOrEqual(1);
				scene.events.emit('shutdown');
			}

			expect(scene.events.listenerCount('destroy')).toBeLessThanOrEqual(1);
		} finally {
			target.restore();
			restoreLocation();
		}
	});

	it('keeps the destroy listener count bounded across restarts with diagnostics on', async () => {
		const restoreLocation = installLocationSearch('?movementDiagnostics=on');
		const target = installHudCommandTarget();
		try {
			const { WorldScene } = await import('./WorldScene');
			const scene = new WorldScene();

			for (let restart = 0; restart < 4; restart += 1) {
				scene.create({ mapId: restart % 2 === 0 ? 'overworld' : 'guild-hall' });
				expect(scene.events.listenerCount('destroy')).toBeLessThanOrEqual(1);
				scene.events.emit('shutdown');
			}

			expect(scene.events.listenerCount('destroy')).toBeLessThanOrEqual(1);
		} finally {
			target.restore();
			restoreLocation();
		}
	});

	it('emits a typed camera/facing diagnostic on first render and after a real resize', async () => {
		const restoreLocation = installLocationSearch('?movementDiagnostics=on');
		const target = installHudCommandTarget();
		const { WORLD_SCENE_CAMERA_DIAGNOSTIC_EVENT } =
			await import('$lib/game/phaser/world-scene-camera-diagnostic');
		type WorldSceneCameraDiagnostic =
			import('$lib/game/phaser/world-scene-camera-diagnostic').WorldSceneCameraDiagnostic;
		const diagnostics: WorldSceneCameraDiagnostic[] = [];
		target.target.addEventListener(WORLD_SCENE_CAMERA_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<WorldSceneCameraDiagnostic>).detail);
		});
		try {
			const { WorldScene } = await import('./WorldScene');
			const { heroHouseMap } = await import('$lib/game/content/maps');
			const scene = new WorldScene();
			const camera = phaserState.mainCamera as typeof phaserState.mainCamera & {
				getBounds: () => { x: number; y: number; width: number; height: number };
			};

			camera.getBounds = () => ({ x: 0, y: 0, width: 704, height: 576 });
			Object.defineProperty(camera, 'worldView', {
				value: { x: 0, y: 0, width: 640, height: 360 },
				writable: true,
				configurable: true
			});
			scene.create({ mapId: heroHouseMap.id });

			// Nothing may emit before Phaser's preRender refreshes worldView; the
			// scene 'render' event follows that update.
			expect(diagnostics).toHaveLength(0);
			scene.events.emit('render');
			expect(diagnostics).toEqual([
				{
					mapId: 'hero-house',
					facing: heroHouseMap.spawnDirection,
					camera: {
						view: { x: 0, y: 0, width: 640, height: 360 },
						bounds: { x: 0, y: 0, width: 704, height: 576 }
					}
				}
			]);

			// Another render without a camera update emits nothing new.
			scene.events.emit('render');
			expect(diagnostics).toHaveLength(1);

			// An actual resize camera update re-arms exactly one snapshot.
			const scaleOnMock = scene.scale.on as unknown as import('vitest').Mock;
			const resizeHandler = (scaleOnMock.mock.calls as Array<[string, () => void]>).find(
				(call) => call[0] === 'resize'
			)?.[1];
			expect(resizeHandler).toBeTypeOf('function');
			camera.getBounds = () => ({ x: -288, y: -72, width: 1280, height: 720 });
			Object.defineProperty(camera, 'worldView', {
				value: { x: -32, y: -18, width: 1280, height: 720 },
				writable: true,
				configurable: true
			});
			resizeHandler!();
			scene.events.emit('render');

			expect(diagnostics).toHaveLength(2);
			expect(diagnostics[1]).toEqual({
				mapId: 'hero-house',
				facing: heroHouseMap.spawnDirection,
				camera: {
					view: { x: -32, y: -18, width: 1280, height: 720 },
					bounds: { x: -288, y: -72, width: 1280, height: 720 }
				}
			});
		} finally {
			target.restore();
			restoreLocation();
		}
	});

	it('does not emit a camera diagnostic when movement diagnostics are off', async () => {
		const restoreLocation = installLocationSearch('');
		const target = installHudCommandTarget();
		const { WORLD_SCENE_CAMERA_DIAGNOSTIC_EVENT } =
			await import('$lib/game/phaser/world-scene-camera-diagnostic');
		type WorldSceneCameraDiagnostic =
			import('$lib/game/phaser/world-scene-camera-diagnostic').WorldSceneCameraDiagnostic;
		const diagnostics: WorldSceneCameraDiagnostic[] = [];
		target.target.addEventListener(WORLD_SCENE_CAMERA_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<WorldSceneCameraDiagnostic>).detail);
		});
		try {
			const { WorldScene } = await import('./WorldScene');
			const { heroHouseMap } = await import('$lib/game/content/maps');
			const scene = new WorldScene();
			const camera = phaserState.mainCamera as typeof phaserState.mainCamera & {
				getBounds: () => { x: number; y: number; width: number; height: number };
			};

			camera.getBounds = () => ({ x: 0, y: 0, width: 704, height: 576 });
			Object.defineProperty(camera, 'worldView', {
				value: { x: 0, y: 0, width: 640, height: 360 },
				writable: true,
				configurable: true
			});
			scene.create({ mapId: heroHouseMap.id });
			scene.events.emit('render');
			expect(diagnostics).toHaveLength(0);
		} finally {
			target.restore();
			restoreLocation();
		}
	});

	it('blocks player movement through NPC bodies', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, { x: 816, y: 569 });
		phaserState.cursorKeys.up.isDown = true;

		scene.update(0, 250);

		expect(phaserState.playerMarker.x).toBe(816);
		expect(phaserState.playerMarker.y).toBeCloseTo(564, 1);
	});

	it('slides along an NPC when only one movement axis is blocked', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, { x: 776, y: 184 });
		phaserState.cursorKeys.right.isDown = true;
		phaserState.cursorKeys.up.isDown = true;

		scene.update(0, 250);

		expect(phaserState.playerMarker.x).toBeGreaterThan(776);
		expect(phaserState.playerMarker.y).toBeLessThan(184);
		expect(
			Math.hypot(phaserState.playerMarker.x - 800, phaserState.playerMarker.y - 144)
		).toBeGreaterThanOrEqual(PLAYER_COLLISION_RADIUS + NPC_PACK_COLLISION_RADIUS);
	});

	it('allows player movement away from an existing NPC collision overlap', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, { x: 816, y: 550 });
		phaserState.cursorKeys.down.isDown = true;

		scene.update(0, 50);

		expect(phaserState.playerMarker.x).toBe(816);
		expect(phaserState.playerMarker.y).toBeGreaterThan(550);
	});

	it('blocks fast movement from tunneling through an NPC collision body', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, { x: 816, y: 550 });
		phaserState.cursorKeys.up.isDown = true;

		scene.update(0, 250);

		expect(phaserState.playerMarker.x).toBe(816);
		expect(phaserState.playerMarker.y).toBe(550);
	});

	it('blocks player movement through village building bodies', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, { x: 520, y: 4_240 });
		phaserState.cursorKeys.right.isDown = true;

		scene.update(0, 250);

		expect(phaserState.playerMarker.x).toBe(520);
		expect(phaserState.playerMarker.y).toBe(4_240);
	});

	it('blocks player movement into a grid building footprint', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		// Grik's house, entered from the door above it; stand above its west end, clear of the door.
		const home = overworld.grid.buildings.find(({ id }) => id === 'sundrop-home-1')!;
		const aboveWall = { x: (home.col + 1) * 32 + 16, y: home.row * 32 - 24 };

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, aboveWall);
		phaserState.cursorKeys.down.isDown = true;

		scene.update(0, 250);

		expect(phaserState.playerMarker.x).toBe(aboveWall.x);
		expect(phaserState.playerMarker.y).toBeCloseTo(7088, 1);
		const stoppedY = phaserState.playerMarker.y;

		// Walking away from the wall is free, so it was the footprint that stopped him.
		phaserState.cursorKeys.down.isDown = false;
		phaserState.cursorKeys.up.isDown = true;
		scene.update(250, 250);

		expect(phaserState.playerMarker.y).toBeLessThan(stoppedY);
	});

	it('blocks movement through ruin walls and future gates', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'ruins-core' });
		Object.assign(phaserState.playerMarker, { x: 900, y: 2_080 });
		phaserState.cursorKeys.left.isDown = true;

		scene.update(0, 250);

		expect(phaserState.playerMarker.x).toBeCloseTo(844, 1);
		expect(phaserState.playerMarker.y).toBe(2_080);

		Object.assign(phaserState.playerMarker, { x: 4_520, y: 2_816 });
		phaserState.cursorKeys.left.isDown = false;
		phaserState.cursorKeys.right.isDown = true;

		scene.update(250, 250);

		expect(phaserState.playerMarker.x).toBeCloseTo(4_548, 1);
		expect(phaserState.playerMarker.y).toBe(2_816);
	});

	it('limits large frame deltas before applying movement distance', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: overworldMap.id });
		Object.assign(phaserState.playerMarker, openGround);
		phaserState.cursorKeys.right.isDown = true;

		scene.update(0, 10_000);

		expect(phaserState.playerMarker.x).toBe(openGround.x + 60);
		expect(phaserState.playerMarker.y).toBe(openGround.y);
	});

	it('plays hero walk while moving and idle after stopping', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'overworld' });
		phaserState.playerMarker.play.mockClear();
		phaserState.cursorKeys.right.isDown = true;

		scene.update(0, 100);

		expect(phaserState.playerMarker.play).toHaveBeenLastCalledWith('hero-walk', true);

		phaserState.playerMarker.play.mockClear();
		phaserState.cursorKeys.right.isDown = false;
		scene.update(100, 100);

		expect(phaserState.playerMarker.play).toHaveBeenLastCalledWith('hero-idle', true);
	});

	it.each([
		{ key: 'right', walk: 'hero-walk', idle: 'hero-idle', flipX: false },
		{ key: 'left', walk: 'hero-walk', idle: 'hero-idle', flipX: true },
		{ key: 'down', walk: 'hero-walk-down', idle: 'hero-idle', flipX: false },
		{ key: 'up', walk: 'hero-walk-up', idle: 'hero-idle-up', flipX: false }
	] as const)(
		'turns the hero $key on the first step and keeps that pose standing',
		async ({ key, walk, idle, flipX }) => {
			const { WorldScene } = await import('./WorldScene');
			const scene = new WorldScene();

			scene.create({ mapId: 'overworld' });
			Object.assign(phaserState.playerMarker, openGround);
			phaserState.playerMarker.play.mockClear();
			phaserState.cursorKeys[key].isDown = true;

			scene.update(0, 16);

			expect(phaserState.playerMarker.play).toHaveBeenLastCalledWith(walk, true);
			expect(phaserState.playerMarker.flipX).toBe(flipX);

			// Holding the direction keeps the clip running instead of restarting it.
			phaserState.playerMarker.play.mockClear();
			scene.update(16, 16);

			expect(phaserState.playerMarker.play).not.toHaveBeenCalled();

			phaserState.cursorKeys[key].isDown = false;
			scene.update(32, 16);

			expect(phaserState.playerMarker.play).toHaveBeenLastCalledWith(idle, true);
			expect(phaserState.playerMarker.flipX).toBe(flipX);
			expect(phaserState.playerMarker.originX).toBeCloseTo((flipX ? 103 : 89) / 192);
		}
	);

	it('switches clips when the hero turns while walking', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, openGround);
		phaserState.cursorKeys.left.isDown = true;
		scene.update(0, 16);

		expect(phaserState.playerMarker.play).toHaveBeenLastCalledWith('hero-walk', true);
		expect(phaserState.playerMarker.flipX).toBe(true);

		phaserState.cursorKeys.left.isDown = false;
		phaserState.cursorKeys.up.isDown = true;
		scene.update(16, 16);

		expect(phaserState.playerMarker.play).toHaveBeenLastCalledWith('hero-walk-up', true);
		expect(phaserState.playerMarker.flipX).toBe(false);

		phaserState.cursorKeys.up.isDown = false;
		phaserState.cursorKeys.right.isDown = true;
		scene.update(32, 16);

		expect(phaserState.playerMarker.play).toHaveBeenLastCalledWith('hero-walk', true);
		expect(phaserState.playerMarker.flipX).toBe(false);
	});

	it('mirrors the hero on a direct left-right turn that keeps the walk clip', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, openGround);
		phaserState.cursorKeys.left.isDown = true;
		scene.update(0, 16);

		expect(phaserState.playerMarker.play).toHaveBeenLastCalledWith('hero-walk', true);
		expect(phaserState.playerMarker.flipX).toBe(true);
		// Phaser mirrors across the frame centre, so the origin moves to 192 - 89 to keep his feet
		// on player.x.
		expect(phaserState.playerMarker.originX).toBeCloseTo(103 / 192);

		// Left to right with no stop between: the clip key stays hero-walk and only the mirroring
		// changes, so a guard that compared the key alone would leave Grik walking backwards.
		phaserState.playerMarker.play.mockClear();
		phaserState.playerMarker.setFlipX.mockClear();
		phaserState.cursorKeys.left.isDown = false;
		phaserState.cursorKeys.right.isDown = true;
		scene.update(16, 16);

		expect(scene.facing).toBe('right');
		expect(phaserState.playerMarker.setFlipX).toHaveBeenLastCalledWith(false);
		expect(phaserState.playerMarker.flipX).toBe(false);
		expect(phaserState.playerMarker.originX).toBeCloseTo(89 / 192);
		// Phaser keeps a clip that is already playing when ignoreIfPlaying is true, so the loop does
		// not restart; a call that forced a fresh start would pass false.
		expect(phaserState.playerMarker.play).not.toHaveBeenCalledWith(expect.anything(), false);

		// Holding right afterwards neither replays the clip nor touches the mirroring again.
		phaserState.playerMarker.play.mockClear();
		phaserState.playerMarker.setFlipX.mockClear();
		scene.update(32, 16);
		scene.update(48, 16);
		scene.update(64, 16);

		expect(phaserState.playerMarker.play).not.toHaveBeenCalled();
		expect(phaserState.playerMarker.setFlipX).not.toHaveBeenCalled();
		expect(phaserState.playerMarker.flipX).toBe(false);
	});

	it('faces sideways on a diagonal, as the facing rule does', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, openGround);
		phaserState.cursorKeys.left.isDown = true;
		phaserState.cursorKeys.up.isDown = true;

		scene.update(0, 16);

		expect(scene.facing).toBe('left');
		expect(phaserState.playerMarker.play).toHaveBeenLastCalledWith('hero-walk', true);
		expect(phaserState.playerMarker.flipX).toBe(true);
	});

	it('turns the hero toward a push a blocker stops', async () => {
		const { WorldScene } = await import('./WorldScene');
		registerSceneCollisionTestMap();
		maps['scene-collision-test']!.blockers = [
			{ id: 'scene-collision-blocker', x: 128, y: 160, width: 32, height: 32, kind: 'ruin-wall' }
		];
		const scene = new WorldScene();

		scene.create({ mapId: 'scene-collision-test' });
		Object.assign(phaserState.playerMarker, { x: 128, y: 126 });
		phaserState.cursorKeys.down.isDown = true;

		scene.update(0, 250);

		expect(phaserState.playerMarker.y).toBeLessThan(144);
		expect(scene.facing).toBe('down');
		expect(phaserState.playerMarker.play).toHaveBeenLastCalledWith('hero-walk-down', true);
	});

	it('keeps the cave into the old tunnel closed until the escape begins', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ saveState: { ...createMorningSaveState(), mapId: 'overworld' } });
		Object.assign(phaserState.playerMarker, anchorPoint('wildwood-whispering-cave'));

		scene.update(0, 16);

		expect(scene.scene.restart).not.toHaveBeenCalled();
	});

	it('enters the old tunnel from the cave once the escape begins', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'overworld',
				quests: questStateAt('climb-to-the-ridge')
			}
		});

		Object.assign(phaserState.playerMarker, anchorPoint('wildwood-whispering-cave'));
		scene.update(0, 16);

		expect(scene.scene.restart).toHaveBeenCalledWith({
			reason: 'transition',
			saveState: expect.objectContaining({
				mapId: 'ruins-threshold',
				player: expect.objectContaining({
					x: 512,
					y: 3_200,
					facing: 'right'
				})
			})
		});
	});

	it('allows peaceful village building transitions while road enemies are alive', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'overworld',
				flags: {
					clearedEncounters: [],
					clearedEncounterUnitCounts: {},
					collectedPickups: [],
					resolvedEncounterDrops: {}
				}
			}
		});
		// Stand on Grik's doorway.
		Object.assign(phaserState.playerMarker, anchorPoint('sundrop-grik-home-door'));

		scene.update(0, 16);

		expect(scene.scene.restart).toHaveBeenCalledWith({
			reason: 'transition',
			saveState: expect.objectContaining({
				mapId: 'hero-house',
				player: expect.objectContaining({
					x: 352,
					y: 480,
					facing: 'up'
				})
			})
		});
	});

	it('returns from the hero house to a safe point outside the exterior doorway', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'hero-house'
			}
		});
		Object.assign(phaserState.playerMarker, { x: 352, y: 560 });

		scene.update(0, 16);

		expect(scene.scene.restart).toHaveBeenCalledWith({
			reason: 'transition',
			saveState: expect.objectContaining({
				mapId: 'overworld',
				player: expect.objectContaining(overworldDoorArrival('hero-house'))
			})
		});
	});

	it('exits the blacksmith through an off-center point of the wide exterior doorway', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'blacksmith-interior',
				player: { ...createMorningSaveState().player, x: 448, y: 576 }
			}
		});

		// Flush against the west jamb: outside the doorway rect and the 30px circle alike.
		Object.assign(phaserState.playerMarker, { x: 368, y: 688 });
		scene.update(0, 16);
		expect(scene.scene.restart).not.toHaveBeenCalled();

		// 40px west of the exit point: outside the legacy circle, inside the authored rect.
		Object.assign(phaserState.playerMarker, { x: 408, y: 688 });
		scene.update(16, 16);

		expect(scene.scene.restart).toHaveBeenCalledWith({
			reason: 'transition',
			saveState: expect.objectContaining({
				mapId: 'overworld',
				player: expect.objectContaining(overworldDoorArrival('blacksmith-interior'))
			})
		});
	});

	it('enters the Shrine of Aurora from the overworld and exits outside the Shrine doorway', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'overworld',
				flags: {
					clearedEncounters: [],
					clearedEncounterUnitCounts: {},
					collectedPickups: [],
					resolvedEncounterDrops: {}
				}
			}
		});
		Object.assign(phaserState.playerMarker, anchorPoint('sundrop-shrine-door'));
		scene.update(0, 16);

		expect(scene.scene.restart).toHaveBeenCalledWith({
			reason: 'transition',
			saveState: expect.objectContaining({
				mapId: 'shrine-of-aurora-interior',
				player: expect.objectContaining({ x: 512, y: 784, facing: 'up' })
			})
		});

		const shrineScene = new WorldScene();
		phaserState.reset();
		shrineScene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'shrine-of-aurora-interior'
			}
		});
		Object.assign(phaserState.playerMarker, { x: 512, y: 880 });
		shrineScene.update(0, 16);

		expect(shrineScene.scene.restart).toHaveBeenCalledWith({
			reason: 'transition',
			saveState: expect.objectContaining({
				mapId: 'overworld',
				player: expect.objectContaining(overworldDoorArrival('shrine-of-aurora-interior'))
			})
		});
	});

	it('returns from the ruins to the Whispering Cave mouth', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'ruins-threshold',
				flags: {
					clearedEncounters: ['threshold-crawlers'],
					clearedEncounterUnitCounts: {},
					collectedPickups: [],
					resolvedEncounterDrops: {}
				}
			}
		});
		Object.assign(phaserState.playerMarker, { x: 256, y: 3_200 });

		scene.update(0, 16);

		expect(scene.scene.restart).toHaveBeenCalledWith({
			reason: 'transition',
			saveState: expect.objectContaining({
				mapId: 'overworld',
				player: expect.objectContaining(caveArrival)
			})
		});
	});

	it('uses stair transitions without changing transition save behavior', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'ruins-threshold',
				flags: {
					clearedEncounters: ['threshold-crawlers'],
					clearedEncounterUnitCounts: {},
					collectedPickups: [],
					resolvedEncounterDrops: {}
				}
			}
		});
		Object.assign(phaserState.playerMarker, { x: 5_888, y: 3_200 });

		scene.update(0, 16);

		expect(scene.scene.restart).toHaveBeenCalledWith({
			reason: 'transition',
			saveState: expect.objectContaining({
				mapId: 'ruins-core',
				player: expect.objectContaining({
					x: 512,
					y: 3_200,
					facing: 'right'
				})
			})
		});
	});

	it('blocks transitions while any map enemy is still alive', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ saveState: { ...createMorningSaveState(), mapId: 'ruins-threshold' } });
		Object.assign(phaserState.playerMarker, { x: 5_888, y: 3_200 });

		scene.update(0, 16);

		expect(scene.scene.restart).not.toHaveBeenCalled();
	});

	it('returns from the ruins core to the threshold after its crawlers are cleared', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'ruins-core',
				flags: {
					clearedEncounters: ['core-crawlers'],
					clearedEncounterUnitCounts: {},
					collectedPickups: [],
					resolvedEncounterDrops: {}
				}
			}
		});
		Object.assign(phaserState.playerMarker, { x: 256, y: 3_200 });

		scene.update(0, 16);

		expect(scene.scene.restart).toHaveBeenCalledWith({
			reason: 'transition',
			saveState: expect.objectContaining({
				mapId: 'ruins-threshold',
				player: expect.objectContaining({
					x: 5_504,
					y: 3_200,
					facing: 'left'
				})
			})
		});
	});

	it('boots transitions with an area-entry status instead of save resumed', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			reason: 'transition',
			saveState: {
				...createMorningSaveState(),
				mapId: 'ruins-threshold'
			}
		});

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Entered area' })
		);
	});

	it('preserves loaded item flags when building transition saves', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'ruins-threshold',
				flags: {
					clearedEncounters: ['threshold-crawlers'],
					clearedEncounterUnitCounts: {},
					collectedPickups: ['meadow-cache'],
					resolvedEncounterDrops: {
						'threshold-crawlers': [{ itemId: 'field-potion', quantity: 1 }]
					}
				}
			}
		});
		Object.assign(phaserState.playerMarker, { x: 5_888, y: 3_200 });

		scene.update(0, 16);

		expect(scene.scene.restart).toHaveBeenCalledWith({
			reason: 'transition',
			saveState: expect.objectContaining({
				flags: {
					clearedEncounters: ['threshold-crawlers'],
					clearedEncounterUnitCounts: {},
					collectedPickups: ['meadow-cache'],
					resolvedEncounterDrops: {
						'threshold-crawlers': [{ itemId: 'field-potion', quantity: 1 }]
					}
				}
			})
		});
	});
});
