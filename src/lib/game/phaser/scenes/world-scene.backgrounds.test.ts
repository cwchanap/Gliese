import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	blacksmithInteriorMap,
	heroHouseMap,
	guildHallMap,
	maps,
	itemShopMap,
	shrineOfAuroraInteriorMap,
	villagerHouse1Map,
	villagerHouse2Map,
	villagerHouse3Map
} from '$lib/game/content/maps';
import type { MapBackgroundImage, WorldMapDefinition } from '$lib/game/content/maps/types';
import type { RegionalBackgroundRendererDiagnostic } from '$lib/game/phaser/renderer-diagnostics';
import type { RegionalBackgroundPlaneRenderDiagnostic } from '$lib/game/phaser/regional-background-plane-render-diagnostics';
import type {
	MapBackgroundPackageDefinition,
	MapBackgroundPackageSelection
} from '$lib/game/content/backgrounds/map-background-package';
import { phaserState } from './test-harness/phaser-mock';
import {
	setUpWorldScene,
	tearDownWorldScene,
	openingView,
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

function collisionIdsOf(source: WorldMapDefinition) {
	const map = openingView(source);
	return [
		...(map.blockers ?? []).map(({ id }) => id),
		...(map.interiorProps ?? []).flatMap(({ collision }) => (collision ? [collision.id] : []))
	].sort();
}

function statefulObjectIdsOf(source: WorldMapDefinition) {
	const map = openingView(source);
	return [
		...map.transitions.map(({ id }) => id),
		...(map.pickups ?? []).map(({ id }) => id),
		...(map.encounters ?? []).map(({ id }) => id),
		...(map.npcs ?? []).map(({ id }) => id),
		...(map.ambientNpcs ?? []).map(({ id }) => id),
		...(map.discoveries ?? []).map(({ id }) => id),
		...(map.combatBounds ?? []).map(({ id }) => id)
	].sort();
}

const itemShopCollisionIds = collisionIdsOf(itemShopMap);
const itemShopStatefulObjectIds = statefulObjectIdsOf(itemShopMap);
const blacksmithCollisionIds = collisionIdsOf(blacksmithInteriorMap);
const blacksmithStatefulObjectIds = statefulObjectIdsOf(blacksmithInteriorMap);
const heroHouseCollisionIds = collisionIdsOf(heroHouseMap);
const heroHouseStatefulObjectIds = statefulObjectIdsOf(heroHouseMap);
const villagerHouse1CollisionIds = collisionIdsOf(villagerHouse1Map);
const villagerHouse1StatefulObjectIds = statefulObjectIdsOf(villagerHouse1Map);
const villagerHouse2CollisionIds = collisionIdsOf(villagerHouse2Map);
const villagerHouse2StatefulObjectIds = statefulObjectIdsOf(villagerHouse2Map);
const villagerHouse3CollisionIds = collisionIdsOf(villagerHouse3Map);
const villagerHouse3StatefulObjectIds = statefulObjectIdsOf(villagerHouse3Map);
const shrineCollisionIds = collisionIdsOf(shrineOfAuroraInteriorMap);
const shrineStatefulObjectIds = statefulObjectIdsOf(shrineOfAuroraInteriorMap);

describe('WorldScene', () => {
	beforeEach(setUpWorldScene);
	afterEach(tearDownWorldScene);

	const twoPlaneBaseTextureKey = 'two-plane-base';

	const twoPlaneForegroundTextureKey = 'two-plane-foreground';

	const twoPlaneBackgrounds = [
		{
			id: 'two-plane-base-image',
			x: 320,
			y: 160,
			width: 640,
			height: 320,
			textureKey: twoPlaneBaseTextureKey,
			plane: 'base' as const,
			drawOrder: 10
		},
		{
			id: 'two-plane-foreground-image',
			x: 352,
			y: 192,
			width: 640,
			height: 320,
			textureKey: twoPlaneForegroundTextureKey,
			plane: 'foreground' as const,
			drawOrder: 20
		}
	] satisfies readonly MapBackgroundImage[];

	function registerTwoPlaneBackgroundTestMap() {
		maps['scene-support-test'] = {
			id: 'scene-support-test',
			width: 20,
			height: 20,
			spawnDirection: 'right',
			spawn: { x: 96, y: 96 },
			transitions: [],
			blockers: [
				{
					id: 'two-plane-base-only',
					x: 96,
					y: 160,
					width: 32,
					height: 64,
					kind: 'ruin-wall',
					visual: {
						mode: 'fallback-only',
						ownerCrops: [
							{
								cropId: 'two-plane-base',
								requiredBackgroundIds: ['two-plane-base-image']
							}
						]
					}
				},
				{
					id: 'two-plane-multi-owner',
					x: 128,
					y: 160,
					width: 32,
					height: 64,
					kind: 'ruin-wall',
					visual: {
						mode: 'fallback-only',
						ownerCrops: [
							{
								cropId: 'two-plane-complete',
								requiredBackgroundIds: ['two-plane-base-image', 'two-plane-foreground-image']
							}
						]
					}
				},
				{
					id: 'two-plane-implicit-always',
					x: 160,
					y: 160,
					width: 32,
					height: 64,
					kind: 'ruin-wall'
				},
				{
					id: 'two-plane-explicit-always',
					x: 192,
					y: 160,
					width: 32,
					height: 64,
					kind: 'ruin-wall',
					visual: { mode: 'always' }
				}
			],
			interiorProps: [
				{
					id: 'two-plane-base-only-prop',
					x: 224,
					y: 160,
					width: 32,
					height: 32,
					frameName: 'table',
					visual: {
						mode: 'fallback-only',
						ownerCrops: [
							{
								cropId: 'two-plane-base',
								requiredBackgroundIds: ['two-plane-base-image']
							}
						]
					}
				},
				{
					id: 'two-plane-complete-prop',
					x: 256,
					y: 160,
					width: 32,
					height: 32,
					frameName: 'table',
					visual: {
						mode: 'fallback-only',
						ownerCrops: [
							{
								cropId: 'two-plane-complete',
								requiredBackgroundIds: ['two-plane-base-image', 'two-plane-foreground-image']
							}
						]
					}
				}
			]
		};
		for (const textureKey of [twoPlaneBaseTextureKey, twoPlaneForegroundTextureKey]) {
			phaserState.regionalBackgroundTextureMocks.set(textureKey, {
				key: textureKey,
				source: [{ width: 640, height: 320 }],
				get: vi.fn(() => ({ cutWidth: 640, cutHeight: 320 }))
			});
		}
	}

	function registerRegistryDrivenDefaultTestMap() {
		maps['scene-registry-default-test'] = {
			id: 'scene-registry-default-test',
			width: 20,
			height: 20,
			spawnDirection: 'right',
			spawn: { x: 96, y: 96 },
			transitions: []
		};
		for (const textureKey of [twoPlaneBaseTextureKey, twoPlaneForegroundTextureKey]) {
			phaserState.regionalBackgroundTextureMocks.set(textureKey, {
				key: textureKey,
				source: [{ width: 640, height: 320 }],
				get: vi.fn(() => ({ cutWidth: 640, cutHeight: 320 }))
			});
		}
	}

	function selectedSceneSupportPackage(
		id: string,
		backgrounds: readonly MapBackgroundImage[],
		coverage: MapBackgroundPackageDefinition['coverage'] = 'full-map'
	): MapBackgroundPackageSelection {
		const definition: MapBackgroundPackageDefinition = {
			id,
			mapId: 'scene-support-test',
			coverage,
			assets: backgrounds.map(({ textureKey }) => ({
				key: textureKey,
				path: `/game/assets/${textureKey}.png`
			})),
			backgrounds,
			visualOwners: []
		};
		return { mode: 'review', definition };
	}

	function selectedTwoPlanePackage(): MapBackgroundPackageSelection {
		return selectedSceneSupportPackage('scene-support-two-plane-review', twoPlaneBackgrounds);
	}

	function createSelectedTwoPlaneScene(scene: { create(data: unknown): void }) {
		scene.create({
			mapId: 'scene-support-test',
			mapBackgroundPackageSelection: selectedTwoPlanePackage()
		});
	}

	const twoPlaneBackgroundMarkers = () =>
		phaserState.imageMarkers.filter(
			(marker) =>
				(marker.texture === twoPlaneBaseTextureKey ||
					marker.texture === twoPlaneForegroundTextureKey) &&
				marker.destroy.mock.calls.length === 0
		);

	const twoPlaneBlockerMarkers = () =>
		phaserState.tileSpriteMarkers.filter((marker) => marker.frame === 'ruinWall');

	const twoPlaneOwnedPropMarkers = () =>
		phaserState.imageMarkers.filter(
			(marker) =>
				marker.texture === 'interior-props' &&
				marker.frame === 'table' &&
				[224, 256].includes(marker.x)
		);

	const alternativeEastBoundaryTextureKey = 'alternative-east-boundary';

	const alternativeWildwoodBaseTextureKey = 'alternative-wildwood-base';

	const alternativeWildwoodForegroundTextureKey = 'alternative-wildwood-foreground';

	const alternativeBackgrounds = [
		{
			id: 'alternative-east-boundary-base-image',
			x: 320,
			y: 160,
			width: 640,
			height: 320,
			textureKey: alternativeEastBoundaryTextureKey,
			plane: 'base' as const,
			drawOrder: 10
		},
		{
			id: 'alternative-wildwood-base-image',
			x: 352,
			y: 192,
			width: 640,
			height: 320,
			textureKey: alternativeWildwoodBaseTextureKey,
			plane: 'base' as const,
			drawOrder: 20
		},
		{
			id: 'alternative-wildwood-foreground-image',
			x: 384,
			y: 224,
			width: 640,
			height: 320,
			textureKey: alternativeWildwoodForegroundTextureKey,
			plane: 'foreground' as const,
			drawOrder: 20
		}
	] satisfies readonly MapBackgroundImage[];

	function registerAlternativeOwnerBackgroundTestMap() {
		const eastBoundaryBackgroundId = 'alternative-east-boundary-base-image';
		const wildwoodBaseBackgroundId = 'alternative-wildwood-base-image';
		const wildwoodForegroundBackgroundId = 'alternative-wildwood-foreground-image';
		const alternativeVisual = {
			mode: 'fallback-only' as const,
			ownerCrops: [
				{
					cropId: 'outer-boundary-east-forest-lane',
					requiredBackgroundIds: [eastBoundaryBackgroundId]
				},
				{
					cropId: 'wildwood',
					requiredBackgroundIds: [wildwoodBaseBackgroundId, wildwoodForegroundBackgroundId]
				}
			]
		};

		maps['scene-support-test'] = {
			id: 'scene-support-test',
			width: 20,
			height: 20,
			spawnDirection: 'right',
			spawn: { x: 96, y: 96 },
			transitions: [],
			blockers: [
				{
					id: 'alternative-owner-blocker',
					x: 96,
					y: 160,
					width: 32,
					height: 64,
					kind: 'ruin-wall',
					visual: alternativeVisual
				}
			],
			interiorProps: [
				{
					id: 'alternative-owner-prop',
					x: 160,
					y: 160,
					width: 32,
					height: 32,
					frameName: 'table',
					visual: alternativeVisual
				}
			]
		};

		for (const textureKey of [
			alternativeEastBoundaryTextureKey,
			alternativeWildwoodBaseTextureKey,
			alternativeWildwoodForegroundTextureKey
		]) {
			phaserState.regionalBackgroundTextureMocks.set(textureKey, {
				key: textureKey,
				source: [{ width: 640, height: 320 }],
				get: vi.fn(() => ({ cutWidth: 640, cutHeight: 320 }))
			});
		}
	}

	function selectedAlternativePackage(): MapBackgroundPackageSelection {
		return selectedSceneSupportPackage('scene-support-alternative-review', alternativeBackgrounds);
	}

	function createSelectedAlternativeScene(scene: { create(data: unknown): void }) {
		scene.create({
			mapId: 'scene-support-test',
			mapBackgroundPackageSelection: selectedAlternativePackage()
		});
	}

	const alternativeOwnedBlockerMarkers = () =>
		phaserState.tileSpriteMarkers.filter(
			(marker) => marker.frame === 'ruinWall' && marker.x === 96
		);

	const alternativeOwnedPropMarkers = () =>
		phaserState.imageMarkers.filter(
			(marker) =>
				marker.texture === 'interior-props' && marker.frame === 'table' && marker.x === 160
		);

	const alternativeBackgroundMarkers = () =>
		phaserState.imageMarkers.filter((marker) =>
			[
				alternativeEastBoundaryTextureKey,
				alternativeWildwoodBaseTextureKey,
				alternativeWildwoodForegroundTextureKey
			].includes(marker.texture)
		);

	function installPlaneDiagnosticListener() {
		const target = installHudCommandTarget();
		const diagnostics: RegionalBackgroundPlaneRenderDiagnostic[] = [];
		target.target.addEventListener(
			'gliese:regional-background-plane-render-diagnostic',
			(event) => {
				diagnostics.push((event as CustomEvent<RegionalBackgroundPlaneRenderDiagnostic>).detail);
			}
		);
		return { ...target, diagnostics };
	}

	it('preloads a selected non-Meadow package from the map-keyed registry default', async () => {
		registerRegistryDrivenDefaultTestMap();
		const restoreLocation = installLocationSearch('');
		const target = installHudCommandTarget();
		const diagnostics: RegionalBackgroundRendererDiagnostic[] = [];
		const { REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT } =
			await import('$lib/game/phaser/renderer-diagnostics');
		target.target.addEventListener(REGIONAL_BACKGROUND_RENDERER_DIAGNOSTIC_EVENT, (event) => {
			diagnostics.push((event as CustomEvent<RegionalBackgroundRendererDiagnostic>).detail);
		});
		const { BootScene } = await import('./BootScene');
		const scene = new BootScene();

		try {
			scene.preload();

			expect(scene.load.image).toHaveBeenCalledWith(
				'two-plane-base',
				'/game/assets/scene-support-registry/base.png'
			);
			expect(scene.load.image).toHaveBeenCalledWith(
				'two-plane-foreground',
				'/game/assets/scene-support-registry/foreground.png'
			);
			scene.load.emit('filecomplete', 'two-plane-base', 'image', {});
			scene.load.emit('filecomplete', 'two-plane-foreground', 'image', {});
			scene.load.emit('complete');

			expect(diagnostics[0]?.packageIds).toContain('scene-support-registry-default');
		} finally {
			target.restore();
			restoreLocation();
		}
	});

	it('resolves the registry default for a non-Meadow map through transactional rendering', async () => {
		registerRegistryDrivenDefaultTestMap();
		const target = installPlaneDiagnosticListener();
		const restoreLocation = installLocationSearch('');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'scene-registry-default-test' });

			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'scene-registry-default-test',
				packageId: 'scene-support-registry-default',
				presentationMode: 'painted',
				selectedBackgroundIds: ['two-plane-base-image', 'two-plane-foreground-image']
			});
			expect(twoPlaneBackgroundMarkers()).toHaveLength(2);
			expect(scene.make.tilemap).not.toHaveBeenCalled();
		} finally {
			target.restore();
			restoreLocation();
		}
	});

	it('renders the painted Hero House package with its exact transform and runtime IDs', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const heroHousePackage = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'hero-house-painted'
		);
		if (!heroHousePackage) throw new Error('Hero House painted package is not registered');
		const base = heroHousePackage.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Hero House painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'hero-house' });

			expect(scene.make.tilemap).not.toHaveBeenCalled();
			expect(phaserState.tileSpriteMarkers).toHaveLength(0);
			expect(
				phaserState.imageMarkers.filter((marker) => marker.texture === 'interior-props')
			).toHaveLength(0);
			expect(phaserState.imageMarkers).toContainEqual(
				expect.objectContaining({
					x: 352,
					y: 288,
					texture: base.textureKey
				})
			);
			const backgroundMarker = phaserState.imageMarkers.find(
				(marker) => marker.texture === base.textureKey
			);
			expect(backgroundMarker?.setOrigin).toHaveBeenCalledWith(0.5, 0.5);
			expect(backgroundMarker?.setDisplaySize).toHaveBeenCalledWith(704, 576);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'hero-house',
				packageId: 'hero-house-painted',
				presentationMode: 'painted',
				requiredBackgroundIds: ['hero-house-painted-base-image'],
				selectedBackgroundIds: ['hero-house-painted-base-image'],
				successfulBackgroundIds: ['hero-house-painted-base-image'],
				collisionIds: heroHouseCollisionIds,
				statefulObjectIds: heroHouseStatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries[0]).toMatchObject({
				id: 'hero-house-painted-base-image',
				textureKey: 'hero-house-painted-base',
				status: 'rendered',
				expectedDimensions: { width: 704, height: 576 },
				observedDimensions: { width: 704, height: 576 },
				renderTransform: {
					x: 352,
					y: 288,
					originX: 0.5,
					originY: 0.5
				}
			});
		} finally {
			target.restore();
		}
	});

	it('falls back to the complete Hero House legacy package when its base is missing', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const heroHousePackage = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'hero-house-painted'
		);
		if (!heroHousePackage) throw new Error('Hero House painted package is not registered');
		const base = heroHousePackage.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Hero House painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		phaserState.missingTextureKeys.add(base.textureKey);
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'hero-house' });

			expect(scene.make.tilemap).toHaveBeenCalledOnce();
			expect(phaserState.imageMarkers.some(({ texture }) => texture === base.textureKey)).toBe(
				false
			);
			expect(phaserState.tileSpriteMarkers).toHaveLength(heroHouseMap.blockers?.length ?? 0);
			expect(
				phaserState.imageMarkers.filter((marker) => marker.texture === 'interior-props')
			).toHaveLength(heroHouseMap.interiorProps?.length ?? 0);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'hero-house',
				packageId: null,
				presentationMode: 'fallback',
				requiredBackgroundIds: ['hero-house-painted-base-image'],
				selectedBackgroundIds: [],
				successfulBackgroundIds: [],
				collisionIds: heroHouseCollisionIds,
				statefulObjectIds: heroHouseStatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries[0]).toMatchObject({
				id: 'hero-house-painted-base-image',
				status: 'missing-texture',
				observedDimensions: null
			});
		} finally {
			target.restore();
		}
	});

	it('renders the painted Guild Hall base and foreground at the exact map transform', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const guildHallPackage = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'guild-hall-painted'
		);
		if (!guildHallPackage) throw new Error('Guild Hall painted package is not registered');
		for (const background of guildHallPackage.backgrounds) {
			phaserState.regionalBackgroundTextureMocks.set(background.textureKey, {
				key: background.textureKey,
				source: [{ width: background.width, height: background.height }],
				get: vi.fn(() => ({ cutWidth: background.width, cutHeight: background.height }))
			});
		}
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'guild-hall' });

			const backgroundMarkers = phaserState.imageMarkers.filter((marker) =>
				guildHallPackage.backgrounds.some(({ textureKey }) => textureKey === marker.texture)
			);
			expect(backgroundMarkers).toHaveLength(2);
			for (const background of guildHallPackage.backgrounds) {
				const marker = backgroundMarkers.find(({ texture }) => texture === background.textureKey);
				expect(marker).toMatchObject({
					x: 512,
					y: 416,
					texture: background.textureKey
				});
				expect(marker?.setOrigin).toHaveBeenCalledWith(0.5, 0.5);
				expect(marker?.setDisplaySize).toHaveBeenCalledWith(1024, 832);
			}
			const baseMarker = backgroundMarkers.find(
				({ texture }) => texture === 'guild-hall-painted-base'
			);
			const foregroundMarker = backgroundMarkers.find(
				({ texture }) => texture === 'guild-hall-painted-foreground'
			);
			expect(baseMarker?.setDepth).toHaveBeenCalledWith(-9);
			expect(foregroundMarker?.setDepth).toHaveBeenCalledWith(100.0001);
			expect(phaserState.imageMarkers.indexOf(baseMarker!)).toBeLessThan(
				phaserState.imageMarkers.indexOf(foregroundMarker!)
			);

			expect(scene.make.tilemap).not.toHaveBeenCalled();
			expect(phaserState.tileSpriteMarkers).toHaveLength(0);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === 'interior-props')
			).toHaveLength(0);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === 'environment-dressing')
			).toHaveLength(0);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'guild-hall',
				packageId: 'guild-hall-painted',
				presentationMode: 'painted',
				requiredBackgroundIds: guildHallPackage.backgrounds.map(({ id }) => id),
				selectedBackgroundIds: guildHallPackage.backgrounds.map(({ id }) => id),
				successfulBackgroundIds: guildHallPackage.backgrounds.map(({ id }) => id)
			});
		} finally {
			target.restore();
		}
	});

	it('falls back to every Guild Hall legacy overlay when its foreground is missing', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const guildHallPackage = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'guild-hall-painted'
		);
		if (!guildHallPackage) throw new Error('Guild Hall painted package is not registered');
		const base = guildHallPackage.backgrounds.find(({ plane }) => plane === 'base');
		const foreground = guildHallPackage.backgrounds.find(({ plane }) => plane === 'foreground');
		if (!base || !foreground) throw new Error('Guild Hall painted planes are incomplete');
		for (const background of [base, foreground]) {
			phaserState.regionalBackgroundTextureMocks.set(background.textureKey, {
				key: background.textureKey,
				source: [{ width: background.width, height: background.height }],
				get: vi.fn(() => ({ cutWidth: background.width, cutHeight: background.height }))
			});
		}
		phaserState.missingTextureKeys.add(foreground.textureKey);
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'guild-hall' });

			const baseMarker = phaserState.imageMarkers.find(
				({ texture }) => texture === base.textureKey
			);
			expect(baseMarker?.destroy).toHaveBeenCalledOnce();
			expect(
				phaserState.imageMarkers.filter(
					({ texture, destroy }) =>
						(texture === base.textureKey || texture === foreground.textureKey) &&
						destroy.mock.calls.length === 0
				)
			).toHaveLength(0);
			expect(scene.make.tilemap).toHaveBeenCalledOnce();
			expect(phaserState.tileSpriteMarkers).toHaveLength(guildHallMap.blockers?.length ?? 0);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === 'interior-props')
			).toHaveLength(guildHallMap.interiorProps?.length ?? 0);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'guild-hall',
				packageId: null,
				presentationMode: 'fallback',
				requiredBackgroundIds: guildHallPackage.backgrounds.map(({ id }) => id),
				selectedBackgroundIds: [],
				successfulBackgroundIds: [],
				selectedFallbackBlockerIds: guildHallMap.blockers?.map(({ id }) => id)
			});
			expect(target.diagnostics[0]?.entries.map(({ status }) => status)).toEqual([
				'rendered',
				'missing-texture'
			]);
		} finally {
			target.restore();
		}
	});

	it('renders the painted Item Shop base while keeping live actors and collisions', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const itemShopPackage = VILLAGE_INTERIOR_PACKAGES.find(({ id }) => id === 'item-shop-painted');
		if (!itemShopPackage) throw new Error('Item Shop painted package is not registered');
		const base = itemShopPackage.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Item Shop painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'item-shop' });

			expect(itemShopPackage.backgrounds.map(({ plane }) => plane)).toEqual(['base']);
			expect(scene.make.tilemap).not.toHaveBeenCalled();
			expect(phaserState.tileSpriteMarkers).toHaveLength(0);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === 'interior-props')
			).toHaveLength(0);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === 'environment-dressing')
			).toHaveLength(0);

			expect(phaserState.playerMarker).toMatchObject({
				x: itemShopMap.spawn.x,
				y: itemShopMap.spawn.y,
				frame: { name: 'heroIdle0' }
			});
			expect(phaserState.playerMarker.setDisplaySize).toHaveBeenCalledWith(90, 90);
			expect(phaserState.imageMarkers).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						x: 416,
						y: 320,
						texture: 'npc-pack',
						frame: 'miraItemShopNpc'
					}),
					expect.objectContaining({
						x: 256,
						y: 512,
						texture: 'npc-pack',
						frame: 'guildMasterNpc'
					})
				])
			);

			const backgroundMarker = phaserState.imageMarkers.find(
				({ texture }) => texture === base.textureKey
			);
			expect(backgroundMarker).toBeDefined();
			expect(backgroundMarker).toMatchObject({ x: 416, y: 320, texture: base.textureKey });
			expect(backgroundMarker?.setOrigin).toHaveBeenCalledWith(0.5, 0.5);
			expect(backgroundMarker?.setDisplaySize).toHaveBeenCalledWith(832, 640);
			expect(backgroundMarker?.setDepth).toHaveBeenCalledWith(-9);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'item-shop',
				packageId: 'item-shop-painted',
				presentationMode: 'painted',
				requiredBackgroundIds: ['item-shop-painted-base-image'],
				selectedBackgroundIds: ['item-shop-painted-base-image'],
				successfulBackgroundIds: ['item-shop-painted-base-image'],
				selectedFallbackBlockerIds: [],
				collisionIds: itemShopCollisionIds,
				statefulObjectIds: itemShopStatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries).toEqual([
				expect.objectContaining({
					id: 'item-shop-painted-base-image',
					textureKey: 'item-shop-painted-base',
					plane: 'base',
					status: 'rendered',
					expectedDimensions: { width: 832, height: 640 },
					observedDimensions: { width: 832, height: 640 },
					renderTransform: {
						x: 416,
						y: 320,
						originX: 0.5,
						originY: 0.5
					}
				})
			]);
		} finally {
			target.restore();
		}
	});

	it('restores all Item Shop legacy visuals when its painted base fails', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const itemShopPackage = VILLAGE_INTERIOR_PACKAGES.find(({ id }) => id === 'item-shop-painted');
		if (!itemShopPackage) throw new Error('Item Shop painted package is not registered');
		const base = itemShopPackage.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Item Shop painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		phaserState.missingTextureKeys.add(base.textureKey);
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: 'item-shop' });

			expect(scene.make.tilemap).toHaveBeenCalledOnce();
			expect(phaserState.imageMarkers.some(({ texture }) => texture === base.textureKey)).toBe(
				false
			);
			expect(phaserState.tileSpriteMarkers).toHaveLength(itemShopMap.blockers?.length ?? 0);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === 'interior-props')
			).toHaveLength(itemShopMap.interiorProps?.length ?? 0);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'item-shop',
				packageId: null,
				presentationMode: 'fallback',
				requiredBackgroundIds: ['item-shop-painted-base-image'],
				selectedBackgroundIds: [],
				successfulBackgroundIds: [],
				selectedFallbackBlockerIds: itemShopMap.blockers?.map(({ id }) => id),
				collisionIds: itemShopCollisionIds,
				statefulObjectIds: itemShopStatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries).toEqual([
				expect.objectContaining({
					id: 'item-shop-painted-base-image',
					textureKey: 'item-shop-painted-base',
					plane: 'base',
					status: 'missing-texture',
					expectedDimensions: { width: 832, height: 640 },
					observedDimensions: null
				})
			]);
		} finally {
			target.restore();
		}
	});

	it('renders the painted Blacksmith base while keeping live Oren and collisions', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const blacksmithPackage = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'blacksmith-interior-painted'
		);
		if (!blacksmithPackage) throw new Error('Blacksmith painted package is not registered');
		const base = blacksmithPackage.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Blacksmith painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const oren = blacksmithInteriorMap.npcs?.find(({ id }) => id === 'oren');

		try {
			scene.create({ mapId: blacksmithInteriorMap.id });

			expect(blacksmithPackage.backgrounds.map(({ plane }) => plane)).toEqual(['base']);
			expect(scene.make.tilemap).not.toHaveBeenCalled();
			expect(phaserState.tileSpriteMarkers).toHaveLength(0);
			expect(
				phaserState.imageMarkers.filter(
					({ texture }) => texture === 'interior-props' || texture === 'environment-dressing'
				)
			).toHaveLength(0);
			expect(phaserState.playerMarker).toMatchObject({
				x: blacksmithInteriorMap.spawn.x,
				y: blacksmithInteriorMap.spawn.y,
				frame: { name: 'heroIdle0' }
			});
			expect(phaserState.playerMarker.setDisplaySize).toHaveBeenCalledWith(90, 90);
			expect(oren).toBeDefined();
			if (!oren) return;
			expect(phaserState.imageMarkers).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						x: oren.x,
						y: oren.y,
						texture: 'npc-pack',
						frame: oren.frameName
					}),
					expect.objectContaining({
						x: blacksmithInteriorMap.transitions[0]!.x,
						y: blacksmithInteriorMap.transitions[0]!.y,
						texture: 'starter-pack',
						frame: 'doorwayTile'
					})
				])
			);

			const backgroundMarker = phaserState.imageMarkers.find(
				({ texture }) => texture === base.textureKey
			);
			expect(backgroundMarker).toBeDefined();
			expect(backgroundMarker).toMatchObject({
				x: (blacksmithInteriorMap.width * 32) / 2,
				y: (blacksmithInteriorMap.height * 32) / 2,
				texture: base.textureKey
			});
			expect(backgroundMarker?.setOrigin).toHaveBeenCalledWith(0.5, 0.5);
			expect(backgroundMarker?.setDisplaySize).toHaveBeenCalledWith(896, 704);
			expect(backgroundMarker?.setDepth).toHaveBeenCalledWith(-9);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'blacksmith-interior',
				packageId: 'blacksmith-interior-painted',
				presentationMode: 'painted',
				requiredBackgroundIds: ['blacksmith-interior-painted-base-image'],
				selectedBackgroundIds: ['blacksmith-interior-painted-base-image'],
				successfulBackgroundIds: ['blacksmith-interior-painted-base-image'],
				selectedFallbackBlockerIds: [],
				collisionIds: blacksmithCollisionIds,
				statefulObjectIds: blacksmithStatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries).toEqual([
				expect.objectContaining({
					id: 'blacksmith-interior-painted-base-image',
					textureKey: base.textureKey,
					plane: 'base',
					status: 'rendered',
					expectedDimensions: { width: 896, height: 704 },
					observedDimensions: { width: 896, height: 704 },
					renderTransform: { x: 448, y: 352, originX: 0.5, originY: 0.5 }
				})
			]);
		} finally {
			target.restore();
		}
	});

	it('restores every Blacksmith legacy visual atomically when its painted base is missing', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const blacksmithPackage = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'blacksmith-interior-painted'
		);
		if (!blacksmithPackage) throw new Error('Blacksmith painted package is not registered');
		const base = blacksmithPackage.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Blacksmith painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		phaserState.missingTextureKeys.add(base.textureKey);
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const oren = blacksmithInteriorMap.npcs?.find(({ id }) => id === 'oren');

		try {
			scene.create({ mapId: blacksmithInteriorMap.id });

			expect(scene.make.tilemap).toHaveBeenCalledOnce();
			expect(
				phaserState.imageMarkers.some(
					({ texture, destroy }) => texture === base.textureKey && destroy.mock.calls.length === 0
				)
			).toBe(false);
			expect(phaserState.tileSpriteMarkers).toHaveLength(
				blacksmithInteriorMap.blockers?.length ?? 0
			);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === 'interior-props')
			).toHaveLength(blacksmithInteriorMap.interiorProps?.length ?? 0);
			expect(phaserState.playerMarker).toMatchObject({
				x: blacksmithInteriorMap.spawn.x,
				y: blacksmithInteriorMap.spawn.y,
				frame: { name: 'heroIdle0' }
			});
			expect(oren).toBeDefined();
			if (!oren) return;
			expect(phaserState.imageMarkers).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						x: oren.x,
						y: oren.y,
						texture: 'npc-pack',
						frame: oren.frameName
					}),
					expect.objectContaining({
						x: blacksmithInteriorMap.transitions[0]!.x,
						y: blacksmithInteriorMap.transitions[0]!.y,
						texture: 'starter-pack',
						frame: 'doorwayTile'
					})
				])
			);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'blacksmith-interior',
				packageId: null,
				presentationMode: 'fallback',
				requiredBackgroundIds: ['blacksmith-interior-painted-base-image'],
				selectedBackgroundIds: [],
				successfulBackgroundIds: [],
				selectedFallbackBlockerIds: blacksmithInteriorMap.blockers?.map(({ id }) => id),
				collisionIds: blacksmithCollisionIds,
				statefulObjectIds: blacksmithStatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries).toEqual([
				expect.objectContaining({
					id: 'blacksmith-interior-painted-base-image',
					textureKey: base.textureKey,
					plane: 'base',
					status: 'missing-texture',
					expectedDimensions: { width: 896, height: 704 },
					observedDimensions: null
				})
			]);
		} finally {
			target.restore();
		}
	});

	it('renders the painted Villager House 1 base while keeping live actors and collisions', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const villagerHouse1Package = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'villager-house-1-painted'
		);
		if (!villagerHouse1Package)
			throw new Error('Villager House 1 painted package is not registered');
		const base = villagerHouse1Package.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Villager House 1 painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const lynn = villagerHouse1Map.npcs?.find(({ id }) => id === 'villager-lynn');
		const family = villagerHouse1Map.ambientNpcs?.find(
			({ id }) => id === 'villager-house-1-family'
		);

		try {
			scene.create({ mapId: villagerHouse1Map.id });

			expect(villagerHouse1Package.backgrounds.map(({ plane }) => plane)).toEqual(['base']);
			expect(scene.make.tilemap).not.toHaveBeenCalled();
			expect(phaserState.tileSpriteMarkers).toHaveLength(0);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === base.textureKey)
			).toHaveLength(1);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === 'interior-props')
			).toHaveLength(0);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === 'environment-dressing')
			).toHaveLength(0);
			expect(phaserState.playerMarker).toMatchObject({
				x: villagerHouse1Map.spawn.x,
				y: villagerHouse1Map.spawn.y,
				frame: { name: 'heroIdle0' }
			});
			expect(phaserState.playerMarker.setDisplaySize).toHaveBeenCalledWith(90, 90);
			expect(lynn).toBeDefined();
			expect(family).toBeDefined();
			if (!lynn || !family) return;
			expect(phaserState.imageMarkers).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						x: lynn.x,
						y: lynn.y,
						texture: 'npc-pack',
						frame: lynn.frameName
					}),
					expect.objectContaining({
						x: family.x,
						y: family.y,
						texture: 'npc-pack',
						frame: family.frameName
					}),
					expect.objectContaining({
						x: villagerHouse1Map.transitions[0]!.x,
						y: villagerHouse1Map.transitions[0]!.y,
						texture: 'starter-pack',
						frame: 'doorwayTile'
					})
				])
			);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'villager-house-1',
				packageId: 'villager-house-1-painted',
				presentationMode: 'painted',
				requiredBackgroundIds: ['villager-house-1-painted-base-image'],
				selectedBackgroundIds: ['villager-house-1-painted-base-image'],
				successfulBackgroundIds: ['villager-house-1-painted-base-image'],
				selectedFallbackBlockerIds: [],
				collisionIds: villagerHouse1CollisionIds,
				statefulObjectIds: villagerHouse1StatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries).toEqual([
				expect.objectContaining({
					id: 'villager-house-1-painted-base-image',
					textureKey: base.textureKey,
					plane: 'base',
					status: 'rendered',
					expectedDimensions: { width: 1280, height: 832 },
					observedDimensions: { width: 1280, height: 832 },
					renderTransform: {
						x: 640,
						y: 416,
						originX: 0.5,
						originY: 0.5
					}
				})
			]);
		} finally {
			target.restore();
		}
	});

	it('restores every Villager House 1 legacy visual when its painted base is missing', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const villagerHouse1Package = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'villager-house-1-painted'
		);
		if (!villagerHouse1Package)
			throw new Error('Villager House 1 painted package is not registered');
		const base = villagerHouse1Package.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Villager House 1 painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		phaserState.missingTextureKeys.add(base.textureKey);
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: villagerHouse1Map.id });

			expect(scene.make.tilemap).toHaveBeenCalledOnce();
			expect(
				phaserState.imageMarkers.some(
					({ texture, destroy }) => texture === base.textureKey && destroy.mock.calls.length === 0
				)
			).toBe(false);
			expect(phaserState.tileSpriteMarkers).toHaveLength(villagerHouse1Map.blockers?.length ?? 0);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === 'interior-props')
			).toHaveLength(villagerHouse1Map.interiorProps?.length ?? 0);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'villager-house-1',
				packageId: null,
				presentationMode: 'fallback',
				requiredBackgroundIds: ['villager-house-1-painted-base-image'],
				selectedBackgroundIds: [],
				successfulBackgroundIds: [],
				selectedFallbackBlockerIds: villagerHouse1Map.blockers?.map(({ id }) => id),
				collisionIds: villagerHouse1CollisionIds,
				statefulObjectIds: villagerHouse1StatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries).toEqual([
				expect.objectContaining({
					id: 'villager-house-1-painted-base-image',
					textureKey: base.textureKey,
					plane: 'base',
					status: 'missing-texture',
					expectedDimensions: { width: 1280, height: 832 },
					observedDimensions: null
				})
			]);
		} finally {
			target.restore();
		}
	});

	it('renders the painted Villager House 2 base while keeping live actors and collisions', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const villagerHouse2Package = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'villager-house-2-painted'
		);
		if (!villagerHouse2Package)
			throw new Error('Villager House 2 painted package is not registered');
		const base = villagerHouse2Package.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Villager House 2 painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const toma = villagerHouse2Map.npcs?.find(({ id }) => id === 'villager-toma');
		const neighbor = villagerHouse2Map.ambientNpcs?.find(
			({ id }) => id === 'villager-house-2-neighbor'
		);

		try {
			scene.create({ mapId: villagerHouse2Map.id });

			expect(villagerHouse2Package.backgrounds.map(({ plane }) => plane)).toEqual(['base']);
			expect(scene.make.tilemap).not.toHaveBeenCalled();
			expect(phaserState.tileSpriteMarkers).toHaveLength(0);
			expect(
				phaserState.imageMarkers.filter(
					({ texture }) => texture === 'interior-props' || texture === 'environment-dressing'
				)
			).toHaveLength(0);
			expect(phaserState.playerMarker).toMatchObject({
				x: villagerHouse2Map.spawn.x,
				y: villagerHouse2Map.spawn.y,
				frame: { name: 'heroIdle0' }
			});
			expect(phaserState.playerMarker.setDisplaySize).toHaveBeenCalledWith(90, 90);
			expect(toma).toBeDefined();
			expect(neighbor).toBeDefined();
			if (!toma || !neighbor) return;
			const liveMarkers = phaserState.imageMarkers.filter(
				({ texture, frame }) =>
					texture === 'npc-pack' && (frame === toma.frameName || frame === neighbor.frameName)
			);
			expect(liveMarkers).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						x: toma.x,
						y: toma.y,
						texture: 'npc-pack',
						frame: toma.frameName
					}),
					expect.objectContaining({
						x: neighbor.x,
						y: neighbor.y,
						texture: 'npc-pack',
						frame: neighbor.frameName
					})
				])
			);
			const transition = villagerHouse2Map.transitions[0];
			expect(phaserState.imageMarkers).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						x: transition?.x,
						y: transition?.y,
						texture: 'starter-pack',
						frame: 'doorwayTile'
					})
				])
			);

			const backgroundMarker = phaserState.imageMarkers.find(
				({ texture }) => texture === base.textureKey
			);
			expect(backgroundMarker).toBeDefined();
			expect(backgroundMarker?.setOrigin).toHaveBeenCalledWith(0.5, 0.5);
			expect(backgroundMarker?.setDisplaySize).toHaveBeenCalledWith(1280, 768);
			expect(backgroundMarker?.setDepth).toHaveBeenCalledWith(-9);
			expect(phaserState.imageMarkers.indexOf(backgroundMarker!)).toBeLessThan(
				phaserState.imageMarkers.indexOf(liveMarkers[0]!)
			);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'villager-house-2',
				packageId: 'villager-house-2-painted',
				presentationMode: 'painted',
				requiredBackgroundIds: ['villager-house-2-painted-base-image'],
				selectedBackgroundIds: ['villager-house-2-painted-base-image'],
				successfulBackgroundIds: ['villager-house-2-painted-base-image'],
				selectedFallbackBlockerIds: [],
				collisionIds: villagerHouse2CollisionIds,
				statefulObjectIds: villagerHouse2StatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries).toEqual([
				expect.objectContaining({
					id: 'villager-house-2-painted-base-image',
					textureKey: base.textureKey,
					plane: 'base',
					status: 'rendered',
					expectedDimensions: { width: 1280, height: 768 },
					observedDimensions: { width: 1280, height: 768 },
					renderTransform: {
						x: 640,
						y: 384,
						originX: 0.5,
						originY: 0.5
					}
				})
			]);
		} finally {
			target.restore();
		}
	});

	it('restores every Villager House 2 legacy visual when its painted base is missing', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const villagerHouse2Package = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'villager-house-2-painted'
		);
		if (!villagerHouse2Package)
			throw new Error('Villager House 2 painted package is not registered');
		const base = villagerHouse2Package.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Villager House 2 painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		phaserState.missingTextureKeys.add(base.textureKey);
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const toma = villagerHouse2Map.npcs?.find(({ id }) => id === 'villager-toma');
		const neighbor = villagerHouse2Map.ambientNpcs?.find(
			({ id }) => id === 'villager-house-2-neighbor'
		);

		try {
			scene.create({ mapId: villagerHouse2Map.id });

			expect(scene.make.tilemap).toHaveBeenCalledOnce();
			expect(
				phaserState.imageMarkers.some(
					({ texture, destroy }) => texture === base.textureKey && destroy.mock.calls.length === 0
				)
			).toBe(false);
			expect(phaserState.tileSpriteMarkers).toHaveLength(villagerHouse2Map.blockers?.length ?? 0);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === 'interior-props')
			).toHaveLength(villagerHouse2Map.interiorProps?.length ?? 0);
			expect(phaserState.playerMarker).toMatchObject({
				x: villagerHouse2Map.spawn.x,
				y: villagerHouse2Map.spawn.y,
				frame: { name: 'heroIdle0' }
			});
			expect(toma).toBeDefined();
			expect(neighbor).toBeDefined();
			if (!toma || !neighbor) return;
			expect(phaserState.imageMarkers).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						x: toma.x,
						y: toma.y,
						texture: 'npc-pack',
						frame: toma.frameName
					}),
					expect.objectContaining({
						x: neighbor.x,
						y: neighbor.y,
						texture: 'npc-pack',
						frame: neighbor.frameName
					}),
					expect.objectContaining({
						x: villagerHouse2Map.transitions[0]?.x,
						y: villagerHouse2Map.transitions[0]?.y,
						texture: 'starter-pack',
						frame: 'doorwayTile'
					})
				])
			);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'villager-house-2',
				packageId: null,
				presentationMode: 'fallback',
				requiredBackgroundIds: ['villager-house-2-painted-base-image'],
				selectedBackgroundIds: [],
				successfulBackgroundIds: [],
				selectedFallbackBlockerIds: villagerHouse2Map.blockers?.map(({ id }) => id),
				collisionIds: villagerHouse2CollisionIds,
				statefulObjectIds: villagerHouse2StatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries).toEqual([
				expect.objectContaining({
					id: 'villager-house-2-painted-base-image',
					textureKey: base.textureKey,
					plane: 'base',
					status: 'missing-texture',
					expectedDimensions: { width: 1280, height: 768 },
					observedDimensions: null
				})
			]);
		} finally {
			target.restore();
		}
	});

	it('renders the painted Villager House 3 base with live actors and legacy collisions', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const villagerHouse3Package = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'villager-house-3-painted'
		);
		if (!villagerHouse3Package)
			throw new Error('Villager House 3 painted package is not registered');
		const base = villagerHouse3Package.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Villager House 3 painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const io = villagerHouse3Map.npcs?.find(({ id }) => id === 'villager-io');
		const neighbor = villagerHouse3Map.ambientNpcs?.find(
			({ id }) => id === 'villager-house-3-neighbor'
		);

		try {
			scene.create({ mapId: villagerHouse3Map.id });

			expect(villagerHouse3Package.backgrounds.map(({ plane }) => plane)).toEqual(['base']);
			expect(scene.make.tilemap).not.toHaveBeenCalled();
			expect(phaserState.tileSpriteMarkers).toHaveLength(0);
			expect(
				phaserState.imageMarkers.filter(
					({ texture }) => texture === 'interior-props' || texture === 'environment-dressing'
				)
			).toHaveLength(0);
			expect(phaserState.playerMarker).toMatchObject({
				x: villagerHouse3Map.spawn.x,
				y: villagerHouse3Map.spawn.y,
				frame: { name: 'heroIdle0' }
			});
			expect(phaserState.playerMarker.setDisplaySize).toHaveBeenCalledWith(90, 90);
			expect(io).toBeDefined();
			expect(neighbor).toBeDefined();
			if (!io || !neighbor) return;
			const liveMarkers = phaserState.imageMarkers.filter(
				({ texture, frame }) =>
					texture === 'npc-pack' && (frame === io.frameName || frame === neighbor.frameName)
			);
			expect(liveMarkers).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ x: io.x, y: io.y, texture: 'npc-pack', frame: io.frameName }),
					expect.objectContaining({
						x: neighbor.x,
						y: neighbor.y,
						texture: 'npc-pack',
						frame: neighbor.frameName
					})
				])
			);
			const transition = villagerHouse3Map.transitions[0];
			expect(phaserState.imageMarkers).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						x: transition?.x,
						y: transition?.y,
						texture: 'starter-pack',
						frame: 'doorwayTile'
					})
				])
			);

			const backgroundMarker = phaserState.imageMarkers.find(
				({ texture }) => texture === base.textureKey
			);
			expect(backgroundMarker).toBeDefined();
			expect(backgroundMarker?.setOrigin).toHaveBeenCalledWith(0.5, 0.5);
			expect(backgroundMarker?.setDisplaySize).toHaveBeenCalledWith(1024, 704);
			expect(backgroundMarker?.setDepth).toHaveBeenCalledWith(-9);
			expect(phaserState.imageMarkers.indexOf(backgroundMarker!)).toBeLessThan(
				phaserState.imageMarkers.indexOf(liveMarkers[0]!)
			);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'villager-house-3',
				packageId: 'villager-house-3-painted',
				presentationMode: 'painted',
				requiredBackgroundIds: ['villager-house-3-painted-base-image'],
				selectedBackgroundIds: ['villager-house-3-painted-base-image'],
				successfulBackgroundIds: ['villager-house-3-painted-base-image'],
				selectedFallbackBlockerIds: [],
				collisionIds: villagerHouse3CollisionIds,
				statefulObjectIds: villagerHouse3StatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries).toEqual([
				expect.objectContaining({
					id: 'villager-house-3-painted-base-image',
					textureKey: base.textureKey,
					plane: 'base',
					status: 'rendered',
					expectedDimensions: { width: 1024, height: 704 },
					observedDimensions: { width: 1024, height: 704 },
					renderTransform: { x: 512, y: 352, originX: 0.5, originY: 0.5 }
				})
			]);
		} finally {
			target.restore();
		}
	});

	it('restores every Villager House 3 legacy visual atomically when its painted base is missing', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const villagerHouse3Package = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'villager-house-3-painted'
		);
		if (!villagerHouse3Package)
			throw new Error('Villager House 3 painted package is not registered');
		const base = villagerHouse3Package.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Villager House 3 painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		phaserState.missingTextureKeys.add(base.textureKey);
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const io = villagerHouse3Map.npcs?.find(({ id }) => id === 'villager-io');
		const neighbor = villagerHouse3Map.ambientNpcs?.find(
			({ id }) => id === 'villager-house-3-neighbor'
		);

		try {
			scene.create({ mapId: villagerHouse3Map.id });

			expect(scene.make.tilemap).toHaveBeenCalledOnce();
			expect(
				phaserState.imageMarkers.some(
					({ texture, destroy }) => texture === base.textureKey && destroy.mock.calls.length === 0
				)
			).toBe(false);
			expect(phaserState.tileSpriteMarkers).toHaveLength(villagerHouse3Map.blockers?.length ?? 0);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === 'interior-props')
			).toHaveLength(villagerHouse3Map.interiorProps?.length ?? 0);
			expect(phaserState.playerMarker).toMatchObject({
				x: villagerHouse3Map.spawn.x,
				y: villagerHouse3Map.spawn.y,
				frame: { name: 'heroIdle0' }
			});
			expect(io).toBeDefined();
			expect(neighbor).toBeDefined();
			if (!io || !neighbor) return;
			expect(phaserState.imageMarkers).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ x: io.x, y: io.y, texture: 'npc-pack', frame: io.frameName }),
					expect.objectContaining({
						x: neighbor.x,
						y: neighbor.y,
						texture: 'npc-pack',
						frame: neighbor.frameName
					}),
					expect.objectContaining({
						x: villagerHouse3Map.transitions[0]?.x,
						y: villagerHouse3Map.transitions[0]?.y,
						texture: 'starter-pack',
						frame: 'doorwayTile'
					})
				])
			);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'villager-house-3',
				packageId: null,
				presentationMode: 'fallback',
				requiredBackgroundIds: ['villager-house-3-painted-base-image'],
				selectedBackgroundIds: [],
				successfulBackgroundIds: [],
				selectedFallbackBlockerIds: villagerHouse3Map.blockers?.map(({ id }) => id),
				collisionIds: villagerHouse3CollisionIds,
				statefulObjectIds: villagerHouse3StatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries).toEqual([
				expect.objectContaining({
					id: 'villager-house-3-painted-base-image',
					textureKey: base.textureKey,
					plane: 'base',
					status: 'missing-texture',
					expectedDimensions: { width: 1024, height: 704 },
					observedDimensions: null
				})
			]);
		} finally {
			target.restore();
		}
	});

	it('renders the painted Shrine base without actors and with legacy collisions', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const shrinePackage = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'shrine-of-aurora-interior-painted'
		);
		if (!shrinePackage) throw new Error('Shrine of Aurora painted package is not registered');
		const base = shrinePackage.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Shrine of Aurora painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: shrineOfAuroraInteriorMap.id });

			expect(shrinePackage.backgrounds.map(({ plane }) => plane)).toEqual(['base']);
			expect(scene.make.tilemap).not.toHaveBeenCalled();
			expect(phaserState.tileSpriteMarkers).toHaveLength(0);
			expect(
				phaserState.imageMarkers.filter(
					({ texture }) => texture === 'interior-props' || texture === 'environment-dressing'
				)
			).toHaveLength(0);
			expect(phaserState.imageMarkers.filter(({ texture }) => texture === 'npc-pack')).toHaveLength(
				0
			);
			expect(phaserState.playerMarker).toMatchObject({
				x: shrineOfAuroraInteriorMap.spawn.x,
				y: shrineOfAuroraInteriorMap.spawn.y,
				frame: { name: 'heroIdle0' }
			});
			expect(phaserState.playerMarker.setDisplaySize).toHaveBeenCalledWith(90, 90);
			expect(phaserState.imageMarkers).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						x: shrineOfAuroraInteriorMap.transitions[0]?.x,
						y: shrineOfAuroraInteriorMap.transitions[0]?.y,
						texture: 'starter-pack',
						frame: 'doorwayTile'
					})
				])
			);

			const backgroundMarker = phaserState.imageMarkers.find(
				({ texture }) => texture === base.textureKey
			);
			expect(backgroundMarker).toBeDefined();
			expect(backgroundMarker?.setOrigin).toHaveBeenCalledWith(0.5, 0.5);
			expect(backgroundMarker?.setDisplaySize).toHaveBeenCalledWith(1024, 896);
			expect(backgroundMarker?.setDepth).toHaveBeenCalledWith(-9);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'shrine-of-aurora-interior',
				packageId: 'shrine-of-aurora-interior-painted',
				presentationMode: 'painted',
				requiredBackgroundIds: ['shrine-of-aurora-interior-painted-base-image'],
				selectedBackgroundIds: ['shrine-of-aurora-interior-painted-base-image'],
				successfulBackgroundIds: ['shrine-of-aurora-interior-painted-base-image'],
				selectedFallbackBlockerIds: [],
				collisionIds: shrineCollisionIds,
				statefulObjectIds: shrineStatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries).toEqual([
				expect.objectContaining({
					id: 'shrine-of-aurora-interior-painted-base-image',
					textureKey: base.textureKey,
					plane: 'base',
					status: 'rendered',
					expectedDimensions: { width: 1024, height: 896 },
					observedDimensions: { width: 1024, height: 896 },
					renderTransform: { x: 512, y: 448, originX: 0.5, originY: 0.5 }
				})
			]);
		} finally {
			target.restore();
		}
	});

	it('restores every Shrine legacy visual atomically when its painted base is missing', async () => {
		const { VILLAGE_INTERIOR_PACKAGES } =
			await import('$lib/game/content/backgrounds/village-interior-packages');
		const shrinePackage = VILLAGE_INTERIOR_PACKAGES.find(
			({ id }) => id === 'shrine-of-aurora-interior-painted'
		);
		if (!shrinePackage) throw new Error('Shrine of Aurora painted package is not registered');
		const base = shrinePackage.backgrounds.find(({ plane }) => plane === 'base');
		if (!base) throw new Error('Shrine of Aurora painted base is not registered');
		phaserState.regionalBackgroundTextureMocks.set(base.textureKey, {
			key: base.textureKey,
			source: [{ width: base.width, height: base.height }],
			get: vi.fn(() => ({ cutWidth: base.width, cutHeight: base.height }))
		});
		phaserState.missingTextureKeys.add(base.textureKey);
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({ mapId: shrineOfAuroraInteriorMap.id });

			expect(scene.make.tilemap).toHaveBeenCalledOnce();
			expect(
				phaserState.imageMarkers.some(
					({ texture, destroy }) => texture === base.textureKey && destroy.mock.calls.length === 0
				)
			).toBe(false);
			expect(phaserState.tileSpriteMarkers).toHaveLength(
				shrineOfAuroraInteriorMap.blockers?.length ?? 0
			);
			expect(
				phaserState.imageMarkers.filter(({ texture }) => texture === 'interior-props')
			).toHaveLength(shrineOfAuroraInteriorMap.interiorProps?.length ?? 0);
			expect(phaserState.imageMarkers.filter(({ texture }) => texture === 'npc-pack')).toHaveLength(
				0
			);
			expect(phaserState.playerMarker).toMatchObject({
				x: shrineOfAuroraInteriorMap.spawn.x,
				y: shrineOfAuroraInteriorMap.spawn.y,
				frame: { name: 'heroIdle0' }
			});
			expect(phaserState.imageMarkers).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						x: shrineOfAuroraInteriorMap.transitions[0]?.x,
						y: shrineOfAuroraInteriorMap.transitions[0]?.y,
						texture: 'starter-pack',
						frame: 'doorwayTile'
					})
				])
			);
			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'shrine-of-aurora-interior',
				packageId: null,
				presentationMode: 'fallback',
				requiredBackgroundIds: ['shrine-of-aurora-interior-painted-base-image'],
				selectedBackgroundIds: [],
				successfulBackgroundIds: [],
				selectedFallbackBlockerIds: shrineOfAuroraInteriorMap.blockers?.map(({ id }) => id),
				collisionIds: shrineCollisionIds,
				statefulObjectIds: shrineStatefulObjectIds
			});
			expect(target.diagnostics[0]?.entries).toEqual([
				expect.objectContaining({
					id: 'shrine-of-aurora-interior-painted-base-image',
					textureKey: base.textureKey,
					plane: 'base',
					status: 'missing-texture',
					expectedDimensions: { width: 1024, height: 896 },
					observedDimensions: null
				})
			]);
		} finally {
			target.restore();
		}
	});

	it('renders independent base and foreground planes at their semantic depths', async () => {
		registerTwoPlaneBackgroundTestMap();
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			createSelectedTwoPlaneScene(scene);

			expect(twoPlaneBackgroundMarkers()).toHaveLength(2);
			expect(twoPlaneBackgroundMarkers()[0]).toMatchObject({
				x: 320,
				y: 160,
				texture: twoPlaneBaseTextureKey
			});
			expect(twoPlaneBackgroundMarkers()[0]?.setDisplaySize).toHaveBeenCalledWith(640, 320);
			expect(twoPlaneBackgroundMarkers()[0]?.setDepth).toHaveBeenCalledWith(-8.999);
			expect(twoPlaneBackgroundMarkers()[1]).toMatchObject({
				x: 352,
				y: 192,
				texture: twoPlaneForegroundTextureKey
			});
			expect(twoPlaneBackgroundMarkers()[1]?.setDisplaySize).toHaveBeenCalledWith(640, 320);
			expect(twoPlaneBackgroundMarkers()[1]?.setDepth).toHaveBeenCalledWith(100.002);
			expect(twoPlaneBlockerMarkers()).toHaveLength(0);
			expect(twoPlaneOwnedPropMarkers()).toHaveLength(0);
			expect(target.diagnostics).toHaveLength(1);
			expect(target.diagnostics[0]?.entries.map((entry) => entry.status)).toEqual([
				'rendered',
				'rendered'
			]);
			expect(target.diagnostics[0]?.successfulBackgroundIds).toEqual([
				'two-plane-base-image',
				'two-plane-foreground-image'
			]);
			expect(target.diagnostics[0]).toMatchObject({
				packageId: 'scene-support-two-plane-review',
				selectedBackgroundIds: ['two-plane-base-image', 'two-plane-foreground-image'],
				presentationMode: 'painted'
			});
		} finally {
			target.restore();
		}
	});

	it('renders a selected full-map package instead of bypassing through raw map backgrounds', async () => {
		registerTwoPlaneBackgroundTestMap();
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			createSelectedTwoPlaneScene(scene);

			expect(target.diagnostics[0]).toMatchObject({
				mapId: 'scene-support-test',
				packageId: 'scene-support-two-plane-review',
				presentationMode: 'painted',
				selectedBackgroundIds: ['two-plane-base-image', 'two-plane-foreground-image']
			});
			expect(twoPlaneBackgroundMarkers()).toHaveLength(2);
			expect(scene.make.tilemap).not.toHaveBeenCalled();
		} finally {
			target.restore();
		}
	});

	it('uses package draw order and suppresses every static overlay under a full-map package', async () => {
		registerTwoPlaneBackgroundTestMap();
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			createSelectedTwoPlaneScene(scene);

			expect(twoPlaneBackgroundMarkers()[0]?.setDepth).toHaveBeenCalledWith(-8.999);
			expect(twoPlaneBackgroundMarkers()[1]?.setDepth).toHaveBeenCalledWith(100.002);
			expect(twoPlaneBlockerMarkers()).toHaveLength(0);
			expect(twoPlaneOwnedPropMarkers()).toHaveLength(0);
			expect(target.diagnostics[0]?.successfulBackgroundIds).toEqual([
				'two-plane-base-image',
				'two-plane-foreground-image'
			]);
			expect(target.diagnostics[0]?.selectedFallbackBlockerIds).toEqual([]);
		} finally {
			target.restore();
		}
	});

	it('applies per-source ownership for a successful historical-partial package', async () => {
		registerTwoPlaneBackgroundTestMap();
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			scene.create({
				mapId: 'scene-support-test',
				mapBackgroundPackageSelection: selectedSceneSupportPackage(
					'scene-support-partial-review',
					twoPlaneBackgrounds,
					'historical-partial'
				)
			});

			// Unlike a full-map package, partial coverage leaves the ground layer
			// rendering underneath the painted planes.
			expect(twoPlaneBackgroundMarkers()).toHaveLength(2);
			expect(scene.make.tilemap).toHaveBeenCalledOnce();

			// Ownership is consulted per source: visuals the successful
			// backgrounds own are suppressed, while unowned 'always' sources keep
			// their own rendering.
			for (const x of [96, 128]) {
				expect(scene.add.tileSprite).not.toHaveBeenCalledWith(
					x,
					160,
					32,
					64,
					'environment-dressing',
					'ruinWall'
				);
			}
			for (const x of [160, 192]) {
				expect(scene.add.tileSprite).toHaveBeenCalledWith(
					x,
					160,
					32,
					64,
					'environment-dressing',
					'ruinWall'
				);
			}
			expect(scene.add.image).not.toHaveBeenCalledWith(224, 160, 'interior-props', 'table');
			expect(scene.add.image).not.toHaveBeenCalledWith(256, 160, 'interior-props', 'table');

			expect(target.diagnostics[0]).toMatchObject({
				packageId: 'scene-support-partial-review',
				presentationMode: 'painted',
				selectedBackgroundIds: ['two-plane-base-image', 'two-plane-foreground-image'],
				selectedFallbackBlockerIds: []
			});
		} finally {
			target.restore();
		}
	});

	it('disabling regional backgrounds restores every owned visual', async () => {
		registerTwoPlaneBackgroundTestMap();
		const target = installPlaneDiagnosticListener();
		const restoreLocation = installLocationSearch('?regionalBackground=off');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			createSelectedTwoPlaneScene(scene);

			expect(twoPlaneBackgroundMarkers()).toHaveLength(0);
			expect(twoPlaneBlockerMarkers().map(({ x }) => x)).toEqual([96, 128, 160, 192]);
			expect(twoPlaneOwnedPropMarkers().map(({ x }) => x)).toEqual([224, 256]);
			expect(target.diagnostics[0]?.entries.map((entry) => entry.status)).toEqual([
				'disabled',
				'disabled'
			]);
			expect(target.diagnostics[0]?.successfulBackgroundIds).toEqual([]);
			expect(target.diagnostics[0]).toMatchObject({
				packageId: null,
				selectedBackgroundIds: [],
				presentationMode: 'fallback'
			});
			expect(target.diagnostics[0]?.selectedFallbackBlockerIds).toEqual([
				'two-plane-base-only',
				'two-plane-multi-owner',
				'two-plane-implicit-always',
				'two-plane-explicit-always'
			]);
		} finally {
			restoreLocation();
			target.restore();
		}
	});

	it.each([
		[
			'missing texture',
			(key: string): void => {
				phaserState.missingTextureKeys.add(key);
			},
			'missing-texture'
		],
		[
			'missing placeholder',
			(key: string): void => {
				phaserState.regionalBackgroundTextureMocks.get(key)!.key = '__MISSING';
			},
			'missing-texture'
		],
		[
			'wrong dimensions',
			(key: string): void => {
				phaserState.regionalBackgroundTextureMocks.get(key)!.source[0] = {
					width: 639,
					height: 320
				};
			},
			'invalid-dimensions'
		],
		[
			'image creation exception',
			(key: string): void => {
				phaserState.imageCreationFailureKeys.add(key);
			},
			'render-failed'
		],
		[
			'post-creation exception',
			(key: string): void => {
				phaserState.postCreationFailureKeys.add(key);
			},
			'render-failed'
		]
	] as const)(
		'falls back atomically for a %s in any package descriptor',
		async (_label, arrange, status) => {
			registerTwoPlaneBackgroundTestMap();
			const target = installPlaneDiagnosticListener();
			arrange(twoPlaneForegroundTextureKey);
			const { WorldScene } = await import('./WorldScene');
			const scene = new WorldScene();

			try {
				createSelectedTwoPlaneScene(scene);

				expect(twoPlaneBackgroundMarkers()).toHaveLength(0);
				expect(twoPlaneBlockerMarkers().map(({ x }) => x)).toEqual([96, 128, 160, 192]);
				expect(twoPlaneOwnedPropMarkers().map(({ x }) => x)).toEqual([224, 256]);
				expect(scene.make.tilemap).toHaveBeenCalledOnce();
				expect(target.diagnostics[0]?.entries.map((entry) => entry.status)).toEqual([
					'rendered',
					status
				]);
				expect(target.diagnostics[0]?.successfulBackgroundIds).toEqual([]);
				expect(target.diagnostics[0]).toMatchObject({
					packageId: null,
					selectedBackgroundIds: [],
					presentationMode: 'fallback'
				});
				if (status === 'render-failed' && _label === 'post-creation exception') {
					expect(
						phaserState.imageMarkers.find(
							(marker) => marker.texture === twoPlaneForegroundTextureKey
						)?.destroy
					).toHaveBeenCalledOnce();
				}
			} finally {
				target.restore();
			}
		}
	);

	it('rolls back a rendered base when the full-map package later fails', async () => {
		registerTwoPlaneBackgroundTestMap();
		const target = installPlaneDiagnosticListener();
		phaserState.missingTextureKeys.add(twoPlaneForegroundTextureKey);
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			createSelectedTwoPlaneScene(scene);

			expect(twoPlaneBackgroundMarkers()).toHaveLength(0);
			expect(twoPlaneBlockerMarkers().map(({ x }) => x)).toEqual([96, 128, 160, 192]);
			expect(twoPlaneOwnedPropMarkers().map(({ x }) => x)).toEqual([224, 256]);
			expect(scene.make.tilemap).toHaveBeenCalledOnce();
			expect(target.diagnostics[0]?.entries.map((entry) => entry.status)).toEqual([
				'rendered',
				'missing-texture'
			]);
			expect(target.diagnostics[0]?.successfulBackgroundIds).toEqual([]);
			expect(target.diagnostics[0]).toMatchObject({
				packageId: null,
				selectedBackgroundIds: [],
				presentationMode: 'fallback'
			});
		} finally {
			target.restore();
		}
	});

	it('rolls back every two-plane image when the base descriptor fails', async () => {
		registerTwoPlaneBackgroundTestMap();
		const target = installPlaneDiagnosticListener();
		phaserState.missingTextureKeys.add(twoPlaneBaseTextureKey);
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			createSelectedTwoPlaneScene(scene);

			expect(twoPlaneBackgroundMarkers()).toHaveLength(0);
			expect(twoPlaneBlockerMarkers().map(({ x }) => x)).toEqual([96, 128, 160, 192]);
			expect(twoPlaneOwnedPropMarkers().map(({ x }) => x)).toEqual([224, 256]);
			expect(scene.make.tilemap).toHaveBeenCalledOnce();
			expect(target.diagnostics[0]?.successfulBackgroundIds).toEqual([]);
			expect(target.diagnostics[0]).toMatchObject({
				packageId: null,
				selectedBackgroundIds: [],
				presentationMode: 'fallback'
			});
			expect(target.diagnostics[0]?.selectedFallbackBlockerIds).toEqual([
				'two-plane-base-only',
				'two-plane-multi-owner',
				'two-plane-implicit-always',
				'two-plane-explicit-always'
			]);
		} finally {
			target.restore();
		}
	});

	it('rolls back the whole full-map package when its first alternative plane fails', async () => {
		registerAlternativeOwnerBackgroundTestMap();
		const target = installPlaneDiagnosticListener();
		phaserState.missingTextureKeys.add(alternativeEastBoundaryTextureKey);
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			createSelectedAlternativeScene(scene);

			expect(
				alternativeBackgroundMarkers().filter((marker) => marker.destroy.mock.calls.length === 0)
			).toHaveLength(0);
			expect(alternativeOwnedBlockerMarkers().map(({ x }) => x)).toEqual([96]);
			expect(alternativeOwnedPropMarkers().map(({ x }) => x)).toEqual([160]);
			expect(scene.make.tilemap).toHaveBeenCalledOnce();
			expect(target.diagnostics[0]?.successfulBackgroundIds).toEqual([]);
			expect(target.diagnostics[0]).toMatchObject({
				packageId: null,
				selectedBackgroundIds: [],
				presentationMode: 'fallback'
			});
		} finally {
			target.restore();
		}
	});

	it('rolls back the whole full-map package when its last two alternative planes fail', async () => {
		registerAlternativeOwnerBackgroundTestMap();
		const target = installPlaneDiagnosticListener();
		phaserState.missingTextureKeys.add(alternativeWildwoodBaseTextureKey);
		phaserState.missingTextureKeys.add(alternativeWildwoodForegroundTextureKey);
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			createSelectedAlternativeScene(scene);

			expect(
				alternativeBackgroundMarkers().filter((marker) => marker.destroy.mock.calls.length === 0)
			).toHaveLength(0);
			expect(alternativeOwnedBlockerMarkers().map(({ x }) => x)).toEqual([96]);
			expect(alternativeOwnedPropMarkers().map(({ x }) => x)).toEqual([160]);
			expect(scene.make.tilemap).toHaveBeenCalledOnce();
			expect(target.diagnostics[0]?.successfulBackgroundIds).toEqual([]);
			expect(target.diagnostics[0]).toMatchObject({
				packageId: null,
				selectedBackgroundIds: [],
				presentationMode: 'fallback'
			});
		} finally {
			target.restore();
		}
	});

	it('falls back atomically when an alternative package has a middle-plane failure', async () => {
		registerAlternativeOwnerBackgroundTestMap();
		const target = installPlaneDiagnosticListener();
		phaserState.missingTextureKeys.add(alternativeEastBoundaryTextureKey);
		phaserState.missingTextureKeys.add(alternativeWildwoodForegroundTextureKey);
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			createSelectedAlternativeScene(scene);

			expect(
				alternativeBackgroundMarkers().filter((marker) => marker.destroy.mock.calls.length === 0)
			).toHaveLength(0);
			expect(alternativeOwnedBlockerMarkers().map(({ x }) => x)).toEqual([96]);
			expect(alternativeOwnedPropMarkers().map(({ x }) => x)).toEqual([160]);
			expect(scene.make.tilemap).toHaveBeenCalledOnce();
			expect(target.diagnostics[0]?.successfulBackgroundIds).toEqual([]);
			expect(target.diagnostics[0]).toMatchObject({
				packageId: null,
				selectedBackgroundIds: [],
				presentationMode: 'fallback'
			});
			expect(target.diagnostics[0]?.selectedFallbackBlockerIds).toEqual([
				'alternative-owner-blocker'
			]);
		} finally {
			target.restore();
		}
	});

	it('does not retain a partial package after a foreground render fault', async () => {
		registerTwoPlaneBackgroundTestMap();
		const restoreLocation = installLocationSearch(
			'?regionalBackgroundFault=two-plane-foreground-image:render'
		);
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			createSelectedTwoPlaneScene(scene);

			expect(twoPlaneBackgroundMarkers()).toHaveLength(0);
			expect(twoPlaneBlockerMarkers().map(({ x }) => x)).toEqual([96, 128, 160, 192]);
			expect(twoPlaneOwnedPropMarkers().map(({ x }) => x)).toEqual([224, 256]);
		} finally {
			restoreLocation();
		}
	});

	it('does not retain a partial package after a base render fault', async () => {
		registerTwoPlaneBackgroundTestMap();
		const restoreLocation = installLocationSearch(
			'?regionalBackgroundFault=two-plane-base-image:render'
		);
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			createSelectedTwoPlaneScene(scene);

			expect(twoPlaneBackgroundMarkers()).toHaveLength(0);
			expect(twoPlaneBlockerMarkers().map(({ x }) => x)).toEqual([96, 128, 160, 192]);
			expect(twoPlaneOwnedPropMarkers().map(({ x }) => x)).toEqual([224, 256]);
		} finally {
			restoreLocation();
		}
	});

	it('keeps visually suppressed fallback-only blockers in movement and collision-debug geometry', async () => {
		registerTwoPlaneBackgroundTestMap();
		const restoreLocation = installLocationSearch('?mapDebug=collision');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			createSelectedTwoPlaneScene(scene);

			// A full-map package suppresses every static blocker visual while preserving collision geometry.
			expect(twoPlaneBlockerMarkers()).toHaveLength(0);
			expect(phaserState.graphicsMarkers[0]?.commands).toContainEqual({
				kind: 'fillRect',
				x: 68,
				y: 116,
				width: 56,
				height: 88,
				color: 0xff3355,
				alpha: 0.18
			});

			Object.assign(phaserState.playerMarker, { x: 96, y: 96 });
			phaserState.cursorKeys.down.isDown = true;
			scene.update(0, 250);

			expect(phaserState.playerMarker.x).toBe(96);
			expect(phaserState.playerMarker.y).toBeCloseTo(116, 1);
		} finally {
			restoreLocation();
		}
	});

	it('resets successful background IDs when the same scene creates a second map instance', async () => {
		registerTwoPlaneBackgroundTestMap();
		const target = installPlaneDiagnosticListener();
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		try {
			createSelectedTwoPlaneScene(scene);
			phaserState.missingTextureKeys.add(twoPlaneForegroundTextureKey);
			createSelectedTwoPlaneScene(scene);

			expect(target.diagnostics).toHaveLength(2);
			expect(target.diagnostics[0]?.successfulBackgroundIds).toEqual([
				'two-plane-base-image',
				'two-plane-foreground-image'
			]);
			expect(target.diagnostics[1]?.entries.map((entry) => entry.status)).toEqual([
				'rendered',
				'missing-texture'
			]);
			expect(target.diagnostics[1]?.successfulBackgroundIds).toEqual([]);
			expect(target.diagnostics[1]).toMatchObject({
				packageId: null,
				selectedBackgroundIds: [],
				presentationMode: 'fallback'
			});
		} finally {
			target.restore();
		}
	});

	it('suppresses static foreground interior props for a selected full-map package', async () => {
		registerSceneSupportTestMap();
		const backgroundTextureKey = 'scene-support-background-texture';
		phaserState.regionalBackgroundTextureMocks.set(backgroundTextureKey, {
			key: backgroundTextureKey,
			source: [{ width: 1_792, height: 1_536 }],
			get: vi.fn(() => ({ cutWidth: 1_792, cutHeight: 1_536 }))
		});
		const background = {
			id: 'scene-support-background',
			x: 320,
			y: 320,
			width: 1792,
			height: 1536,
			textureKey: backgroundTextureKey,
			plane: 'base' as const,
			drawOrder: 1_000
		} satisfies MapBackgroundImage;
		maps['scene-support-test']!.interiorProps = [
			{
				id: 'scene-support-floor-prop',
				x: 128,
				y: 128,
				width: 64,
				height: 64,
				frameName: 'table',
				depth: 'floor',
				visual: { mode: 'always' }
			}
		];
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			mapId: 'scene-support-test',
			mapBackgroundPackageSelection: selectedSceneSupportPackage(
				'scene-support-background-review',
				[background]
			)
		});

		const imageCalls = vi.mocked(scene.add.image).mock.calls;
		const backgroundCallIndex = imageCalls.findIndex(
			([, , texture]) => texture === backgroundTextureKey
		);
		const floorPropCallIndex = imageCalls.findIndex(
			([, , texture, frame]) => texture === 'interior-props' && frame === 'table'
		);
		expect(backgroundCallIndex).toBeGreaterThanOrEqual(0);
		expect(floorPropCallIndex).toBe(-1);
		expect(scene.make.tilemap).not.toHaveBeenCalled();
	});
});
