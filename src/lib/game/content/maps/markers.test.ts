import { describe, expect, it } from 'vitest';

import { GLINT_LOOP } from '$lib/game/core/field-animation';

import { GRID_OBJECT_SHEET, GRID_OBJECT_SIZES } from './grid/objects';
import {
	DISCOVERY_MARKER,
	itemIconTextureKey,
	PICKUP_MARKER_BOX,
	pickupMarkerArt
} from './markers';
import { overworldMap } from './overworld/map';

describe('field markers', () => {
	it('draws a supply cache and the Silverpine offering from their own art', () => {
		const pickups = overworldMap.pickups ?? [];
		const sundrop = pickups.find((pickup) => pickup.id === 'sundrop-market-cache')!;
		expect(pickupMarkerArt(sundrop)).toMatchObject({
			texture: GRID_OBJECT_SHEET.key,
			frame: 'cache'
		});
		const offering = pickups.find((pickup) => pickup.id === 'silverpine-offering-cache')!;
		expect(pickupMarkerArt(offering)).toMatchObject({
			texture: GRID_OBJECT_SHEET.key,
			frame: 'offering'
		});
	});

	it('draws any other pickup as its item icon', () => {
		expect(pickupMarkerArt({ itemId: 'moonmoss' })).toEqual({
			texture: itemIconTextureKey('moonmoss'),
			width: 24,
			height: 24
		});
	});

	it('fits every marker in the pickup box', () => {
		for (const marker of ['cache', 'offering'] as const) {
			const art = pickupMarkerArt({ itemId: 'field-potion', marker });
			expect(art.width, marker).toBeLessThanOrEqual(PICKUP_MARKER_BOX.width);
			expect(art.height, marker).toBeLessThanOrEqual(PICKUP_MARKER_BOX.height);
		}
		for (const frame of DISCOVERY_MARKER.frames) {
			const [width, height] = GRID_OBJECT_SIZES[frame]!;
			expect(width).toBeLessThanOrEqual(PICKUP_MARKER_BOX.width);
			expect(height).toBeLessThanOrEqual(PICKUP_MARKER_BOX.height);
		}
	});

	it('marks a discovery spot with a looping glint', () => {
		expect(DISCOVERY_MARKER).toMatchObject({
			texture: GRID_OBJECT_SHEET.key,
			frames: ['glint-0', 'glint-1', 'glint-2', 'glint-3'],
			loop: GLINT_LOOP
		});
	});
});
