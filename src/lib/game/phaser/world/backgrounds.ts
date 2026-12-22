import type * as Phaser from 'phaser';

import {
	applyMapBackgroundPackage,
	resolveMapBackgroundPackageSelection as selectMapBackgroundPackage,
	type MapBackgroundPackagePresentation,
	type MapBackgroundPackageSelection
} from '$lib/game/content/backgrounds/map-background-package';
import {
	MAP_BACKGROUND_DEFAULT_SELECTIONS,
	MAP_BACKGROUND_PACKAGE_REGISTRY
} from '$lib/game/content/backgrounds/map-background-registry';
import {
	maps,
	openingMapId,
	type MapBlocker,
	type WorldMapDefinition
} from '$lib/game/content/maps';
import {
	getMapBackgroundDepth,
	shouldRenderOwnedVisual
} from '$lib/game/content/maps/background-ownership';
import { getStagedProgress, type QuestState } from '$lib/game/core/quests';
import { applyStoryGates } from '$lib/game/core/story-gates';
import {
	emitRegionalBackgroundPlaneRenderDiagnostic,
	type RegionalBackgroundPlaneRenderDiagnosticEntry,
	type RegionalBackgroundRenderStatus
} from '$lib/game/phaser/regional-background-plane-render-diagnostics';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import type { WorldRenderOptions } from '$lib/game/phaser/world-render-options';

export interface RegionalBackgroundPackageRender extends MapBackgroundPackagePresentation {
	readonly successfulBackgroundIdSet: ReadonlySet<string>;
	readonly useOwnership: boolean;
}

export function resolveMapBackgroundPackageSelection(
	renderOptions: WorldRenderOptions,
	mapId: string
): MapBackgroundPackageSelection {
	return selectMapBackgroundPackage(MAP_BACKGROUND_PACKAGE_REGISTRY, {
		mapId,
		regionalBackgrounds: renderOptions.regionalBackgrounds,
		reviewPackageIds: renderOptions.mapBackgroundReviewIds,
		defaultSelection: MAP_BACKGROUND_DEFAULT_SELECTIONS[mapId] ?? null
	});
}

/** A map as the story has it now: story gates applied, its background package attached. */
export function resolveWorldMap(
	mapId: string | undefined,
	quests: QuestState,
	renderOptions: WorldRenderOptions,
	packageSelection?: MapBackgroundPackageSelection
): WorldMapDefinition {
	const source = maps[mapId ?? openingMapId] ?? maps[openingMapId];
	return applyMapBackgroundPackage(
		applyStoryGates(source, getStagedProgress(quests)),
		packageSelection ?? resolveMapBackgroundPackageSelection(renderOptions, source.id)
	);
}

export function shouldRenderStaticOverlay(
	visual: MapBlocker['visual'],
	packageRender: RegionalBackgroundPackageRender
): boolean {
	if (packageRender.presentationMode === 'painted' && packageRender.coverage === 'full-map') {
		return false;
	}
	if (!packageRender.useOwnership) {
		return !visual || visual.mode === 'always' || packageRender.presentationMode === 'fallback';
	}
	return shouldRenderOwnedVisual(visual, packageRender.successfulBackgroundIdSet);
}

function shouldReportSelectedStaticOverlay(
	visual: MapBlocker['visual'],
	packageRender: RegionalBackgroundPackageRender
): boolean {
	if (!packageRender.useOwnership) {
		return (
			packageRender.presentationMode === 'fallback' &&
			packageRender.requiredBackgroundIds.length > 0
		);
	}
	return visual?.mode === 'fallback-only' && shouldRenderStaticOverlay(visual, packageRender);
}

/**
 * Renders one map package as a transaction. A selected package commits no
 * images or suppression policy until every required descriptor succeeds.
 */
