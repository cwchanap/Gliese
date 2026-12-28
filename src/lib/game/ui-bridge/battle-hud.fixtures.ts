// Test-only HUD battle fixtures. Not imported by game code.
import { rankTuning } from '$lib/game/core/rank-battle/tuning';
import type { HudBattleActive, HudBattleEnemyPlate } from '$lib/game/ui-bridge/events';

/** A foe's plate: one living, unbound enemy, unless `overrides` say otherwise. */
export function createBattleEnemyPlate(
	overrides: Partial<HudBattleEnemyPlate> = {}
): HudBattleEnemyPlate {
	return {
		unitId: 'encounter:unit:0',
		enemyId: 'slime-scout',
		name: 'Slime Scout',
		hp: 5,
		maxHp: 8,
		defeated: false,
		artPath: '/game/assets/heroic-ui/enemies/forest-wolf.png',
		snareProof: false,
		enraged: false,
		shieldUp: false,
		blocked: false,
		windup: false,
		open: true,
		status: null,
		...overrides
	};
}

/** A live fight against one foe with full snares, one potion, no allies and no order changes. */
export function createBattleActive(overrides: Partial<HudBattleActive> = {}): HudBattleActive {
	return {
		targetUnitId: 'encounter:unit:0',
		enemies: [createBattleEnemyPlate()],
		heals: 1,
		flee: { status: 'idle', progress: 0 },
		snares: { carried: 3, slots: 3, refill: 0 },
		allies: [],
		nerve: { current: 0, max: rankTuning.nerve.max, cost: rankTuning.nerve.bigMoveCost },
		lesson: null,
		ordersEnabled: true,
		started: true,
		...overrides
	};
}
