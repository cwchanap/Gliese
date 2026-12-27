import { maps } from '$lib/game/content/maps';
import { collectQuestSceneIds } from '$lib/game/content/quests';

/** Every scene id current content can queue: quest effects and map discoveries. */
export function collectReferencedSceneIds(): string[] {
	return [
		...collectQuestSceneIds(),
		...Object.values(maps).flatMap((map) =>
			(map.discoveries ?? []).flatMap((discovery) => (discovery.sceneId ? [discovery.sceneId] : []))
		)
	];
}
