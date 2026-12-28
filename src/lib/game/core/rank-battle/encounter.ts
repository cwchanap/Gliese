/**
 * The two ends of a rank battle's frame loop: a frame that may complete a flee, and the
 * `BattleResult` a finished fight turns into, so the live summary screen can show it.
 */
import {
	getBattleEnemyDefinition,
	type BattleOutcome,
	type BattleResult,
	type BattleStartPayload
} from '$lib/game/core/battle';
import { isFleeChannelComplete, type FleeChannelState } from '$lib/game/core/battle-presentation';
import { resolveLootDrops } from '$lib/game/core/loot';
import {
	rankStepMs,
	startRankBattle,
	stepRankBattle,
	type RankBattleState,
	type RankEvent,
	type RankInput
} from '$lib/game/core/rank-battle/battle';
import type { SaveState } from '$lib/game/save/save-state';

/**
 * One frame. A flee channel that completes during it wins before the frame's damage lands, but not
 * over a fight already decided: a big move between frames can fell the last foe.
 */
export function stepRankFrame(
	state: RankBattleState,
	flee: FleeChannelState,
	input: RankInput,
	deltaMs: number
): { fled: boolean; events: RankEvent[] } {
	// Fleeing starts a fight that still stands in its opening.
	if (!state.started && flee.status === 'channeling') startRankBattle(state);
	if (!state.outcome && isFleeChannelComplete(flee, state.now + rankStepMs(deltaMs))) {
		return { fled: true, events: [] };
	}

	return { fled: false, events: stepRankBattle(state, input, deltaMs) };
}

export function buildRankBattleResult({
	payload,
	state,
	inventory,
	outcome,
	random = Math.random
}: {
	payload: BattleStartPayload;
	state: RankBattleState;
	inventory: SaveState['inventory'];
	outcome: BattleOutcome;
	random?: () => number;
}): BattleResult {
	return {
		outcome,
		sourceMapId: payload.sourceMapId,
		sourceEncounterId: payload.sourceEncounterId,
		sourceEnemyId: payload.foes[0]!.enemyId,
		finalHeroHp: state.hero.hp,
		inventory,
		defeatedUnits:
			outcome === 'victory'
				? state.foes.map(({ unitId, unitIndex, enemyId }) => {
						const definition = getBattleEnemyDefinition(enemyId);

						return {
							unitId,
							unitIndex,
							enemyId,
							xpReward: definition.xpReward,
							coinReward: definition.coinReward,
							drops: resolveLootDrops(definition.loot, random)
						};
					})
				: []
	};
}
