import { isSnared, type SnareBattleState } from './battle';
import { snareTuning } from './tuning';

/** The move the fight is asking for: lay the line, close the snare, or throw. */
export type SnareStep = 'run' | 'snare' | 'throw';

export function currentSnareStep({
	enemies,
	targetId,
	now,
	line
}: Pick<SnareBattleState, 'enemies' | 'targetId' | 'now' | 'line'>): SnareStep {
	const target = enemies.find((enemy) => enemy.unitId === targetId);
	if (target && isSnared(target, now)) return 'throw';
	return line.length >= snareTuning.line.minLoopLength ? 'snare' : 'run';
}
