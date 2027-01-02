import { sameSpot, type Lane, type Spot } from '$lib/game/core/rank-battle/board';
import { tileCorners } from '$lib/game/phaser/battle-stage';
import type { phaserState } from './phaser-mock';

/** Reads the rank battle's floor back from what was drawn: the paint on each of its tiles. */
export const floorSpots: Spot[] = (['ours', 'theirs'] as const).flatMap((side) =>
	([0, 1, 2] as Lane[]).flatMap((lane) =>
		(['front', 'back'] as const).map((rank) => ({ side, lane, rank }))
	)
);

export const floorColors = {
	ours: 0x6ee7a0,
	theirs: 0xff7b7b,
	lit: 0xffb020,
	snare: 0xffe08a,
	edge: 0x0b0d22
};

type Graphics = (typeof phaserState.graphicsMarkers)[number];
type Point = { x: number; y: number };

const centre = (points: Point[]): Point => ({
	x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
	y: points.reduce((sum, point) => sum + point.y, 0) / points.length
});

function tileAt(point: Point): Spot {
	const gap = (spot: Spot) => {
		const middle = centre(tileCorners(spot));
		return Math.hypot(middle.x - point.x, middle.y - point.y);
	};
	return [...floorSpots].sort((a, b) => gap(a) - gap(b))[0]!;
}

/** The fills and outlines on one tile, in the order drawn. `width` is how wide the paint is. */
export function tilePaint(floor: Graphics, spot: Spot) {
	const paths = floor.commands
		.flatMap((command) =>
			command.kind === 'fillPath' || command.kind === 'strokePath' ? [command] : []
		)
		.filter((command) => sameSpot(tileAt(centre(command.points)), spot));

	return {
		fills: paths
			.filter((path) => path.kind === 'fillPath')
			.map(({ color, alpha, points }) => {
				const xs = points.map((point) => point.x);
				return { color, alpha, width: Math.max(...xs) - Math.min(...xs) };
			}),
		outlines: paths
			.filter((path) => path.kind === 'strokePath')
			.map(({ color, alpha, lineWidth }) => ({ color, alpha, lineWidth }))
	};
}

/** The distinct colours filled on a tile: its side's, then whatever lies over it. */
export function tileColors(floor: Graphics, spot: Spot): number[] {
	return [...new Set(tilePaint(floor, spot).fills.map((fill) => fill.color))];
}
