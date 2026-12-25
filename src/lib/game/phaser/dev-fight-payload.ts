import { maps } from '$lib/game/content/maps';
import type { BattleStartPayload } from '$lib/game/core/battle';
import { getXpForLevel } from '$lib/game/core/progression';
import { createMorningSaveState } from '$lib/game/save/save-state';

/**
 * The payload the world would send for a `?battleTest=<fight>` dev fight: a fresh save with the
 * fight's preset hero. It is never written to a save slot.
 */
export function createDevFightPayload(
	fightId: string,
	{
		mapId,
		level,
		items,
		enemyId,
		enemyCount,
		hero
	}: {
		mapId: string;
		level: number;
		items: Array<{ itemId: string; quantity: number }>;
		enemyId: string;
		enemyCount: number;
		hero: BattleStartPayload['hero'];
	}
): BattleStartPayload {
	const map = maps[mapId]!;
	const base = createMorningSaveState();

	return {
		saveState: {
			...base,
			mapId: map.id,
			player: {
				...base.player,
				level,
				xp: getXpForLevel(level),
				hp: hero.hp,
				attack: hero.attack,
				x: map.spawn.x,
				y: map.spawn.y
			},
			inventory: { stacks: items.map((item) => ({ ...item })), equipment: [] }
		},
		sourceMapId: map.id,
		sourceEncounterId: `battle-test:${fightId}`,
		sourceEnemyId: enemyId,
		enemyCount,
		hero
	};
}
