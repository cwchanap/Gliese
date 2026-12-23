import { afterEach, describe, expect, it } from 'vitest';

import '../../../app.css';
import { setActiveLocale } from '$lib/game/i18n/store';

describe('document language', () => {
	afterEach(() => setActiveLocale('en'));

	it.each([
		['en', 'Zen Maru Gothic'],
		['ja', 'Zen Maru Gothic'],
		['zh-Hant', 'Chiron GoRound TC Variable']
	] as const)('follows the %s locale, with its display face', (locale, face) => {
		setActiveLocale(locale);

		expect(document.documentElement.lang).toBe(locale);
		const display = getComputedStyle(document.documentElement).getPropertyValue('--font-display');
		expect(display.split(',')[0]).toContain(face);
	});
});
