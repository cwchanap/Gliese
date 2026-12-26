import { page, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

import '../../app.css';
import type { ScreenCover } from '$lib/game/core/field-camera';
import DialoguePanel from '$lib/game/DialoguePanel.svelte';
import GameShell from '$lib/game/GameShell.svelte';
import { en } from '$lib/game/i18n/messages/en';
import type { Locale } from '$lib/game/i18n/locales';
import { getActiveLocale, setActiveLocale, updatePreferences } from '$lib/game/i18n/store';
import morningCatalog from '$lib/game/story/browser-catalog.generated.json';
import { createBattleActive } from '$lib/game/ui-bridge/battle-hud.fixtures';
import { emitHudState, type HudDialogueState, type HudState } from '$lib/game/ui-bridge/events';

vi.mock('$lib/game/i18n/store', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/game/i18n/store')>();

	return {
		...actual,
		setActiveLocale: vi.fn((locale: 'en' | 'zh-Hant' | 'ja') => actual.setActiveLocale(locale))
	};
});

vi.mock('$lib/game/phaser/createGame', () => ({
	createGame: vi.fn(async () => ({ destroy: vi.fn() }))
}));

const dialogue: HudDialogueState = {
	id: 'npc:guild-master',
	npcId: 'guild-master',
	speaker: 'Guild Master Arlen',
	line: 'Choose the Guild work you want to review.',
	lineIndex: 0,
	lineCount: 1,
	mode: 'choice',
	canClose: true,
	choices: [
		{ id: 'quest:thin-village-slimes', label: 'Thin Village Slimes', kind: 'ask' },
		{ id: 'close', label: 'Close', kind: 'leave' }
	]
};

const conversationDialogue: HudDialogueState = {
	...dialogue,
	line: 'The Guild has work for a steady blade.',
	mode: 'conversation',
	choices: []
};

function renderDialogue(overrides: Partial<HudDialogueState> = {}) {
	const onadvance = vi.fn();
	const onclose = vi.fn();
	const onchoose = vi.fn();
	render(DialoguePanel, {
		props: {
			dialogue: { ...dialogue, ...overrides },
			onadvance,
			onclose,
			onchoose
		}
	});

	return { onadvance, onclose, onchoose };
}

const originalCloseLabel = en.ui.close;
const originalNextLabel = en.ui.next;
const originalTextSpeed = 'normal' as const;
const mockedSetActiveLocale = vi.mocked(setActiveLocale);
const mutableUiMessages = en.ui as { close: string; next: string };

function setDialogueLabels(close: string, next: string) {
	mutableUiMessages.close = close;
	mutableUiMessages.next = next;
}

function createReadyHudState(overrides: Partial<HudState> = {}): HudState {
	return {
		ready: true,
		mapId: 'overworld',
		areaMap: {
			mapId: 'overworld',
			name: 'Sundrop Meadows',
			worldWidth: 6_400,
			worldHeight: 6_400,
			cellSize: 128,
			revealedCells: ['12,43', '16,45'],
			player: { x: 1_536, y: 5_600 },
			markers: [
				{
					id: 'hero-house-exterior',
					kind: 'building',
					x: 1_024,
					y: 5_850,
					label: "Hero's House"
				},
				{
					id: 'investigate-the-ruins:talk-to-guild-master:overworld',
					kind: 'quest',
					x: 2_048,
					y: 5_869,
					label: 'Investigate the Ruins',
					emphasis: true
				}
			]
		},
		hp: 18,
		maxHp: 18,
		level: 1,
		xp: 0,
		attack: 4,
		defense: 1,
		heals: 1,
		status: 'Ready',
		wallet: { coins: 30 },
		heroOccluded: false,
		questOccluded: false,
		nearbyShop: null,
		shop: null,
		dialogue: null,
		battle: {
			phase: 'none',
			summary: null,
			active: null
		},
		quests: {
			main: null,
			completed: [],
			total: 1
		},
		inventory: {
			consumables: [],
			equipment: [],
			keyItems: [],
			equipped: {
				weapon: null,
				head: null,
				body: null,
				hands: null,
				accessory: null
			}
		},
		...overrides
	};
}

