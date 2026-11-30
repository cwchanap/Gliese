import { GLINT_LOOP } from '$lib/game/core/field-animation';

import { GRID_OBJECT_SHEET, GRID_OBJECT_SIZES } from './grid/objects';
import type { MapPickup } from './types';

/**
 * What the field draws for pickups and discovery spots. A supply cache draws its own art from the
 * grid object sheet, any other pickup (a herb, a story item) its item's icon, and a discovery spot
 * a gold glint that blooms and fades (`GLINT_LOOP`).
 */

/** Phaser texture key of an item's icon; `BootScene` loads every item's `iconPath` under it. */
export const itemIconTextureKey = (itemId: string) => `item-icon:${itemId}`;

/** Every pickup marker fits this box (today's flask), so pickup reach and collision stay put. */
export const PICKUP_MARKER_BOX = { width: 28, height: 32 } as const;

/** Item icons draw at this size. */
export const PICKUP_ICON_SIZE = 24;

export interface MarkerArt {
	readonly texture: string;
	/** A frame of `texture`, or none for a whole-image texture. */
	readonly frame?: string;
	readonly width: number;
	readonly height: number;
}

export function pickupMarkerArt(pickup: Pick<MapPickup, 'itemId' | 'marker'>): MarkerArt {
	if (!pickup.marker) {
		return {
			texture: itemIconTextureKey(pickup.itemId),
			width: PICKUP_ICON_SIZE,
			height: PICKUP_ICON_SIZE
		};
	}
	const [width, height] = GRID_OBJECT_SIZES[pickup.marker]!;
	const scale = Math.min(1, PICKUP_MARKER_BOX.width / width, PICKUP_MARKER_BOX.height / height);
	return {
		texture: GRID_OBJECT_SHEET.key,
		frame: pickup.marker,
		width: Math.round(width * scale),
		height: Math.round(height * scale)
	};
}

/** The glint a discovery spot draws: its frames on the grid object sheet, and how they loop. */
export const DISCOVERY_MARKER = {
	texture: GRID_OBJECT_SHEET.key,
	frames: Array.from({ length: GLINT_LOOP.frames }, (_, index) => `glint-${index}`),
	loop: GLINT_LOOP
} as const;
