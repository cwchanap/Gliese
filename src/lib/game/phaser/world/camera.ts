import type * as Phaser from 'phaser';
import { get } from 'svelte/store';

import { lightingFor, type LightGrade } from '$lib/game/content/lighting';
import { coveredHeroLift, fieldCameraZoom, type ScreenCover } from '$lib/game/core/field-camera';
import { DEFAULT_HERO_HALF_SIZE } from '$lib/game/core/hud-occlusion';
import { getStagedProgress } from '$lib/game/core/quests';
import { motionReduced } from '$lib/game/i18n/store';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { emitWorldSceneCameraDiagnostic } from '$lib/game/phaser/world-scene-camera-diagnostic';

const CAMERA_FOLLOW_LERP = 0.14;
/** Fade of the camera when a quest effect moves the hero somewhere else. */
export const STORY_FADE_MS = 600;
/** Time constant of the ease that moves the view off the dialogue and back. */
const LIFT_EASE_MS = 120;

/** The colour matrix that changes nothing. */
const UNGRADED: LightGrade = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

/** Frames the world: follow, zoom, centred bounds, the story's colour grade and fades, the lift
 * that keeps the hero above the dialogue, and the resize handler. */
export class FieldCamera {
	/** The grade on the current camera; a restart makes a new camera, so each `create` starts over. */
	private lightGrade: LightGrade | null | undefined;
	private lightMatrix: Phaser.Display.ColorMatrix | null = null;
	private removeListeners = () => {};
	private world = { width: 0, height: 0 };
	private dialogueCovers: ScreenCover[] = [];

	/** `lift` is how far, in world px, the view looks below its natural place. A map re-rendered in
	 * place takes over the last camera's, so the view eases back from a closed dialogue. */
	constructor(
		private readonly scene: WorldScene,
		public lift = 0
	) {}

	/** Points the camera at the hero over a world of `width` × `height` px. */
	attach(width: number, height: number) {
		this.detach();
		const { scene } = this;
		const camera = scene.cameras.main;
		camera.setBackgroundColor('#1a1f2b');
		this.applyZoom();
		this.lightGrade = undefined;
		this.applyLighting();
		this.world = { width, height };
		camera.startFollow(scene.player!, true, CAMERA_FOLLOW_LERP, CAMERA_FOLLOW_LERP);
		// After startFollow, which centres the view on the hero without the lift.
		camera.scrollY += this.lift;
		this.setCenteredBounds();

		// The camera diagnostic publishes a typed snapshot only — never the live
		// camera — and only once Phaser has applied the bounds and refreshed
		// worldView inside preRender, which the scene 'render' event follows.
		// Initial readiness publishes once; each real resize re-arms one shot.
		let diagnosticPending = false;
		const publishCameraDiagnostic = () => {
			if (!diagnosticPending || scene.sceneShutDown) return;
			diagnosticPending = false;
			const { cameras } = scene;
			const bounds = cameras.main.getBounds();
			const view = cameras.main.worldView;
			emitWorldSceneCameraDiagnostic({
				mapId: scene.mapId,
				facing: scene.facing,
				camera: {
					view: { x: view.x, y: view.y, width: view.width, height: view.height },
					bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }
				}
			});
		};
		if (scene.renderOptions.movementDiagnostics) {
			diagnosticPending = true;
			scene.events.on('render', publishCameraDiagnostic);
		}

