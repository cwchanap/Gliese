import type * as Phaser from 'phaser';

import {
	environmentDressingAsset,
	interiorPropAsset,
	isNpcPackFrameName,
	npcPackAsset,
	starterPackAsset,
	type EnvironmentDressingFrameName
} from '$lib/game/content/assets';
import type {
	MapAmbientNpc,
	MapBlocker,
	MapInteriorProp,
	WorldMapDefinition
} from '$lib/game/content/maps';
import { isGridWorldMap } from '$lib/game/content/maps/grid/runtime';
import { DISCOVERY_MARKER, pickupMarkerArt } from '$lib/game/content/maps/markers';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { shouldRenderStaticOverlay, type RegionalBackgroundPackageRender } from './backgrounds';

const NPC_PACK_DISPLAY_SIZE = { width: 96, height: 87 };
const STARTER_NPC_DISPLAY_SIZE = { width: 60, height: 54 };

// What the map's authored content looks like on the field. What the hero can do with it
// (collect, read, walk through) lives in `FieldInteractions`.

export function renderBlockers(
	scene: WorldScene,
	map: WorldMapDefinition,
	packageRender: RegionalBackgroundPackageRender
) {
	const blockers: MapBlocker[] = map.blockers ?? [];

	for (const blocker of blockers) {
		if (!shouldRenderStaticOverlay(blocker.visual, packageRender)) {
			continue;
		}

		scene.add.tileSprite(
			blocker.x,
			blocker.y,
			blocker.width,
			blocker.height,
			environmentDressingAsset.key,
			getBlockerFrameName(blocker)
		);
	}
}

function getBlockerFrameName(blocker: MapBlocker): EnvironmentDressingFrameName {
	switch (blocker.kind) {
		case 'future-gate':
			return 'futureGate';

		case 'ruin-wall':
			return 'ruinWall';

		default:
			blocker.kind satisfies never;
			throw new Error(`Unknown blocker kind: ${blocker.kind}`);
	}
}

export function renderInteriorProps(
	scene: WorldScene,
	map: WorldMapDefinition,
	depths: Array<MapInteriorProp['depth']>,
	packageRender: RegionalBackgroundPackageRender
) {
	for (const prop of map.interiorProps ?? []) {
		const depth = prop.depth ?? 'furniture';

		if (!depths.includes(depth)) {
			continue;
		}
		if (!shouldRenderStaticOverlay(prop.visual, packageRender)) {
			continue;
		}

		scene.add
			.image(prop.x, prop.y, interiorPropAsset.key, prop.frameName)
			.setDisplaySize(prop.width, prop.height);
	}
}

/** Draws the pickups still on the ground; the markers by pickup id, so collecting one can hide it. */
export function renderPickups(scene: WorldScene, map: WorldMapDefinition) {
	const markers = new Map<string, Phaser.GameObjects.Image>();

	for (const pickup of map.pickups ?? []) {
		if (scene.run.collectedPickupIds.has(pickup.id)) {
			continue;
		}

		const art = pickupMarkerArt(pickup);
		const marker = scene.add.image(pickup.x, pickup.y, art.texture, art.frame);
		marker.setDisplaySize(art.width, art.height);
		markers.set(pickup.id, marker);
	}

	return markers;
}

/** Draws a glint per discovery, hidden until the hero comes near; the markers by discovery id. */
export function renderDiscoveries(scene: WorldScene, map: WorldMapDefinition) {
	const markers = new Map<string, Phaser.GameObjects.Image>();

	for (const discovery of map.discoveries ?? []) {
		if (discovery.trigger === 'enter') continue;
		// A gold glint that blooms and rests on the field clock (`FieldInteractions.animateDiscoveries`).
		const marker = scene.add.image(
			discovery.x,
			discovery.y,
			DISCOVERY_MARKER.texture,
			DISCOVERY_MARKER.frames[0]
		);
		marker.setDepth(1000);
		// Hidden until the player approaches; `FieldInteractions.updateDiscoveryMarkers` toggles visibility.
		marker.setVisible(false);
		markers.set(discovery.id, marker);
	}

	return markers;
}

/** Draws the map's NPCs and returns the ones authored as `lying`, for `poseLyingNpcs`. */
export function renderNpcs(scene: WorldScene, map: WorldMapDefinition): Phaser.GameObjects.Image[] {
	const lying: Phaser.GameObjects.Image[] = [];
	for (const npc of map.npcs ?? []) {
		const usesNpcPack = isNpcPackFrameName(npc.frameName);
		const marker = scene.add.image(
			npc.x,
			npc.y,
			usesNpcPack ? npcPackAsset.key : starterPackAsset.key,
			npc.frameName
		);
		const displaySize = usesNpcPack ? NPC_PACK_DISPLAY_SIZE : STARTER_NPC_DISPLAY_SIZE;
		marker.setDisplaySize(displaySize.width, displaySize.height);
		if (npc.lying) lying.push(marker);
	}
	return lying;
}

/** Lays NPCs on the ground, so the hero stands over them, or stands them up. */
export function poseLyingNpcs(markers: readonly Phaser.GameObjects.Image[], down: boolean) {
	for (const marker of markers) marker.setAngle(down ? -90 : 0).setDepth(down ? -1 : 0);
}

export function renderAmbientNpcs(scene: WorldScene, map: WorldMapDefinition) {
	const ambientNpcs: MapAmbientNpc[] = map.ambientNpcs ?? [];

	for (const npc of ambientNpcs) {
		const usesNpcPack = isNpcPackFrameName(npc.frameName);
		const displaySize = usesNpcPack ? NPC_PACK_DISPLAY_SIZE : STARTER_NPC_DISPLAY_SIZE;

		scene.add
			.image(npc.x, npc.y, usesNpcPack ? npcPackAsset.key : starterPackAsset.key, npc.frameName)
			.setDisplaySize(npc.width ?? displaySize.width, npc.height ?? displaySize.height);
	}
}

export function renderTransitions(scene: WorldScene, map: WorldMapDefinition) {
	for (const transition of map.transitions) {
		if (transition.showMarker === false) {
			continue;
		}

		if (transition.marker === 'stair') {
			scene.add
				.image(transition.x, transition.y, environmentDressingAsset.key, 'stoneStair')
				.setDisplaySize(56, 42);
			continue;
		}

		// On a grid map the building art draws the door.
		if (isGridWorldMap(map)) continue;

		scene.add
			.image(transition.x, transition.y, starterPackAsset.key, 'doorwayTile')
			.setDisplaySize(40, 40);
	}
}
