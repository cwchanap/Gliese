import { describe, expect, it } from 'vitest';

import { dreamLight, eveningLight, fogFor, lightingFor, raidLight } from './lighting';

describe('lightingFor', () => {
	it('keeps the proving day in plain daylight', () => {
		expect(
			lightingFor('overworld', { questId: 'prologue-trial-tracks', objectiveId: null })
		).toBeNull();
	});

	it('darkens the overworld for the evening and reddens it for the raid', () => {
		expect(
			lightingFor('overworld', { questId: 'prologue-hunters-name', objectiveId: 'go-to-sleep' })
		).toBe(eveningLight);
		expect(lightingFor('overworld', { questId: 'prologue-raid', objectiveId: null })).toBe(
			raidLight
		);
	});

	it('washes the dream hunt out, overworld only', () => {
		const dream = { questId: 'prologue-dream-hunt', objectiveId: 'face-the-wolf' } as const;

		expect(lightingFor('overworld', dream)).toBe(dreamLight);
		expect(lightingFor('hero-house', dream)).toBeNull();
	});

	it('leaves interiors as painted', () => {
		expect(lightingFor('hero-house', { questId: 'prologue-raid', objectiveId: null })).toBe(null);
	});
});

describe('fogFor', () => {
	const dream = (objectiveId: string) => ({ questId: 'prologue-dream-hunt', objectiveId }) as const;

	it('lies light through the dream hunt', () => {
		for (const objectiveId of ['catch-up-with-father', 'face-the-wolf', 'wake-drogg']) {
			expect(fogFor('overworld', dream(objectiveId))).toBe('light');
		}
	});

	it('lies thick from the search for Father and Drogg on', () => {
		expect(fogFor('overworld', dream('find-father-and-drogg'))).toBe('thick');
		expect(fogFor('overworld', dream('follow-the-fog'))).toBe('thick');
	});

	it('is gone after the dream, and indoors', () => {
		expect(
			fogFor('overworld', { questId: 'prologue-proving-morning', objectiveId: 'talk-to-mott' })
		).toBeNull();
		expect(fogFor('hero-house', dream('follow-the-fog'))).toBeNull();
	});
});