export function renderRegionalBackgroundPackage(
	scene: WorldScene,
	map: WorldMapDefinition,
	selection: MapBackgroundPackageSelection
): RegionalBackgroundPackageRender {
	const { renderOptions } = scene;
	const definition = selection.definition;
	const backgrounds = definition?.backgrounds ?? [];
	const transactional = definition !== null;
	const successfulBackgroundIds = new Set<string>();
	const entries: RegionalBackgroundPlaneRenderDiagnosticEntry[] = [];
	const createdImages: Phaser.GameObjects.Image[] = [];
	const textureManager = scene.textures as typeof scene.textures & {
		exists?: (key: string) => boolean;
	};
	let packageFailed = false;

	for (const background of backgrounds) {
		const expectedDimensions = { width: background.width, height: background.height };

		if (!renderOptions.regionalBackgrounds) {
			pushDiagnosticEntry(entries, background, expectedDimensions, null, 'disabled', map.id, null);
			packageFailed = true;
			continue;
		}

		if (!textureManager.exists?.(background.textureKey)) {
			pushDiagnosticEntry(
				entries,
				background,
				expectedDimensions,
				null,
				'missing-texture',
				map.id,
				'unavailable'
			);
			packageFailed = true;
			continue;
		}

		const texture = scene.textures.get(background.textureKey) as { key?: string } | undefined;
		if (texture?.key === '__MISSING') {
			pushDiagnosticEntry(
				entries,
				background,
				expectedDimensions,
				null,
				'missing-texture',
				map.id,
				'unavailable'
			);
			packageFailed = true;
			continue;
		}

		const dimensions = getTextureSourceDimensions(scene, background.textureKey);
		if (!dimensions) {
			pushDiagnosticEntry(
				entries,
				background,
				expectedDimensions,
				null,
				'invalid-dimensions',
				map.id,
				'source dimensions unavailable'
			);
			packageFailed = true;
			continue;
		}

		if (dimensions.width !== background.width || dimensions.height !== background.height) {
			pushDiagnosticEntry(
				entries,
				background,
				expectedDimensions,
				dimensions,
				'invalid-dimensions',
				map.id,
				'dimensions mismatch',
				` expected=${background.width}x${background.height} actual=${dimensions.width}x${dimensions.height}`
			);
			packageFailed = true;
			continue;
		}

		let image: Phaser.GameObjects.Image | undefined;
		try {
			image = scene.add.image(background.x, background.y, background.textureKey);
			if (renderOptions.regionalBackgroundFault?.backgroundId === background.id) {
				throw new Error('injected regional background render failure');
			}
			image
				.setOrigin(0.5, 0.5)
				.setDisplaySize(background.width, background.height)
				.setDepth(getMapBackgroundDepth(background));
			createdImages.push(image);
			successfulBackgroundIds.add(background.id);
			entries.push({
				id: background.id,
				textureKey: background.textureKey,
				plane: background.plane,
				expectedDimensions,
				observedDimensions: dimensions,
				renderTransform: {
					x: image.x,
					y: image.y,
					originX: image.originX,
					originY: image.originY,
					displayWidth: image.displayWidth,
					displayHeight: image.displayHeight,
					depth: image.depth
				},
				status: 'rendered'
			});
		} catch {
			image?.destroy();
			pushDiagnosticEntry(
				entries,
				background,
				expectedDimensions,
				dimensions,
				'render-failed',
				map.id,
				'render failed'
			);
			packageFailed = true;
		}
	}

	const packageSucceeded =
		transactional && !packageFailed && successfulBackgroundIds.size === backgrounds.length;
	if (transactional && !packageSucceeded) {
		for (const image of createdImages) image.destroy();
		successfulBackgroundIds.clear();
	}

	const presentationMode: MapBackgroundPackagePresentation['presentationMode'] = transactional
		? packageSucceeded
			? 'painted'
			: 'fallback'
		: 'fallback';
	const presentation: RegionalBackgroundPackageRender = {
		packageId: packageSucceeded ? (definition?.id ?? null) : null,
		presentationMode,
		coverage: packageSucceeded ? (definition?.coverage ?? null) : null,
		requiredBackgroundIds: backgrounds.map(({ id }) => id),
		successfulBackgroundIds: [...successfulBackgroundIds],
		selectedBackgroundIds: packageSucceeded ? backgrounds.map(({ id }) => id) : [],
		successfulBackgroundIdSet: successfulBackgroundIds,
		useOwnership: packageSucceeded && definition?.coverage === 'historical-partial'
	};
	const selectedFallbackBlockers = (map.blockers ?? []).filter((blocker) =>
		shouldReportSelectedStaticOverlay(blocker.visual, presentation)
	);
	emitRegionalBackgroundPlaneRenderDiagnostic({
		mapId: map.id,
		regionalBackgroundsEnabled: renderOptions.regionalBackgrounds,
		packageId: presentation.packageId,
		requiredBackgroundIds: presentation.requiredBackgroundIds,
		selectedBackgroundIds: presentation.selectedBackgroundIds,
		presentationMode: presentation.presentationMode,
		entries,
		successfulBackgroundIds: presentation.successfulBackgroundIds,
		selectedFallbackBlockerIds: selectedFallbackBlockers.map((blocker) => blocker.id),
		collisionIds: getRuntimeCollisionIds(map),
		statefulObjectIds: getRuntimeStatefulObjectIds(map)
	});
	return presentation;
}

function getRuntimeCollisionIds(map: WorldMapDefinition): string[] {
	return [
		...(map.blockers ?? []).map(({ id }) => id),
		...(map.interiorProps ?? []).flatMap(({ collision }) => (collision ? [collision.id] : []))
	].sort();
}

function getRuntimeStatefulObjectIds(map: WorldMapDefinition): string[] {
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

/**
 * Pushes a regional-background diagnostic entry and, when `warnMessage` is
 * not null, emits the matching `[WorldScene] regional background ...`
 * warning. Shared by the disabled / missing-texture / invalid-dimensions /
 * render-failed paths so the entry shape and warning prefix stay in sync.
 */
function pushDiagnosticEntry(
	entries: RegionalBackgroundPlaneRenderDiagnosticEntry[],
	background: NonNullable<WorldMapDefinition['backgroundImages']>[number],
	expectedDimensions: { width: number; height: number },
	observedDimensions: { width: number; height: number } | null,
	status: RegionalBackgroundRenderStatus,
	mapId: string,
	warnMessage: string | null,
	warnSuffix = ''
): void {
	entries.push({
		id: background.id,
		textureKey: background.textureKey,
		plane: background.plane,
		expectedDimensions,
		observedDimensions,
		status
	});
	if (warnMessage !== null) {
		console.warn(
			`[WorldScene] regional background ${warnMessage}: id="${background.id}" textureKey="${background.textureKey}" plane="${background.plane}" mapId="${mapId}"${warnSuffix}`
		);
	}
}

function getTextureSourceDimensions(
	scene: WorldScene,
	textureKey: string
): { width: number; height: number } | undefined {
	const texture = scene.textures.get(textureKey) as {
		key?: string;
		source?: Array<{ width?: number; height?: number }>;
		get?: () => { cutWidth?: number; cutHeight?: number };
	};

	if (!texture || texture.key === '__MISSING') {
		return undefined;
	}

	const source = texture.source?.[0];

	if (typeof source?.width === 'number' && typeof source.height === 'number') {
		return { width: source.width, height: source.height };
	}

	const baseFrame = texture.get?.();

	if (typeof baseFrame?.cutWidth === 'number' && typeof baseFrame.cutHeight === 'number') {
		return { width: baseFrame.cutWidth, height: baseFrame.cutHeight };
	}

	return undefined;
}
