import { page, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

import '../../../app.css';
import GameShell from '$lib/game/GameShell.svelte';
import type { FleeChannelState } from '$lib/game/core/battle-presentation';
import type { RankBattleState } from '$lib/game/core/rank-battle/battle';
import { updatePreferences } from '$lib/game/i18n/store';
import type { SaveState } from '$lib/game/save/save-state';

const captured = vi.hoisted(() => ({
	game: null as null | {
		scene: { getScene: (key: string) => unknown };
		destroy: (removeCanvas: boolean) => void;
	}
}));

// A real Phaser boot (same config as createGame) so the test exercises Phaser's
// KeyboardManager/Key state together with the focused Svelte HUD controls.
vi.mock('$lib/game/phaser/createGame', () => ({
	createGame: async (target: HTMLElement, start: unknown) => {
		const PhaserModule = await import('phaser');
		const Phaser =
			(PhaserModule as unknown as { default?: typeof PhaserModule }).default ?? PhaserModule;
		const [{ BootScene }, { WorldScene }, { SnareBattleScene }, { RankBattleScene }] =
			await Promise.all([
				import('$lib/game/phaser/scenes/BootScene'),
				import('$lib/game/phaser/scenes/WorldScene'),
				import('$lib/game/phaser/scenes/SnareBattleScene'),
				import('$lib/game/phaser/scenes/RankBattleScene')
			]);
		const game = new Phaser.Game({
			type: Phaser.AUTO,
			parent: target,
			width: 640,
			height: 360,
			backgroundColor: '#1a1f2b',
			scale: {
				mode: Phaser.Scale.RESIZE,
				autoCenter: Phaser.Scale.CENTER_BOTH
			},
			callbacks: {
				preBoot: (booted: { registry: { set: (key: string, value: unknown) => void } }) => {
					booted.registry.set('startRequest', start);
				}
			},
			scene: [BootScene, WorldScene, SnareBattleScene, RankBattleScene]
		});
		captured.game = game as unknown as typeof captured.game;
		return {
			destroy: () => {
				game.destroy(true);
				captured.game = null;
			}
		};
	}
}));

type BattleSceneInternals = {
	state: RankBattleState;
	inventory: SaveState['inventory'];
	fleeChannel: FleeChannelState;
	input: { keyboard: { manager: { captures: number[] } } | null };
	publishHud: (statusKey: 'status.battleActive') => void;
};

const originalSearch = window.location.search;

function waitFrames(count = 3): Promise<void> {
	return new Promise((resolve) => {
		let remaining = count;
		const step = () => {
			remaining -= 1;
			if (remaining <= 0) resolve();
			else requestAnimationFrame(step);
		};
		requestAnimationFrame(step);
	});
}

async function tabTo(selector: string): Promise<HTMLElement> {
	for (let step = 0; step < 16; step += 1) {
		const current = document.activeElement;
		if (current instanceof HTMLElement && current.matches(selector)) return current;
		await userEvent.tab();
	}
	throw new Error(
		`tab never reached ${selector}; active=${document.activeElement?.outerHTML ?? 'none'}`
	);
}

/** A held Space press spanning real Phaser frames, then the native keyup activation. */
async function pressHeldSpace(): Promise<void> {
	await userEvent.keyboard('{Space>}');
	await waitFrames(3);
	await userEvent.keyboard('{/Space}');
}

describe('rank battle HUD real Phaser input', () => {
	let unmount: (() => void) | null = null;

	afterEach(() => {
		unmount?.();
		unmount = null;
		captured.game?.destroy(true);
		captured.game = null;
		window.history.replaceState(null, '', `${window.location.pathname}${originalSearch}`);
		updatePreferences({ locale: 'en', promptMode: 'auto' });
	});

	it(
		'tabs to each HUD control and activates it with Space without placing a snare, ' +
			'while body-focused movement/action keys still work',
		async () => {
			await page.viewport(1280, 720);
			updatePreferences({ locale: 'en', promptMode: 'auto' });
			window.history.replaceState(
				null,
				'',
				`${window.location.pathname}?battleTest=wildwood-wolves-crossing`
			);
			const mounted = render(GameShell);
			unmount = mounted.unmount;

			await vi.waitFor(
				() => {
					expect(document.querySelector('[data-testid="battle-hud"]')).not.toBeNull();
					expect(captured.game).not.toBeNull();
				},
				{ timeout: 25_000 }
			);
			const scene = captured.game!.scene.getScene('rank-battle') as unknown as BattleSceneInternals;
			expect(scene.state.allies.map((ally) => ally.allyId)).toEqual(['lirra']);
			// Phaser's default cursor keys capture Space (keyCode 32); the rank battle releases it so
			// a focused HUD button can use Space natively.
			expect(scene.input.keyboard?.manager.captures ?? []).not.toContain(32);

			// Deterministic fight state: Nerve pays for a call, Grik is hurt so a potion is
			// usable, and no foe/ally timers run during the focused-control checks.
			const resetFightState = () => {
				const { state } = scene;
				state.started = true;
				state.now = 0;
				state.outcome = null;
				state.hero.hp = 5;
				state.hero.spot = { side: 'ours', lane: 1, rank: 'front' };
				state.hero.staggeredUntil = 0;
				state.hero.nextStepAt = 0;
				state.hero.buffered = null;
				state.hero.holding = null;
				state.hero.nextThrowAt = Number.POSITIVE_INFINITY;
				for (const foe of state.foes) {
					foe.stage = 'home';
					foe.spot = foe.home;
					foe.lit = [];
					foe.readyAt = Number.POSITIVE_INFINITY;
					foe.hp = foe.maxHp;
				}
				for (const ally of state.allies) ally.nextShotAt = Number.POSITIVE_INFINITY;
				state.snares = 3;
				state.refillAt = null;
				state.traps = [];
				state.shots = [];
				state.pinnedId = null;
				state.nerve = 3;
				state.lesson = null;
				scene.inventory = {
					stacks: [{ itemId: 'field-potion', quantity: 3 }],
					equipment: []
				};
				scene.fleeChannel = { status: 'idle' };
				scene.publishHud('status.battleActive');
			};
			resetFightState();

			const snapshot = () => ({
				snares: scene.state.snares,
				traps: scene.state.traps.map((trap) => trap.spot),
				nerve: scene.state.nerve,
				order: scene.state.allies[0]?.order,
				pinnedId: scene.state.pinnedId,
				heroHp: scene.state.hero.hp,
				potions:
					scene.inventory.stacks.find((stack) => stack.itemId === 'field-potion')?.quantity ?? 0,
				flee: scene.fleeChannel.status
			});

			await vi.waitFor(
				() => {
					const call = document.querySelector<HTMLButtonElement>(
						'[data-testid="battle-ally-move"]'
					);
					const potion = document.querySelector<HTMLButtonElement>(
						'[data-testid="battle-tile-heal"]'
					);
					expect(call?.disabled).toBe(false);
					expect(potion?.disabled).toBe(false);
					expect(potion?.textContent).toContain('3 left');
					expect(
						document.querySelector('[data-testid="battle-snares"]')?.getAttribute('aria-label')
					).toBe('3 of 3 snares');
				},
				{ timeout: 5_000 }
			);

			const noSnareSpent = () => {
				expect(scene.state.snares).toBe(3);
				expect(scene.state.traps).toHaveLength(0);
				expect(
					document.querySelector('[data-testid="battle-snares"]')?.getAttribute('aria-label')
				).toBe('3 of 3 snares');
			};

			// 1. Target plate: Tab to the second wolf. Even a Space keydown delivered straight
			// to the window (bypassing the shell's button shield) is neither captured nor read
			// as a snare while a HUD button is focused.
			const secondPlateSelector = '[data-testid="battle-plate"][data-unit-id="forest-wolf:1"]';
			await tabTo(secondPlateSelector);
			expect(document.activeElement?.matches(secondPlateSelector)).toBe(true);
			const syntheticKey = (type: 'keydown' | 'keyup') => {
				const event = new KeyboardEvent(type, {
					key: ' ',
					code: 'Space',
					bubbles: true,
					cancelable: true
				});
				Object.defineProperty(event, 'keyCode', { value: 32 });
				Object.defineProperty(event, 'which', { value: 32 });
				return event;
			};
			const leakedKeydown = syntheticKey('keydown');
			window.dispatchEvent(leakedKeydown);
			await waitFrames(3);
			expect(leakedKeydown.defaultPrevented).toBe(false);
			expect(snapshot().pinnedId).toBeNull();
			noSnareSpent();
			window.dispatchEvent(syntheticKey('keyup'));
			await waitFrames(1);

			// Space then activates the focused plate normally.
			await pressHeldSpace();
			await vi.waitFor(() => {
				expect(scene.state.pinnedId).toBe('forest-wolf:1');
				expect(document.querySelector(secondPlateSelector)?.getAttribute('aria-pressed')).toBe(
					'true'
				);
			});
			expect(snapshot()).toMatchObject({
				pinnedId: 'forest-wolf:1',
				order: 'held',
				nerve: 3,
				potions: 3
			});
			noSnareSpent();

			// 2. Order: Tab to the ally's order control, Space cycles it.
			const orderSelector = '[data-testid="battle-ally-order"]';
			await tabTo(orderSelector);
			expect(document.activeElement?.matches(orderSelector)).toBe(true);
			await pressHeldSpace();
			await vi.waitFor(() => {
				expect(scene.state.allies[0]?.order).toBe('hero');
				expect(document.querySelector(orderSelector)?.textContent).toContain('With Grik');
			});
			expect(snapshot()).toMatchObject({
				nerve: 3,
				heroHp: 5,
				potions: 3,
				pinnedId: 'forest-wolf:1'
			});
			noSnareSpent();

			// 3. Call: Tab to the ally's big-move row, Space spends Nerve and heals Grik.
			const callSelector = '[data-testid="battle-ally-move"]';
			const call = await tabTo(callSelector);
			expect(call).toBe(document.activeElement);
			expect((call as HTMLButtonElement).disabled).toBe(false);
			await pressHeldSpace();
			await vi.waitFor(() => {
				expect(scene.state.nerve).toBe(0);
				expect(scene.state.hero.hp).toBeGreaterThan(5);
				expect(document.querySelector(callSelector)?.hasAttribute('disabled')).toBe(true);
			});
			expect(snapshot()).toMatchObject({ nerve: 0, potions: 3 });
			noSnareSpent();
			const healedHp = scene.state.hero.hp;

			// 4. Potion: Tab to the potion tile, Space drinks one and heals.
			const potionSelector = '[data-testid="battle-tile-heal"]';
			await tabTo(potionSelector);
			expect(document.activeElement?.matches(potionSelector)).toBe(true);
			await pressHeldSpace();
			await vi.waitFor(() => {
				expect(snapshot().potions).toBe(2);
				expect(scene.state.hero.hp).toBeGreaterThan(healedHp);
				expect(document.querySelector(potionSelector)?.textContent).toContain('2 left');
			});
			expect(scene.state.nerve).toBe(0);
			noSnareSpent();

			// 5. Flee: Tab to the flee tile, Space starts the channel.
			const fleeSelector = '[data-testid="battle-tile-flee"]';
			await tabTo(fleeSelector);
			expect(document.activeElement?.matches(fleeSelector)).toBe(true);
			await pressHeldSpace();
			await vi.waitFor(() => {
				expect(scene.fleeChannel.status).toBe('channeling');
				expect((document.querySelector(fleeSelector) as HTMLButtonElement).disabled).toBe(true);
			});
			noSnareSpent();

			// Body-focused keys still belong to the fight: ArrowUp steps and Space lays a snare.
			resetFightState();
			(document.activeElement as HTMLElement | null)?.blur();
			expect(document.activeElement).toBe(document.body);
			await vi.waitFor(() => {
				expect(
					document.querySelector('[data-testid="battle-snares"]')?.getAttribute('aria-label')
				).toBe('3 of 3 snares');
			});
			await userEvent.keyboard('{ArrowUp>}');
			await waitFrames(3);
			await userEvent.keyboard('{/ArrowUp}');
			expect(scene.state.hero.spot).toEqual({ side: 'ours', lane: 2, rank: 'front' });

			await userEvent.keyboard('{Space>}');
			await waitFrames(3);
			await userEvent.keyboard('{/Space}');
			expect(scene.state.snares).toBe(2);
			expect(scene.state.traps).toHaveLength(1);
			expect(scene.state.traps[0]?.spot).toEqual({ side: 'ours', lane: 2, rank: 'front' });
		},
		45_000
	);
});
