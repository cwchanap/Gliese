import { isNpcPackFrameName } from '$lib/game/content/assets';
import type {
	MapAmbientNpc,
	MapNpc,
	MapRect,
	MapTransition,
	WorldMapDefinition
} from '$lib/game/content/maps';
import {
	buildMapNavigationObstacles,
	resolveMapNavigationGrid
} from '$lib/game/content/maps/navigation';
import { startingPlayer } from '$lib/game/content/player';
import {
	NPC_PACK_COLLISION_RADIUS,
	PLAYER_COLLISION_RADIUS,
	STARTER_NPC_COLLISION_RADIUS
} from '$lib/game/core/collision';
import { revealMapArea } from '$lib/game/core/map-exploration';
import {
	entersUnrelatedDoorZone,
	resolveMovementSegment,
	type NavigationGrid,
	type NavigationObstacle
} from '$lib/game/core/navigation';
import type { Direction } from '$lib/game/core/types';
import { emitPlayerMovementDiagnostic } from '$lib/game/phaser/player-movement-diagnostics';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { MAX_FRAME_DELTA_MS, TILE_SIZE } from './constants';

export const PLAYER_RADIUS = PLAYER_COLLISION_RADIUS;

/** What stops the hero on this map; fixed when the scene is created. */
export type MapNavigation = {
	worldSize: { width: number; height: number };
	grid: NavigationGrid;
	obstacles: readonly NavigationObstacle[];
	transitions: readonly MapTransition[];
};

export function createMapNavigation(map: WorldMapDefinition): MapNavigation {
	return {
		worldSize: { width: map.width * TILE_SIZE, height: map.height * TILE_SIZE },
		grid: resolveMapNavigationGrid(map),
		obstacles: buildMapNavigationObstacles(map, { includeInteractableNpcs: true }),
		transitions: map.transitions
	};
}

/** Moves the hero one frame along `direction`, sliding around corners, and turns him to face it. */
export function movePlayer(scene: WorldScene, direction: { x: number; y: number }, delta: number) {
	const { player, nav } = scene;
	if (!player) return;

	const step = startingPlayer.moveSpeed * (Math.min(delta, MAX_FRAME_DELTA_MS) / 1000);
	const min = PLAYER_RADIUS;
	const maxX = nav.worldSize.width - PLAYER_RADIUS;
	const maxY = nav.worldSize.height - PLAYER_RADIUS;

	const targetX = Math.min(Math.max(player.x + direction.x * step, min), maxX);
	const targetY = Math.min(Math.max(player.y + direction.y * step, min), maxY);
	const resolvedPosition = resolveMovementSegment(
		nav.grid,
		nav.obstacles,
		{ x: player.x, y: player.y },
		{ x: targetX, y: targetY },
		PLAYER_RADIUS,
		{
			// A corner slide must not carry the player into a door they are not walking toward.
			canSlideTo: (destination, from, to) =>
				!entersUnrelatedDoorZone(destination, from, to, nav.transitions)
		}
	);
	if ((direction.x !== 0 || direction.y !== 0) && scene.renderOptions.movementDiagnostics) {
		emitPlayerMovementDiagnostic({
			mapId: scene.mapId,
			previousPosition: { x: player.x, y: player.y },
			requestedPosition: { x: targetX, y: targetY },
			resolvedPosition,
			blocked: resolvedPosition.x !== targetX || resolvedPosition.y !== targetY
		});
	}

	player.x = resolvedPosition.x;
	player.y = resolvedPosition.y;
	scene.facing = resolveFacing(direction, scene.facing);
}

function resolveFacing(direction: { x: number; y: number }, fallback: Direction): Direction {
	if (direction.x > 0) return 'right';
	if (direction.x < 0) return 'left';
	if (direction.y > 0) return 'down';
	if (direction.y < 0) return 'up';
	return fallback;
}

/** Reveals the fog around the hero; true when that uncovered something new. */
export function revealCurrentMapArea(scene: WorldScene): boolean {
	if (!scene.player) return false;
	const map = scene.currentMap();
	const result = revealMapArea({
		exploration: scene.run.mapExploration,
		mapId: scene.mapId,
		x: scene.player.x,
		y: scene.player.y,
		mapWidth: map.width * TILE_SIZE,
		mapHeight: map.height * TILE_SIZE
	});
	scene.run.mapExploration = result.exploration;
	return result.changed;
}

export function getNpcCollisionRadius(npc: MapNpc | MapAmbientNpc): number {
	return isNpcPackFrameName(npc.frameName)
		? NPC_PACK_COLLISION_RADIUS
		: STARTER_NPC_COLLISION_RADIUS;
}

export type MapRectBounds = {
	left: number;
	right: number;
	top: number;
	bottom: number;
	centerX: number;
	centerY: number;
};

export function getMapRectBounds(rect: MapRect): MapRectBounds {
	const left = rect.x - rect.width / 2;
	const right = rect.x + rect.width / 2;
	const top = rect.y - rect.height / 2;
	const bottom = rect.y + rect.height / 2;

	return {
		left,
		right,
		top,
		bottom,
		centerX: rect.x,
		centerY: rect.y
	};
}

export function isPointInsideMapRect(x: number, y: number, rect: MapRect, padding = 0): boolean {
	const bounds = getMapRectBounds(rect);

	return (
		x >= bounds.left - padding &&
		x <= bounds.right + padding &&
		y >= bounds.top - padding &&
		y <= bounds.bottom + padding
	);
}

export function clampPointToMapRect(
	x: number,
	y: number,
	rect: MapRect,
	padding = 0
): { x: number; y: number } {
	const bounds = getMapRectBounds(rect);

	return {
		x: Math.min(Math.max(x, bounds.left + padding), bounds.right - padding),
		y: Math.min(Math.max(y, bounds.top + padding), bounds.bottom - padding)
	};
}
