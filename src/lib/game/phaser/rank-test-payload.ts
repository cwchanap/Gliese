import type { BattleStartPayload } from '$lib/game/core/battle';
import { rankFights, rankFightSetup, type RankFightId } from '$lib/game/core/rank-battle/fights';
import { createDevFightPayload } from '$lib/game/phaser/dev-fight-payload';

export function createRankTestPayload(fightId: RankFightId): BattleStartPayload {
	const fight = rankFights[fightId];

	return createDevFightPayload(fightId, {
		// The payload needs a map; the rank battle draws its own stage whichever it is.
		mapId: 'overworld',
		level: fight.hero.level,
		items: fight.items,
		// The first foe names the fight: it picks the music.
		enemyId: fight.foes[0]!.enemyId,
		enemyCount: fight.foes.length,
		hero: rankFightSetup(fightId).hero
	});
}
