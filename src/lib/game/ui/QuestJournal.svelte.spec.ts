import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

import '../../../app.css';
import { buildHudQuestState } from '$lib/game/core/quests';
import { questStateAt } from '$lib/game/core/quests.fixtures';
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
});
