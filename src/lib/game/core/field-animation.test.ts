import { describe, expect, it } from 'vitest';

import {
	FieldAnimationClock,
	FIRE_LOOP,
	frameMs,
	GLINT_LOOP,
	loopFrame,
	loopMs,
	WATER_LOOP
} from './field-animation';

describe('field animation', () => {
	it('steps water through its four frames at 4 fps and wraps after the last', () => {
		const at = (ms: number) => loopFrame(WATER_LOOP, ms);
		expect([0, 250, 500, 750, 1_000].map(at)).toEqual([0, 1, 2, 3, 0]);
		expect(at(249)).toBe(0);
	});

	it('runs a loop ahead by its offset', () => {
		expect(loopFrame(FIRE_LOOP, 0, 1)).toBe(1);
		expect(loopFrame(FIRE_LOOP, 3 * frameMs(FIRE_LOOP), 1)).toBe(0);
	});

	it('rests a glint between blooms', () => {
		expect(loopFrame(GLINT_LOOP, 3 * frameMs(GLINT_LOOP))).toBe(3);
		expect(loopFrame(GLINT_LOOP, 4 * frameMs(GLINT_LOOP) + 1)).toBe(-1);
		expect(loopFrame(GLINT_LOOP, loopMs(GLINT_LOOP) - 1)).toBe(-1);
		expect(loopFrame(GLINT_LOOP, loopMs(GLINT_LOOP))).toBe(0);
	});

	it('stops the clock while the field is frozen and counts a long stall as a short step', () => {
		const clock = new FieldAnimationClock();
		for (let step = 0; step < 15; step += 1) clock.advance(1_000 / 60, false);
		expect(loopFrame(WATER_LOOP, clock.elapsedMs)).toBe(1);
		clock.advance(5_000, true);
		expect(loopFrame(WATER_LOOP, clock.elapsedMs)).toBe(1);
		clock.advance(5_000, false);
		expect(clock.elapsedMs).toBeCloseTo(350);
	});
});
