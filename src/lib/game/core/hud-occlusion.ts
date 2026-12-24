export type HeroScreenCamera = {
	readonly scrollX: number;
	readonly scrollY: number;
	readonly zoom?: number;
	readonly zoomX?: number;
	readonly zoomY?: number;
	readonly width: number;
	readonly height: number;
	readonly x: number;
	readonly y: number;
};

const DESKTOP_CARD_ZONE = { width: 412, height: 240 } as const;
// Rendered compact hero card (portrait + HP only) plus its top/left margins;
// FieldHud's @media (height < 720px) owns the same breakpoint.
const SHORT_CARD_ZONE = { width: 264, height: 96 } as const;

export function heroCardZone(viewWidth: number, viewHeight: number) {
	if (viewHeight < 720) {
		// Below 448px wide the compact card narrows (15rem → 100vw-13rem)
		// to stay clear of the side HUD; the zone tracks its rendered right
		// edge plus the same ~10px margin (left inset 14.4 + card + margin).
		return {
			width: Math.min(SHORT_CARD_ZONE.width, Math.max(0, viewWidth - 184)),
			height: SHORT_CARD_ZONE.height
		};
	}
	if (viewWidth <= 832) {
		const renderedWidth = Math.min(304, Math.max(0, viewWidth - 112));
		const width = Math.min(326, 12 + renderedWidth + 10);
		return { width, height: 222 };
	}
	return DESKTOP_CARD_ZONE;
}

// The rendered quest tracker at FieldHud's three breakpoints, tall enough for the longest
// objective in any locale.
export function questBannerZone(viewWidth: number, viewHeight: number) {
	if (viewHeight < 720) {
		// The short HUD's column narrows below 416px wide (11rem → 100vw-15rem).
		const width = Math.min(176, Math.max(0, viewWidth - 240));
		return { left: viewWidth - 12 - width, right: viewWidth - 12, top: 56, bottom: 132 };
	}
	if (viewWidth <= 832) {
		return { left: viewWidth - 188, right: viewWidth - 12, top: 352, bottom: 490 };
	}
	return { left: viewWidth - 362, right: viewWidth - 34, top: 289, bottom: 401 };
}

export function heroScreenPosition(
	camera: HeroScreenCamera,
	point: { x: number; y: number }
): { x: number; y: number } {
	const zoomX = camera.zoomX ?? camera.zoom ?? 1;
	const zoomY = camera.zoomY ?? camera.zoom ?? 1;
	return {
		x: (point.x - camera.scrollX) * zoomX - (camera.width / 2) * (zoomX - 1) + camera.x,
		y: (point.y - camera.scrollY) * zoomY - (camera.height / 2) * (zoomY - 1) + camera.y
	};
}

export const DEFAULT_HERO_HALF_SIZE = 45;

export function isHeroInHeroCardZone(
	screenX: number,
	screenY: number,
	viewWidth: number,
	viewHeight: number,
	heroHalfSize = DEFAULT_HERO_HALF_SIZE
): boolean {
	const zone = heroCardZone(viewWidth, viewHeight);
	return (
		screenX + heroHalfSize > 0 &&
		screenX - heroHalfSize < zone.width &&
		screenY + heroHalfSize > 0 &&
		screenY - heroHalfSize < zone.height
	);
}

export function isInQuestBannerZone(
	screenX: number,
	screenY: number,
	viewWidth: number,
	viewHeight: number,
	halfSize = DEFAULT_HERO_HALF_SIZE
): boolean {
	const zone = questBannerZone(viewWidth, viewHeight);
	return (
		screenX + halfSize > zone.left &&
		screenX - halfSize < zone.right &&
		screenY + halfSize > zone.top &&
		screenY - halfSize < zone.bottom
	);
}
