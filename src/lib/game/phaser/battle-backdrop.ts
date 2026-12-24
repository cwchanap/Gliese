import type * as Phaser from 'phaser';

import { lightingFor } from '$lib/game/content/lighting';
import { getStagedProgress, type QuestState } from '$lib/game/core/quests';

/**
 * Grades a fight's painted backdrop with the light its map has at this point of the story, so a
 * fight in the dream or the raid does not open on the sunset the painting was made with. Only the
 * backdrop: actors, telegraphs, and the HUD keep their own colours.
 */
export function gradeBattleBackdrop(
	backdrop: Phaser.GameObjects.Image,
	sourceMapId: string,
	quests: QuestState
): void {
	const grade = lightingFor(sourceMapId, getStagedProgress(quests));
	if (!grade) return;
	// Without WebGL `enableFilters` does nothing and `filters` stays null.
	backdrop.enableFilters();
	backdrop.filters?.internal.addColorMatrix().colorMatrix.set([...grade]);
}
