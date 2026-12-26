/**
 * The rank battle's stage: a floor seen at an angle in a 1280x720 frame. Floor x runs from -1
 * (left) to 1, depth z from 0 (near) to 1. No Phaser import, so it is tested in node.
 */
import { battleHudBands } from '$lib/game/core/battle-presentation';
import type { Spot } from '$lib/game/core/rank-battle/board';

export const stageSize = { width: 1280, height: 720 };

export type StageRect = { x: number; y: number; width: number; height: number };

/** The painted backdrop's sky and ground strips, as fractions of its own height. */
const backdropCrop = { skyBottom: 290 / 900, groundTop: 578 / 900 } as const;

/** Slices the sky and ground strips from a backdrop of any size, so neither asset is clipped. */
export function backdropSlices(
	width: number,
	height: number
): { sky: StageRect; ground: StageRect } {
	const skyBottom = Math.round(height * backdropCrop.skyBottom);
	const groundTop = Math.round(height * backdropCrop.groundTop);

	return {
		sky: { x: 0, y: 0, width, height: skyBottom },
		ground: { x: 0, y: groundTop, width, height: height - groundTop }
	};
}

/**
 * The vanishing height, the near edge's height, how much the floor shrinks by its far edge,
 * how much a fighter does (less, so the far ones stay readable), and the half width.
 */
const camera = { horizonY: -10, nearY: 606, farShrink: 0.9, figureShrink: 0.62, halfWidth: 600 };
/** Where each lane's tiles start in depth, near lane first. */
const laneNear = [0.03, 0.37, 0.71] as const;
const laneDepth = 0.29;
/** A tile's span either side of the middle, and where its fighter stands. */
const rankSpans = { front: [0.1, 0.5], back: [0.54, 0.94] } as const;
const standingX = { front: 0.3, back: 0.74 } as const;
const standingDepth = 0.42;
const visitorStep = 0.1;
/** The frame's rows that hold the fighters and the floor: they stay clear of the HUD. */
const playRows = { top: 200, bottom: 610 };

export type StagePoint = { x: number; y: number; scale: number };

/** A floor point on screen, with the scale of a fighter standing there. */
export function projectFloor(x: number, z: number): StagePoint {
	const shrink = 1 / (1 + z * camera.farShrink);

	return {
		x: stageSize.width / 2 + x * camera.halfWidth * shrink,
		y: camera.horizonY + (camera.nearY - camera.horizonY) * shrink,
		scale: 1 / (1 + z * camera.figureShrink)
	};
}

/** The hunters hold the left half. */
const sideSign = (spot: Spot) => (spot.side === 'ours' ? -1 : 1);

/** A spot's tile as four screen corners; `fill` below 1 shrinks it about its middle. */
export function tileCorners(spot: Spot, fill = 1): StagePoint[] {
	const [inner, outer] = rankSpans[spot.rank];
	const x = (inner + outer) / 2;
	const z = laneNear[spot.lane] + laneDepth / 2;
	const halfX = ((outer - inner) / 2) * fill;
	const halfZ = (laneDepth / 2) * fill;
	const sign = sideSign(spot);

	return [
		projectFloor(sign * (x - halfX), z - halfZ),
		projectFloor(sign * (x + halfX), z - halfZ),
		projectFloor(sign * (x + halfX), z + halfZ),
		projectFloor(sign * (x - halfX), z + halfZ)
	];
}

const standingAt = (spot: Spot, x: number) =>
	projectFloor(sideSign(spot) * x, laneNear[spot.lane] + laneDepth * standingDepth);

/** Where a fighter's feet go on a spot. */
export function standingPoint(spot: Spot): StagePoint {
	return standingAt(spot, standingX[spot.rank]);
}

/**
 * Where a beast that has run over stands: toward the front of the spot, so Grik a lane away
 * does not stand over it.
 */
export function visitorPoint(spot: Spot): StagePoint {
	return standingAt(spot, standingX[spot.rank] - visitorStep);
}

/** Whether a fighter on `near` stands in front of one on `far` on screen: one lane down. */
export function standsBefore(near: Spot, far: Spot): boolean {
	return near.side === far.side && near.rank === far.rank && near.lane === far.lane - 1;
}

/**
 * The camera for a window: the zoom that shows the whole frame and fits the play rows between
 * the HUD's bands, and the frame height to centre on, raised only as far as the bottom band asks.
 */
export function fitStage(viewport: { width: number; height: number }): {
	zoom: number;
	centerY: number;
} {
	const { top, bottom } = battleHudBands(viewport.height);
	const room = Math.max(viewport.height - top - bottom, 1);
	const zoom = Math.min(
		Math.max(viewport.width, 1) / stageSize.width,
		viewport.height / stageSize.height,
		room / (playRows.bottom - playRows.top)
	);

	return {
		zoom,
		centerY: Math.max(stageSize.height / 2, playRows.bottom - (viewport.height / 2 - bottom) / zoom)
	};
}
