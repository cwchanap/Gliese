import type { BattleStartPayload } from '$lib/game/core/battle';
import { rankPacks, type RankEncounterId } from '$lib/game/content/rank-battle';
import {
	createRankBattleStartPayload,
	createRankReferenceSaveState
} from '$lib/game/core/rank-battle/setup';

/** A live encounter at its reference point, for `?battleTest=<encounter id>`. */
export function createRankTestPayload(encounterId: RankEncounterId): BattleStartPayload {
	const saveState = createRankReferenceSaveState(encounterId);
	return createRankBattleStartPayload({
		saveState,
		sourceMapId: saveState.mapId,
		sourceEncounterId: encounterId,
		foes: rankPacks[encounterId]
	});
}
