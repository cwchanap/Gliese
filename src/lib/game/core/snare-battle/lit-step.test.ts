import { describe, expect, it } from 'vitest';

import { createSnareBattle } from '$lib/game/core/snare-battle/battle';
import { snareFightSetup } from '$lib/game/core/snare-battle/fights';
import { currentSnareStep } from '$lib/game/core/snare-battle/lit-step';
import { snareTuning } from '$lib/game/core/snare-battle/tuning';

const loopLength = snareTuning.line.minLoopLength;

function fight() {
	const state = createSnareBattle(snareFightSetup('wolves-2'));
	const [target, other] = state.enemies;
	state.targetId = target!.unitId;
	return { state, target: target!, other: other! };
}

describe('currentSnareStep', () => {
	it('asks Grik to run until the line is long enough to close a loop, then to snare', () => {
		const { state } = fight();

		expect(currentSnareStep(state)).toBe('run');
		state.line.length = loopLength - 1;
		expect(currentSnareStep(state)).toBe('run');
		state.line.length = loopLength;
		expect(currentSnareStep(state)).toBe('snare');
	});

	it('asks for the throw while the target is snared, whatever the line', () => {
		const { state, target } = fight();
		target.snaredUntil = state.now + 1_000;
		Object.assign(target, { x: state.hero.x + 100, y: state.hero.y });

		expect(currentSnareStep(state)).toBe('throw');

		state.now = target.snaredUntil;
		expect(currentSnareStep(state)).toBe('run');
	});

	it('does not ask for the throw while the snared target is out of range', () => {
		const { state, target } = fight();
		target.snaredUntil = state.now + 1_000;
		target.x = state.hero.x + snareTuning.hero.throwRange + 1;
		target.y = state.hero.y;

		expect(currentSnareStep(state)).toBe('run');
	});

	it('does not ask for the throw when only another enemy is snared', () => {
		const { state, other } = fight();
		other.snaredUntil = state.now + 1_000;
		state.line.length = loopLength;

		expect(currentSnareStep(state)).toBe('snare');
	});
});
