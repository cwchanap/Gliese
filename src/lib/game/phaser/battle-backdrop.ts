import type * as Phaser from 'phaser';

import { battleStageAssets } from '$lib/game/content/assets';
import { dreamLight } from '$lib/game/content/lighting';
import { rankStages, type RankEncounterId } from '$lib/game/content/rank-battle';
import { backdropSlices, stageSize } from './battle-stage';

/** The painting's halves sit under everything the fight draws. */
const depths = { sky: -12, ground: -11 } as const;
/** Where the cut line lands on the stage frame: the sky ends on it, the ground starts a touch
 * above it so no seam shows between the halves. */
const horizon = { skyBottom: 295, groundTop: 292 } as const;

/**
 * Grades a fight's painted backdrop with the dream's light. The dream wolf's fight is the only
 * one graded; every other stage plays as painted. Only the backdrop: actors, telegraphs, and the
 * HUD keep their own colours.
 */
export function gradeBattleBackdrop(
	backdrop: Phaser.GameObjects.Image,
	encounterId: RankEncounterId
): void {
	if (encounterId !== 'dream-wolf') return;
	// Without WebGL `enableFilters` does nothing and `filters` stays null.
	backdrop.enableFilters();
	backdrop.filters?.internal.addColorMatrix().colorMatrix.set([...dreamLight]);
}

export type PaintedStage = {
	sky: Phaser.GameObjects.Image;
	ground: Phaser.GameObjects.Image;
	/** Stretches both halves to the window's edges about the floor's horizon. */
	stretch(top: number, bottom: number, wide: number): void;
};

/** The fight's stage painting: the encounter's painting cut once into scenery and ground. */
export function paintBattleStage(scene: Phaser.Scene, encounterId: RankEncounterId): PaintedStage {
	const { key } = battleStageAssets[rankStages[encounterId]];
	const texture = scene.textures.get(key);
	if (!texture.has('rank-sky')) {
		const { width, height } = textureSourceSize(texture);
		const slices = backdropSlices(width, height);
		texture.add('rank-sky', 0, slices.sky.x, slices.sky.y, slices.sky.width, slices.sky.height);
		texture.add(
			'rank-ground',
			0,
			slices.ground.x,
			slices.ground.y,
			slices.ground.width,
			slices.ground.height
		);
	}
	const sky = scene.add.image(0, 0, key, 'rank-sky').setOrigin(0.5, 0).setDepth(depths.sky);
	const ground = scene.add
		.image(0, 0, key, 'rank-ground')
		.setOrigin(0.5, 0)
		.setDepth(depths.ground);
	gradeBattleBackdrop(sky, encounterId);
	gradeBattleBackdrop(ground, encounterId);

	return {
		sky,
		ground,
		stretch(top, bottom, wide) {
			sky.setPosition(stageSize.width / 2, top).setDisplaySize(wide, horizon.skyBottom - top);
			ground
				.setPosition(stageSize.width / 2, horizon.groundTop)
				.setDisplaySize(wide, bottom - horizon.groundTop);
		}
	};
}

function textureSourceSize(texture: Phaser.Textures.Texture): { width: number; height: number } {
	const source = (texture as unknown as { source?: Array<{ width?: number; height?: number }> })
		.source?.[0];
	if (typeof source?.width === 'number' && typeof source.height === 'number') {
		return { width: source.width, height: source.height };
	}

	const frame = texture.get();
	return { width: frame.cutWidth, height: frame.cutHeight };
}
