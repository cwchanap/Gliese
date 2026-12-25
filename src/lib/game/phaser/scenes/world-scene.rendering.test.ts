import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	heroHouseMap,
	maps,
	shrineOfAuroraInteriorMap,
	villagerHouse1Map,
	villagerHouse2Map,
	villagerHouse3Map
} from '$lib/game/content/maps';
import { PLAYER_COLLISION_RADIUS } from '$lib/game/core/collision';
import { getStoryProgress } from '$lib/game/core/quests';
import { applyStoryGates } from '$lib/game/core/story-gates';
import type { HudCommand } from '$lib/game/ui-bridge/events';
import { buildGridTileLayers } from '$lib/game/content/maps/grid/layers';
import { buildGridObjects, GRID_OBJECT_SHEET } from '$lib/game/content/maps/grid/objects';
import { itemIconTextureKey } from '$lib/game/content/maps/markers';
import { GRID_SEA_TILESET, GRID_TILESET } from '$lib/game/content/maps/grid/tileset';
import { overworldMap } from '$lib/game/content/maps/overworld/map';
import { caveArrival } from '$lib/game/content/maps/overworld/places';
import { overworld } from '$lib/game/content/maps/overworld/world';
import { phaserState } from './test-harness/phaser-mock';
import {
	setUpWorldScene,
	tearDownWorldScene,
	openingView,
	installLocationSearch,
	registerSceneSupportTestMap,
	createTrialSaveState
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

	it('renders tilemap ground, a hero sprite, and encounter art for the resolved map', async () => {
		const { WorldScene } = await import('./WorldScene');
		const { ruinsThresholdMap } = await import('$lib/game/content/maps');
		const scene = new WorldScene();

		scene.create({ mapId: ruinsThresholdMap.id });

		expect(scene.make.tilemap).toHaveBeenCalledWith({
			data: expect.any(Array),
			tileWidth: 32,
			tileHeight: 32
		});
		const tilemapCall = vi.mocked(scene.make.tilemap).mock.calls[0]![0]!;
		const tilemapData = tilemapCall.data as number[][];
		expect(tilemapData).toHaveLength(ruinsThresholdMap.height);
		expect(tilemapData[0]).toHaveLength(ruinsThresholdMap.width);
		expect(phaserState.tilemap.addTilesetImage).toHaveBeenCalledWith(
			'starter-ground-tiles',
			'starter-ground-tiles',
			32,
			32
		);
		expect(phaserState.tilemap.createLayer).toHaveBeenCalledWith(0, expect.anything(), 0, 0);
		expect(phaserState.tilemapLayer.setDepth).toHaveBeenCalledWith(-10);
		expect(scene.add.sprite).toHaveBeenCalledWith(
			ruinsThresholdMap.spawn.x,
			ruinsThresholdMap.spawn.y,
			'animation-pack',
			'heroIdle0'
		);
		const pack = ruinsThresholdMap.encounters![0]!;
		expect(scene.add.sprite).toHaveBeenCalledWith(
			pack.x,
			pack.y,
			'animation-pack',
			'tunnelCrawlerIdle0'
		);
		expect(phaserState.enemyMarkers).toHaveLength(ruinsThresholdMap.encounters!.length);
		expect(scene.cameras.main.setBackgroundColor).toHaveBeenCalledWith('#1a1f2b');
	});

	it('renders a text-grid map as ground, terrain, edge, and canopy tile layers with building sprites', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: overworldMap.id });

		const layers = buildGridTileLayers(overworld.grid.terrain);
		expect(vi.mocked(scene.make.tilemap).mock.calls.map(([config]) => config?.data)).toEqual([
			layers.ground,
			layers.terrain,
			layers.corners,
			layers.edges,
			...layers.canopy
		]);
		for (const [config] of vi.mocked(scene.make.tilemap).mock.calls) {
			expect(config?.insertNull).toBe(true);
		}
		expect(phaserState.tilemap.addTilesetImage).toHaveBeenCalledWith(
			GRID_TILESET.key,
			GRID_TILESET.key,
			32,
			32
		);
		// The ground layer also draws the deep sea from its own sheet.
		expect(phaserState.tilemap.addTilesetImage).toHaveBeenCalledWith(
			GRID_SEA_TILESET.key,
			GRID_SEA_TILESET.key,
			32,
			32,
			0,
			0,
			GRID_SEA_TILESET.firstId
		);
		expect(phaserState.tilemapLayer.setDepth).toHaveBeenCalledWith(-10);
		expect(phaserState.tilemapLayer.setDepth).toHaveBeenCalledWith(-9.5);
		expect(phaserState.tilemapLayer.setDepth).toHaveBeenCalledWith(-9.4);
		expect(phaserState.tilemapLayer.setDepth).toHaveBeenCalledWith(-9);
		expect(phaserState.tilemapLayer.setDepth).toHaveBeenCalledWith(100);
		// The corner fills lie half a tile up and left of the tiles they round.
		expect(phaserState.tilemap.createLayer).toHaveBeenCalledWith(0, expect.anything(), -16, -16);
		const building = overworld.grid.buildings[0]!;
		const sprite = buildGridObjects(overworld.grid.terrain, overworld.grid.buildings).find(
			({ x, overheadY }) =>
				x === (building.col + building.width / 2) * 32 && overheadY === building.row * 32
		)!;
		const parts = phaserState.imageMarkers.filter(
			({ texture, frame, x }) =>
				texture === GRID_OBJECT_SHEET.key &&
				frame === sprite.frame &&
				x === sprite.x - sprite.width / 2
		);
		// Split at the top of the footprint: the roof covers actors, the rest draws under them.
		expect(parts.map(({ setDepth }) => setDepth.mock.calls[0]?.[0])).toEqual([100, -5]);
		expect(phaserState.playerMarker.x).toBe(overworldMap.spawn.x);
		expect(phaserState.playerMarker.y).toBe(overworldMap.spawn.y);
		// The cave stair stays hidden until the escape opens it.
		const cave = overworldMap.transitions.find(({ toMapId }) => toMapId === 'ruins-threshold')!;
		expect(scene.add.image).not.toHaveBeenCalledWith(
			cave.x,
			cave.y,
			'environment-dressing',
			'stoneStair'
		);
	});

	it('renders the rebuilt Shrine and villager house contracts in the live scene', async () => {
		const restoreLocation = installLocationSearch('?mapDebug=collision');
		const { WorldScene } = await import('./WorldScene');

		try {
			for (const map of [
				shrineOfAuroraInteriorMap,
				villagerHouse1Map,
				villagerHouse2Map,
				villagerHouse3Map
			]) {
				vi.clearAllMocks();
				phaserState.reset();
				const scene = new WorldScene();
				scene.create({ mapId: map.id });
				expect(phaserState.playerMarker.x).toBe(map.spawn.x);
				expect(phaserState.playerMarker.y).toBe(map.spawn.y);

				const tilemapCall = vi.mocked(scene.make.tilemap).mock.calls[0]![0]!;
				const tilemapData = tilemapCall.data as number[][];
				expect(tilemapData).toHaveLength(map.height);
				expect(tilemapData[0]).toHaveLength(map.width);
				for (const patch of map.groundPatches ?? []) {
					const row = Math.floor(patch.y / 32);
					const column = Math.floor(patch.x / 32);
					expect(tilemapData[row]?.[column], `${map.id}:${patch.id}`).toBeGreaterThan(0);
				}

				for (const blocker of map.blockers ?? []) {
					expect(scene.add.tileSprite).toHaveBeenCalledWith(
						blocker.x,
						blocker.y,
						blocker.width,
						blocker.height,
						'environment-dressing',
						'ruinWall'
					);
				}
				for (const prop of map.interiorProps ?? []) {
					expect(scene.add.image).toHaveBeenCalledWith(
						prop.x,
						prop.y,
						'interior-props',
						prop.frameName
					);
				}
				const view = openingView(map);
				for (const npc of [...(view.npcs ?? []), ...(view.ambientNpcs ?? [])]) {
					expect(scene.add.image).toHaveBeenCalledWith(npc.x, npc.y, 'npc-pack', npc.frameName);
				}
				expect(scene.add.image).toHaveBeenCalledWith(
					map.transitions[0]!.x,
					map.transitions[0]!.y,
					'starter-pack',
					'doorwayTile'
				);

				const commands = phaserState.graphicsMarkers[0]?.commands ?? [];
				for (const collision of (map.interiorProps ?? []).flatMap((prop) =>
					prop.collision ? [prop.collision] : []
				)) {
					expect(commands).toContainEqual(
						expect.objectContaining({
							kind: 'fillRect',
							x: collision.x - collision.width / 2 - PLAYER_COLLISION_RADIUS,
							y: collision.y - collision.height / 2 - PLAYER_COLLISION_RADIUS,
							width: collision.width + PLAYER_COLLISION_RADIUS * 2,
							height: collision.height + PLAYER_COLLISION_RADIUS * 2
						})
					);
				}
			}
		} finally {
			restoreLocation();
		}
	});

	it('creates no collision-debug Graphics object by default', async () => {
		registerSceneSupportTestMap();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'scene-support-test' });

		expect(scene.add.graphics).not.toHaveBeenCalled();
		expect(phaserState.graphicsMarkers).toHaveLength(0);
	});

	it('creates one high-depth collision overlay with the map perimeter and player-center inset', async () => {
		registerSceneSupportTestMap();
		const restoreLocation = installLocationSearch('?mapDebug=collision');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'scene-support-test' });

			expect(scene.add.graphics).toHaveBeenCalledOnce();
			expect(phaserState.graphicsMarkers).toHaveLength(1);
			const graphics = phaserState.graphicsMarkers[0]!;
			expect(graphics.setDepth).toHaveBeenCalledWith(10_000);
			expect(graphics.commands).toContainEqual(
				expect.objectContaining({
					kind: 'strokeRect',
					x: 0,
					y: 0,
					width: 640,
					height: 640
				})
			);
			expect(graphics.commands).toContainEqual(
				expect.objectContaining({
					kind: 'strokeRect',
					x: 12,
					y: 12,
					width: 616,
					height: 616
				})
			);
		} finally {
			restoreLocation();
		}
	});

	it('builds the static collision command buffer after foreground world content', async () => {
		registerSceneSupportTestMap();
		maps['scene-support-test']!.interiorProps = [
			{
				id: 'scene-support-foreground',
				x: 320,
				y: 320,
				width: 64,
				height: 64,
				frameName: 'table',
				depth: 'foreground'
			}
		];
		const restoreLocation = installLocationSearch('?mapDebug=collision');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'scene-support-test' });

			const foregroundCallIndex = vi
				.mocked(scene.add.image)
				.mock.calls.findIndex(
					([, , texture, frame]) => texture === 'interior-props' && frame === 'table'
				);
			const foregroundOrder = vi.mocked(scene.add.image).mock.invocationCallOrder[
				foregroundCallIndex
			]!;
			const debugOrder = vi.mocked(scene.add.graphics).mock.invocationCallOrder[0]!;
			expect(foregroundOrder).toBeLessThan(debugOrder);
		} finally {
			restoreLocation();
		}
	});

	it('draws player-radius-expanded blocker and interior-prop collision envelopes', async () => {
		registerSceneSupportTestMap();
		maps['scene-support-test']!.interiorProps = [
			{
				id: 'scene-support-prop',
				x: 400,
				y: 400,
				width: 64,
				height: 32,
				frameName: 'table',
				collision: {
					id: 'scene-support-prop-bounds',
					x: 400,
					y: 400,
					width: 64,
					height: 32
				}
			},
			{
				id: 'scene-support-colliding-prop',
				x: 500,
				y: 500,
				width: 48,
				height: 32,
				frameName: 'table',
				collision: {
					id: 'scene-support-colliding-prop-bounds',
					x: 500,
					y: 500,
					width: 40,
					height: 20
				}
			}
		];
		const restoreLocation = installLocationSearch('?mapDebug=collision');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'scene-support-test' });

			const commands = phaserState.graphicsMarkers[0]!.commands;
			expect(commands).toContainEqual({
				kind: 'fillRect',
				x: 132,
				y: 4,
				width: 56,
				height: 184,
				color: 0xff3355,
				alpha: 0.18
			});
			expect(commands).toContainEqual({
				kind: 'fillRect',
				x: 356,
				y: 372,
				width: 88,
				height: 56,
				color: 0xff3355,
				alpha: 0.18
			});
			expect(commands).toContainEqual({
				kind: 'fillRect',
				x: 468,
				y: 478,
				width: 64,
				height: 44,
				color: 0xff3355,
				alpha: 0.18
			});
		} finally {
			restoreLocation();
		}
	});

	it('draws the rebuilt item-shop counter player-center exclusion envelope at (212, 324, 408, 32)', async () => {
		const restoreLocation = installLocationSearch('?mapDebug=collision');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'item-shop' });

			expect(phaserState.graphicsMarkers[0]!.commands).toContainEqual({
				kind: 'fillRect',
				x: 212,
				y: 324,
				width: 408,
				height: 32,
				color: 0xff3355,
				alpha: 0.18
			});
		} finally {
			restoreLocation();
		}
	});

	it('draws shopkeeper Mira at collision radius 29 without treating the ambient customer as a blocker', async () => {
		const restoreLocation = installLocationSearch('?mapDebug=collision');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'item-shop' });

			const circles = phaserState.graphicsMarkers[0]!.commands.filter(
				(command) => command.kind === 'strokeCircle'
			);
			expect(circles).toContainEqual({
				kind: 'strokeCircle',
				x: 416,
				y: 320,
				radius: 29,
				color: 0xc084fc,
				alpha: 0.95,
				lineWidth: 2
			});
			expect(circles).not.toContainEqual(
				expect.objectContaining({
					kind: 'strokeCircle',
					x: 224,
					y: 480
				})
			);
		} finally {
			restoreLocation();
		}
	});

	it('draws transition, pickup, and discovery alignment rings with runtime-effective radii', async () => {
		registerSceneSupportTestMap();
		maps['scene-support-test']!.pickups = [
			{
				id: 'scene-support-pickup',
				x: 200,
				y: 300,
				itemId: 'field-potion',
				quantity: 1
			}
		];
		maps['scene-support-test']!.discoveries = [
			{
				id: 'scene-support-discovery',
				x: 100,
				y: 300,
				labelKey: 'content.maps.discoveries.wildwood-cave-danger.label',
				descriptionKey: 'content.maps.discoveries.wildwood-cave-danger.description'
			}
		];
		const restoreLocation = installLocationSearch('?mapDebug=collision');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'scene-support-test' });

			const circles = phaserState.graphicsMarkers[0]!.commands.filter(
				(command) => command.kind === 'strokeCircle'
			);
			expect(circles).toContainEqual(
				expect.objectContaining({
					kind: 'strokeCircle',
					x: 320,
					y: 96,
					radius: 30,
					color: 0x22d3ee
				})
			);
			expect(circles).toContainEqual(
				expect.objectContaining({
					kind: 'strokeCircle',
					x: 200,
					y: 300,
					radius: 30,
					color: 0x4ade80
				})
			);
			expect(circles).toContainEqual(
				expect.objectContaining({
					kind: 'strokeCircle',
					x: 100,
					y: 300,
					radius: 76,
					color: 0xfacc15
				})
			);
		} finally {
			restoreLocation();
		}
	});

	it('clears and destroys the scene-owned collision overlay exactly once on shutdown', async () => {
		registerSceneSupportTestMap();
		const restoreLocation = installLocationSearch('?mapDebug=collision');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'scene-support-test' });
			const graphics = phaserState.graphicsMarkers[0]!;

			expect(scene.events.listenerCount('shutdown')).toBeGreaterThanOrEqual(2);
			scene.events.emit('shutdown');
			scene.events.emit('shutdown');

			expect(graphics.clear).toHaveBeenCalledOnce();
			expect(graphics.destroy).toHaveBeenCalledOnce();
			expect(scene.events.listenerCount('shutdown')).toBe(0);
		} finally {
			restoreLocation();
		}
	});

	it('rebuilds a fresh collision overlay from the newly active interior map', async () => {
		registerSceneSupportTestMap();
		const restoreLocation = installLocationSearch('?mapDebug=collision');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'scene-support-test' });
			const firstGraphics = phaserState.graphicsMarkers[0]!;
			scene.events.emit('shutdown');

			scene.create({ mapId: 'item-shop' });

			expect(phaserState.graphicsMarkers).toHaveLength(2);
			const interiorGraphics = phaserState.graphicsMarkers[1]!;
			expect(interiorGraphics).not.toBe(firstGraphics);
			expect(firstGraphics.destroy).toHaveBeenCalledOnce();
			expect(interiorGraphics.commands).toContainEqual(
				expect.objectContaining({
					kind: 'strokeRect',
					x: 0,
					y: 0,
					width: 832,
					height: 640
				})
			);
			expect(interiorGraphics.commands).toContainEqual(
				expect.objectContaining({
					kind: 'strokeRect',
					x: 12,
					y: 12,
					width: 808,
					height: 616
				})
			);
		} finally {
			restoreLocation();
		}
	});

	it('reveals a discovery glint only when the hero is within range, looping on the field clock', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: overworldMap.id });

		const discovery = (overworldMap.discoveries ?? []).find(
			(entry) => entry.id === 'wildwood-cave-danger'
		);
		expect(discovery).toBeDefined();
		const state = scene as unknown as {
			interactions: {
				discoveryMarkers: Map<string, { visible: boolean; frame?: string; alpha: number }>;
			};
		};
		const marker = state.interactions.discoveryMarkers.get(discovery!.id);
		expect(marker).toMatchObject({ texture: GRID_OBJECT_SHEET.key, frame: 'glint-0' });

		// Out of range: the marker stays hidden so the camera view is not littered with glints.
		Object.assign(phaserState.playerMarker, { x: discovery!.x, y: discovery!.y - 1_500 });
		scene.update(0, 16);
		expect(marker!.visible).toBe(false);

		// Within range: the marker reveals so the discovery is still findable.
		Object.assign(phaserState.playerMarker, { x: discovery!.x, y: discovery!.y });
		scene.update(16, 16);
		expect(marker!.visible).toBe(true);

		// The glint blooms through its frames, then rests drawn as nothing.
		for (let step = 0; step < 12; step += 1) scene.update(32 + step * 16, 16);
		expect(marker!.frame).toBe('glint-1');
		for (let step = 0; step < 60; step += 1) scene.update(300 + step * 16, 16);
		expect(marker!.alpha).toBe(0);
	});

	it('renders authored ground patches and stair markers from map metadata', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		registerSceneSupportTestMap();

		scene.create({ mapId: 'scene-support-test' });

		const tilemapCall = vi.mocked(scene.make.tilemap).mock.calls[0]![0]!;
		const tilemapData = tilemapCall.data as number[][];
		expect(tilemapData[3][3]).toBe(1);
		expect(tilemapData[3][10]).toBe(3);
		expect(scene.add.image).toHaveBeenCalledWith(320, 96, 'environment-dressing', 'stoneStair');
	});

	it('renders and blocks authored map blockers', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		registerSceneSupportTestMap();
		const { spawn } = maps['scene-support-test'];

		scene.create({ mapId: 'scene-support-test' });
		Object.assign(phaserState.playerMarker, { x: spawn.x, y: spawn.y });
		phaserState.cursorKeys.right.isDown = true;

		scene.update(0, 250);

		expect(scene.add.tileSprite).toHaveBeenCalledWith(
			160,
			96,
			32,
			160,
			'environment-dressing',
			'ruinWall'
		);
		expect(scene.add.tileSprite).toHaveBeenCalledWith(
			288,
			224,
			128,
			32,
			'environment-dressing',
			'ruinWall'
		);
		expect(scene.add.tileSprite).toHaveBeenCalledWith(
			224,
			224,
			96,
			32,
			'environment-dressing',
			'futureGate'
		);
		expect(phaserState.playerMarker.x).toBeCloseTo(132, 1);
		expect(phaserState.playerMarker.y).toBe(spawn.y);
	});

	it('registers and renders environment blocker and stair art', async () => {
		const { environmentDressingAsset } = await import('$lib/game/content/assets');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		registerSceneSupportTestMap();

		scene.create({ mapId: 'scene-support-test' });

		expect(scene.textures.get).toHaveBeenCalledWith(environmentDressingAsset.key);
		for (const [frameName, frame] of Object.entries(environmentDressingAsset.frames)) {
			expect(phaserState.textureMock.add).toHaveBeenCalledWith(
				frameName,
				0,
				frame.x,
				frame.y,
				frame.w,
				frame.h
			);
		}
		expect(scene.add.tileSprite).toHaveBeenCalledWith(
			160,
			96,
			32,
			160,
			environmentDressingAsset.key,
			'ruinWall'
		);
		expect(scene.add.tileSprite).toHaveBeenCalledWith(
			224,
			224,
			96,
			32,
			environmentDressingAsset.key,
			'futureGate'
		);
		expect(scene.add.image).toHaveBeenCalledWith(
			320,
			96,
			environmentDressingAsset.key,
			'stoneStair'
		);
	});

	it('leashes enemies with route combat bounds instead of a single forest zone', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		registerSceneSupportTestMap();

		scene.create({ mapId: 'scene-support-test' });
		Object.assign(phaserState.playerMarker, { x: 640, y: 640 });

		scene.update(0, 250);

		expect(phaserState.enemyMarker.x).toBe(320);
		expect(phaserState.enemyMarker.y).toBe(320);
	});

	it('registers animation pack frames and creates animated hero and enemy sprites', async () => {
		const { animationPackAsset, heroOriginX } = await import('$lib/game/content/assets');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		const saveState = createTrialSaveState();
		scene.create({ saveState });

		expect(scene.add.sprite).toHaveBeenCalledWith(
			overworldMap.spawn.x,
			overworldMap.spawn.y,
			'animation-pack',
			'heroIdle0'
		);
		const trial = applyStoryGates(overworldMap, getStoryProgress(saveState.quests));
		const firstPack = trial.encounters![0]!;
		expect(scene.add.sprite).toHaveBeenCalledWith(
			firstPack.x,
			firstPack.y,
			'animation-pack',
			'forestWolfIdle0'
		);
		expect(phaserState.enemyMarkers).toHaveLength(trial.encounters!.length);
		expect(phaserState.textureMock.add).toHaveBeenCalledWith(
			'heroIdle0',
			0,
			animationPackAsset.frames.heroIdle0.x,
			animationPackAsset.frames.heroIdle0.y,
			192,
			192
		);
		expect(scene.anims.create).toHaveBeenCalledWith(
			expect.objectContaining({ key: 'hero-idle', frameRate: 3, repeat: -1 })
		);
		expect(scene.anims.create).toHaveBeenCalledWith(
			expect.objectContaining({ key: 'forestWolf-idle', frameRate: 3, repeat: -1 })
		);
		expect(phaserState.playerMarker.setOrigin).toHaveBeenCalledWith(heroOriginX(false), 0.5);
		expect(phaserState.playerMarker.play).toHaveBeenCalledWith('hero-idle', true);
		expect(phaserState.enemyMarker.play).toHaveBeenCalledWith('forestWolf-idle', true);
	});

	it('registers the hero facing frames and clips on their own texture', async () => {
		const { heroFacingsAsset } = await import('$lib/game/content/assets');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'overworld' });

		expect(scene.textures.get).toHaveBeenCalledWith('hero-facings');
		for (const [frameName, frame] of Object.entries(heroFacingsAsset.frames)) {
			expect(phaserState.textureMock.add).toHaveBeenCalledWith(
				frameName,
				0,
				frame.x,
				frame.y,
				192,
				192
			);
		}
		expect(scene.anims.create).toHaveBeenCalledWith({
			key: 'hero-walk-down',
			frames: [0, 1, 2, 3].map((index) => ({ key: 'hero-facings', frame: `heroWalkDown${index}` })),
			frameRate: 6,
			repeat: -1
		});
		expect(scene.anims.create).toHaveBeenCalledWith({
			key: 'hero-walk-up',
			frames: [0, 1, 2, 3].map((index) => ({ key: 'hero-facings', frame: `heroWalkUp${index}` })),
			frameRate: 6,
			repeat: -1
		});
		expect(scene.anims.create).toHaveBeenCalledWith({
			key: 'hero-idle-up',
			frames: [0, 1, 2, 3].map((index) => ({ key: 'hero-facings', frame: `heroIdleUp${index}` })),
			frameRate: 3,
			repeat: -1
		});
	});

	it('keeps the hero facing clips the game already has when the scene is created again', async () => {
		const { heroFacingClips } = await import('$lib/game/content/assets');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const facingKeys = new Set<string>(Object.keys(heroFacingClips));
		vi.mocked(scene.anims.exists).mockImplementation((key: string) => facingKeys.has(key));

		scene.create({ mapId: 'overworld' });

		for (const key of facingKeys) {
			expect(scene.anims.create).not.toHaveBeenCalledWith(expect.objectContaining({ key }));
		}
		expect(scene.anims.create).toHaveBeenCalledWith(expect.objectContaining({ key: 'hero-idle' }));
	});

	it.each([
		{ facing: 'right', clip: 'hero-idle', flipX: false },
		{ facing: 'left', clip: 'hero-idle', flipX: true },
		{ facing: 'down', clip: 'hero-idle', flipX: false },
		{ facing: 'up', clip: 'hero-idle-up', flipX: false }
	] as const)(
		'stands the hero facing $facing when a saved scene is created',
		async ({ facing, clip, flipX }) => {
			const { createMorningSaveState } = await import('$lib/game/save/save-state');
			const { WorldScene } = await import('./WorldScene');
			const scene = new WorldScene();
			const save = createMorningSaveState();

			scene.create({ saveState: { ...save, player: { ...save.player, facing } } });

			expect(phaserState.playerMarker.play).toHaveBeenLastCalledWith(clip, true);
			expect(phaserState.playerMarker.flipX).toBe(flipX);
		}
	);

	it('mirrors the dead hero of a zero HP save that faces left', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = createMorningSaveState();

		scene.create({
			saveState: { ...save, player: { ...save.player, hp: 0, facing: 'left' } }
		});

		expect(phaserState.playerMarker.play).toHaveBeenLastCalledWith('hero-dead', false);
		expect(phaserState.playerMarker.flipX).toBe(true);
	});

	it('renders ruins tilemap data with stone borders and floor interior', async () => {
		const { WorldScene } = await import('./WorldScene');
		const { ruinsThresholdMap } = await import('$lib/game/content/maps');
		const scene = new WorldScene();

		scene.create({ mapId: ruinsThresholdMap.id });

		const tilemapCall = vi.mocked(scene.make.tilemap).mock.calls[0]![0]!;
		const tilemapData = tilemapCall.data as number[][];
		expect(tilemapData[0][0]).toBe(3);
		expect(tilemapData[0][1]).toBe(3);
		expect(tilemapData[1][0]).toBe(3);
		expect(tilemapData[1][1]).toBe(2);
		expect(phaserState.tilemap.createLayer).toHaveBeenCalledWith(0, expect.anything(), 0, 0);
		expect(phaserState.tilemapLayer.setDepth).toHaveBeenCalledWith(-10);
	});

	it('sets up camera follow and keyboard controls for the player marker', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: overworldMap.id });

		expect(overworldMap.width).toBe(384);
		expect(overworldMap.height).toBe(384);
		expect(scene.cameras.main.setBounds).toHaveBeenCalledWith(0, 0, 12_288, 12_288);
		expect(scene.cameras.main.startFollow).toHaveBeenCalledWith(
			phaserState.playerMarker,
			true,
			0.14,
			0.14
		);
		expect(scene.input.keyboard?.createCursorKeys).toHaveBeenCalledOnce();
		expect(scene.input.keyboard?.addKeys).toHaveBeenCalledWith({
			left: 'A',
			right: 'D',
			up: 'W',
			down: 'S'
		});
		expect(scene.input.keyboard?.addKey).toHaveBeenCalledWith('E');
		expect(scene.input.keyboard?.addKey).toHaveBeenCalledWith('SPACE');
		expect(scene.input.keyboard?.addKey).toHaveBeenCalledWith('ENTER');
	});

	it('sets camera bounds for the ruins core map dimensions', async () => {
		const { WorldScene } = await import('./WorldScene');
		const { ruinsCoreMap, ruinsThresholdMap } = await import('$lib/game/content/maps');
		const scene = new WorldScene();

		scene.create({ mapId: ruinsCoreMap.id });

		expect(ruinsCoreMap.width).toBe(200);
		expect(ruinsCoreMap.height).toBe(200);
		expect(scene.cameras.main.setBounds).toHaveBeenCalledWith(0, 0, 6_400, 6_400);
		expect(ruinsThresholdMap.transitions).toEqual([
			expect.objectContaining({
				id: 'threshold-to-overworld',
				x: 256,
				y: 3_200,
				toMapId: 'overworld',
				requiresClear: true,
				marker: 'stair',
				arrival: caveArrival
			}),
			expect.objectContaining({
				id: 'threshold-to-core',
				x: 5_888,
				y: 3_200,
				toMapId: 'ruins-core',
				requiresClear: true,
				marker: 'stair',
				arrival: { x: 512, y: 3_200, facing: 'right' }
			})
		]);
	});

	it('centers rebuilt interior maps inside larger camera viewports', async () => {
		const { WorldScene } = await import('./WorldScene');
		const { heroHouseMap } = await import('$lib/game/content/maps');
		const scene = new WorldScene();

		Object.assign(phaserState.mainCamera, { width: 800, height: 600 });

		scene.create({ mapId: heroHouseMap.id });

		expect(heroHouseMap.width).toBe(22);
		expect(heroHouseMap.height).toBe(18);
		expect(scene.cameras.main.setBounds).toHaveBeenCalledWith(-48, -12, 800, 600);

		// The resize handler re-centers the captured map bounds on the new viewport.
		const scaleOnMock = scene.scale.on as unknown as import('vitest').Mock;
		const resizeCalls = scaleOnMock.mock.calls as Array<[string, () => void]>;
		const resizeHandler = resizeCalls.find((call) => call[0] === 'resize')?.[1];
		expect(resizeHandler).toBeTypeOf('function');

		Object.assign(phaserState.mainCamera, { width: 960, height: 640 });
		resizeHandler!();

		expect(scene.cameras.main.setBounds).toHaveBeenLastCalledWith(-128, -32, 960, 640);

		scene.events.emit('shutdown');

		expect(scene.scale.off).toHaveBeenCalledWith('resize', resizeHandler);
	});

	it('keeps a large interior clamped to map bounds on resize and unregisters the listener', async () => {
		const { WorldScene } = await import('./WorldScene');
		const { guildHallMap } = await import('$lib/game/content/maps');
		const scene = new WorldScene();

		Object.assign(phaserState.mainCamera, { width: 800, height: 600 });

		scene.create({ mapId: guildHallMap.id });

		// 32x26 tiles -> 1024x832 px, larger than the viewport: no centering padding.
		expect(guildHallMap.width).toBe(32);
		expect(guildHallMap.height).toBe(26);
		expect(scene.cameras.main.setBounds).toHaveBeenCalledWith(0, 0, 1024, 832);

		const scaleOnMock = scene.scale.on as unknown as import('vitest').Mock;
		const resizeCalls = scaleOnMock.mock.calls as Array<[string, () => void]>;
		const resizeHandler = resizeCalls.find((call) => call[0] === 'resize')?.[1];
		expect(resizeHandler).toBeTypeOf('function');

		// The clamped bounds equal create()'s initial setBounds call, so the spy
		// must be cleared first — otherwise this passes without a second call.
		const setBoundsMock = scene.cameras.main.setBounds as unknown as import('vitest').Mock;
		setBoundsMock.mockClear();
		Object.assign(phaserState.mainCamera, { width: 960, height: 700 });
		resizeHandler!();

		expect(setBoundsMock).toHaveBeenCalledTimes(1);
		expect(setBoundsMock).toHaveBeenLastCalledWith(0, 0, 1024, 832);

		scene.events.emit('shutdown');

		expect(scene.scale.off).toHaveBeenCalledWith('resize', resizeHandler);
	});

	it('re-centers camera bounds on resize while a menu pauses the simulation', async () => {
		const { WorldScene } = await import('./WorldScene');
		const { heroHouseMap } = await import('$lib/game/content/maps');
		const scene = new WorldScene();

		Object.assign(phaserState.mainCamera, { width: 800, height: 600 });
		scene.create({ mapId: heroHouseMap.id });

		const scaleOnMock = scene.scale.on as unknown as import('vitest').Mock;
		const resizeCalls = scaleOnMock.mock.calls as Array<[string, () => void]>;
		const resizeHandler = resizeCalls.find((call) => call[0] === 'resize')?.[1];
		expect(resizeHandler).toBeTypeOf('function');

		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};
		sceneState.handleHudCommand({ type: 'pause-game' });
		expect((scene as unknown as { simulationPaused: boolean }).simulationPaused).toBe(true);

		Object.assign(phaserState.playerMarker, { x: 96, y: 128 });
		Object.assign(phaserState.mainCamera, { width: 960, height: 640 });
		resizeHandler!();

		// Bounds still update while paused; the camera pre-render clamps scroll on
		// the next frame, so the hero position and follow target must not move.
		expect(scene.cameras.main.setBounds).toHaveBeenLastCalledWith(-128, -32, 960, 640);
		expect(phaserState.playerMarker).toMatchObject({ x: 96, y: 128 });
		expect(phaserState.mainCamera.startFollow).toHaveBeenCalledTimes(1);
	});

	it('swaps the resize handler across a restart and removes it on destroy', async () => {
		const { WorldScene } = await import('./WorldScene');
		const { heroHouseMap, guildHallMap } = await import('$lib/game/content/maps');
		const scene = new WorldScene();
		const scaleOnMock = scene.scale.on as unknown as import('vitest').Mock;
		const scaleOffMock = scene.scale.off as unknown as import('vitest').Mock;
		const resizeHandlers = () =>
			(scaleOnMock.mock.calls as Array<[string, () => void]>)
				.filter((call) => call[0] === 'resize')
				.map((call) => call[1]);

		Object.assign(phaserState.mainCamera, { width: 800, height: 600 });
		scene.create({ mapId: heroHouseMap.id });

		const firstHandler = resizeHandlers()[0];
		expect(firstHandler).toBeTypeOf('function');

		scene.events.emit('shutdown');
		expect(scaleOffMock).toHaveBeenCalledTimes(1);
		expect(scaleOffMock).toHaveBeenLastCalledWith('resize', firstHandler);

		// A transition/restart re-runs create() on the same scene instance; the
		// replacement handler must capture the new map's dimensions.
		scene.create({ mapId: guildHallMap.id });

		const secondHandler = resizeHandlers()[1];
		expect(secondHandler).toBeTypeOf('function');
		expect(secondHandler).not.toBe(firstHandler);

		// Same clamped-bounds ambiguity as the large-room test: clear the spy so
		// the restarted create()'s initial call cannot satisfy the assertion.
		const setBoundsMock = scene.cameras.main.setBounds as unknown as import('vitest').Mock;
		setBoundsMock.mockClear();
		Object.assign(phaserState.mainCamera, { width: 960, height: 700 });
		secondHandler!();

		expect(setBoundsMock).toHaveBeenCalledTimes(1);
		expect(setBoundsMock).toHaveBeenLastCalledWith(0, 0, 1024, 832);

		scene.events.emit('destroy');
		expect(scaleOffMock).toHaveBeenCalledTimes(2);
		expect(scaleOffMock).toHaveBeenLastCalledWith('resize', secondHandler);
	});

	it('flags heroOccluded only while the hero projects inside the hero-card screen zone', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const { heroHouseMap } = await import('$lib/game/content/maps');
		const scene = new WorldScene();

		scene.create({ mapId: heroHouseMap.id });
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ heroOccluded: false })
		);

		emitHudStateSpy.mockClear();
		Object.assign(phaserState.playerMarker, { x: 82, y: 80 });
		scene.update(0, 16);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ heroOccluded: true })
		);

		emitHudStateSpy.mockClear();
		scene.update(16, 16);
		scene.update(32, 16);
		expect(emitHudStateSpy).not.toHaveBeenCalled();

		Object.assign(phaserState.playerMarker, { x: 500, y: 300 });
		scene.update(48, 16);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ heroOccluded: false })
		);
	});

	it('flags questOccluded while Grik or an NPC of the map projects behind the tracker', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const { maps } = await import('$lib/game/content/maps');
		const scene = new WorldScene();

		scene.create({ mapId: 'item-shop' });
		// The mock view is 640x360, so the compact tracker zone applies.
		Object.assign(phaserState.playerMarker, { x: 540, y: 90 });
		scene.update(0, 16);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ questOccluded: true })
		);

		Object.assign(phaserState.playerMarker, { x: 540, y: 400 });
		scene.update(16, 16);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ questOccluded: false })
		);

		// Scroll until the shopkeeper projects behind the card; Grik stays clear of it.
		const [shopkeeper] = maps['item-shop']!.npcs!;
		Object.assign(phaserState.mainCamera, {
			scrollX: shopkeeper!.x - 540,
			scrollY: shopkeeper!.y - 90
		});
		Object.assign(phaserState.playerMarker, {
			x: shopkeeper!.x - 400,
			y: shopkeeper!.y + 200
		});
		scene.update(32, 16);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ questOccluded: true })
		);
	});

	it('carries the occluded flag on unrelated field publishes while inside the zone', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const { heroHouseMap } = await import('$lib/game/content/maps');
		const scene = new WorldScene();

		scene.create({ mapId: heroHouseMap.id });
		Object.assign(phaserState.playerMarker, { x: 82, y: 80 });
		scene.update(0, 16);

		emitHudStateSpy.mockClear();
		(scene as unknown as { handleHudCommand: (command: HudCommand) => void }).handleHudCommand({
			type: 'heal'
		});

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ heroOccluded: true })
		);
	});

	it('projects through the camera transform before flagging occlusion', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const { heroHouseMap } = await import('$lib/game/content/maps');
		const scene = new WorldScene();

		scene.create({ mapId: heroHouseMap.id });
		emitHudStateSpy.mockClear();
		Object.assign(phaserState.mainCamera, { scrollX: 300 });
		Object.assign(phaserState.playerMarker, { x: 500, y: 80 });
		scene.update(0, 16);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ heroOccluded: true })
		);

		Object.assign(phaserState.mainCamera, { scrollX: 50 });
		scene.update(16, 16);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ heroOccluded: false })
		);
	});

	it('reads the camera for occlusion without moving bounds or scroll', async () => {
		const { WorldScene } = await import('./WorldScene');
		const { heroHouseMap } = await import('$lib/game/content/maps');
		const scene = new WorldScene();

		scene.create({ mapId: heroHouseMap.id });
		Object.assign(phaserState.playerMarker, { x: 82, y: 80 });
		scene.update(0, 16);
		Object.assign(phaserState.playerMarker, { x: 500, y: 300 });
		scene.update(16, 16);

		expect(phaserState.mainCamera.setBounds).toHaveBeenCalledTimes(1);
		expect(phaserState.mainCamera.setBounds).toHaveBeenCalledWith(0, 0, 704, 576);
		expect(phaserState.mainCamera.scrollX).toBe(0);
		expect(phaserState.mainCamera.scrollY).toBe(0);
		expect(phaserState.mainCamera.startFollow).toHaveBeenCalledTimes(1);
	});

	it('publishes the arrival occlusion on the first authoritative HUD state', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = {
			...createMorningSaveState(),
			mapId: 'hero-house'
		};
		save.player = { ...save.player, x: 82, y: 80 };

		scene.create({ saveState: save, reason: 'resume' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ heroOccluded: true })
		);
	});

	it('keeps evaluating the flag when the resumed hero cannot move', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = {
			...createMorningSaveState(),
			mapId: 'hero-house'
		};
		save.player = { ...save.player, x: 82, y: 80, hp: 0 };

		scene.create({ saveState: save, reason: 'resume' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ heroOccluded: true })
		);

		emitHudStateSpy.mockClear();
		Object.assign(phaserState.playerMarker, { x: 500, y: 300 });
		scene.update(0, 16);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ heroOccluded: false })
		);
	});

	it('keeps the flag coherent when the camera resizes with a stale previous view', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const { heroHouseMap } = await import('$lib/game/content/maps');
		const scene = new WorldScene();

		scene.create({ mapId: heroHouseMap.id });
		Object.assign(phaserState.playerMarker, { x: 230, y: 120 });
		scene.update(0, 16);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ heroOccluded: true })
		);

		emitHudStateSpy.mockClear();
		Object.assign(phaserState.mainCamera, { width: 1280, height: 800 });
		Object.defineProperty(phaserState.mainCamera, 'worldView', {
			value: { x: 0, y: 0, width: 640, height: 360 },
			writable: true,
			configurable: true
		});
		scene.update(16, 16);
		scene.update(32, 16);

		expect(emitHudStateSpy).not.toHaveBeenCalled();
	});

	it('projects arrival occlusion through the initialized zoomed camera scroll', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = {
			...createMorningSaveState(),
			mapId: 'overworld'
		};
		save.player = { ...save.player, x: 700, y: 600 };

		// 2560×1440 selects zoom 2, so the hero projects to (100, 100) on screen.
		Object.assign(phaserState.mainCamera, {
			width: 2560,
			height: 1440,
			scrollX: 10,
			scrollY: 190
		});
		scene.create({ saveState: save, reason: 'resume' });

		expect(phaserState.mainCamera.setZoom).toHaveBeenLastCalledWith(2);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ heroOccluded: true })
		);
	});

	it('scales the hero footprint with the field zoom when checking the hero card', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const save = { ...createMorningSaveState(), mapId: 'overworld' };
		save.player = { ...save.player, x: 700, y: 600 };

		// At zoom 2 the hero projects to (475, 150): its 90px half-width reaches into the
		// card, which the unscaled 45px footprint would miss.
		Object.assign(phaserState.mainCamera, {
			width: 2560,
			height: 1440,
			scrollX: -177.5,
			scrollY: 165
		});
		new WorldScene().create({ saveState: save, reason: 'resume' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ heroOccluded: true })
		);
	});

	it('zooms the field camera so a large window frames about the default view', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		Object.assign(phaserState.mainCamera, { width: 1920, height: 1080 });

		scene.create({ mapId: overworldMap.id });

		expect(phaserState.mainCamera.setZoom).toHaveBeenLastCalledWith(1.5);
	});

	it('grades the overworld light for the raid, and clears it again indoors', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { raidLight } = await import('$lib/game/content/lighting');
		const { WorldScene } = await import('./WorldScene');
		const colorMatrix = { set: vi.fn() };
		const internal = { clear: vi.fn(), addColorMatrix: vi.fn(() => ({ colorMatrix })) };
		Object.assign(phaserState.mainCamera, { filters: { internal } });
		try {
			const raid = { ...createMorningSaveState(), quests: questStateAt('repel-the-soldiers') };

			new WorldScene().create({ saveState: { ...raid, mapId: 'overworld' } });
			expect(colorMatrix.set).toHaveBeenCalledWith([...raidLight]);

			internal.clear.mockClear();
			internal.addColorMatrix.mockClear();
			new WorldScene().create({ saveState: { ...raid, mapId: 'hero-house' } });
			expect(internal.clear).toHaveBeenCalled();
			expect(internal.addColorMatrix).not.toHaveBeenCalled();
		} finally {
			delete (phaserState.mainCamera as { filters?: unknown }).filters;
		}
	});

	it('renders uncollected pickups as their item icons and skips pickups collected in a save', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { ruinsThresholdMap } = await import('$lib/game/content/maps');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: ruinsThresholdMap.id,
				flags: {
					clearedEncounters: [],
					clearedEncounterUnitCounts: {},
					collectedPickups: ['ruins-threshold-cap'],
					resolvedEncounterDrops: {}
				}
			}
		});

		const icons = phaserState.imageMarkers.filter((marker) =>
			marker.texture.startsWith('item-icon:')
		);
		expect(icons.map((marker) => [marker.x, marker.y, marker.texture])).toEqual([
			[3_584, 4_384, itemIconTextureKey('threshold-rune')],
			[2_048, 4_800, itemIconTextureKey('sunleaf-salve')]
		]);
		expect(icons.every((marker) => marker.setDisplaySize.mock.calls[0]![0] === 24)).toBe(true);
	});

	it('renders overworld supply caches and the Silverpine offering from their own art', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: overworldMap.id });

		const marker = (id: string) => {
			const pickup = overworldMap.pickups!.find((entry) => entry.id === id)!;
			return phaserState.imageMarkers.find((image) => image.x === pickup.x && image.y === pickup.y);
		};
		expect(marker('sundrop-market-cache')).toMatchObject({
			texture: GRID_OBJECT_SHEET.key,
			frame: 'cache'
		});
		expect(marker('silverpine-offering-cache')).toMatchObject({
			texture: GRID_OBJECT_SHEET.key,
			frame: 'offering'
		});
	});

	it('renders NPC markers for maps with NPC definitions', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });

		expect(scene.add.image).not.toHaveBeenCalledWith(256, 144, 'starter-pack', 'titleBadge');
		expect(scene.add.image).not.toHaveBeenCalledWith(256, 144, 'npc-pack', 'miraItemShopNpc');
		expect(scene.add.image).toHaveBeenCalledWith(800, 144, 'npc-pack', 'borakNpc');
		expect(scene.add.image).toHaveBeenCalledWith(816, 528, 'npc-pack', 'quartermasterNpc');
		const npcMarkers = phaserState.imageMarkers.filter(
			(marker) => marker.x === 256 && marker.y === 144 && marker.frame === 'miraItemShopNpc'
		);
		expect(npcMarkers).toHaveLength(0);
		const guildMasterMarkers = phaserState.imageMarkers.filter(
			(marker) => marker.x === 800 && marker.y === 144 && marker.frame === 'borakNpc'
		);
		expect(guildMasterMarkers).toHaveLength(1);
		expect(guildMasterMarkers[0]!.setDisplaySize).toHaveBeenCalledWith(96, 87);
		const quartermasterMarkers = phaserState.imageMarkers.filter(
			(marker) => marker.x === 816 && marker.y === 528 && marker.frame === 'quartermasterNpc'
		);
		expect(quartermasterMarkers).toHaveLength(1);
		expect(quartermasterMarkers[0]!.setDisplaySize).toHaveBeenCalledWith(96, 87);
	});

	it('registers and renders rebuilt interior props', async () => {
		const { interiorPropAsset } = await import('$lib/game/content/assets');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'hero-house' });

		expect(scene.textures.get).toHaveBeenCalledWith(interiorPropAsset.key);
		for (const [frameName, frame] of Object.entries(interiorPropAsset.frames)) {
			expect(phaserState.textureMock.add).toHaveBeenCalledWith(
				frameName,
				0,
				frame.x,
				frame.y,
				frame.w,
				frame.h
			);
		}

		expect(scene.add.image).toHaveBeenCalledWith(160, 144, 'interior-props', 'bed');
		expect(scene.add.image).toHaveBeenCalledWith(544, 160, 'interior-props', 'bookshelf');
		expect(scene.add.image).toHaveBeenCalledWith(304, 400, 'interior-props', 'table');
		expect(scene.add.image).toHaveBeenCalledWith(544, 416, 'interior-props', 'crateStack');
		const bedMarker = phaserState.imageMarkers.find(
			(marker) => marker.x === 160 && marker.y === 144 && marker.frame === 'bed'
		);
		expect(bedMarker?.setDisplaySize).toHaveBeenCalledWith(128, 96);
	});

	it('renders ambient NPCs without treating them as interactable NPCs', async () => {
		const storyClient = await import('$lib/game/story/client');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'item-shop' });

		const itemShopCustomer = maps['item-shop'].ambientNpcs?.find(
			({ id }) => id === 'item-shop-customer'
		);
		expect(itemShopCustomer).toBeDefined();
		if (!itemShopCustomer) return;
		expect(scene.add.image).toHaveBeenCalledWith(
			itemShopCustomer.x,
			itemShopCustomer.y,
			'npc-pack',
			'guildMasterNpc'
		);
		Object.assign(phaserState.playerMarker, {
			x: itemShopCustomer.x,
			y: itemShopCustomer.y
		});
		scene.update(0, 16);
		Object.assign(phaserState.interactKeys.e, { justDown: true });
		scene.update(16, 16);

		expect(storyClient.getNpcStoryDialogue).not.toHaveBeenCalledWith(
			expect.objectContaining({ npcId: 'item-shop-customer' })
		);
	});

	it('blocks movement into Hero House furniture cores', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const bedCollision = heroHouseMap.interiorProps?.find(
			(prop) => prop.id === 'hero-house-bed'
		)?.collision;
		expect(bedCollision).toBeDefined();
		if (!bedCollision) return;
		const startY = bedCollision.y + bedCollision.height / 2 + PLAYER_COLLISION_RADIUS + 1;

		scene.create({ mapId: 'hero-house' });
		Object.assign(phaserState.playerMarker, { x: bedCollision.x, y: startY });
		phaserState.cursorKeys.up.isDown = true;
		scene.update(0, 50);

		expect(phaserState.playerMarker.x).toBe(bedCollision.x);
		expect(phaserState.playerMarker.y).toBe(startY);
	});

	it('keeps Hero House furniture collisions attached to the rendered props', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'hero-house' });
		const renderedProps = phaserState.imageMarkers.filter(
			(marker) =>
				marker.frame !== undefined &&
				['bed', 'bookshelf', 'table', 'crateStack'].includes(marker.frame)
		);
		expect(renderedProps).toHaveLength(4);
		expect(heroHouseMap.interiorProps?.every((prop) => prop.collision)).toBe(true);
	});

	it('renders Mira with item shop NPC art', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'item-shop' });

		expect(scene.add.image).toHaveBeenCalledWith(416, 320, 'npc-pack', 'miraItemShopNpc');
		const miraMarkers = phaserState.imageMarkers.filter(
			(marker) => marker.x === 416 && marker.y === 320 && marker.frame === 'miraItemShopNpc'
		);
		expect(miraMarkers).toHaveLength(1);
		expect(miraMarkers[0]!.setDisplaySize).toHaveBeenCalledWith(96, 87);
	});

	it('does not render placeholder NPCs in villager houses', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const lynn = villagerHouse1Map.npcs?.find(({ id }) => id === 'villager-lynn');
		expect(lynn).toBeDefined();
		if (!lynn) return;

		scene.create({ mapId: villagerHouse1Map.id });

		expect(scene.add.image).not.toHaveBeenCalledWith(lynn.x, lynn.y, 'starter-pack', 'titleBadge');
		expect(scene.add.image).toHaveBeenCalledWith(lynn.x, lynn.y, 'npc-pack', lynn.frameName);
		expect(
			phaserState.imageMarkers.some(
				(marker) => marker.x === lynn.x && marker.y === lynn.y && marker.frame === 'titleBadge'
			)
		).toBe(false);
	});
});

