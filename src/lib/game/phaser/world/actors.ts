import type * as Phaser from 'phaser';

import {
	actorAnimationAssets,
	actorAnimationKeys,
	animationPackAsset,
	getActorAnimationAsset,
	getEnemyActorId,
	heroClipForFacing,
	heroFacingClips,
	heroFacingsAsset,
	heroOriginX,
	type ActorAnimationKey
} from '$lib/game/content/assets';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import type { EnemyInstance } from './encounters';

export type ActorMarker = {
	x: number;
	y: number;
	setDisplaySize: (width: number, height: number) => unknown;
	setVisible: (visible: boolean) => unknown;
	setFlipX: (flip: boolean) => unknown;
	setOrigin: (x: number, y?: number) => unknown;
	play: (key: string, ignoreIfPlaying?: boolean) => unknown;
};

/**
 * Shape shared by every sprite-sheet asset (`starterPackAsset`,
 * `environmentDressingAsset`, …): a texture key plus a map of named frames whose
 * source rectangles live on the sheet.
 */
export type SpriteSheetAsset = {
	key: string;
	frames: Record<string, { x: number; y: number; w: number; h: number }>;
};

/** Registers every frame declared on a sprite-sheet asset into Phaser's texture for that asset. */
export function registerAssetFrames(scene: Phaser.Scene, asset: SpriteSheetAsset) {
	const texture = scene.textures.get(asset.key);

	for (const [frameName, frame] of Object.entries(asset.frames)) {
		if (!texture.has(frameName)) {
			texture.add(frameName, 0, frame.x, frame.y, frame.w, frame.h);
		}
	}
}

export function ensureActorAnimations(scene: Phaser.Scene) {
	for (const actor of Object.values(actorAnimationAssets)) {
		for (const clipName of actorAnimationKeys) {
			const clip = actor.clips[clipName];

			if (scene.anims.exists(clip.key)) {
				continue;
			}

			scene.anims.create({
				key: clip.key,
				frames: clip.frames.map((frame) => ({ key: animationPackAsset.key, frame })),
				frameRate: clip.frameRate,
				repeat: clip.repeat
			});
		}
	}

	for (const clip of Object.values(heroFacingClips)) {
		if (scene.anims.exists(clip.key)) {
			continue;
		}

		scene.anims.create({
			key: clip.key,
			frames: clip.frames.map((frame) => ({ key: heroFacingsAsset.key, frame })),
			frameRate: clip.frameRate,
			repeat: clip.repeat
		});
	}
}

/**
 * Shows Grik in `pose` for the way he faces now (`scene.facing`). Holding the same clip and
 * mirroring is a no-op while `ignoreIfPlaying`, so a held direction does not restart the loop,
 * and turning switches clips.
 */
export function setHeroAnimation(
	scene: WorldScene,
	pose: ActorAnimationKey,
	ignoreIfPlaying = true
) {
	const clip = heroClipForFacing(scene.facing, pose);
	const shown = scene.heroVisualState;

	if (ignoreIfPlaying && shown?.key === clip.key && shown.flipX === clip.flipX) {
		return;
	}

	scene.heroVisualState = clip;
	scene.player?.setOrigin(heroOriginX(clip.flipX), 0.5);
	scene.player?.setFlipX(clip.flipX);
	scene.player?.play(clip.key, ignoreIfPlaying);
}

export function defeatHero(scene: WorldScene) {
	if (scene.heroDefeated) {
		return;
	}

	scene.heroDefeated = true;
	setHeroAnimation(scene, 'dead', false);
}

export function playEnemyAnimation(enemy: EnemyInstance, clipName: ActorAnimationKey) {
	enemy.marker.play(
		getActorAnimationAsset(getEnemyActorId(enemy.definition.id)).clips[clipName].key,
		true
	);
}

export function setEnemyAnimation(enemy: EnemyInstance, clipName: ActorAnimationKey) {
	if (enemy.defeated || enemy.visualState === clipName) {
		return;
	}

	enemy.visualState = clipName;
	playEnemyAnimation(enemy, clipName);
}
