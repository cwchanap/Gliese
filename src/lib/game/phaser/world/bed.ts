import { heroFacingsAsset } from '$lib/game/content/assets';
import { homeBedside } from '$lib/game/content/player';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';

/** The scenes that open with Grik still in bed. */
const IN_BED_SCENES: ReadonlySet<string> = new Set(['prologue.opening', 'prologue.raid-wakes']);
/** His head in the sheet's first cell, seen from the front: all that shows above the blanket. */
const HEAD_FRAME = 'heroHeadAbed';
const HEAD = { x: 40, y: 38, w: 84, h: 72 };
/** On the pillow of the painted bed in his house. */
const PILLOW = { x: 161, y: 122 };
/** The field draws a 192px cell 90px wide. */
const SCALE = 90 / 192;

/**
 * Draws Grik lying in his bed while a scene that wakes him there is owed or playing. Only the
 * picture changes: the sprite that stands at the bedside (and the save) stays where it is.
 */
export class BedPose {
	private head: { destroy: () => unknown } | null = null;

	constructor(private readonly scene: WorldScene) {}

	sync() {
		const abed = this.isAbed();
		if (abed === (this.head !== null)) return;

		this.scene.player?.setVisible(!abed);
		if (!abed) {
			this.head?.destroy();
			this.head = null;
			return;
		}

		const texture = this.scene.textures.get(heroFacingsAsset.key);
		if (!texture.has(HEAD_FRAME)) {
			texture.add(HEAD_FRAME, 0, HEAD.x, HEAD.y, HEAD.w, HEAD.h);
		}
		this.head = this.scene.add
			.image(PILLOW.x, PILLOW.y, heroFacingsAsset.key, HEAD_FRAME)
			.setDisplaySize(HEAD.w * SCALE, HEAD.h * SCALE);
	}

	private isAbed(): boolean {
		const { scene } = this;
		if (scene.mapId !== homeBedside.mapId || scene.story.storySceneHold) return false;
		const effect = scene.story.storySceneInFlight?.effect ?? scene.run.quests.pendingEffects[0];
		return effect?.type === 'play-scene' && IN_BED_SCENES.has(effect.sceneId);
	}
}
