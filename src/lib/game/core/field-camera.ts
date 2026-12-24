/** The world area the field camera frames: 40 × 22.5 tiles, the default 1280×720 window at 1:1. */
export const FIELD_VIEW = { width: 1280, height: 720 } as const;

/** Zoom steps, so tiles scale by a tidy factor (1.5 at 1080p, 2 at 1440p). */
const ZOOM_STEP = 0.25;

/**
 * Zoom for the field camera. A window larger than `FIELD_VIEW` scales the world
 * up so it frames about the same area instead of showing more of the map; a
 * smaller one stays at 1:1 and shows less. The zoom rounds down to a step, so
 * the view never frames less than `FIELD_VIEW`.
 */
export function fieldCameraZoom(viewportWidth: number, viewportHeight: number): number {
	if (!(viewportWidth > 0 && viewportHeight > 0)) return 1;
	const fit = Math.min(viewportWidth / FIELD_VIEW.width, viewportHeight / FIELD_VIEW.height);
	return Math.max(1, Math.floor(fit / ZOOM_STEP) * ZOOM_STEP);
}

/** A box of the dialogue UI over the field, in canvas px; it hides what is below its top. */
export type ScreenCover = { left: number; right: number; top: number };

/**
 * How far, in screen px, the camera has to look further down so the hero stands above `covers`.
 * Zero for a hero in the middle of the screen or higher: only a camera held by the map's edge, or a
 * map smaller than the window, leaves him low enough to hide behind the dialogue.
 */
export function coveredHeroLift({
	view,
	world,
	zoom,
	hero,
	halfSize,
	covers
}: {
	view: { width: number; height: number };
	world: { width: number; height: number };
	zoom: number;
	hero: { x: number; y: number };
	halfSize: number;
	covers: readonly ScreenCover[];
}): number {
	// Where the settled camera puts him: centred on him, held inside the map, or on the map's centre.
	const onScreen = (position: number, size: number, span: number) => {
		const half = span / zoom / 2;
		const centre = size <= half * 2 ? size / 2 : Math.min(Math.max(position, half), size - half);
		return span / 2 + (position - centre) * zoom;
	};
	const x = onScreen(hero.x, world.width, view.width);
	const y = onScreen(hero.y, world.height, view.height);
	if (y <= view.height / 2) return 0;

	const reach = halfSize * zoom;
	return covers.reduce(
		(lift, cover) =>
			x + reach > cover.left && x - reach < cover.right
				? Math.max(lift, y + reach - cover.top)
				: lift,
		0
	);
}
