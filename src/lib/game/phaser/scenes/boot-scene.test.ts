import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { BattleStartPayload } from '$lib/game/core/battle';
import type { RegionalBackgroundRendererDiagnostic } from '$lib/game/phaser/renderer-diagnostics';
import { MAP_BACKGROUND_DEFAULT_SELECTIONS } from '$lib/game/content/backgrounds/map-background-registry';
import { GRID_SEA_TILESET, GRID_TILESET } from '$lib/game/content/maps/grid/tileset';
import { overworldMap } from '$lib/game/content/maps/overworld/map';
import { phaserState } from './test-harness/phaser-mock';
import { installHudCommandTarget, installLocationSearch } from './test-harness/scene-harness';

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

describe('BootScene', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('uses the generic map-keyed default registry for approved maps', () => {
		expect(MAP_BACKGROUND_DEFAULT_SELECTIONS['overworld']).toBeUndefined();
		expect(MAP_BACKGROUND_DEFAULT_SELECTIONS['hero-house']).toEqual({
			packageId: 'hero-house-painted',
			mode: 'production'
		});
	});

	it('starts the world scene on the opening map', async () => {
		const { BootScene } = await import('./BootScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new BootScene();

		scene.create();

		expect(scene.scene.start).toHaveBeenCalledWith(WorldScene.key, {
			reason: 'new',
			saveState: null
		});
	});

	it('forwards the createGame start request from the registry to the world scene', async () => {
		const { BootScene } = await import('./BootScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new BootScene();
		const resumeRequest = { reason: 'resume', saveState: { marker: 'slot-state' } } as const;
		Object.assign(scene, { registry: { get: vi.fn(() => resumeRequest) } });

		scene.init();
		scene.create();

		expect(scene.scene.start).toHaveBeenCalledWith(WorldScene.key, resumeRequest);
	});

	it('opens the ?battleTest= fight on a throwaway save instead of the world', async () => {
		const restoreLocation = installLocationSearch('?battleTest=wolves-2');
		const { BootScene } = await import('./BootScene');
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new BootScene();
		Object.assign(scene, { registry: { get: vi.fn(() => undefined) } });

		try {
			scene.init();
			scene.create();
		} finally {
			restoreLocation();
		}

		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			expect.objectContaining({
				testFightId: 'wolves-2',
				payload: expect.objectContaining({
					sourceEnemyId: 'forest-wolf',
					enemyCount: 2,
					sourceEncounterId: 'battle-test:wolves-2'
				})
			})
		);
		expect(scene.scene.start).not.toHaveBeenCalledWith(WorldScene.key, expect.anything());
	});

	it('opens the legacy snare boar-king alias in the old battle', async () => {
		const restoreLocation = installLocationSearch('?battleTest=boar-king-snare');
		const { BootScene } = await import('./BootScene');
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { RankBattleScene } = await import('./RankBattleScene');
		const scene = new BootScene();
		Object.assign(scene, { registry: { get: vi.fn(() => undefined) } });

		try {
			scene.init();
			scene.create();
		} finally {
			restoreLocation();
		}

		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			expect.objectContaining({
				testFightId: 'boar-king-snare',
				payload: expect.objectContaining({
					sourceEnemyId: 'boar-king',
					enemyCount: 1,
					sourceEncounterId: 'battle-test:boar-king-snare',
					saveState: expect.objectContaining({
						inventory: expect.objectContaining({
							stacks: [{ itemId: 'field-potion', quantity: 3 }]
						})
					})
				})
			})
		);
		expect(scene.scene.start).not.toHaveBeenCalledWith(RankBattleScene.key, expect.anything());
	});

	it('opens a ?battleTest= live encounter in the rank battle with its reference payload', async () => {
		const restoreLocation = installLocationSearch('?battleTest=wildwood-wolves-climb');
		const { BootScene } = await import('./BootScene');
		const { RankBattleScene } = await import('./RankBattleScene');
		const scene = new BootScene();
		Object.assign(scene, { registry: { get: vi.fn(() => undefined) } });

		try {
			scene.init();
			scene.create();
		} finally {
			restoreLocation();
		}

		expect(scene.scene.start).toHaveBeenCalledWith(
			RankBattleScene.key,
			expect.objectContaining({
				fightId: 'wildwood-wolves-climb',
				throwaway: true,
				payload: expect.objectContaining({
					enemyCount: 2,
					sourceEnemyId: 'forest-wolf',
					sourceEncounterId: 'wildwood-wolves-climb'
				})
			})
		);
		expect(scene.scene.start).toHaveBeenCalledOnce();
	});

	it('opens the dream dev link with both allies, dream settings and the raw encounter id', async () => {
		const restoreLocation = installLocationSearch('?battleTest=dream-wolf');
		const { BootScene } = await import('./BootScene');
		const { RankBattleScene } = await import('./RankBattleScene');
		const { isFacedFight } = await import('$lib/game/core/battle');
		const { createRankBattleSetup } = await import('$lib/game/core/rank-battle/setup');
		const scene = new BootScene();
		Object.assign(scene, { registry: { get: vi.fn(() => undefined) } });

		try {
			scene.init();
			scene.create();
		} finally {
			restoreLocation();
		}

		const call = vi
			.mocked(scene.scene.start)
			.mock.calls.find(([key]) => key === RankBattleScene.key);
		expect(call).toBeDefined();
		const startData = call![1] as {
			fightId: string;
			throwaway?: true;
			payload: BattleStartPayload;
		};
		const setup = createRankBattleSetup('dream-wolf', startData.payload.saveState);

		expect(startData.fightId).toBe('dream-wolf');
		expect(startData.throwaway).toBe(true);
		expect(startData.payload.sourceEncounterId).toBe('dream-wolf');
		expect(isFacedFight(startData.payload.saveState, 'dream-wolf')).toBe(true);
		expect(startData.payload.hero).toEqual(setup.hero);
		expect(setup.allies).toEqual(['drogg', 'borak']);
		expect(setup.settings).toEqual({
			startingNerve: 1,
			ordersEnabled: false,
			lesson: true,
			halfHpUntilSnared: true,
			allyDamage: 1
		});
	});

	it.each(['thornback-boar', 'boar-king'] as const)(
		'resolves the live encounter id collision for %s to the rank battle',
		async (encounterId) => {
			const restoreLocation = installLocationSearch(`?battleTest=${encounterId}`);
			const { BootScene } = await import('./BootScene');
			const { RankBattleScene } = await import('./RankBattleScene');
			const { SnareBattleScene } = await import('./SnareBattleScene');
			const scene = new BootScene();
			Object.assign(scene, { registry: { get: vi.fn(() => undefined) } });

			try {
				scene.init();
				scene.create();
			} finally {
				restoreLocation();
			}

			expect(scene.scene.start).toHaveBeenCalledWith(
				RankBattleScene.key,
				expect.objectContaining({
					fightId: encounterId,
					throwaway: true,
					payload: expect.objectContaining({ sourceEncounterId: encounterId })
				})
			);
			expect(scene.scene.start).not.toHaveBeenCalledWith(SnareBattleScene.key, expect.anything());
		}
	);

	it('ignores ?startMap= values that are not registered maps', async () => {
		const restoreLocation = installLocationSearch('?startMap=constructor');
		const { BootScene } = await import('./BootScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new BootScene();
		Object.assign(scene, { registry: { get: vi.fn(() => undefined) } });

		try {
			scene.init();
			scene.create();
		} finally {
			restoreLocation();
		}

		expect(scene.scene.start).toHaveBeenCalledWith(WorldScene.key, {
			reason: 'new',
			saveState: null
		});
	});

	it('starts a fresh run at the spawn of the ?startMap= dev-link map', async () => {
		const restoreLocation = installLocationSearch('?startMap=overworld');
		const { BootScene } = await import('./BootScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new BootScene();
		Object.assign(scene, { registry: { get: vi.fn(() => undefined) } });

		try {
			scene.init();
			scene.create();
		} finally {
			restoreLocation();
		}

		expect(scene.scene.start).toHaveBeenCalledWith(WorldScene.key, {
			reason: 'resume',
			saveState: expect.objectContaining({
				mapId: overworldMap.id,
				player: expect.objectContaining({
					x: overworldMap.spawn.x,
					y: overworldMap.spawn.y,
					facing: overworldMap.spawnDirection
				})
			})
		});
	});

	it('preloads the static and animation sheets', async () => {
		const {
			animationPackAsset,
			battleBackgroundAssets,
			environmentDressingAsset,
			heroFacingsAsset,
			interiorPropAsset,
			npcPackAsset,
			starterPackAsset,
			terrainTilesAsset
		} = await import('$lib/game/content/assets');
		const { BootScene } = await import('./BootScene');
		const scene = new BootScene();

		scene.preload();

		expect(scene.load.on).toHaveBeenCalledWith('loaderror', expect.any(Function));
		expect(scene.load.image).toHaveBeenCalledWith(starterPackAsset.key, starterPackAsset.path);
		expect(scene.load.image).toHaveBeenCalledWith(animationPackAsset.key, animationPackAsset.path);
		expect(scene.load.image).toHaveBeenCalledWith(heroFacingsAsset.key, heroFacingsAsset.path);
		expect(scene.load.image).toHaveBeenCalledWith(npcPackAsset.key, npcPackAsset.path);
		expect(scene.load.image).toHaveBeenCalledWith(interiorPropAsset.key, interiorPropAsset.path);
		expect(scene.load.image).toHaveBeenCalledWith(
			environmentDressingAsset.key,
			environmentDressingAsset.path
		);
		expect(scene.load.image).toHaveBeenCalledWith(terrainTilesAsset.key, terrainTilesAsset.path);
		expect(scene.load.image).toHaveBeenCalledWith(GRID_TILESET.key, GRID_TILESET.path);
		expect(scene.load.image).toHaveBeenCalledWith(GRID_SEA_TILESET.key, GRID_SEA_TILESET.path);
		for (const asset of Object.values(battleBackgroundAssets)) {
			expect(scene.load.image).toHaveBeenCalledWith(asset.key, asset.path);
		}
	});

	it('preloads only the interior packages by default and emits exact renderer evidence', async () => {
		const restoreLocation = installLocationSearch('');
		const target = installHudCommandTarget();
		const diagnostics: RegionalBackgroundRendererDiagnostic[] = [];
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const interiorPackages = VILLAGE_INTERIOR_PACKAGES;
		const interiorAssets = interiorPackages.flatMap(({ assets }) => assets);
		const interiorPackageIds = interiorPackages.map(({ id }) => id);
		const { REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT } =
			await import('$lib/game/phaser/renderer-diagnostics');
		target.target.addEventListener(REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<RegionalBackgroundRendererDiagnostic>).detail);
		});
		const scene = new (await import('./BootScene')).BootScene();

		try {
			scene.preload();

			expect(scene.load.image).not.toHaveBeenCalledWith(
				expect.anything(),
				expect.stringContaining('/game/assets/regions/')
			);
			const interiorCalls = vi
				.mocked(scene.load.image)
				.mock.calls.filter(([, path]) => String(path).includes('/game/assets/interiors/'));
			expect(interiorCalls).toEqual(interiorAssets.map(({ key, path }) => [key, path]));
			for (const asset of interiorAssets) {
				scene.load.emit('filecomplete', asset.key, 'image', {});
			}
			scene.load.emit('complete');

			expect(diagnostics).toEqual([
				{
					renderer: 'webgl',
					packageIds: [...interiorPackageIds].sort(),
					requiredAssetKeys: interiorAssets.map(({ key }) => key).sort(),
					completedAssetKeys: interiorAssets.map(({ key }) => key).sort(),
					maxTextureSize: 4096,
					regionalBackgroundLoadMs: expect.any(Number)
				}
			]);
		} finally {
			target.restore();
			restoreLocation();
		}
	});

	it('emits a deliberate zero completion when regional backgrounds are off', async () => {
		const restoreLocation = installLocationSearch('?regionalBackground=off');
		const target = installHudCommandTarget();
		const diagnostics: RegionalBackgroundRendererDiagnostic[] = [];
		const { REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT } =
			await import('$lib/game/phaser/renderer-diagnostics');
		target.target.addEventListener(REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<RegionalBackgroundRendererDiagnostic>).detail);
		});
		const scene = new (await import('./BootScene')).BootScene();

		try {
			scene.preload();
			scene.load.emit('filecomplete', 'hero-house-painted-base', 'image', {});
			scene.load.emit('complete');

			expect(scene.load.image).not.toHaveBeenCalledWith(
				expect.anything(),
				expect.stringContaining('/game/assets/regions/')
			);
			expect(diagnostics[0]).toMatchObject({
				packageIds: [],
				requiredAssetKeys: [],
				completedAssetKeys: [],
				regionalBackgroundLoadMs: null
			});
		} finally {
			target.restore();
			restoreLocation();
		}
	});

	it('emits WebGL renderer evidence with one maximum-texture-size query', async () => {
		const restoreLocation = installLocationSearch('?regionalBackground=off');
		const { REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT } =
			await import('$lib/game/phaser/renderer-diagnostics');
		const { BootScene } = await import('./BootScene');
		const target = installHudCommandTarget();
		const now = vi.spyOn(performance, 'now');
		now.mockReturnValueOnce(10).mockReturnValueOnce(25);
		const diagnostics: RegionalBackgroundRendererDiagnostic[] = [];
		target.target.addEventListener(REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<RegionalBackgroundRendererDiagnostic>).detail);
		});
		const scene = new BootScene();

		try {
			scene.preload();
			scene.load.emit('complete');

			expect(phaserState.gl.getParameter).toHaveBeenCalledOnce();
			expect(phaserState.gl.getParameter).toHaveBeenCalledWith(phaserState.gl.MAX_TEXTURE_SIZE);
			expect(diagnostics).toEqual([
				{
					renderer: 'webgl',
					packageIds: [],
					requiredAssetKeys: [],
					completedAssetKeys: [],
					maxTextureSize: 4096,
					regionalBackgroundLoadMs: null
				}
			]);
		} finally {
			restoreLocation();
			now.mockRestore();
			target.restore();
		}
	});

	it('reports null maxTextureSize when the WebGL query throws', async () => {
		const restoreLocation = installLocationSearch('?regionalBackground=off');
		const { REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT } =
			await import('$lib/game/phaser/renderer-diagnostics');
		const { BootScene } = await import('./BootScene');
		const target = installHudCommandTarget();
		const now = vi.spyOn(performance, 'now');
		now.mockReturnValueOnce(10).mockReturnValueOnce(25);
		const diagnostics: RegionalBackgroundRendererDiagnostic[] = [];
		target.target.addEventListener(REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<RegionalBackgroundRendererDiagnostic>).detail);
		});
		const scene = new BootScene();
		phaserState.gl.getParameter = vi.fn(() => {
			throw new Error('WebGL context lost');
		});

		try {
			scene.preload();
			scene.load.emit('complete');

			expect(diagnostics).toEqual([
				{
					renderer: 'webgl',
					packageIds: [],
					requiredAssetKeys: [],
					completedAssetKeys: [],
					maxTextureSize: null,
					regionalBackgroundLoadMs: null
				}
			]);
		} finally {
			restoreLocation();
			phaserState.gl.getParameter = vi.fn(() => 4096);
			now.mockRestore();
			target.restore();
		}
	});

	it('reports Canvas with no texture limit without touching WebGL', async () => {
		const restoreLocation = installLocationSearch('?regionalBackground=off');
		const { REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT } =
			await import('$lib/game/phaser/renderer-diagnostics');
		const { BootScene } = await import('./BootScene');
		const target = installHudCommandTarget();
		const now = vi.spyOn(performance, 'now');
		now.mockReturnValueOnce(5).mockReturnValueOnce(9);
		const diagnostics: RegionalBackgroundRendererDiagnostic[] = [];
		target.target.addEventListener(REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<RegionalBackgroundRendererDiagnostic>).detail);
		});
		phaserState.renderer.type = 1;
		const scene = new BootScene();

		try {
			scene.preload();
			scene.load.emit('complete');

			expect(phaserState.gl.getParameter).not.toHaveBeenCalled();
			expect(diagnostics).toEqual([
				{
					renderer: 'canvas',
					packageIds: [],
					requiredAssetKeys: [],
					completedAssetKeys: [],
					maxTextureSize: null,
					regionalBackgroundLoadMs: null
				}
			]);
		} finally {
			restoreLocation();
			phaserState.renderer.type = 2;
			now.mockRestore();
			target.restore();
		}
	});

	it('reports zero regional completions when the catalog is empty', async () => {
		const restoreLocation = installLocationSearch('?regionalBackground=off');
		const { REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT } =
			await import('$lib/game/phaser/renderer-diagnostics');
		const { BootScene } = await import('./BootScene');
		const target = installHudCommandTarget();
		const now = vi.spyOn(performance, 'now');
		const diagnostics: RegionalBackgroundRendererDiagnostic[] = [];
		target.target.addEventListener(REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<RegionalBackgroundRendererDiagnostic>).detail);
		});
		phaserState.renderer.type = 2;
		const scene = new BootScene();

		try {
			scene.preload();
			scene.load.emit('filecomplete', 'unrelated-image', 'image', {});
			scene.load.emit('complete');

			expect(diagnostics).toEqual([
				{
					renderer: 'webgl',
					packageIds: [],
					requiredAssetKeys: [],
					completedAssetKeys: [],
					maxTextureSize: 4096,
					regionalBackgroundLoadMs: null
				}
			]);
		} finally {
			restoreLocation();
			now.mockRestore();
			target.restore();
		}
	});

	it('emits once per loader completion lifecycle and removes regional completion bookkeeping', async () => {
		const { REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT } =
			await import('$lib/game/phaser/renderer-diagnostics');
		const { BootScene } = await import('./BootScene');
		const target = installHudCommandTarget();
		const now = vi.spyOn(performance, 'now');
		now.mockReturnValueOnce(3).mockReturnValueOnce(7);
		const diagnostics: RegionalBackgroundRendererDiagnostic[] = [];
		target.target.addEventListener(REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<RegionalBackgroundRendererDiagnostic>).detail);
		});
		const scene = new BootScene();

		try {
			scene.preload();
			scene.load.emit('complete');
			scene.load.emit('complete');

			expect(diagnostics).toHaveLength(1);
			expect(scene.load.listenerCount('complete')).toBe(0);
			expect(scene.load.listenerCount('filecomplete')).toBe(0);
		} finally {
			now.mockRestore();
			target.restore();
		}
	});

	it('keeps regional timing null when no active background fails', async () => {
		const restoreLocation = installLocationSearch('?regionalBackground=off');
		const { REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT } =
			await import('$lib/game/phaser/renderer-diagnostics');
		const { BootScene } = await import('./BootScene');
		const target = installHudCommandTarget();
		const now = vi.spyOn(performance, 'now');
		now.mockReturnValueOnce(10).mockReturnValueOnce(30);
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const diagnostics: RegionalBackgroundRendererDiagnostic[] = [];
		target.target.addEventListener(REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<RegionalBackgroundRendererDiagnostic>).detail);
		});
		const scene = new BootScene();

		try {
			scene.preload();
			scene.load.emit('complete');

			expect(diagnostics[0]?.regionalBackgroundLoadMs).toBeNull();
			expect(diagnostics[0]?.completedAssetKeys).toEqual([]);
		} finally {
			restoreLocation();
			error.mockRestore();
			now.mockRestore();
			target.restore();
		}
	});

	it('reports null timing and zero completions when no regional background is registered', async () => {
		const restoreLocation = installLocationSearch('?regionalBackground=off');
		const assetsModule = await import('$lib/game/content/assets');
		const { REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT } =
			await import('$lib/game/phaser/renderer-diagnostics');
		const { BootScene } = await import('./BootScene');
		const mutableAssets = assetsModule.regionalBackgroundAssets as unknown as Array<{
			key: string;
			path: string;
		}>;
		const savedAssets = [...mutableAssets];
		mutableAssets.splice(0, mutableAssets.length);
		const target = installHudCommandTarget();
		const now = vi.spyOn(performance, 'now');
		const diagnostics: RegionalBackgroundRendererDiagnostic[] = [];
		target.target.addEventListener(REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<RegionalBackgroundRendererDiagnostic>).detail);
		});
		const scene = new BootScene();

		try {
			scene.preload();
			scene.load.emit('complete');

			expect(now).not.toHaveBeenCalled();
			expect(diagnostics[0]?.regionalBackgroundLoadMs).toBeNull();
			expect(diagnostics[0]?.completedAssetKeys).toEqual([]);
		} finally {
			restoreLocation();
			mutableAssets.push(...savedAssets);
			now.mockRestore();
			target.restore();
		}
	});

	it('skips queueing regional backgrounds when the URL disables them', async () => {
		const { BootScene } = await import('./BootScene');
		const previousLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
		Object.defineProperty(globalThis, 'location', {
			configurable: true,
			value: { search: '?regionalBackground=off' }
		});

		try {
			const scene = new BootScene();

			scene.preload();

			expect(scene.load.image).not.toHaveBeenCalledWith(
				expect.anything(),
				expect.stringContaining('/game/assets/regions/')
			);
		} finally {
			if (previousLocation) {
				Object.defineProperty(globalThis, 'location', previousLocation);
			} else {
				Reflect.deleteProperty(globalThis, 'location');
			}
		}
	});
});
