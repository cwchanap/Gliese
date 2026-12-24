import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

import '../../../app.css';
import { mainQuestIds } from '$lib/game/content/quests';
import { buildHudQuestState } from '$lib/game/core/quests';
import { questStateAt } from '$lib/game/core/quests.fixtures';
import { getQuestText } from '$lib/game/i18n/content';
import QuestJournal from '$lib/game/ui/QuestJournal.svelte';

describe('QuestJournal', () => {
	it('keeps the title on a phone screen when focus lands on Close', async () => {
		await page.viewport(390, 844);
		const quests = buildHudQuestState({ state: questStateAt('climb-to-the-ridge'), locale: 'en' });
		render(QuestJournal, { props: { open: true, quests, onClose: vi.fn(), onkeydown: vi.fn() } });

		const close = page.getByRole('button', { name: 'Close' });
		await expect.element(close).toBeVisible();
		// GameShell focuses Close when it opens the journal.
		(close.element() as HTMLElement).focus();

		const heading = page.getByRole('heading', { name: 'Quest Log' }).element();
		expect(heading.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
		expect(close.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(844);
	});

	const titles = mainQuestIds.map((questId) => getQuestText('en', questId)!.title);
	const rowText = () =>
		page
			.getByTestId('quest-progress-row')
			.elements()
			.map((row) => row.textContent!.replace(/\s+/g, ' ').trim());

	it('keeps the titles of chapters not reached yet to itself', async () => {
		await page.viewport(1280, 720);
		const quests = buildHudQuestState({ state: questStateAt('put-on-hunting-gear'), locale: 'en' });
		render(QuestJournal, { props: { open: true, quests, onClose: vi.fn(), onkeydown: vi.fn() } });

		await expect.element(page.getByTestId('quest-progress-row').first()).toBeVisible();
		const rows = rowText();
		expect(rows[0]).toContain(titles[0]);
		expect(rows[1]).toContain(titles[1]);
		for (const row of rows.slice(2)) {
			expect(row).toContain('??? Chapter not reached yet');
		}
		const dialog = page.getByRole('dialog').element().textContent!;
		for (const title of titles.slice(2)) {
			expect(dialog).not.toContain(title);
		}
	});

	it('leaks nothing of the morning while its quest is held off the HUD', async () => {
		await page.viewport(1280, 720);
		const morning = buildHudQuestState({
			state: questStateAt('put-on-hunting-gear'),
			locale: 'en'
		});
		render(QuestJournal, {
			props: {
				open: true,
				// What WorldHud publishes during the white-out out of the dream.
				quests: { ...morning, main: null },
				onClose: vi.fn(),
				onkeydown: vi.fn()
			}
		});

		await expect.element(page.getByTestId('quest-progress-row').first()).toBeVisible();
		expect(rowText().filter((row) => row.includes('???'))).toHaveLength(mainQuestIds.length - 1);
		const dialog = page.getByRole('dialog').element().textContent!;
		for (const title of titles.slice(1)) {
			expect(dialog).not.toContain(title);
		}
	});
});