describe('DialoguePanel.svelte', () => {
	beforeEach(() => {
		setDialogueLabels(originalCloseLabel, originalNextLabel);
		setActiveLocale('en');
		// Interaction tests want the full line and enabled choices immediately.
		updatePreferences({ textSpeed: 'instant' });
		mockedSetActiveLocale.mockClear();
	});

	afterEach(() => {
		setDialogueLabels(originalCloseLabel, originalNextLabel);
		setActiveLocale('en');
		updatePreferences({ textSpeed: originalTextSpeed });
		mockedSetActiveLocale.mockClear();
	});

	it('renders speaker text and choices', async () => {
		renderDialogue();

		await expect.element(page.getByRole('dialog', { name: 'Guild Master Arlen' })).toBeVisible();
		// Scope to the visible line: the sr-only status twin repeats the text.
		expect(
			page
				.getByRole('dialog', { name: 'Guild Master Arlen' })
				.element()
				.querySelector('.jrpg-dialogue-line')!.textContent
		).toBe('Choose the Guild work you want to review.');
		await expect.element(page.getByRole('button', { name: 'Thin Village Slimes' })).toBeVisible();
	});

	it('draws no name tag over narration and still names the panel', async () => {
		renderDialogue({ ...conversationDialogue, npcId: null, speaker: '', mode: 'system' });

		const panel = page.getByRole('dialog', { name: 'Narration' });
		await expect.element(panel).toBeVisible();
		expect(panel.element().querySelector('.jrpg-dialogue-speaker')).toBeNull();
	});

	it('emits choose and close callbacks', async () => {
		const { onchoose, onclose } = renderDialogue();

		await page.getByRole('button', { name: 'Thin Village Slimes' }).click();
		// Bar prompt order: the close choice renders in the choices column (first),
		// the B-glyph Close action on the bar (last).
		await page.getByRole('button', { name: 'Close' }).last().click();

		expect(onchoose).toHaveBeenCalledWith('quest:thin-village-slimes');
		expect(onclose).toHaveBeenCalledOnce();
	});

	it('focuses the panel on render and advances conversation dialogue with Enter', async () => {
		const { onadvance, onclose, onchoose } = renderDialogue(conversationDialogue);
		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });

		await expect.element(panel).toHaveFocus();
		await userEvent.keyboard('{Enter}');

		expect(onadvance).toHaveBeenCalledOnce();
		expect(onclose).not.toHaveBeenCalled();
		expect(onchoose).not.toHaveBeenCalled();
	});

	it('closes with Escape when the panel has focus', async () => {
		const { onclose } = renderDialogue();

		await expect.element(page.getByRole('dialog', { name: 'Guild Master Arlen' })).toHaveFocus();
		await userEvent.keyboard('{Escape}');

		expect(onclose).toHaveBeenCalledOnce();
	});

	it('closes with Escape even when focus has left the panel', async () => {
		const { onclose } = renderDialogue();
		const event = new KeyboardEvent('keydown', {
			key: 'Escape',
			bubbles: true,
			cancelable: true
		});

		window.dispatchEvent(event);

		expect(onclose).toHaveBeenCalledOnce();
		expect(event.defaultPrevented).toBe(true);
	});

	it('reveals a revealing protected line with Escape, then advances on a fresh press', async () => {
		// Quest-advancing NPC talk: canClose false, typewriter mid-reveal.
		updatePreferences({ textSpeed: 'normal' });
		const line =
			'Grik. You came. The lodge stands because its hunters come back, and you came back.';
		const { onadvance, onclose } = renderDialogue({
			...conversationDialogue,
			canClose: false,
			line,
			lineCount: 2
		});
		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });
		await expect.element(panel).toHaveFocus();

		// Mid-reveal: Escape reveals instead of closing or skipping the line.
		await userEvent.keyboard('{Escape}');
		expect(onclose).not.toHaveBeenCalled();
		expect(onadvance).not.toHaveBeenCalled();
		expect(panel.element().querySelector('.jrpg-dialogue-line')!.textContent).toBe(line);

		// The next non-repeated press advances — exactly once (the panel and its
		// window listener must not both handle it).
		await userEvent.keyboard('{Escape}');
		expect(onadvance).toHaveBeenCalledOnce();
		expect(onclose).not.toHaveBeenCalled();
	});

	it('advances a protected story scene with Escape like Enter', async () => {
		updatePreferences({ textSpeed: 'instant' });
		const { onadvance, onclose, onchoose } = renderDialogue({
			...conversationDialogue,
			id: 'scene:prologue.captain-sneers',
			npcId: null,
			speaker: 'Narrator',
			mode: 'system',
			canClose: false
		});
		const panel = page.getByRole('dialog', { name: 'Narrator' });
		await expect.element(panel).toHaveFocus();

		await userEvent.keyboard('{Escape}');

		expect(onadvance).toHaveBeenCalledOnce();
		expect(onclose).not.toHaveBeenCalled();
		expect(onchoose).not.toHaveBeenCalled();
	});

	it('ignores held-repeat Escape on protected dialogue', async () => {
		updatePreferences({ textSpeed: 'instant' });
		const { onadvance } = renderDialogue({
			...conversationDialogue,
			canClose: false
		});
		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });
		await expect.element(panel).toHaveFocus();

		await userEvent.keyboard('{Escape}');
		expect(onadvance).toHaveBeenCalledOnce();

		// The held key's auto-repeat arrives on window (userEvent cannot emit
		// repeats): it must neither advance again nor re-open handling.
		const repeat = new KeyboardEvent('keydown', {
			key: 'Escape',
			repeat: true,
			bubbles: true,
			cancelable: true
		});
		window.dispatchEvent(repeat);

		expect(onadvance).toHaveBeenCalledOnce();
	});

	it('mirrors Enter on a protected choice: Escape reveals, then confirms the selected row', async () => {
		// Ruling pin (dual final review): a protected choice session cannot
		// arise in current story content — scenes are mode 'system' with no
		// choices, and every quest-advancing NPC branch is a multi-line
		// conversation. The spec binds Escape on protected dialogue to Enter's
		// behavior, and Enter on a choice confirms the selected row, so Escape
		// does the same; this test pins that ruling instead of inventing a
		// different Escape semantics for an unreachable state.
		updatePreferences({ textSpeed: 'normal' });
		const { onchoose, onclose, onadvance } = renderDialogue({ canClose: false });
		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });
		await expect.element(panel).toHaveFocus();

		// Mid-reveal: Escape reveals like Enter, never closes.
		await userEvent.keyboard('{Escape}');
		expect(onclose).not.toHaveBeenCalled();
		expect(onadvance).not.toHaveBeenCalled();
		expect(onchoose).not.toHaveBeenCalled();

		// A fresh press confirms the gilded row — exactly what Enter does.
		await userEvent.keyboard('{Escape}');
		expect(onchoose).toHaveBeenCalledOnce();
		expect(onchoose).toHaveBeenCalledWith('quest:thin-village-slimes');
		expect(onclose).not.toHaveBeenCalled();
		expect(onadvance).not.toHaveBeenCalled();
	});

	it('closes a fallback notice with Escape', async () => {
		const { onadvance, onclose } = renderDialogue({
			...conversationDialogue,
			id: 'fallback:Traveler:fallback-line',
			npcId: null,
			speaker: 'Traveler',
			mode: 'system',
			canClose: true
		});
		const panel = page.getByRole('dialog', { name: 'Traveler' });
		await expect.element(panel).toHaveFocus();

		await userEvent.keyboard('{Escape}');

		expect(onclose).toHaveBeenCalledOnce();
		expect(onadvance).not.toHaveBeenCalled();
	});

	it('hides the Close action for protected dialogue', async () => {
		const { onclose } = renderDialogue({ ...conversationDialogue, canClose: false });
		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });
		await expect.element(panel).toHaveFocus();

		expect(panel.element().querySelectorAll('.jrpg-dialogue-action')).toHaveLength(1);
		expect(panel.element().querySelector('.jrpg-dialogue-action')!.textContent).toContain('Next');
		expect(onclose).not.toHaveBeenCalled();
	});

	it('traps Tab inside the panel instead of escaping to controls behind it', async () => {
		renderDialogue(conversationDialogue);
		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });
		const next = panel.getByRole('button', { name: 'Next' });
		const close = panel.getByRole('button', { name: 'Close' });

		await expect.element(panel).toHaveFocus();

		// Shift+Tab from the initially-focused panel wraps to the LAST control
		// instead of escaping behind the aria-modal surface.
		await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
		await expect.element(close).toHaveFocus();

		// Panel → Next → Close → wraps back to Next; Shift+Tab reverses.
		await userEvent.keyboard('{Tab}');
		await expect.element(next).toHaveFocus();
		await userEvent.keyboard('{Tab}');
		await expect.element(close).toHaveFocus();
		await userEvent.keyboard('{Tab}');
		await expect.element(next).toHaveFocus();
		await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
		await expect.element(close).toHaveFocus();
	});

	it('exposes the aria-modal dialogue contract', async () => {
		renderDialogue(conversationDialogue);

		await expect
			.element(page.getByRole('dialog', { name: 'Guild Master Arlen' }))
			.toHaveAttribute('aria-modal', 'true');
	});

	it('shows no browser focus outline on the focused dialogue root', async () => {
		await userEvent.keyboard('{Tab}');
		renderDialogue(conversationDialogue);

		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });
		await expect.element(panel).toHaveFocus();

		expect(getComputedStyle(panel.element() as HTMLElement).outlineStyle).toBe('none');
	});

	it('keeps an obvious focus indicator on dialogue actions and choices', async () => {
		renderDialogue();
		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });
		await expect.element(panel).toHaveFocus();

		await userEvent.keyboard('{Enter}');
		const firstChoice = panel.getByRole('button', { name: 'Thin Village Slimes' });
		await expect.element(firstChoice).toBeEnabled();
		await userEvent.keyboard('{Tab}');
		await expect.element(firstChoice).toHaveFocus();
		await expect.element(firstChoice).toHaveAttribute('data-selected', 'true');
		expect(getComputedStyle(firstChoice.element() as HTMLElement).outlineStyle).toBe('solid');

		const next = panel.getByRole('button', { name: 'Next' });
		await userEvent.keyboard('{Tab}{Tab}');
		await expect.element(next).toHaveFocus();
		expect(getComputedStyle(next.element() as HTMLElement).outlineStyle).toBe('solid');
	});

	it('keeps the dialogue composition anchored to the lower plaza like the mockup', async () => {
		// Earlier focus/click steps can leave the window scrolled; the dialog is
		// absolutely positioned in the document, so measurements need origin.
		window.scrollTo(0, 0);
		renderDialogue({ npcId: 'mira', speaker: 'Mira' });

		const dialogPanel = page.getByRole('dialog', { name: 'Mira' }).element();
		const bust = dialogPanel.querySelector('.jrpg-dialogue-bust');
		const bar = dialogPanel.querySelector('.jrpg-dialogue-bar');
		expect(bust).not.toBeNull();
		expect(bar).not.toBeNull();

		const panelBounds = dialogPanel.getBoundingClientRect();
		const bustBounds = bust!.getBoundingClientRect();
		const barBounds = bar!.getBoundingClientRect();

		expect(panelBounds.bottom).toBeGreaterThan(window.innerHeight - 48);
		// Mockup insets: 44px side gutters, bust card flush-left of the bar.
		expect(bustBounds.left).toBeGreaterThanOrEqual(36);
		expect(bustBounds.right).toBeLessThan(barBounds.left);
		expect(barBounds.right).toBeGreaterThan(window.innerWidth - 56);
		// Name plate overlaps the bar's top edge like the mockup pill.
		const plate = dialogPanel.querySelector('.jrpg-dialogue-speaker');
		expect(plate).not.toBeNull();
		const plateBounds = plate!.getBoundingClientRect();
		expect(plateBounds.top).toBeLessThan(barBounds.top);
		expect(plateBounds.bottom).toBeGreaterThan(barBounds.top);
	});

	it('renders the neutral bust for the session npc id', async () => {
		renderDialogue({ npcId: 'mira', speaker: 'Mira' });

		const bustImage = page.getByRole('img', { name: 'Mira, dialogue portrait' });
		await expect.element(bustImage).toBeVisible();
		expect(bustImage.element().getAttribute('src')).toBe(
			'/game/assets/heroic-ui/busts/shopkeeper.png'
		);
	});

	it.each([
		['Grik', 'Grik', '/game/assets/heroic-ui/grik-portrait.png'],
		['Borak', 'Borak', '/game/assets/heroic-ui/busts/borak.png'],
		['', 'Drogg', '/game/assets/heroic-ui/busts/drogg.png'],
		['A voice', 'Drogg', '/game/assets/heroic-ui/busts/drogg.png']
	])('shows who is speaking, or the NPC, for the speaker "%s"', async (speaker, name, src) => {
		renderDialogue({ npcId: 'dream-drogg-rise', speaker });

		const image = page.getByRole('img', { name: `${name}, dialogue portrait` });
		await expect.element(image).toBeVisible();
		expect(image.element().getAttribute('src')).toBe(src);
		await expect.element(page.getByRole('dialog', { name: speaker || 'Narration' })).toBeVisible();
	});

	it('seats Grik on the same card as the busts, fitted whole on its floor', async () => {
		renderDialogue({ npcId: 'dream-drogg-rise', speaker: 'Grik' });

		const image = page.getByRole('img', { name: 'Grik, dialogue portrait' });
		await expect.element(image).toBeVisible();
		const style = getComputedStyle(image.element());
		expect(style.objectFit).toBe('contain');
		expect(style.objectPosition).toBe('50% 100%');
		const card = image.element().parentElement!.getBoundingClientRect();
		expect(card.width / card.height).toBeCloseTo(15 / 18, 1);
	});

	it('renders no bust for NPCs outside the neutral bust map', async () => {
		renderDialogue({ npcId: 'villager-lynn' });

		// Unsupported NPCs render no bust rather than guessing from the speaker string.
		expect(
			page
				.getByRole('dialog', { name: 'Guild Master Arlen' })
				.element()
				.querySelector('.jrpg-dialogue-bust')
		).toBeNull();
	});

	it('renders the gilded choice column above the bar like the mockup', async () => {
		// Mockup canvas: the composition claims are exact at 1440x900.
		page.viewport(1440, 900);
		await vi.waitFor(() => {
			expect(window.innerWidth).toBe(1440);
		});
		try {
			window.scrollTo(0, 0);
			renderDialogue();

			const dialogPanel = page.getByRole('dialog', { name: 'Guild Master Arlen' }).element();
			const bar = dialogPanel.querySelector('.jrpg-dialogue-bar');
			const choices = dialogPanel.querySelector('.jrpg-dialogue-choices');
			const firstRow = dialogPanel.querySelector('.jrpg-dialogue-choice');
			expect(choices).not.toBeNull();
			expect(firstRow).not.toBeNull();

			const panelBounds = dialogPanel.getBoundingClientRect();
			const barBounds = bar!.getBoundingClientRect();
			const choicesBounds = choices!.getBoundingClientRect();
			const rowBounds = firstRow!.getBoundingClientRect();

			// Mockup: column bottom sits 270px above the viewport floor with the
			// panel floor at 40px -> 230px above the panel floor. The full source
			// artboard keeps the column inside its 44px right gutter.
			expect(panelBounds.bottom - choicesBounds.bottom).toBeCloseTo(230, -1);
			expect(choicesBounds.right).toBeCloseTo(panelBounds.right, 0);
			expect(choicesBounds.right).toBeLessThan(window.innerWidth);
			expect(choicesBounds.bottom).toBeLessThan(barBounds.top);
			// Decorative column carries the full 23rem (368px) visual row
			// (sub-percent rendering drift tolerated).
			expect(choicesBounds.width).toBeLessThanOrEqual(368.5);
			expect(choicesBounds.width).toBeGreaterThan(356);
			// The button hitbox stops flush inside the viewport so the row stays
			// clickable under the shell's overflow: clip.
			expect(rowBounds.right).toBeLessThanOrEqual(window.innerWidth);
			expect(rowBounds.left).toBeGreaterThanOrEqual(0);
			// The whole 23rem row stays visible and clickable.
			expect(rowBounds.width).toBeLessThanOrEqual(368.5);
			expect(rowBounds.width).toBeGreaterThan(356);
		} finally {
			page.viewport(414, 730);
		}
	});

	it('keeps every choice row inside a 640×360 viewport with three choices', async () => {
		// Quest-detail accept flows render three rows; the short-viewport
		// fallback must keep them all on-screen — the shell's overflow: clip
		// makes any off-viewport rect unreachable (Playwright click hangs).
		await page.viewport(640, 360);
		try {
			window.scrollTo(0, 0);
			const renderDialogueReturn = renderDialogue({
				choices: [
					{ id: 'quest:accept', label: 'Accept the Commission', kind: 'trade' },
					{ id: 'quest:ask', label: 'Ask About the Ruins', kind: 'ask' },
					{ id: 'close', label: 'Leave', kind: 'leave' }
				]
			});
			const { onchoose } = renderDialogueReturn;

			const dialogPanel = page.getByRole('dialog', { name: 'Guild Master Arlen' }).element();
			// Settle the entrance animation so the rects below are the at-rest
			// composition the real pointer flow sees.
			await vi.waitFor(() => {
				expect(dialogPanel.getAnimations().every(({ playState }) => playState === 'finished')).toBe(
					true
				);
			});

			const rows = [...dialogPanel.querySelectorAll('.jrpg-dialogue-choice')];
			expect(rows).toHaveLength(3);
			const panelRect = dialogPanel.getBoundingClientRect();
			const lineRect = dialogPanel.querySelector('.jrpg-dialogue-line')!.getBoundingClientRect();
			for (const [index, row] of rows.entries()) {
				const rect = row.getBoundingClientRect();
				expect(rect.height, `row ${index}`).toBeGreaterThan(0);
				expect(rect.top, `row ${index}`).toBeGreaterThanOrEqual(0);
				expect(rect.bottom, `row ${index}`).toBeLessThanOrEqual(360);
				expect(rect.left, `row ${index}`).toBeGreaterThanOrEqual(0);
				expect(rect.right, `row ${index}`).toBeLessThanOrEqual(640);
				// The compacted column must clear the panel box AND the prose
				// area by ≥8px — wrapped lines previously grew the bottom-anchored
				// panel up into the column and intercepted its pointer events.
				expect(rect.bottom, `row ${index} clears panel`).toBeLessThanOrEqual(panelRect.top - 8);
				expect(rect.bottom, `row ${index} clears line`).toBeLessThanOrEqual(lineRect.top - 8);
			}

			// A real hit-tested click must land on the choice, not the prose.
			await page
				.getByRole('dialog', { name: 'Guild Master Arlen' })
				.getByRole('button', { name: 'Accept the Commission' })
				.click();
			expect(onchoose).toHaveBeenCalledWith('quest:accept');
		} finally {
			page.viewport(414, 730);
		}
	});

	it('keeps wrapped multi-line prose clear of the compacted choice column at 640×360', async () => {
		// Regression: at ≤500px heights Oren's shop offer wrapped to several
		// lines in the 640×360 gate viewport, and the bottom-anchored bar grew
		// upward until .jrpg-dialogue-line sat under the choice column — every
		// click failed with "line intercepts pointer events".
		await page.viewport(640, 360);
		try {
			window.scrollTo(0, 0);
			const { onchoose } = renderDialogue({
				line: 'Steel holds when the hand behind it does. Take what fits, and keep it dry.',
				choices: [{ id: 'shop', label: 'Shop', kind: 'trade' }]
			});

			const dialogPanel = page.getByRole('dialog', { name: 'Guild Master Arlen' }).element();
			await vi.waitFor(() => {
				expect(dialogPanel.getAnimations().every(({ playState }) => playState === 'finished')).toBe(
					true
				);
			});

			const panelRect = dialogPanel.getBoundingClientRect();
			const lineRect = dialogPanel.querySelector('.jrpg-dialogue-line')!.getBoundingClientRect();
			const rowRect = dialogPanel.querySelector('.jrpg-dialogue-choice')!.getBoundingClientRect();
			expect(rowRect.bottom).toBeLessThanOrEqual(panelRect.top - 8);
			expect(rowRect.bottom).toBeLessThanOrEqual(lineRect.top - 8);

			await page
				.getByRole('dialog', { name: 'Guild Master Arlen' })
				.getByRole('button', { name: 'Shop' })
				.click();
			expect(onchoose).toHaveBeenCalledWith('shop');
		} finally {
			page.viewport(414, 730);
		}
	});

	it('fits every proving-morning line and keeps Next inside the panel at supported narrow sizes', async () => {
		// The compact panel (max-height ≤ 500px) caps the prose at ~4 wrapped
		// lines with overflow: hidden, so a proving-morning line that wraps past
		// the cap is silently unreadable at the 640×360 gate viewport. Render
		// the real lines straight from the generated story catalog in every layout
		// the beat uses: portrait-free scenes and each busted NPC conversation.
		interface CatalogLine {
			text: string;
		}
		interface CatalogBranch {
			beatId: string;
			lines: CatalogLine[];
		}
		interface CatalogNpcDialogue {
			npcId: string;
			branches: CatalogBranch[];
		}
		interface CatalogScene {
			id: string;
			beatId: string;
			lines: CatalogLine[];
		}
		interface CatalogEntry {
			locale: Locale;
			scenes: CatalogScene[];
			npcDialogues: CatalogNpcDialogue[];
		}
		const provingMorningBeatId = 'prologue.proving-morning';
		const catalogs = morningCatalog as CatalogEntry[];
		const morningLines = catalogs.flatMap((catalog) => [
			...catalog.scenes
				.filter((scene) => scene.beatId === provingMorningBeatId)
				.flatMap((scene) =>
					scene.lines.map((line, lineIndex) => ({
						locale: catalog.locale,
						npcId: null as string | null,
						source: scene.id,
						text: line.text,
						lineIndex,
						lineCount: scene.lines.length
					}))
				),
			...catalog.npcDialogues.flatMap((npcDialogue) =>
				npcDialogue.branches
					.filter((branch) => branch.beatId === provingMorningBeatId)
					.flatMap((branch) =>
						branch.lines.map((line, lineIndex) => ({
							locale: catalog.locale,
							npcId: npcDialogue.npcId,
							source: npcDialogue.npcId,
							text: line.text,
							lineIndex,
							lineCount: branch.lines.length
						}))
					)
			)
		]);
		const locales = [...new Set(morningLines.map((entry) => entry.locale))];
		expect(locales).toEqual(['en', 'zh-Hant', 'ja']);
		const morningNpcIds = [
			...new Set(morningLines.flatMap((line) => (line.npcId === null ? [] : [line.npcId])))
		];
		expect(morningNpcIds).toEqual(expect.arrayContaining(['mott-hearth', 'drogg-door']));

		// Production font metrics only: load the faces covering every glyph the
		// three locales use (the setup sample covers far fewer characters).
		const glyphUnion = [...new Set(morningLines.flatMap(({ text }) => [...text]))].join('');
		await document.fonts.load('500 16px "Zen Maru Gothic"', glyphUnion);
		await document.fonts.load('500 16px "Chiron GoRound TC Variable"', glyphUnion);

		await updatePreferences({ textSpeed: 'instant' });
		try {
			for (const viewport of [
				{ width: 640, height: 360 },
				{ width: 640, height: 600 },
				{ width: 800, height: 600 }
			]) {
				await page.viewport(viewport.width, viewport.height);
				window.scrollTo(0, 0);
				for (const locale of locales) {
					setActiveLocale(locale);
					for (const npcId of [null, ...morningNpcIds] as Array<string | null>) {
						const lines = morningLines.filter(
							(line) => line.locale === locale && line.npcId === npcId
						);
						expect(lines.length, `${locale} ${npcId ?? 'scene'} morning lines`).toBeGreaterThan(0);
						const { unmount, rerender } = render(DialoguePanel, {
							props: {
								dialogue: {
									...dialogue,
									npcId,
									line: lines[0]!.text,
									lineIndex: lines[0]!.lineIndex,
									lineCount: lines[0]!.lineCount,
									mode: 'conversation',
									choices: [],
									canClose: false
								},
								onadvance: () => {},
								onclose: () => {},
								onchoose: () => {}
							}
						});
						const dialogPanel = document.querySelector<HTMLDialogElement>('.jrpg-dialogue-panel');
						const proseBox = document.querySelector<HTMLElement>('.jrpg-dialogue-line');
						await vi.waitFor(() => expect(proseBox?.textContent).toBe(lines[0]!.text));
						// One mount per layout: rerendering still exercises the real prop path
						// without paying for hundreds of component mounts.
						for (const line of lines) {
							await rerender({
								dialogue: {
									...dialogue,
									npcId,
									line: line.text,
									lineIndex: line.lineIndex,
									lineCount: line.lineCount,
									mode: 'conversation',
									choices: [],
									canClose: false
								}
							});
							// overflow: hidden must not swallow a wrapped line: the rendered
							// prose may fill the compact cap but never exceed it.
							expect(
								proseBox!.scrollHeight,
								`${locale}: ${line.source} (${npcId ?? 'scene'}) must not clip at ${viewport.width}×${viewport.height}: ${line.text}`
							).toBeLessThanOrEqual(proseBox!.clientHeight);
							const nextButton = dialogPanel!.querySelector<HTMLElement>(
								'[data-focus-id="dialogue-next"]'
							)!;
							const panelRect = dialogPanel!.getBoundingClientRect();
							const nextRect = nextButton.getBoundingClientRect();
							expect(
								nextRect.right,
								`${locale}: ${line.source} (${npcId ?? 'scene'}) line ${line.lineIndex + 1}/${line.lineCount} must keep Next inside the panel at ${viewport.width}×${viewport.height}`
							).toBeLessThanOrEqual(panelRect.right);
						}
						unmount();
					}
				}
			}
		} finally {
			await updatePreferences({ textSpeed: 'normal' });
			await page.viewport(414, 730);
		}
	});

	it('renders per-kind leading icons like the mockup glyph list', async () => {
		renderDialogue({
			choices: [
				{ id: 'shop', label: 'Trade', kind: 'trade' },
				{ id: 'ask', label: 'Ask about the road', kind: 'ask' },
				{ id: 'close', label: 'Leave', kind: 'leave' },
				{ id: 'mystery', label: 'Mystery' }
			]
		});

		const rows = [
			...page
				.getByRole('dialog', { name: 'Guild Master Arlen' })
				.element()
				.querySelectorAll('.jrpg-dialogue-choice')
		];
		expect(rows.map((row) => row.getAttribute('data-kind'))).toEqual([
			'trade',
			'ask',
			'leave',
			'ask'
		]);
		for (const row of rows) {
			expect(row.querySelector('svg')).not.toBeNull();
		}
	});

	it('applies the gilded selected treatment to the first choice row', async () => {
		renderDialogue();
		const rows = [
			...page
				.getByRole('dialog', { name: 'Guild Master Arlen' })
				.element()
				.querySelectorAll('.jrpg-dialogue-choice')
		];

		// Mockup: the first row renders pre-selected (cream-gold, dark text).
		expect(rows[0]?.getAttribute('data-selected')).toBe('true');
		expect(rows[1]?.getAttribute('data-selected')).toBe('false');
		const style = getComputedStyle(rows[0]!);
		expect(style.backgroundImage).toContain('rgb(255, 246, 220)');
		expect(style.color).toBe('rgb(90, 61, 8)');
	});

	it('activates the gilded selection — not hardcoded row 0 — on panel Enter', async () => {
		const { onchoose } = renderDialogue();
		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });
		await expect.element(panel).toHaveFocus();

		// Hovering row 2 moves the gild AND the DOM focus: the shared arrow/pad
		// grid resolves moves from the focused element's data-focus-id, so the
		// cursor has to follow the pointer instead of restarting at row 0.
		const secondChoice = page.getByRole('button', { name: 'Close' }).first();
		await userEvent.hover(secondChoice);
		expect(secondChoice.element().getAttribute('data-selected')).toBe('true');
		await expect.element(secondChoice).toHaveFocus();

		await userEvent.keyboard('{Enter}');
		expect(onchoose).toHaveBeenCalledOnce();
		expect(onchoose).toHaveBeenCalledWith('close');
		expect(onchoose).not.toHaveBeenCalledWith('quest:thin-village-slimes');
	});

	it('skips the reveal with Enter on a choice line and never confirms an auto-repeat', async () => {
		updatePreferences({ textSpeed: 'normal' });
		const { onchoose } = renderDialogue();
		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });
		await expect.element(panel).toHaveFocus();

		const choice = page.getByRole('button', { name: 'Thin Village Slimes' });
		await expect.element(choice).toBeDisabled();

		// First press skips the typewriter reveal (mirrors Next / pad A)...
		await userEvent.keyboard('{Enter}');
		await expect.element(choice).toBeEnabled();
		expect(onchoose).not.toHaveBeenCalled();

		// ...while a held key's auto-repeat must not confirm the row.
		panel
			.element()
			.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, repeat: true }));
		expect(onchoose).not.toHaveBeenCalled();

		// A fresh press confirms the gilded row.
		await userEvent.hover(choice);
		await userEvent.keyboard('{Enter}');
		expect(onchoose).toHaveBeenCalledWith('quest:thin-village-slimes');
	});

	it('keeps the revealed line and enabled choices when the same line republishes as a new object', async () => {
		// HUD publishes rebuild the dialogue object every frame (walking, fog
		// reveals, hits). A new object carrying the same id + lineIndex must not
		// restart the typewriter or re-disable the choices.
		updatePreferences({ textSpeed: 'normal' });
		const { rerender } = render(DialoguePanel, {
			props: {
				dialogue: { ...dialogue },
				onadvance: vi.fn(),
				onclose: vi.fn(),
				onchoose: vi.fn()
			}
		});

		// First confirm press completes the reveal instead of advancing.
		await page.getByRole('button', { name: 'Next' }).click();
		const line = page
			.getByRole('dialog', { name: 'Guild Master Arlen' })
			.element()
			.querySelector('.jrpg-dialogue-line')!;
		expect(line.textContent).toBe('Choose the Guild work you want to review.');
		await expect.element(page.getByRole('button', { name: 'Thin Village Slimes' })).toBeEnabled();

		await rerender({ dialogue: { ...dialogue } });

		expect(line.textContent).toBe('Choose the Guild work you want to review.');
		await expect.element(page.getByRole('button', { name: 'Thin Village Slimes' })).toBeEnabled();
	});

	it('resets the gilded selection to the first row in a new choice session', async () => {
		const onadvance = vi.fn();
		const onclose = vi.fn();
		const onchoose = vi.fn();
		const { rerender } = render(DialoguePanel, {
			props: { dialogue: { ...dialogue }, onadvance, onclose, onchoose }
		});

		// Choosing a non-first row leaves the cursor on it within the session...
		await userEvent.hover(page.getByRole('button', { name: 'Close' }).first());
		expect(
			page
				.getByRole('dialog', { name: 'Guild Master Arlen' })
				.element()
				.querySelectorAll('.jrpg-dialogue-choice')[1]
				?.getAttribute('data-selected')
		).toBe('true');

		// ...but the next choice step (new dialogue id, still choice mode)
		// gilds the first row again like the mockup.
		await rerender({ dialogue: { ...dialogue, id: 'npc:guild-master:quest-detail' } });

		const rows = page
			.getByRole('dialog', { name: 'Guild Master Arlen' })
			.element()
			.querySelectorAll('.jrpg-dialogue-choice');
		expect(rows[0]?.getAttribute('data-selected')).toBe('true');
		expect(rows[1]?.getAttribute('data-selected')).toBe('false');
	});

	it('uses the JRPG dialogue frame class', async () => {
		renderDialogue();

		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' }).element();

		expect(panel.classList.contains('jrpg-dialogue-panel')).toBe(true);
	});

	it.each([
		['Enter', '{Enter}'],
		['Space', '{Space}']
	])(
		'selects the focused second choice with %s without leaking keydown to the window',
		async (_label, key) => {
			const { onchoose } = renderDialogue();
			const onWindowKeydown = vi.fn();
			const secondChoice = page.getByRole('button', { name: 'Close' }).first();

			window.addEventListener('keydown', onWindowKeydown);
			try {
				secondChoice.element().focus();
				await expect.element(secondChoice).toHaveFocus();
				await userEvent.keyboard(key);

				expect(onchoose).toHaveBeenCalledOnce();
				expect(onchoose).toHaveBeenCalledWith('close');
				expect(onchoose).not.toHaveBeenCalledWith('quest:thin-village-slimes');
				expect(onWindowKeydown).not.toHaveBeenCalled();
			} finally {
				window.removeEventListener('keydown', onWindowKeydown);
			}
		}
	);

	it('exposes the close choice by visible accessible name and emits its choice id', async () => {
		const { onchoose, onclose } = renderDialogue();
		const closeChoices = page.getByRole('button', { name: 'Close' });

		expect(closeChoices.elements()).toHaveLength(2);
		await closeChoices.first().click();

		expect(onchoose).toHaveBeenCalledOnce();
		expect(onchoose).toHaveBeenCalledWith('close');
		expect(onclose).not.toHaveBeenCalled();
	});

	it('renders Close and Next from the active locale messages', async () => {
		setDialogueLabels('Dismiss', 'Advance');
		renderDialogue(conversationDialogue);

		await expect.element(page.getByRole('button', { name: 'Dismiss' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Advance' })).toBeVisible();
	});

	it('renders the full line immediately at instant speed and advances on the first confirm', async () => {
		const { onadvance } = renderDialogue(conversationDialogue);
		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });

		await expect.element(panel).toHaveFocus();
		expect(panel.element().querySelector('.jrpg-dialogue-line')?.textContent).toBe(
			conversationDialogue.line
		);

		await userEvent.keyboard('{Enter}');
		expect(onadvance).toHaveBeenCalledOnce();
	});

	it('reveals the line progressively and completes it on the first confirm at slow speed', async () => {
		updatePreferences({ textSpeed: 'slow' });
		const { onadvance } = renderDialogue(conversationDialogue);
		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });
		const line = panel.element().querySelector('.jrpg-dialogue-line')!;

		await expect.element(panel).toHaveFocus();
		// Mid-typewriter: partial render, first confirm completes without advancing.
		expect(line.textContent!.length).toBeLessThan(conversationDialogue.line.length);

		await userEvent.keyboard('{Enter}');
		expect(line.textContent).toBe(conversationDialogue.line);
		expect(onadvance).not.toHaveBeenCalled();

		await userEvent.keyboard('{Enter}');
		expect(onadvance).toHaveBeenCalledOnce();
	});

	it('announces the full line to screen readers even mid-typewriter', async () => {
		updatePreferences({ textSpeed: 'slow' });
		renderDialogue(conversationDialogue);
		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });

		await expect.element(panel).toHaveFocus();
		// Mid-reveal: the visible line is partial, the live status is not.
		expect(panel.element().querySelector('.jrpg-dialogue-line')!.textContent!.length).toBeLessThan(
			conversationDialogue.line.length
		);
		const status = panel.element().querySelector('[role="status"]')!;
		expect(status.textContent).toBe(conversationDialogue.line);
	});

	it('keeps choices inert until the line fully reveals', async () => {
		updatePreferences({ textSpeed: 'slow' });
		const { onchoose } = renderDialogue();
		const panel = page.getByRole('dialog', { name: 'Guild Master Arlen' });
		const firstChoice = page.getByRole('button', { name: 'Thin Village Slimes' });

		await expect.element(panel).toHaveFocus();
		expect(firstChoice.element()).toBeDisabled();

		// Enter at panel level is also inert mid-reveal...
		await userEvent.keyboard('{Enter}');
		expect(onchoose).not.toHaveBeenCalled();

		// ...and the choice unlocks only once the full line has rendered.
		await vi.waitFor(
			() => {
				expect(firstChoice.element()).toBeEnabled();
			},
			{ timeout: 4_000 }
		);

		await firstChoice.click();
		expect(onchoose).toHaveBeenCalledWith('quest:thin-village-slimes');
	});

	it('renders Japanese labels when the active locale is Japanese', async () => {
		setActiveLocale('ja');
		mockedSetActiveLocale.mockClear();
		renderDialogue(conversationDialogue);

		await expect.element(page.getByRole('button', { name: '閉じる' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: '次へ' })).toBeVisible();
	});

	it('applies a Japanese selection from the System screen language segments', async () => {
		render(GameShell);

		// Phaser mounts only after committing to a run from the Title screen.
		await page.getByRole('button', { name: /New Run/i }).click();
		await page.getByRole('button', { name: 'Menu' }).click();
		await page.getByRole('button', { name: 'System' }).click();

		const languageGroup = page.getByRole('group', { name: 'Language' });
		await expect.element(languageGroup).toBeVisible();

		await languageGroup.getByRole('button', { name: '日本語' }).click();

		expect(getActiveLocale()).toBe('ja');
	});

	it('opens a JRPG command box and keeps status in a field prompt', async () => {
		render(GameShell);
		emitHudState(createReadyHudState({ status: 'HP already full' }));

		await page.getByRole('button', { name: 'Menu' }).click();

		const commandBox = page.getByRole('region', { name: 'Command' });
		await expect.element(commandBox).toBeVisible();
		await expect.element(commandBox.getByRole('button', { name: 'Bag' })).toBeVisible();
		await expect
			.element(commandBox.getByRole('button', { name: 'Quest', exact: true }))
			.toBeVisible();
		await expect
			.element(commandBox.getByRole('button', { name: 'Save', exact: true }))
			.toBeVisible();
		// The mockup's grid-open composition shows no status pill; the live
		// region stays mounted but offscreen so status changes still announce
		// (Rest at full HP was silent — final-review finding 8).
		const status = page.getByRole('status', { name: 'Field status' }).element() as HTMLElement;
		expect(status.className).toContain('heroic-field-status-offscreen');

		await page.getByRole('button', { name: 'Menu' }).click();
		expect(page.getByRole('region', { name: 'Command' }).elements()).toHaveLength(0);
		await expect
			.element(page.getByRole('status', { name: 'Field status' }))
			.toHaveTextContent('HP already full');

		expect(document.getElementById('game-settings-panel')).toBeNull();
	});

	it('renders the Sundrop Meadows HUD clusters around the playfield', async () => {
		render(GameShell);
		emitHudState(
			createReadyHudState({
				quests: {
					main: {
						questId: 'prologue-proving-morning',
						title: 'The Proving Morning',
						status: 'active',
						description: 'Gather your gear and report to Borak.',
						objective: 'Talk to Old Mott by the hearth.',
						objectiveId: 'talk-to-mott',
						progress: { label: 'Spoke with Old Mott', current: 0, target: 1 },
						rewardSummary: '10 coins'
					},
					completed: [],
					total: 1
				}
			})
		);

		await expect.element(page.getByTestId('hud-minimap')).toHaveTextContent('Sundrop Meadows');
		await expect.element(page.getByTestId('hud-party-panel')).toHaveTextContent('Grik');
		await expect.element(page.getByTestId('hud-side-panel')).toHaveTextContent('30G');
		await expect
			.element(page.getByTestId('hud-side-panel'))
			.toHaveTextContent('The Proving Morning');
	});

	it('toggles the area map with the M key', async () => {
		render(GameShell);
		emitHudState(createReadyHudState());

		await userEvent.keyboard('m');

		const mapDialog = page.getByRole('dialog', { name: 'Sundrop Meadows map' });
		await expect.element(mapDialog).toBeVisible();

		await userEvent.keyboard('m');

		expect(document.querySelector('[role="dialog"][aria-label="Sundrop Meadows map"]')).toBeNull();
	});

	it('ignores the M shortcut during battle', async () => {
		render(GameShell);
		emitHudState(
			createReadyHudState({
				battle: {
					phase: 'active',
					summary: null,
					active: createBattleActive({ targetUnitId: null, enemies: [], heals: 0 })
				}
			})
		);

		await userEvent.keyboard('m');

		expect(document.querySelector('[role="dialog"][aria-label="Sundrop Meadows map"]')).toBeNull();
	});

	it('ignores the M shortcut while another overlay is open', async () => {
		render(GameShell);
		emitHudState(createReadyHudState());

		await page.getByRole('button', { name: 'Menu' }).click();
		await userEvent.keyboard('m');

		expect(document.querySelector('[role="dialog"][aria-label="Sundrop Meadows map"]')).toBeNull();
		await expect.element(page.getByRole('region', { name: 'Command' })).toBeVisible();
	});

	it('ignores the M shortcut when a modifier key is held', async () => {
		render(GameShell);
		emitHudState(createReadyHudState());

		await userEvent.keyboard('{Control>}m{/Control}');
		expect(document.querySelector('[role="dialog"][aria-label="Sundrop Meadows map"]')).toBeNull();

		await userEvent.keyboard('{Alt>}m{/Alt}');
		expect(document.querySelector('[role="dialog"][aria-label="Sundrop Meadows map"]')).toBeNull();

		await userEvent.keyboard('{Meta>}m{/Meta}');
		expect(document.querySelector('[role="dialog"][aria-label="Sundrop Meadows map"]')).toBeNull();

		await userEvent.keyboard('{Shift>}m{/Shift}');
		expect(document.querySelector('[role="dialog"][aria-label="Sundrop Meadows map"]')).toBeNull();
	});

	it('ignores repeated M keydown events', async () => {
		render(GameShell);
		emitHudState(createReadyHudState());

		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true, repeat: true }));

		expect(document.querySelector('[role="dialog"][aria-label="Sundrop Meadows map"]')).toBeNull();
	});

	it('ignores the M shortcut when an editable element is focused', async () => {
		render(GameShell);
		emitHudState(createReadyHudState());

		const input = document.createElement('input');
		input.type = 'text';
		document.body.appendChild(input);
		input.focus();

		window.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'm', bubbles: true, cancelable: true })
		);

		expect(document.querySelector('[role="dialog"][aria-label="Sundrop Meadows map"]')).toBeNull();

		input.remove();
	});

	it('opens the area map from the command menu and closes it', async () => {
		render(GameShell);
		emitHudState(createReadyHudState());

		await page.getByRole('button', { name: 'Menu' }).click();
		await page.getByRole('button', { name: 'Map' }).click();

		const mapDialog = page.getByRole('dialog', { name: 'Sundrop Meadows map' });
		await expect.element(mapDialog).toBeVisible();
		await expect.element(mapDialog.getByText("Hero's House")).toBeVisible();
		await expect.element(mapDialog.getByText('Investigate the Ruins')).toBeVisible();

		// Markers should have role="img" for assistive technology semantics.
		const heroMarker = mapDialog.getByRole('img', { name: "Hero's House" });
		await expect.element(heroMarker).toBeInTheDocument();

		expect(mapDialog.element().querySelector('[data-testid="area-map-svg"]')).not.toBeNull();
		expect(mapDialog.element().querySelector('[data-testid="area-map-player"]')).not.toBeNull();

		await mapDialog.getByRole('button', { name: 'Close' }).click();

		expect(document.querySelector('[role="dialog"][aria-label="Sundrop Meadows map"]')).toBeNull();
		const commandPanel = page.getByRole('region', { name: 'Command' });
		await expect.element(commandPanel).toBeVisible();
		await expect
			.element(commandPanel.getByRole('button', { name: 'Map', exact: true }))
			.toHaveFocus();
	});

	it('cycles keyboard focus through the area map markers and closes it with Escape', async () => {
		render(GameShell);
		emitHudState(createReadyHudState());

		await page.getByRole('button', { name: 'Menu' }).click();
		await page.getByRole('button', { name: 'Map' }).click();

		const mapDialog = page.getByRole('dialog', { name: 'Sundrop Meadows map' });
		await expect.element(mapDialog).toBeVisible();

		const closeButton = mapDialog.getByRole('button', { name: 'Close' });
		const heroMarker = mapDialog.getByLabelText("Hero's House");
		const ruinsMarker = mapDialog.getByLabelText('Investigate the Ruins');

		await expect.element(closeButton).toHaveFocus();

		// Tab walks Close -> first marker -> second marker -> wraps to Close.
		await userEvent.keyboard('{Tab}');
		await expect.element(heroMarker).toHaveFocus();
		await userEvent.keyboard('{Tab}');
		await expect.element(ruinsMarker).toHaveFocus();
		await userEvent.keyboard('{Tab}');
		await expect.element(closeButton).toHaveFocus();

		// Shift+Tab from Close wraps back to the last marker.
		await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
		await expect.element(ruinsMarker).toHaveFocus();

		await userEvent.keyboard('{Escape}');

		expect(document.querySelector('[role="dialog"][aria-label="Sundrop Meadows map"]')).toBeNull();
		const commandPanel = page.getByRole('region', { name: 'Command' });
		await expect.element(commandPanel).toBeVisible();
		await expect
			.element(commandPanel.getByRole('button', { name: 'Map', exact: true }))
			.toHaveFocus();
	});

	it('shows the selected marker name when a map marker is focused', async () => {
		render(GameShell);
		emitHudState(createReadyHudState());

		await page.getByRole('button', { name: 'Menu' }).click();
		await page.getByRole('button', { name: 'Map' }).click();

		const mapDialog = page.getByRole('dialog', { name: 'Sundrop Meadows map' });
		await expect.element(mapDialog).toBeVisible();

		await userEvent.keyboard('{Tab}'); // focuses the first marker (Hero's House)

		await expect
			.element(mapDialog.getByTestId('area-map-selected'))
			.toHaveTextContent("Selected: Hero's House");
	});

	it('clears the selected marker caption after closing and reopening with M', async () => {
		render(GameShell);
		emitHudState(createReadyHudState());

		await userEvent.keyboard('m');

		const mapDialog = page.getByRole('dialog', { name: 'Sundrop Meadows map' });
		await expect.element(mapDialog).toBeVisible();

		await userEvent.keyboard('{Tab}'); // focuses the first marker (Hero's House)
		await expect
			.element(mapDialog.getByTestId('area-map-selected'))
			.toHaveTextContent("Selected: Hero's House");

		await userEvent.keyboard('m'); // close
		expect(document.querySelector('[role="dialog"][aria-label="Sundrop Meadows map"]')).toBeNull();

		await userEvent.keyboard('m'); // reopen

		const reopened = page.getByRole('dialog', { name: 'Sundrop Meadows map' });
		await expect.element(reopened).toBeVisible();
		expect(reopened.getByTestId('area-map-selected').element().textContent?.trim()).toBe('');
	});

	it('keeps the command box above the dialogue-safe lower playfield', async () => {
		render(GameShell);
		emitHudState(createReadyHudState({ status: 'Ready' }));

		await page.getByRole('button', { name: 'Menu' }).click();

		const commandBounds = page
			.getByRole('region', { name: 'Command' })
			.element()
			.getBoundingClientRect();

		expect(commandBounds.bottom).toBeLessThan(window.innerHeight * 0.78);
	});

	it('keeps every command tile inside a wide short viewport (1000×360)', async () => {
		render(GameShell);
		emitHudState(createReadyHudState());

		// The Tauri window is resizable; widths above the old ≤720px gate are
		// equally valid at the 640×360 floor, so the short-height fallback must
		// be width-independent — the shell's overflow: clip makes any
		// off-viewport tile unreachable (Playwright click hangs).
		await page.viewport(1000, 360);
		try {
			await page.getByRole('button', { name: 'Menu' }).click();

			const grid = page.getByRole('region', { name: 'Command' }).element();
			const gridRect = grid.getBoundingClientRect();
			expect(gridRect.top).toBeGreaterThanOrEqual(0);
			expect(gridRect.bottom).toBeLessThanOrEqual(360);
			expect(gridRect.right).toBeLessThanOrEqual(1000);

			const tiles = [...grid.querySelectorAll<HTMLElement>('[data-focus-id^="field-cmd-"]')];
			expect(tiles).toHaveLength(8);
			for (const tile of tiles) {
				const rect = tile.getBoundingClientRect();
				expect(rect.height, tile.dataset.focusId).toBeGreaterThan(0);
				expect(rect.top, tile.dataset.focusId).toBeGreaterThanOrEqual(0);
				expect(rect.bottom, tile.dataset.focusId).toBeLessThanOrEqual(360);
				expect(rect.right, tile.dataset.focusId).toBeLessThanOrEqual(1000);
			}
		} finally {
			page.viewport(414, 730);
		}
	});

	it('renders inventory equipment badges with localized slot labels', async () => {
		render(GameShell);
		emitHudState(
			createReadyHudState({
				inventory: {
					consumables: [],
					equipment: [
						{
							itemId: 'training-sword',
							name: 'Training Sword',
							description: 'A reliable starter blade.',
							iconPath: '/game/assets/items/training-sword.png',
							slot: 'weapon',
							equipped: false,
							modifiers: { attack: 1 }
						}
					],
					keyItems: [],
					equipped: {
						weapon: null,
						head: null,
						body: null,
						hands: null,
						accessory: null
					}
				}
			})
		);

		await page.getByRole('button', { name: 'Menu' }).click();
		const inventoryButton = page.getByRole('button', { name: 'Bag' });
		await expect.element(inventoryButton).toBeEnabled();
		await inventoryButton.click();
		await page.getByRole('tab', { name: 'Gear' }).click();

		const equipmentTile = document.querySelector<HTMLElement>('[aria-label="Training Sword"]');
		expect(equipmentTile).not.toBeNull();
		const badgeLabels = Array.from(equipmentTile!.querySelectorAll('span'), (badge) =>
			badge.textContent?.trim()
		);

		expect(badgeLabels).toContain('Weapon');
		expect(badgeLabels).not.toContain('weapon');
	});

	it('uses the shared JRPG window frame for inventory and quest log overlays', async () => {
		render(GameShell);
		emitHudState(
			createReadyHudState({
				quests: {
					main: {
						questId: 'prologue-proving-morning',
						title: 'The Proving Morning',
						status: 'active',
						description: 'Gather your gear and report to Borak.',
						objective: 'Talk to Old Mott by the hearth.',
						objectiveId: 'talk-to-mott',
						progress: { label: 'Spoke with Old Mott', current: 0, target: 1 },
						rewardSummary: '10 coins'
					},
					completed: [],
					total: 1
				}
			})
		);

		await page.getByRole('button', { name: 'Menu' }).click();
		await page.getByRole('button', { name: 'Bag' }).click();

		// The bag migrated to the full-bleed Heroic surface with its category rail.
		const inventoryDialog = page.getByRole('dialog', { name: 'Inventory' }).element();
		expect(inventoryDialog.classList.contains('bag-screen')).toBe(true);
		expect(inventoryDialog.querySelector('.bag-rail')).not.toBeNull();
		expect(inventoryDialog.querySelector('[data-testid="inventory-worn"]')).not.toBeNull();

		await page.getByRole('button', { name: 'Close' }).click();
		await page.getByRole('button', { name: 'Quest', exact: true }).click();

		const questDialog = page.getByRole('dialog', { name: 'Quest Log' }).element();
		// The quest journal migrated to the full-bleed Heroic surface with its
		// roster rail and detail panel.
		expect(questDialog.classList.contains('quest-screen')).toBe(true);
		expect(questDialog.querySelector('.quest-rail')).not.toBeNull();
		expect(questDialog.querySelector('[data-testid="quest-detail"]')).not.toBeNull();
	});
});

