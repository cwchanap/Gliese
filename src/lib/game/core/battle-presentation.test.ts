import { describe, expect, it } from 'vitest';

import {
	battleHudBands,
	battleHudCompactBelow,
	cancelFleeChannel,
	cycleBattleTarget,
	fleeChannelDurationMs,
	getFleeChannelProgress,
	isFleeChannelComplete,
	selectNearestBattleTarget,
	startFleeChannel,
	type BattleTargetUnit
} from './battle-presentation';
import { snareTuning } from './snare-battle/tuning';

function unit(
	unitId: string,
	unitIndex: number,
	x: number,
	y: number,
	defeated = false
): BattleTargetUnit {
	return { unitId, unitIndex, x, y, defeated };
}

describe('battle target helpers', () => {
	it('selects the nearest living enemy and skips defeated units', () => {
		const units = [
			unit('far-defeated', 0, 100, 0, true),
			unit('mid', 1, 60, 0),
			unit('near', 2, 40, 0)
		];

		expect(selectNearestBattleTarget(units, { x: 0, y: 0 })?.unitId).toBe('near');
	});

	it('keeps the earliest input unit when distances tie', () => {
		const units = [unit('first', 0, 50, 0), unit('second', 1, 0, 50)];

		expect(selectNearestBattleTarget(units, { x: 0, y: 0 })?.unitId).toBe('first');
	});

	it('returns null when no living enemy remains', () => {
		const units = [unit('down', 0, 10, 10, true)];

		expect(selectNearestBattleTarget(units, { x: 0, y: 0 })).toBeNull();
		expect(selectNearestBattleTarget([], { x: 0, y: 0 })).toBeNull();
	});

	it('cycles living targets in plate order, skipping defeated units and wrapping', () => {
		// Arena positions run the other way: the order follows the plates, not x.
		const units = [
			unit('a', 0, 40, 0),
			unit('b', 1, 30, 0, true),
			unit('c', 2, 20, 0),
			unit('d', 3, 10, 0)
		];
		const origin = { x: 0, y: 0 };

		expect(cycleBattleTarget(units, 'a', 1, origin)?.unitId).toBe('c');
		expect(cycleBattleTarget(units, 'c', 1, origin)?.unitId).toBe('d');
		expect(cycleBattleTarget(units, 'd', 1, origin)?.unitId).toBe('a');
		expect(cycleBattleTarget(units, 'd', -1, origin)?.unitId).toBe('c');
		expect(cycleBattleTarget(units, 'a', -1, origin)?.unitId).toBe('d');
	});

	it('follows unit index, not the order the units are listed in', () => {
		const units = [unit('second', 1, 20, 5), unit('first', 0, 20, -5), unit('third', 2, 60, 0)];

		expect(cycleBattleTarget(units, 'first', 1, { x: 0, y: 0 })?.unitId).toBe('second');
		expect(cycleBattleTarget(units, 'second', 1, { x: 0, y: 0 })?.unitId).toBe('third');
		expect(cycleBattleTarget(units, 'first', -1, { x: 0, y: 0 })?.unitId).toBe('third');
	});

	it('falls back to the nearest living enemy when the current target is invalid', () => {
		const units = [unit('defeated', 0, 5, 0, true), unit('near', 1, 20, 0), unit('far', 2, 90, 0)];
		const origin = { x: 12, y: 0 };

		expect(cycleBattleTarget(units, 'defeated', 1, origin)?.unitId).toBe('near');
		expect(cycleBattleTarget(units, null, -1, origin)?.unitId).toBe('near');
		expect(cycleBattleTarget(units, 'missing', 1, origin)?.unitId).toBe('near');
	});

	it('returns null without living enemies and repeats a lone living target', () => {
		const allDefeated = [unit('down', 0, 10, 0, true)];
		const lone = [unit('only', 0, 10, 0)];

		expect(cycleBattleTarget(allDefeated, 'down', 1, { x: 0, y: 0 })).toBeNull();
		expect(cycleBattleTarget(lone, 'only', 1, { x: 0, y: 0 })?.unitId).toBe('only');
		expect(cycleBattleTarget(lone, 'only', -1, { x: 0, y: 0 })?.unitId).toBe('only');
	});
});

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

	it('leaves the arena room to stay at full zoom at 1280x720', () => {
		const { top, bottom } = battleHudBands(720);

		expect(720 - top - bottom).toBeGreaterThanOrEqual(snareTuning.arena.height);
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
