import { describe, expect, it, vi } from 'vitest';

import { createRankBattle } from '$lib/game/core/rank-battle/battle';
import { rankFightSetup } from '$lib/game/core/rank-battle/fights';
import { createRankTestPayload } from '$lib/game/phaser/rank-test-payload';
import { RankBattleScene } from '$lib/game/phaser/scenes/RankBattleScene';
import type { HudCommand } from '$lib/game/ui-bridge/events';

// The scene only needs a base class to be built here.
vi.mock('phaser', () => ({ Scene: class {} }));

type Ending = {
	finish(outcome: 'victory' | 'defeat'): void;
	handleHudCommand(command: HudCommand): void;
};

/** A won fight, ended as `update` ends it, with the scene's clock in the test's hand. */
function wonFight() {
	vi.spyOn(console, 'info').mockImplementation(() => {});
	const restart = vi.fn();
	const time = { now: 10_000 };
	const scene = new RankBattleScene() as unknown as Ending;
	Object.assign(scene, {
		startData: { fightId: 'ranks-wolves', payload: createRankTestPayload('ranks-wolves') },
		state: createRankBattle(rankFightSetup('ranks-wolves')),
		scene: { restart },
		time
	});
	scene.finish('victory');

	return { scene, restart, time };
}

describe('the battle summary', () => {
	it('ignores Continue for half a second, so a late Space does not skip it', () => {
		const { scene, restart, time } = wonFight();

		time.now += 499;
		scene.handleHudCommand({ type: 'dismiss-battle-summary' });
		expect(restart).not.toHaveBeenCalled();

		time.now += 1;
		scene.handleHudCommand({ type: 'dismiss-battle-summary' });
		expect(restart).toHaveBeenCalledOnce();
	});
});
