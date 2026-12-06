/**
 * Pure battle presentation contracts: target selection, the HUD bands around
 * the arena, and the deterministic flee channel.
 * No Phaser, no DOM — consumed by SnareBattleScene and the battle HUD.
 */

export type BattleTargetUnit = {
	unitId: string;
	unitIndex: number;
	x: number;
	y: number;
	defeated: boolean;
};

export type BattleOrigin = { x: number; y: number };

export const fleeChannelDurationMs = 2_400;

/** Viewports shorter than this (CSS px) get the compact bands. */
export const battleHudCompactBelow = 560;

/**
 * The strips the battle HUD keeps for itself above and below the arena, in CSS
 * px. The foes' plates fill the top one; Grik's plate, the control hint and the
 * actions fill the bottom one. The arena camera fits between them, so nothing
 * covers a telegraph. The HUD and the scene both read this.
 */
export function battleHudBands(viewportHeight: number): { top: number; bottom: number } {
	return viewportHeight < battleHudCompactBelow
		? { top: 64, bottom: 72 }
		: { top: 104, bottom: 108 };
}

type Size = { width: number; height: number };

/**
 * The arena camera for a viewport: the zoom (never above 1) that fits the arena
 * in the room between the HUD's bands, and how far below the arena's centre the
 * camera centres so the arena sits in that room. A viewport with no room left
 * between the bands counts 1 px of it, so the zoom stays above 0.
 */
export function battleArenaCamera(viewport: Size, arena: Size): { zoom: number; offsetY: number } {
	const { top, bottom } = battleHudBands(viewport.height);
	const room = Math.max(viewport.height - top - bottom, 1);
	const zoom = Math.min(1, Math.max(viewport.width, 1) / arena.width, room / arena.height);
	return { zoom, offsetY: (bottom - top) / 2 / zoom };
}

/**
 * How much to grow the battle backdrop, drawn at twice the arena's size and
 * centred on it, so it still covers the window at `battleArenaCamera`'s zoom
 * (a wide, short window zooms out further than the backdrop reaches). Never
 * below 1, so a window it already covers keeps its framing.
 */
export function battleBackdropScale(viewport: Size, arena: Size): number {
	const { zoom, offsetY } = battleArenaCamera(viewport, arena);
	return Math.max(
		1,
		viewport.width / zoom / (arena.width * 2),
		(viewport.height / zoom + 2 * Math.abs(offsetY)) / (arena.height * 2)
	);
}

export type FleeChannelState =
	| { status: 'idle' }
	| { status: 'channeling'; startedAt: number; durationMs: number };

export function selectNearestBattleTarget<T extends BattleTargetUnit>(
	units: readonly T[],
	origin: BattleOrigin
): T | null {
	let nearest: T | null = null;
	let nearestDistance = Number.POSITIVE_INFINITY;

	for (const unit of units) {
		if (unit.defeated) {
			continue;
		}

		const distance = (unit.x - origin.x) ** 2 + (unit.y - origin.y) ** 2;

		if (distance < nearestDistance) {
			nearest = unit;
			nearestDistance = distance;
		}
	}

	return nearest;
}

/**
 * Returns the living neighbor of `currentUnitId` in plate order (unit index, the
 * HUD's left-to-right row), skipping defeated units and wrapping at the ends.
 * Invalid or defeated current targets fall back to the nearest living enemy.
 */
export function cycleBattleTarget<T extends BattleTargetUnit>(
	units: readonly T[],
	currentUnitId: string | null,
	direction: -1 | 1,
	origin: BattleOrigin
): T | null {
	const living = units
		.filter((unit) => !unit.defeated)
		.sort((left, right) => left.unitIndex - right.unitIndex);

	if (living.length === 0) {
		return null;
	}

	const currentIndex = currentUnitId
		? living.findIndex((unit) => unit.unitId === currentUnitId)
		: -1;

	if (currentIndex === -1) {
		return selectNearestBattleTarget(units, origin);
	}

	return living[(currentIndex + direction + living.length) % living.length]!;
}

/**
 * Returns the living unit matching `unitId`, or `null` when the id is
 * unknown or already defeated — used by direct (pointer) target selection.
 */
export function selectBattleTarget<T extends BattleTargetUnit>(
	units: readonly T[],
	unitId: string
): T | null {
	return units.find((unit) => unit.unitId === unitId && !unit.defeated) ?? null;
}

export function startFleeChannel(
	startedAt: number,
	durationMs: number = fleeChannelDurationMs
): FleeChannelState {
	return { status: 'channeling', startedAt, durationMs };
}

export function cancelFleeChannel(): FleeChannelState {
	return { status: 'idle' };
}

export function getFleeChannelProgress(state: FleeChannelState, now: number): number {
	if (state.status !== 'channeling') {
		return 0;
	}

	return Math.min(Math.max((now - state.startedAt) / state.durationMs, 0), 1);
}

export function isFleeChannelComplete(state: FleeChannelState, now: number): boolean {
	return state.status === 'channeling' && now - state.startedAt >= state.durationMs;
}
