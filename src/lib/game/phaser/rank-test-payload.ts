import type { BattleStartPayload } from '$lib/game/core/battle';
import { rankPacks, type RankEncounterId } from '$lib/game/content/rank-battle';
import {
	createRankBattleSetup,
	createRankReferenceSaveState
} from '$lib/game/core/rank-battle/setup';

export function createRankTestPayload(encounterId: RankEncounterId): BattleStartPayload {
	const saveState = createRankReferenceSaveState(encounterId);
	const setup = createRankBattleSetup(encounterId, saveState);
	const pack = rankPacks[encounterId];

	return {
		saveState,
		sourceMapId: saveState.mapId,
		sourceEncounterId: encounterId,
		sourceEnemyId: pack[0]!.enemyId,
		enemyCount: pack.length,
		hero: setup.hero
	};
}