		// Live viewport resize re-centers the camera bounds; a transition/restart
		// swaps the closure via `detach`.
		const onResize = () => {
			// A resize re-frames at once; an open dialogue moves the view down again from there.
			this.applyZoom();
			this.setLift(0);
			diagnosticPending = scene.renderOptions.movementDiagnostics;
		};
		scene.scale.on('resize', onResize);
		this.removeListeners = () => {
			scene.scale.off('resize', onResize);
			scene.events?.off?.('render', publishCameraDiagnostic);
		};
	}

	/** Removes the listeners `attach` added; safe to call again. */
	detach() {
		this.removeListeners();
		this.removeListeners = () => {};
	}

	/** Where the shell drew the dialogue UI, in canvas px. */
	setDialogueCovers(covers: ScreenCover[]) {
		this.dialogueCovers = covers;
	}

	/** While a dialogue is open, looks down far enough that the hero stands above it. */
	keepAboveDialogue(delta: number) {
		// The next dialogue reports its own, but not before its first frame.
		if (!this.scene.dialogue.session) this.dialogueCovers = [];
		const goal = this.liftGoal();
		if (goal === this.lift) return;
		const step = get(motionReduced) ? 1 : 1 - Math.exp(-delta / LIFT_EASE_MS);
		const next = this.lift + (goal - this.lift) * step;
		this.setLift(Math.abs(goal - next) < 0.5 ? goal : next);
	}

	/** Moves the view with the lift itself, so the follow smoothing only ever trails the hero's steps. */
	private setLift(lift: number) {
		this.scene.cameras.main.scrollY += lift - this.lift;
		this.lift = lift;
		this.setCenteredBounds();
	}

	private liftGoal(): number {
		const { scene } = this;
		if (!scene.dialogue.session || !scene.player) return 0;
		const camera = scene.cameras.main;
		const zoom = camera.zoomX > 0 ? camera.zoomX : 1;
		const lift = coveredHeroLift({
			view: camera,
			world: this.world,
			zoom,
			hero: scene.player,
			halfSize: DEFAULT_HERO_HALF_SIZE,
			covers: this.dialogueCovers
		});
		// The panel grows and shrinks with each line; the view only ever moves further down for it.
		return Math.max(this.lift, lift / zoom);
	}

	/** The story's colour grade over the field (`lightingFor`): dusk in the evening, smoke in the raid. */
	applyLighting() {
		const { scene } = this;
		const filters = scene.cameras.main.filters?.internal;
		if (!filters) return;
		const grade = lightingFor(scene.mapId, getStagedProgress(scene.run.quests));
		if (grade === this.lightGrade) return;
		this.lightGrade = grade;
		filters.clear();
		this.lightMatrix = null;
		if (!grade) return;
		this.lightMatrix = filters.addColorMatrix().colorMatrix;
		this.lightMatrix.set([...grade]);
	}

	/** True while a story move's fade covers the field. */
	get isFading(): boolean {
		return this.scene.cameras.main.fadeEffect?.isRunning ?? false;
	}

	/** The camera fade of a story move, out or in: black, or white for the dream. */
	fadeStoryMove(direction: 'in' | 'out', fade: 'white' | undefined) {
		const camera = this.scene.cameras.main;
		const shade = fade === 'white' ? 255 : 0;
		// The camera draws its fade under the colour grade, which would tint the white: the grade
		// lifts as the screen whitens and settles back as it clears.
		const lift = (_: unknown, progress: number) =>
			this.setGradeStrength(direction === 'out' ? 1 - progress : progress);
		const onUpdate: [typeof lift] | [] = fade ? [lift] : [];
		if (direction === 'out') {
			camera.fadeOut(STORY_FADE_MS, shade, shade, shade, ...onUpdate);
			return;
		}
		if (fade) this.setGradeStrength(0);
		camera.fadeIn?.(STORY_FADE_MS, shade, shade, shade, ...onUpdate);
	}

	/** Blends the story's grade between none (0) and full (1). */
	private setGradeStrength(strength: number) {
		const grade = this.lightGrade;
		if (!grade) return;
		this.lightMatrix?.set(
			UNGRADED.map((plain, index) => plain + (grade[index]! - plain) * strength)
		);
	}

	/** Larger windows zoom in, so every window size frames about the same area (`fieldCameraZoom`). */
	private applyZoom() {
		const camera = this.scene.cameras.main;
		camera.setZoom?.(fieldCameraZoom(camera.width, camera.height));
	}

	private setCenteredBounds() {
		const { width, height } = this.world;
		const camera = this.scene.cameras.main;
		// Bounds are in world px: a zoomed camera's view covers its size divided by the zoom.
		const zoom = camera.zoomX > 0 ? camera.zoomX : 1;
		const viewportWidth = (camera.width > 0 ? camera.width : width) / zoom;
		const viewportHeight = (camera.height > 0 ? camera.height : height) / zoom;
		const xPadding = Math.max(0, (viewportWidth - width) / 2);
		const yPadding = Math.max(0, (viewportHeight - height) / 2);

		// The lift moves the bounds and the follow point together, so it reads the same
		// whether the camera is pinned (a small map) or scrolling.
		camera.setBounds(
			xPadding === 0 ? 0 : -xPadding,
			(yPadding === 0 ? 0 : -yPadding) + this.lift,
			width + xPadding * 2,
			height + yPadding * 2
		);
		camera.setFollowOffset?.(0, -this.lift);
	}
}
