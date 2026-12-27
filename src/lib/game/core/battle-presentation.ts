/**
 * Pure battle presentation contracts: the HUD bands around the arena and the
 * deterministic flee channel. No Phaser, no DOM — consumed by RankBattleScene
 * and the battle HUD.
 */

export const fleeChannelDurationMs = 2_400;

/** Viewports shorter than this (CSS px) get the compact bands. */
export const battleHudCompactBelow = 560;

/** Viewports narrower than this (CSS px) get the compact battle HUD. */
export const battleHudCompactWidth = 900;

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

export type FleeChannelState =
	| { status: 'idle' }
	| { status: 'channeling'; startedAt: number; durationMs: number };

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
