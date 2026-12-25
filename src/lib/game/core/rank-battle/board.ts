/**
 * The floor of the rank battle: each side has 3 lanes (near, middle, far) by 2 ranks (front,
 * back). A position is one of those spots; where it is on screen belongs to the scene.
 */
export type Side = 'ours' | 'theirs';
/** 0 is the lane nearest the viewer. */
export type Lane = 0 | 1 | 2;
export type Rank = 'front' | 'back';
export type Spot = { side: Side; lane: Lane; rank: Rank };
export type Direction = 'up' | 'down' | 'left' | 'right';
export const directions: readonly Direction[] = ['up', 'down', 'left', 'right'];

export function sameSpot(a: Spot, b: Spot): boolean {
	return a.side === b.side && a.lane === b.lane && a.rank === b.rank;
}

/** Left to right across the stage: our back, our front, their front, their back. */
export function spotColumn({ side, rank }: Spot): number {
	if (side === 'ours') return rank === 'back' ? 0 : 1;
	return rank === 'front' ? 2 : 3;
}

/**
 * The spot one step away on the hunters' side, or null past the edge: up is toward the far
 * lane, right toward the foes.
 */
export function stepSpot(spot: Spot, direction: Direction): Spot | null {
	switch (direction) {
		case 'up':
			return spot.lane < 2 ? { ...spot, lane: (spot.lane + 1) as Lane } : null;
		case 'down':
			return spot.lane > 0 ? { ...spot, lane: (spot.lane - 1) as Lane } : null;
		case 'right':
			return spot.rank === 'back' ? { ...spot, rank: 'front' } : null;
		case 'left':
			return spot.rank === 'front' ? { ...spot, rank: 'back' } : null;
	}
}
