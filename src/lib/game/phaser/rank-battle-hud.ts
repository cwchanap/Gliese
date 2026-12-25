/** What the rank battle shows the battle HUD while the fight runs. */
import { getEnemyPlateArtPath } from '$lib/game/content/assets';
import { getFleeChannelProgress, type FleeChannelState } from '$lib/game/core/battle-presentation';
import { pickRankTarget, type RankBattleState } from '$lib/game/core/rank-battle/battle';
import { rankTuning } from '$lib/game/core/rank-battle/tuning';
import { getEnemyText } from '$lib/game/i18n/content';
import { getActiveLocale } from '$lib/game/i18n/store';
import { countHealingItems } from '$lib/game/phaser/battle-hud';
import type { SaveState } from '$lib/game/save/save-state';
import type { HudBattleActive, HudBattleEnemyPlate } from '$lib/game/ui-bridge/events';

export function buildRankHudActive(
	state: RankBattleState,
	{ inventory, fleeChannel }: { inventory: SaveState['inventory']; fleeChannel: FleeChannelState }
): HudBattleActive {
	const { slots, refillMs } = rankTuning.snare;

	return {
		targetUnitId: pickRankTarget(state)?.unitId ?? null,
		enemies: buildPlates(state),
		hero: {
			stance: state.now < state.hero.staggeredUntil ? 'staggered' : 'planted',
			focus: 0,
			focusSlots: 0
		},
		heals: countHealingItems(inventory),
		flee: { status: fleeChannel.status, progress: getFleeChannelProgress(fleeChannel, state.now) },
		step: null,
		snares: {
			carried: state.snares,
			slots,
			refill: state.refillAt === null ? 0 : 1 - Math.max(0, state.refillAt - state.now) / refillMs
		}
	};
}

function buildPlates(state: RankBattleState): HudBattleEnemyPlate[] {
	return state.foes.map((foe) => {
		const profile = rankTuning.foes[foe.enemyId];
		const msLeft = foe.stageEndsAt - state.now;

		return {
			unitId: foe.unitId,
			enemyId: foe.enemyId,
			name: getEnemyText(getActiveLocale(), foe.enemyId)?.name ?? foe.enemyId,
			hp: foe.hp,
			maxHp: foe.maxHp,
			defeated: foe.hp === 0,
			artPath: getEnemyPlateArtPath(foe.enemyId),
			// No loops here: one snare holds a beast, so the plate shows no rings.
			boundRings: 0,
			loopsToSnare: 1,
			snareProof: profile.attack === 'spit',
			enraged: false,
			status:
				foe.hp > 0 && foe.stage === 'held' && profile.attack !== 'spit'
					? { kind: 'snared', msLeft, ratioLeft: Math.min(1, msLeft / profile.heldMs) }
					: null
		};
	});
}
