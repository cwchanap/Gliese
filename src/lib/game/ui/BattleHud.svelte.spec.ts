import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';

import '../../../app.css';
import BattleHud from '$lib/game/ui/BattleHud.svelte';
import { createBattleActive } from '$lib/game/ui-bridge/battle-hud.fixtures';
import type { HudState } from '$lib/game/ui-bridge/events';

const active = createBattleActive({ snares: { carried: 2, slots: 3, refill: 0.5 } });
const hudState = { hp: 10, maxHp: 24, level: 2, battle: { active } } as unknown as HudState;

describe('BattleHud in the rank battle', () => {
	it('shows the snares carried', async () => {
		render(BattleHud, { props: { hudState, active } });

		await expect.element(page.getByTestId('battle-snares')).toHaveAccessibleName('2 of 3 snares');
	});

	it('lets go of a clicked tile, so Space lays a snare instead of pressing it again', async () => {
		render(BattleHud, { props: { hudState, active } });

		await page.getByTestId('battle-tile-heal').click();

		expect(document.activeElement).toBe(document.body);
	});
});
