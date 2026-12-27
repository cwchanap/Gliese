import { describe, expect, it } from 'vitest';

import {
	battleHudBands,
	battleHudCompactBelow,
	battleHudCompactWidth,
	cancelFleeChannel,
	fleeChannelDurationMs,
	getFleeChannelProgress,
	isFleeChannelComplete,
	startFleeChannel
} from './battle-presentation';

describe('battle HUD bands', () => {
	it('keeps 104 px above and 108 px below the arena at the default window', () => {
		expect(battleHudBands(720)).toEqual({ top: 104, bottom: 108 });
		expect(battleHudBands(1080)).toEqual({ top: 104, bottom: 108 });
		expect(battleHudBands(560)).toEqual({ top: 104, bottom: 108 });
	});

	it('shrinks both bands in a viewport shorter than 560 px', () => {
		expect(battleHudCompactBelow).toBe(560);
		expect(battleHudBands(559)).toEqual({ top: 64, bottom: 72 });
		expect(battleHudBands(360)).toEqual({ top: 64, bottom: 72 });
	});

	it('marks windows narrower than 900 px for the compact HUD', () => {
		expect(battleHudCompactWidth).toBe(900);
	});

	it('leaves room between the bands at 1280x720', () => {
		const { top, bottom } = battleHudBands(720);

		expect(720 - top - bottom).toBeGreaterThan(0);
	});
});

describe('flee channel', () => {
	it('defaults to a 2400ms channel and reports clamped progress', () => {
		expect(fleeChannelDurationMs).toBe(2_400);

		const channel = startFleeChannel(1_000);

		expect(channel).toEqual({ status: 'channeling', startedAt: 1_000, durationMs: 2_400 });
		expect(getFleeChannelProgress(channel, 1_000)).toBe(0);
		expect(getFleeChannelProgress(channel, 2_200)).toBeCloseTo(0.5);
		expect(getFleeChannelProgress(channel, 500)).toBe(0);
		expect(getFleeChannelProgress(channel, 5_000)).toBe(1);
	});

	it('completes exactly at the channel duration and honours custom durations', () => {
		const channel = startFleeChannel(1_000);

		expect(isFleeChannelComplete(channel, 3_399)).toBe(false);
		expect(isFleeChannelComplete(channel, 3_400)).toBe(true);

		const short = startFleeChannel(0, 500);

		expect(short).toEqual({ status: 'channeling', startedAt: 0, durationMs: 500 });
		expect(getFleeChannelProgress(short, 250)).toBeCloseTo(0.5);
		expect(isFleeChannelComplete(short, 500)).toBe(true);
	});

	it('cancel returns to idle with zero progress', () => {
		const idle = cancelFleeChannel();

		expect(idle).toEqual({ status: 'idle' });
		expect(getFleeChannelProgress(idle, 9_999)).toBe(0);
		expect(isFleeChannelComplete(idle, 9_999)).toBe(false);
	});
});
