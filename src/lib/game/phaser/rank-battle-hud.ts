/** What the rank battle shows the battle HUD while the fight runs. */
import { getEnemyPlateArtPath } from '$lib/game/content/assets';
import { getFleeChannelProgress, type FleeChannelState } from '$lib/game/core/battle-presentation';
import {
	isShieldUp,
	isSnareProof,
	pickRankTarget,
	type RankBattleState
} from '$lib/game/core/rank-battle/battle';
import { rankTuning, type FoeProfile } from '$lib/game/core/rank-battle/tuning';
import { getEnemyText } from '$lib/game/i18n/content';
import { getActiveLocale } from '$lib/game/i18n/store';
import { t, type MessageKey } from '$lib/game/i18n/translate';
import { countHealingItems } from '$lib/game/phaser/battle-hud';
import type { SaveState } from '$lib/game/save/save-state';
import type { HudBattleActive, HudBattleEnemyPlate } from '$lib/game/ui-bridge/events';

export function buildRankHudActive(
	state: RankBattleState,
	{
		inventory,
		fleeChannel,
		blockedUntil = new Map()
	}: {
		inventory: SaveState['inventory'];
		fleeChannel: FleeChannelState;
		blockedUntil?: ReadonlyMap<string, number>;
	}
): HudBattleActive {
	const { slots, refillMs } = rankTuning.snare;
	const locale = getActiveLocale();

	return {
		targetUnitId: pickRankTarget(state)?.unitId ?? null,
		enemies: buildPlates(state, blockedUntil),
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
		},
		allies: state.allies.map((ally) => ({
			allyId: ally.allyId,
			name: t(locale, `content.maps.npcs.${ally.allyId}.name` as MessageKey),
			order: ally.order
		})),
		nerve: {
			current: state.nerve,
			max: rankTuning.nerve.max,
			cost: rankTuning.nerve.bigMoveCost
		},
		lesson: state.lesson
			? { index: state.lesson.index, step: state.lesson.step, done: state.lesson.done }
			: null,
		ordersEnabled: state.settings.ordersEnabled,
		started: state.started
	};
}

function buildPlates(
	state: RankBattleState,
	blockedUntil: ReadonlyMap<string, number>
): HudBattleEnemyPlate[] {
	return state.foes.map((foe) => {
		const profile = rankTuning.foes[foe.enemyId] as FoeProfile;
		const msLeft = foe.stageEndsAt - state.now;
		const heldMs =
			profile.attack === 'spit'
				? 0
				: foe.phase === 2 && profile.phaseTwo
					? profile.phaseTwo.heldMs
					: profile.heldMs;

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
			snareProof: isSnareProof(foe),
			enraged: foe.phase === 2,
			shieldUp: isShieldUp(foe),
			blocked: state.now < (blockedUntil.get(foe.unitId) ?? 0),
			status:
				foe.hp > 0 && foe.stage === 'held' && heldMs > 0
					? { kind: 'snared', msLeft, ratioLeft: Math.min(1, msLeft / heldMs) }
					: null
		};
	});
}
