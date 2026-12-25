import type { BattleStartPayload } from '$lib/game/core/battle';
import {
	snareFights,
	snareFightSetup,
	type SnareFightId
} from '$lib/game/core/snare-battle/fights';
import { createDevFightPayload } from '$lib/game/phaser/dev-fight-payload';

export function createSnareTestPayload(fightId: SnareFightId): BattleStartPayload {
	const fight = snareFights[fightId];

	return createDevFightPayload(fightId, {
		mapId: fight.mapId,
		level: fight.hero.level,
		items: fight.items,
		enemyId: fight.enemyId,
		enemyCount: fight.count,
		hero: snareFightSetup(fightId).hero
	});
}
