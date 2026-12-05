import { getEnemyPlateArtPath } from '$lib/game/content/assets';
import { getItem } from '$lib/game/content/items';
import { maps, openingMapId } from '$lib/game/content/maps';
import { startingPlayer } from '$lib/game/content/player';
import { getQuest } from '$lib/game/content/quests';
import { buildAreaMapState } from '$lib/game/core/area-map';
import type { BattleStartPayload, BattleSummary } from '$lib/game/core/battle';
import { getFleeChannelProgress, type FleeChannelState } from '$lib/game/core/battle-presentation';
import { getBaseMaxHp } from '$lib/game/core/progression';
import { buildHudQuestState, getStoryProgress } from '$lib/game/core/quests';
import { clampHpToMax, deriveEffectiveStats } from '$lib/game/core/stats';
import {
	getEnemyProfile,
	isSnared,
	isStunned,
	stunLengthMs,
	type SnareBattleState,
	type SnareEnemy
} from '$lib/game/core/snare-battle/battle';
import { snareTuning } from '$lib/game/core/snare-battle/tuning';
import { applyStoryGates } from '$lib/game/core/story-gates';
import {
	formatRewardSummary,
	getEnemyText,
	getItemText,
	getQuestObjectiveText,
	getQuestText
} from '$lib/game/i18n/content';
import { getActiveLocale } from '$lib/game/i18n/store';
import type { SaveState } from '$lib/game/save/save-state';
import type {
	HudBattleActive,
	HudBattleEnemyPlate,
	HudBattleHero,
	HudBattleSummary,
	HudState
} from '$lib/game/ui-bridge/events';

type HeroStats = { hp: number; maxHp: number; attack: number; defense: number };

export type BattleHudInput = {
	payload: BattleStartPayload;
	/** The save after the result was applied: set once the summary shows. */
	applied?: SaveState;
	/** Grik's stats right now; the applied save's own stats take over with `applied`. */
	hero: HeroStats;
	inventory: SaveState['inventory'];
	status: string;
	/** Shown instead of the live battle when set. */
	summary: BattleSummary | null;
	active: HudBattleActive;
};

/** What the live fight shows the HUD: the foes' plates, Grik's stance, potions and the flee channel. */
export function buildSnareHudActive(
	state: SnareBattleState,
	{ inventory, fleeChannel }: { inventory: SaveState['inventory']; fleeChannel: FleeChannelState }
): HudBattleActive {
	const { now } = state;

	return {
		targetUnitId: state.targetId,
		enemies: state.enemies.map((enemy) => buildEnemyPlate(enemy, now)),
		hero: buildHeroHud(state),
		heals: countHealingItems(inventory),
		flee: { status: fleeChannel.status, progress: getFleeChannelProgress(fleeChannel, now) }
	};
}

function buildEnemyPlate(enemy: SnareEnemy, now: number): HudBattleEnemyPlate {
	const profile = getEnemyProfile(enemy);
	const hold = enemy.defeated ? null : enemyHold(enemy, now);

	return {
		unitId: enemy.unitId,
		enemyId: enemy.enemyId,
		name: getEnemyText(getActiveLocale(), enemy.enemyId)?.name ?? enemy.enemyId,
		hp: enemy.hp,
		maxHp: enemy.maxHp,
		defeated: enemy.defeated,
		artPath: getEnemyPlateArtPath(enemy.enemyId),
		boundRings: enemy.boundRings,
		loopsToSnare: profile.loopsToSnare,
		snareProof: profile.snareProof === true,
		enraged: enemy.phase === 2,
		status: hold && {
			kind: hold.kind,
			msLeft: hold.msLeft,
			ratioLeft: Math.min(1, hold.msLeft / Math.max(hold.totalMs, 1))
		}
	};
}

/** The snare or the stun holding the enemy down, with how long it has left. */
function enemyHold(enemy: SnareEnemy, now: number) {
	if (isSnared(enemy, now)) {
		return {
			kind: 'snared' as const,
			msLeft: enemy.snaredUntil - now,
			totalMs: getEnemyProfile(enemy).snareMs
		};
	}
	if (isStunned(enemy, now)) {
		return {
			kind: 'stunned' as const,
			msLeft: enemy.stunnedUntil - now,
			totalMs: stunLengthMs(enemy)
		};
	}
	return null;
}

function buildHeroHud({ hero, now, lineBlockedUntil }: SnareBattleState): HudBattleHero {
	const { focusEvery } = snareTuning.hero;
	const stance =
		now < hero.staggeredUntil
			? 'staggered'
			: now < lineBlockedUntil
				? 'line-cut'
				: hero.planted
					? 'planted'
					: 'running';

	return { stance, focus: hero.focusCount % focusEvery, focusSlots: focusEvery - 1 };
}

