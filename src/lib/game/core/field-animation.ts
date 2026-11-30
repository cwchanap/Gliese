/**
 * The overworld's looping animations (fire, river water, waterfalls, discovery glints) all run
 * off one clock that stops while the game is paused or a dialogue is open, so the field freezes
 * with the rest of the world and picks up where it left off.
 */

export interface AnimationLoop {
	/** How many frames the loop has. */
	readonly frames: number;
	/** Frames a second. */
	readonly fps: number;
	/** A pause after the last frame, in ms, while nothing is drawn. */
	readonly restMs?: number;
}

export const FIRE_LOOP: AnimationLoop = { frames: 4, fps: 8 };
export const WATER_LOOP: AnimationLoop = { frames: 4, fps: 4 };
export const WATERFALL_LOOP: AnimationLoop = { frames: 4, fps: 6 };
export const GLINT_LOOP: AnimationLoop = { frames: 4, fps: 6, restMs: 1_500 };

/** One frame's length in ms. */
export const frameMs = (loop: AnimationLoop) => 1_000 / loop.fps;

/** How long one pass of the loop takes, rest included, in ms. */
export const loopMs = (loop: AnimationLoop) => loop.frames * frameMs(loop) + (loop.restMs ?? 0);

/**
 * The frame a loop shows `elapsedMs` into the clock, `offset` frames ahead of the others, or -1
 * during its rest.
 */
export function loopFrame(loop: AnimationLoop, elapsedMs: number, offset = 0): number {
	const into =
		(((elapsedMs + offset * frameMs(loop)) % loopMs(loop)) + loopMs(loop)) % loopMs(loop);
	const frame = Math.floor(into / frameMs(loop));
	return frame < loop.frames ? frame : -1;
}

/** Longer steps (a stalled tab, a slow load) count as this much, so loops do not jump. */
const MAX_STEP_MS = 100;

export class FieldAnimationClock {
	elapsedMs = 0;

	/** Moves the clock on by one game step, unless the field is frozen. */
	advance(deltaMs: number, frozen: boolean): void {
		if (frozen) return;
		this.elapsedMs += Math.min(Math.max(deltaMs, 0), MAX_STEP_MS);
	}
}
