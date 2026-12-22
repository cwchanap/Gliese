// Test-only HUD battle fixtures. Not imported by game code.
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
		boundRings: 0,
		loopsToSnare: 1,
		snareProof: false,
		enraged: false,
		status: null,
		...overrides
	};
}

/** A live fight against one foe, Grik running, one potion in the bag, no flee under way. */
export function createBattleActive(overrides: Partial<HudBattleActive> = {}): HudBattleActive {
	return {
		targetUnitId: 'encounter:unit:0',
		enemies: [createBattleEnemyPlate()],
		hero: { stance: 'running', focus: 0, focusSlots: 3 },
		heals: 1,
		flee: { status: 'idle', progress: 0 },
		step: null,
		...overrides
	};
}
