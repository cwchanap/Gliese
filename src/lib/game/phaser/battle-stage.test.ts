import { describe, expect, it } from 'vitest';

import { battleHudBands } from '$lib/game/core/battle-presentation';
import type { Lane, Rank, Side } from '$lib/game/core/rank-battle/board';
import {
	backdropSlices,
	fitStage,
	projectFloor,
	stageSize,
	standingPoint,
	standsBefore,
	tileCorners,
	visitorPoint
} from '$lib/game/phaser/battle-stage';

const spots = (['ours', 'theirs'] as Side[]).flatMap((side) =>
	([0, 1, 2] as Lane[]).flatMap((lane) =>
		(['front', 'back'] as Rank[]).map((rank) => ({ side, lane, rank }))
	)
);

describe('projectFloor', () => {
	it('puts the near edge low and the far edge higher and smaller', () => {
		expect(projectFloor(0, 0)).toEqual({ x: 640, y: 606, scale: 1 });
		const far = projectFloor(1, 1);
		// Fighters shrink less than the floor does, so the far ones stay readable.
		expect(far.scale).toBeCloseTo(1 / 1.62);
		expect(far.y).toBeCloseTo(-10 + 616 / 1.9);
		expect(far.x).toBeCloseTo(640 + 600 / 1.9);
	});
});

describe('the stage', () => {
	it('mirrors the two sides and keeps the front ranks toward the middle', () => {
		const ours = standingPoint({ side: 'ours', lane: 1, rank: 'front' });
		const theirs = standingPoint({ side: 'theirs', lane: 1, rank: 'front' });
		const back = standingPoint({ side: 'theirs', lane: 1, rank: 'back' });

		expect(theirs.x - 640).toBeCloseTo(640 - ours.x);
		expect(theirs.y).toBe(ours.y);
		expect(back.x).toBeGreaterThan(theirs.x);
	});

	it('stands a visiting beast toward the middle, still inside its tile', () => {
		for (const spot of spots.filter((each) => each.side === 'ours')) {
			const point = visitorPoint(spot);

			expect(point.y).toBe(standingPoint(spot).y);
			expect(point.x).toBeGreaterThan(standingPoint(spot).x);
			expect(point.x).toBeLessThan(Math.max(...tileCorners(spot).map((corner) => corner.x)));
		}
	});

	it('draws nearer lanes lower and larger', () => {
		const [near, mid, far] = ([0, 1, 2] as Lane[]).map((lane) =>
			standingPoint({ side: 'ours', lane, rank: 'front' })
		);

		expect(near!.y).toBeGreaterThan(mid!.y);
		expect(mid!.y).toBeGreaterThan(far!.y);
		expect(near!.scale).toBeGreaterThan(far!.scale);
	});

	it('keeps the lanes well apart, below the horizon, with the far fighters not tiny', () => {
		const [near, mid, far] = ([0, 1, 2] as Lane[]).map((lane) =>
			standingPoint({ side: 'ours', lane, rank: 'front' })
		);
		const floorTop = Math.min(...spots.flatMap((spot) => tileCorners(spot).map(({ y }) => y)));

		expect(near!.y - mid!.y).toBeGreaterThanOrEqual(100);
		expect(mid!.y - far!.y).toBeGreaterThanOrEqual(72);
		expect(far!.scale).toBeGreaterThanOrEqual(0.65);
		expect(floorTop).toBeGreaterThan(300);
	});

	it('counts a beast one lane nearer, in the same rank, as standing before a fighter', () => {
		const grik = { side: 'ours', lane: 2, rank: 'front' } as const;

		expect(standsBefore({ ...grik, lane: 1 }, grik)).toBe(true);
		// Two lanes down it stands clear below him.
		expect(standsBefore({ ...grik, lane: 0 }, grik)).toBe(false);
		expect(standsBefore({ ...grik, lane: 1, rank: 'back' }, grik)).toBe(false);
		expect(standsBefore(grik, { ...grik, lane: 1 })).toBe(false);
		expect(standsBefore(grik, grik)).toBe(false);
	});

	it('stands every fighter inside its tile, and shrinks a tile about its middle', () => {
		for (const spot of spots) {
			const corners = tileCorners(spot);
			const point = standingPoint(spot);
			const xs = corners.map((corner) => corner.x);
			const ys = corners.map((corner) => corner.y);

			expect(point.x).toBeGreaterThan(Math.min(...xs));
			expect(point.x).toBeLessThan(Math.max(...xs));
			expect(point.y).toBeGreaterThan(Math.min(...ys));
			expect(point.y).toBeLessThan(Math.max(...ys));

			const half = tileCorners(spot, 0.5);
			expect(Math.max(...half.map((corner) => corner.y))).toBeLessThan(Math.max(...ys));
			expect(Math.min(...half.map((corner) => corner.y))).toBeGreaterThan(Math.min(...ys));
		}
	});
});

describe('backdropSlices', () => {
	it('cuts the 2560x1440 painting once, at row 590', () => {
		expect(backdropSlices(2560, 1440)).toEqual({
			sky: { x: 0, y: 0, width: 2560, height: 590 },
			ground: { x: 0, y: 590, width: 2560, height: 850 }
		});
	});

	it('cuts a smaller painting by the same ratio, at the stage frame horizon', () => {
		expect(backdropSlices(1280, 720)).toEqual({
			sky: { x: 0, y: 0, width: 1280, height: 295 },
			ground: { x: 0, y: 295, width: 1280, height: 425 }
		});
	});
});

describe('fitStage', () => {
	it.each([
		[1280, 720],
		[640, 360],
		[1920, 1080],
		[390, 844]
	])('keeps the floor between the HUD bands at %ix%i', (width, height) => {
		const { zoom, centerY } = fitStage({ width, height });
		const { top, bottom } = battleHudBands(height);
		const onScreen = (y: number) => height / 2 + (y - centerY) * zoom;
		const corners = spots.flatMap((spot) => tileCorners(spot));

		for (const corner of corners) {
			expect(onScreen(corner.y)).toBeGreaterThanOrEqual(top);
			expect(onScreen(corner.y)).toBeLessThanOrEqual(height - bottom);
			expect(Math.abs(corner.x - stageSize.width / 2) * zoom).toBeLessThanOrEqual(width / 2);
		}
	});

	it('leaves the frame as drawn at 1280x720', () => {
		expect(fitStage({ width: 1280, height: 720 })).toEqual({ zoom: 1, centerY: 360 });
	});
});