/** The whole HUD state of a battle: the live fight, or its summary once it ends. */
export function buildBattleHudState(input: BattleHudInput): HudState {
	const { payload, applied, summary } = input;
	const locale = getActiveLocale();
	const saveState = applied ?? payload.saveState;
	const rawMap = maps[applied?.mapId ?? payload.sourceMapId] ?? maps[openingMapId]!;
	const questState = saveState.quests;
	const map = applyStoryGates(rawMap, getStoryProgress(questState));
	const hero = applied ? statsFromSave(applied) : input.hero;
	const inventory = applied?.inventory ?? input.inventory;
	const { equipment } = saveState;

	return {
		ready: true,
		mapId: map.id,
		hp: hero.hp,
		maxHp: hero.maxHp,
		level: saveState.player.level,
		xp: saveState.player.xp,
		attack: hero.attack,
		defense: hero.defense,
		heals: countConsumables(inventory),
		status: input.status,
		areaMap: buildAreaMapState({
			map,
			player: saveState.player,
			revealedCells: saveState.mapExploration[map.id] ?? [],
			quests: questState,
			locale
		}),
		wallet: { coins: saveState.wallet.coins },
		heroOccluded: false,
		nearbyShop: null,
		shop: null,
		dialogue: null,
		// Split ternary so the object literal matches the phase union exactly.
		battle: summary
			? { phase: 'summary' as const, summary: buildHudSummary(summary), active: null }
			: { phase: 'active' as const, summary: null, active: input.active },
		quests: buildHudQuestState({ state: questState, locale }),
		inventory: buildHudInventory(inventory, equipment)
	};
}

function statsFromSave(saveState: SaveState): HeroStats {
	const effectiveStats = deriveEffectiveStats(
		{
			hp: getBaseMaxHp(startingPlayer.baseHp, saveState.player.level),
			attack: saveState.player.attack,
			defense: 0
		},
		saveState.equipment
	);

	return { hp: clampHpToMax(saveState.player.hp, effectiveStats), ...effectiveStats };
}

export function countConsumables(inventory: SaveState['inventory']): number {
	return inventory.stacks.reduce((total, stack) => {
		const item = getItem(stack.itemId);
		return item?.type === 'consumable' ? total + stack.quantity : total;
	}, 0);
}

export function countHealingItems(inventory: SaveState['inventory']): number {
	return inventory.stacks.reduce((total, stack) => {
		const item = getItem(stack.itemId);
		return item?.type === 'consumable' && item.effect.type === 'heal'
			? total + stack.quantity
			: total;
	}, 0);
}

function buildHudSummary(summary: BattleSummary): HudBattleSummary {
	const locale = getActiveLocale();

	return {
		outcome: summary.outcome,
		enemiesDefeated: summary.enemiesDefeated,
		xpGained: summary.xpGained,
		coinsGained: summary.coinsGained,
		drops: summary.drops.map((drop) => {
			const item = getItem(drop.itemId);
			const itemText = getItemText(locale, drop.itemId);

			return {
				itemId: drop.itemId,
				name: itemText?.name ?? item?.name ?? drop.itemId,
				quantity: drop.quantity
			};
		}),
		leveledUp: summary.leveledUp,
		completedQuestTitles: summary.completedQuestIds
			.map((questId) => getQuestText(locale, questId)?.title ?? getQuest(questId)?.title)
			.filter((title): title is string => Boolean(title)),
		questRewards: summary.questRewards.map((grant) => ({
			title: getQuestText(locale, grant.questId)?.title ?? grant.title,
			rewardSummary: formatRewardSummary(locale, grant.reward)
		})),
		questProgress: (summary.questProgress ?? []).map((update) => ({
			questId: update.questId,
			title: getQuestText(locale, update.questId)?.title ?? update.title,
			progressLabel:
				getQuestObjectiveText(locale, update.questId, update.objectiveId)?.progressLabel ??
				update.progressLabel,
			previousProgress: update.previousProgress,
			currentProgress: update.currentProgress,
			target: update.target
		}))
	};
}

function buildHudInventory(
	inventory: SaveState['inventory'],
	equipment: SaveState['equipment']
): HudState['inventory'] {
	const locale = getActiveLocale();

	return {
		consumables: inventory.stacks.flatMap((stack) => {
			const item = getItem(stack.itemId);
			const itemText = item ? getItemText(locale, item.id) : null;

			return item?.type === 'consumable'
				? [
						{
							itemId: item.id,
							name: itemText?.name ?? item.name,
							description: itemText?.description ?? item.description,
							iconPath: item.iconPath,
							quantity: stack.quantity
						}
					]
				: [];
		}),
		equipment: inventory.equipment.flatMap((itemId) => {
			const item = getItem(itemId);
			const itemText = item ? getItemText(locale, item.id) : null;

			return item?.type === 'equipment'
				? [
						{
							itemId: item.id,
							name: itemText?.name ?? item.name,
							description: itemText?.description ?? item.description,
							iconPath: item.iconPath,
							slot: item.slot,
							equipped: equipment[item.slot] === item.id,
							modifiers: { ...item.modifiers }
						}
					]
				: [];
		}),
		keyItems: inventory.stacks.flatMap((stack) => {
			const item = getItem(stack.itemId);
			const itemText = item ? getItemText(locale, item.id) : null;

			return item?.type === 'key'
				? [
						{
							itemId: item.id,
							name: itemText?.name ?? item.name,
							description: itemText?.description ?? item.description,
							iconPath: item.iconPath,
							quantity: stack.quantity
						}
					]
				: [];
		}),
		equipped: { ...equipment }
	};
}
