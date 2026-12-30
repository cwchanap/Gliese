/** The rank battle's floor: twelve tiles, the spots about to be hit, and the set snares. */
import type * as Phaser from 'phaser';

import { stageProgress, type RankBattleState } from '$lib/game/core/rank-battle/battle';
import { sameSpot, type Lane, type Spot } from '$lib/game/core/rank-battle/board';
import { tileCorners } from '$lib/game/phaser/battle-stage';

const colors = { ours: 0x6ee7a0, theirs: 0xff7b7b, lit: 0xffb020, snare: 0xffe08a, edge: 0x0b0d22 };

const spots: Spot[] = (['ours', 'theirs'] as const).flatMap((side) =>
	([0, 1, 2] as Lane[]).flatMap((lane) =>
		(['front', 'back'] as const).map((rank) => ({ side, lane, rank }))
	)
);

function traceTile(graphics: Phaser.GameObjects.Graphics, spot: Spot, fill = 1) {
	const [first, ...rest] = tileCorners(spot, fill);
	graphics.beginPath();
	graphics.moveTo(first!.x, first!.y);
	for (const corner of rest) graphics.lineTo(corner.x, corner.y);
	graphics.closePath();
}

function fillTile(
	graphics: Phaser.GameObjects.Graphics,
	spot: Spot,
	color: number,
	alpha: number,
	fill = 1
) {
	graphics.fillStyle(color, alpha);
	traceTile(graphics, spot, fill);
	graphics.fillPath();
}

function outlineTile(
	graphics: Phaser.GameObjects.Graphics,
	spot: Spot,
	color: number,
	alpha: number,
	width: number
) {
	// A thin dark edge under the colour, like the shield and wind-up marks, so the line reads on
	// the bright stage paintings. The colour itself keeps its meaning.
	graphics.lineStyle(width + 2, colors.edge, 0.85);
	traceTile(graphics, spot);
	graphics.strokePath();
	graphics.lineStyle(width, color, alpha);
	traceTile(graphics, spot);
	graphics.strokePath();
}

export function drawFloor(graphics: Phaser.GameObjects.Graphics, state: RankBattleState): void {
	graphics.clear();

	for (const spot of spots) {
		fillTile(graphics, spot, colors[spot.side], 0.13);
		outlineTile(graphics, spot, colors[spot.side], 0.75, 2);
	}

	for (const trap of state.traps) {
		fillTile(graphics, trap.spot, colors.snare, 0.28);
		outlineTile(graphics, trap.spot, colors.snare, 1, 4);
	}

	// A sprung snare stays gold under the beast it holds.
	for (const foe of state.foes) {
		if (foe.hp === 0 || foe.stage !== 'held') continue;
		fillTile(graphics, foe.spot, colors.snare, 0.28);
		outlineTile(graphics, foe.spot, colors.snare, 1, 4);
	}

	const pulse = 0.5 + 0.5 * Math.sin(state.now / 80);
	for (const foe of state.foes) {
		if (foe.hp === 0) continue;
		// The amber grows from the middle of the tile and fills it as the wind-up runs out.
		const filled = foe.stage === 'windup' ? stageProgress(foe, state.now) : 1;
		for (const spot of foe.lit) {
			const trapped = state.traps.some((trap) => sameSpot(trap.spot, spot));
			fillTile(graphics, spot, colors.lit, 0.22 + 0.1 * pulse);
			fillTile(graphics, spot, colors.lit, 0.55, filled);
			outlineTile(graphics, spot, trapped ? colors.snare : colors.lit, 0.7 + 0.3 * pulse, 4);
		}
	}
}
