import { isSnared, pickThrowTarget, type SnareBattleState } from './battle';
import { snareTuning } from './tuning';

/** The move the fight is asking for: lay the line, close the snare, or throw. */
export type SnareStep = 'run' | 'snare' | 'throw';

export function currentSnareStep(state: SnareBattleState): SnareStep {
	const target = pickThrowTarget(state);
	if (target && target.unitId === state.targetId && isSnared(target, state.now)) return 'throw';
	return state.line.length >= snareTuning.line.minLoopLength ? 'snare' : 'run';
}