describe('WorldScene keeping Grik above the dialogue', () => {
	beforeEach(setUpWorldScene);
	afterEach(tearDownWorldScene);

	/** The bar of the dialogue panel in a 1280×720 window. */
	const bar = { left: 44, right: 1236, top: 516 };

	/** The house is smaller than the window: centred, with Grik at the breakfast table. */
	async function talkAtTheTable() {
		Object.assign(phaserState.mainCamera, { width: 1280, height: 720 });
		const { createDialogueSession } = await import('$lib/game/core/dialogue');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		scene.create({ mapId: heroHouseMap.id });
		Object.assign(phaserState.playerMarker, { x: 280, y: 432 });
		const sceneState = scene as unknown as {
			dialogue: { show: (session: unknown) => void; end: () => void };
			handleHudCommand: (command: HudCommand) => void;
		};
		sceneState.dialogue.show(
			createDialogueSession({ id: 'table', lines: [{ speaker: 'Grik', text: 'Cold stew.' }] })
		);
		sceneState.handleHudCommand({ type: 'dialogue-layout', covers: [bar] });
		const viewTop = () => phaserState.mainCamera.setBounds.mock.calls.at(-1)![1] as number;
		return { scene, sceneState, viewTop };
	}

	it('eases the camera down while the dialogue would hide him, and back afterwards', async () => {
		const { scene, sceneState, viewTop } = await talkAtTheTable();
		expect(viewTop()).toBe(-72);

		scene.update(0, 16);
		expect(viewTop()).toBeGreaterThan(-72);
		expect(viewTop()).toBeLessThan(-39);

		scene.update(16, 2000);
		expect(viewTop()).toBe(-39);
		expect(phaserState.mainCamera.setFollowOffset).toHaveBeenLastCalledWith(0, -33);

		sceneState.dialogue.end();
		scene.update(32, 2000);
		expect(viewTop()).toBe(-72);
	});

	it('does not move back up when a later line makes the panel shorter', async () => {
		const { scene, sceneState, viewTop } = await talkAtTheTable();
		scene.update(0, 2000);

		sceneState.handleHudCommand({
			type: 'dialogue-layout',
			covers: [{ ...bar, top: bar.top + 20 }]
		});
		scene.update(16, 2000);

		expect(viewTop()).toBe(-39);
	});

	it('does not frame a new dialogue by the last one before its panel is measured', async () => {
		const { scene, sceneState, viewTop } = await talkAtTheTable();
		sceneState.dialogue.end();
		scene.update(0, 2000);

		const { createDialogueSession } = await import('$lib/game/core/dialogue');
		sceneState.dialogue.show(
			createDialogueSession({ id: 'next', lines: [{ speaker: 'Grik', text: 'Still cold.' }] })
		);
		scene.update(16, 2000);

		expect(viewTop()).toBe(-72);
	});

	it('eases back across the re-render that a talk which moves the story on ends with', async () => {
		const { scene, viewTop } = await talkAtTheTable();
		scene.update(0, 2000);

		scene.create({ saveState: scene.saves.buildSaveState(), reason: 'story' });
		expect(viewTop()).toBe(-39);
		expect(phaserState.mainCamera.setFollowOffset).toHaveBeenLastCalledWith(0, -33);

		scene.update(16, 2000);
		expect(viewTop()).toBe(-72);
	});

	it('frames at once on a resize while still easing back from a closed dialogue', async () => {
		const { scene, sceneState, viewTop } = await talkAtTheTable();
		scene.update(0, 2000);
		sceneState.dialogue.end();
		scene.update(16, 16);
		expect(viewTop()).toBeGreaterThan(-72);

		const on = scene.scale.on as unknown as import('vitest').Mock;
		on.mock.calls.find(([name]) => name === 'resize')![1]();

		expect(viewTop()).toBe(-72);
	});

	it('moves at once when reduced motion is on', async () => {
		const { localeState } = await import('./test-harness/module-mocks');
		localeState.motionReduced = true;
		const { scene, viewTop } = await talkAtTheTable();

		scene.update(0, 16);

		expect(viewTop()).toBe(-39);
	});
});
