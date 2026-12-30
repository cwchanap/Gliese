import { beforeEach, describe, expect, it } from 'vitest';
import type * as Phaser from 'phaser';

import { createRankBattle, type RankBattleState } from '$lib/game/core/rank-battle/battle';
import { sameSpot, type Spot } from '$lib/game/core/rank-battle/board';
import { createReferenceRankBattleSetup } from '$lib/game/core/rank-battle/setup';
import { drawFloor } from '$lib/game/phaser/rank-floor';
import {
	floorColors,
	floorSpots,
	tileColors,
	tilePaint
} from '$lib/game/phaser/scenes/test-harness/floor-paint';
import { phaserState } from '$lib/game/phaser/scenes/test-harness/phaser-mock';

const front: Spot = { side: 'ours', lane: 1, rank: 'front' };
const back: Spot = { side: 'ours', lane: 1, rank: 'back' };

let state: RankBattleState;
let floor: (typeof phaserState.graphicsMarkers)[number];

const draw = () => drawFloor(floor as unknown as Phaser.GameObjects.Graphics, state);

/** Puts the first foe through a wind-up that has run for `progress` of its time. */
function windUp(lit: Spot[], progress: number) {
	state.now = 5_000;
	Object.assign(state.foes[0]!, {
		stage: 'windup',
		lit,
		stageStartedAt: state.now - progress * 1_000,
		stageEndsAt: state.now + (1 - progress) * 1_000
	});
}

/** Every tile but `except` shows only its side's colour. */
function expectPlain(...except: Spot[]) {
	for (const spot of floorSpots) {
		if (except.some((other) => sameSpot(other, spot))) continue;
		expect(tileColors(floor, spot), JSON.stringify(spot)).toEqual([floorColors[spot.side]]);
	}
}

beforeEach(() => {
	phaserState.reset();
	new phaserState.SceneMock().add.graphics();
	floor = phaserState.graphicsMarkers[0]!;
	state = createRankBattle(createReferenceRankBattleSetup('wildwood-wolves-mouth'));
});

describe('the rank battle floor', () => {
	it('paints and outlines all twelve tiles in their side colour over a thin dark edge', () => {
		draw();

		expect(floorSpots).toHaveLength(12);
		expectPlain();
		for (const spot of floorSpots) {
			expect(tilePaint(floor, spot).outlines).toEqual([
				{ color: floorColors.edge, alpha: 0.85, lineWidth: 4 },
				{ color: floorColors[spot.side], alpha: 0.75, lineWidth: 2 }
			]);
		}
	});

	it('underlines every snare and lit outline with the dark edge too', () => {
		state.traps = [{ spot: back, expiresAt: 2_000 }];
		windUp([front], 0.5);
		draw();

		for (const spot of [front, back]) {
			const outlines = tilePaint(floor, spot).outlines;
			expect(outlines[0]).toEqual({ color: floorColors.edge, alpha: 0.85, lineWidth: 4 });
			expect(outlines.at(-2)).toEqual({ color: floorColors.edge, alpha: 0.85, lineWidth: 6 });
			expect(outlines.at(-1)!.color).not.toBe(floorColors.edge);
		}
	});

	it('turns the tile under a set snare gold, and plain again once the snare is gone', () => {
		state.traps = [{ spot: back, expiresAt: 2_000 }];
		draw();

		expect(tileColors(floor, back)).toEqual([floorColors.ours, floorColors.snare]);
		expect(tilePaint(floor, back).outlines.at(-1)).toMatchObject({
			color: floorColors.snare,
			lineWidth: 4
		});
		expectPlain(back);

		state.traps = [];
		draw();

		expectPlain();
	});

	it('keeps a sprung snare gold under the beast it holds, but not under a fallen one', () => {
		Object.assign(state.foes[0]!, { stage: 'held', spot: front });
		draw();

		expect(tileColors(floor, front)).toEqual([floorColors.ours, floorColors.snare]);
		expectPlain(front);

		state.foes[0]!.hp = 0;
		draw();

		expectPlain();
	});

	it('fills the amber from the middle of a lit tile as the wind-up runs out', () => {
		const amber = () =>
			tilePaint(floor, front).fills.filter((fill) => fill.color === floorColors.lit);

		windUp([front], 0.25);
		draw();
		const [whole, early] = amber();

		windUp([front], 0.75);
		draw();
		const late = amber()[1]!;

		windUp([front], 1);
		draw();
		const full = amber()[1]!;

		expect(early!.width).toBeLessThan(late.width);
		expect(late.width).toBeLessThan(full.width);
		expect(full.width).toBeCloseTo(whole!.width);
		expectPlain(front);
	});

	it('lights both ranks of the lane a charge is coming down', () => {
		windUp([front, back], 0.5);
		draw();

		expect(tileColors(floor, front)).toEqual([floorColors.ours, floorColors.lit]);
		expect(tileColors(floor, back)).toEqual([floorColors.ours, floorColors.lit]);
		expectPlain(front, back);
	});

	it('outlines a lit tile in gold when a snare waits on it', () => {
		const rim = (spot: Spot) => tilePaint(floor, spot).outlines.at(-1)!.color;
		state.traps = [{ spot: front, expiresAt: 9_000 }];
		windUp([front, back], 0.5);
		draw();

		expect(rim(front)).toBe(floorColors.snare);
		expect(rim(back)).toBe(floorColors.lit);
	});

	it('leaves a lit tile fully amber while the beast is on its way', () => {
		windUp([front], 0.1);
		state.foes[0]!.stage = 'run';
		draw();

		const [whole, fill] = tilePaint(floor, front).fills.filter(
			(each) => each.color === floorColors.lit
		);
		expect(fill!.width).toBeCloseTo(whole!.width);
	});

	it('drops the light of a foe that has fallen', () => {
		windUp([front], 0.5);
		state.foes[0]!.hp = 0;
		draw();

		expectPlain();
	});
});
