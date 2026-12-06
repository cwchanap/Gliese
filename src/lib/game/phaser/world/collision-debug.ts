import type * as Phaser from 'phaser';

import type { WorldMapDefinition } from '$lib/game/content/maps';
import { MAP_TRANSITION_TRIGGER_RADIUS } from '$lib/game/core/collision';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { TILE_SIZE } from './constants';
import { DISCOVERY_INTERACT_RADIUS, PICKUP_COLLECT_RADIUS } from './interactions';
import { PLAYER_RADIUS, getMapRectBounds, getNpcCollisionRadius } from './movement';

// Rendered above all gameplay layers and the baked regional background.
const COLLISION_DEBUG_OVERLAY_DEPTH = 10_000;

/**
 * Renders a visual overlay of the collision categories for a map when
 * `renderOptions.collisionDebug` is enabled. Draws, onto a single
 * high-depth `Graphics` object, the map bounds and player-radius inset,
 * then the player-expanded exclusion envelopes for blockers and
 * interior props, and the interaction radii around NPCs, transitions,
 * pickups, and discoveries. The graphics are cleared and destroyed on
 * scene shutdown. No-op when collision debugging is disabled.
 */
export function renderCollisionDebugOverlay(scene: WorldScene, map: WorldMapDefinition) {
	if (!scene.renderOptions.collisionDebug) {
		return;
	}

	const width = map.width * TILE_SIZE;
	const height = map.height * TILE_SIZE;
	const graphics = scene.add.graphics();
	graphics.setDepth(COLLISION_DEBUG_OVERLAY_DEPTH);
	graphics.lineStyle(2, 0xffffff, 0.95);
	graphics.strokeRect(0, 0, width, height);
	graphics.lineStyle(1, 0x38bdf8, 0.9);
	graphics.strokeRect(
		PLAYER_RADIUS,
		PLAYER_RADIUS,
		width - PLAYER_RADIUS * 2,
		height - PLAYER_RADIUS * 2
	);
	// These are resolved player-center exclusion envelopes and alignment aids, not
	// an exact movement predictor: escape-aware rectangles also depend on the
	// current and target positions.
	graphics.fillStyle(0xff3355, 0.18);
	for (const blocker of map.blockers ?? []) {
		fillExpandedCollisionRect(graphics, getMapRectBounds(blocker), PLAYER_RADIUS);
	}
	for (const prop of map.interiorProps ?? []) {
		if (prop.collision) {
			fillExpandedCollisionRect(graphics, getMapRectBounds(prop.collision), PLAYER_RADIUS);
		}
	}
	graphics.lineStyle(2, 0xc084fc, 0.95);
	for (const npc of map.npcs ?? []) {
		graphics.strokeCircle(npc.x, npc.y, PLAYER_RADIUS + getNpcCollisionRadius(npc));
	}
	graphics.lineStyle(2, 0x22d3ee, 0.95);
	for (const transition of map.transitions) {
		graphics.strokeCircle(transition.x, transition.y, MAP_TRANSITION_TRIGGER_RADIUS);
		if (transition.triggerRect) {
			graphics.strokeRect(
				transition.triggerRect.x,
				transition.triggerRect.y,
				transition.triggerRect.width,
				transition.triggerRect.height
			);
		}
	}
	graphics.lineStyle(2, 0x4ade80, 0.95);
	for (const pickup of map.pickups ?? []) {
		if (!scene.run.collectedPickupIds.has(pickup.id)) {
			graphics.strokeCircle(pickup.x, pickup.y, PICKUP_COLLECT_RADIUS);
		}
	}
	graphics.lineStyle(2, 0xfacc15, 0.95);
	for (const discovery of map.discoveries ?? []) {
		graphics.strokeCircle(
			discovery.x,
			discovery.y,
			PLAYER_RADIUS + (discovery.radius ?? DISCOVERY_INTERACT_RADIUS)
		);
	}
	scene.events.once('shutdown', () => {
		graphics.clear();
		graphics.destroy();
	});
}

function fillExpandedCollisionRect(
	graphics: Phaser.GameObjects.Graphics,
	bounds: { left: number; right: number; top: number; bottom: number },
	padding: number
) {
	graphics.fillRect(
		bounds.left - padding,
		bounds.top - padding,
		bounds.right - bounds.left + padding * 2,
		bounds.bottom - bounds.top + padding * 2
	);
}