describe('DialoguePanel layout report', () => {
	it('reports the boxes it draws over the field, and follows them as they change', async () => {
		const onlayout = vi.fn<(covers: ScreenCover[]) => void>();
		const props = { onadvance: vi.fn(), onclose: vi.fn(), onchoose: vi.fn(), onlayout };
		// One short line: a longer one grows the bar when its typing reaches a second row.
		const talk = { ...conversationDialogue, npcId: 'borak', speaker: 'Borak', line: 'Listen.' };
		const screen = render(DialoguePanel, { props: { ...props, dialogue: talk } });
		const reported = () => onlayout.mock.calls.at(-1)?.[0] ?? [];
		const barTop = () => document.querySelector('.jrpg-dialogue-bar')!.getBoundingClientRect().top;

		// Bar, speaker tag and bust; the offsets already skip the entrance slide.
		await vi.waitFor(() => expect(reported()).toHaveLength(3));
		await expect.poll(barTop).toBeCloseTo(reported()[0]!.top, 0);

		// Narration drops the speaker tag and the bust.
		await screen.rerender({
			dialogue: { ...conversationDialogue, npcId: null, speaker: '', line: 'Rain.' }
		});
		await vi.waitFor(() => expect(reported()).toHaveLength(1));

		// Choices stack above the bar and are reported too.
		await screen.rerender({ dialogue: { ...talk, mode: 'choice', choices: dialogue.choices } });
		await vi.waitFor(() => expect(reported()).toHaveLength(4));
		expect(reported()[3]!.top).toBeLessThan(reported()[0]!.top);
	});
});
