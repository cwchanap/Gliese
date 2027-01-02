import { describe, expect, it } from 'vitest';

import type { SfxKey } from '$lib/game/content/audio';
import type { RankEvent } from './battle';
import { battleSounds, type BattleSoundContext } from './battle-sounds';

const context: BattleSoundContext = {
	nerveBefore: 0,
	nerveAfter: 0,
	hasAlly: true,
	bigMoveLanding: false
};

const withContext = (over: Partial<BattleSoundContext>): BattleSoundContext => ({
	...context,
	...over
});

const soundsOf = (events: RankEvent[], over: Partial<BattleSoundContext> = {}): SfxKey[] =>
	battleSounds(events, withContext(over));

describe('battleSounds', () => {
	it('asks for every action its own sound', () => {
		expect(soundsOf([{ type: 'snare-set' }])).toEqual(['snare-set']);
		expect(soundsOf([{ type: 'held', unitId: 'forest-wolf:0' }])).toEqual(['snare-spring']);
		expect(
			soundsOf([
				{
					type: 'snare-broken',
					unitId: 'forest-wolf:0',
					spot: { side: 'theirs', lane: 0, rank: 'front' },
					heldBeast: true
				}
			])
		).toEqual(['snare-break']);
		expect(
			soundsOf([
				{
					type: 'snare-broken',
					unitId: 'sun-crest-captain:0',
					spot: { side: 'ours', lane: 1, rank: 'back' },
					heldBeast: false
				}
			])
		).toEqual(['snare-break']);
		expect(soundsOf([{ type: 'blocked', unitId: 'human-soldier:0' }])).toEqual(['shield-glance']);
		expect(soundsOf([{ type: 'throw', by: 'hero', unitId: 'forest-wolf:0' }])).toEqual([
			'hero-swing'
		]);
		expect(
			soundsOf([{ type: 'throw', by: 'ally', allyId: 'drogg', unitId: 'forest-wolf:0' }])
		).toEqual(['drogg-bow']);
		expect(
			soundsOf([{ type: 'foe-hit', unitId: 'forest-wolf:0', damage: 4, flank: false }])
		).toEqual(['hit']);
		expect(soundsOf([{ type: 'hero-hit', unitId: 'forest-wolf:0', damage: 12 }])).toEqual([
			'hero-hurt'
		]);
		expect(soundsOf([{ type: 'phase-two', unitId: 'boar-king:0' }])).toEqual(['boss-roar']);
		expect(soundsOf([{ type: 'foe-defeated', unitId: 'forest-wolf:0' }])).toEqual(['enemy-defeat']);
	});

	it('keeps Borak’s and Lirra’s own throws silent', () => {
		expect(
			soundsOf([{ type: 'throw', by: 'ally', allyId: 'borak', unitId: 'forest-wolf:0' }])
		).toEqual([]);
		expect(
			soundsOf([{ type: 'throw', by: 'ally', allyId: 'lirra', unitId: 'forest-wolf:0' }])
		).toEqual([]);
	});

	it('plays the captain’s roar on his last blow, and nothing for an ordinary strike', () => {
		expect(
			soundsOf([
				{
					type: 'strike',
					unitId: 'sun-crest-captain:0',
					spot: { side: 'ours', lane: 0, rank: 'front' },
					finisher: true
				}
			])
		).toEqual(['boss-roar']);
		expect(
			soundsOf([
				{ type: 'strike', unitId: 'forest-wolf:0', spot: { side: 'ours', lane: 0, rank: 'front' } }
			])
		).toEqual([]);
	});

	it('plays nothing for a windup, the outcome events, or an empty batch', () => {
		expect(soundsOf([{ type: 'windup', unitId: 'forest-wolf:0' }])).toEqual([]);
		expect(soundsOf([{ type: 'victory' }])).toEqual([]);
		expect(soundsOf([{ type: 'defeat' }])).toEqual([]);
		expect(soundsOf([])).toEqual([]);
	});

	it('calls Drogg’s rain and Lirra’s heal at the press, and Borak’s axe only at the landing', () => {
		// At the press the batch waits as one landing, so only the big-move event
		// itself is here: the call’s own sound is all that plays.
		expect(soundsOf([{ type: 'big-move', allyId: 'drogg', healed: 0 }])).toEqual([
			'drogg-arrow-rain'
		]);

		expect(soundsOf([{ type: 'big-move', allyId: 'lirra', healed: 80 }])).toEqual(['lirra-heal']);
		expect(soundsOf([{ type: 'big-move', allyId: 'borak', healed: 0 }])).toEqual([]);

		// On the landing the big move’s own sound stands in for the normal hit: the rain’s
		// and the slam’s foe-hits are silent, Borak’s axe lands, falls keep theirs.
		const landing: RankEvent[] = [
			{ type: 'big-move', allyId: 'drogg', healed: 0 },
			{ type: 'foe-hit', unitId: 'forest-wolf:0', damage: 40, flank: false },
			{ type: 'foe-hit', unitId: 'forest-wolf:1', damage: 40, flank: false }
		];
		expect(soundsOf(landing, { bigMoveLanding: true })).toEqual([]);

		const borakLanding: RankEvent[] = [
			{ type: 'big-move', allyId: 'borak', healed: 0 },
			{ type: 'foe-hit', unitId: 'forest-wolf:0', damage: 40, flank: false },
			{ type: 'foe-defeated', unitId: 'forest-wolf:0' }
		];
		expect(soundsOf(borakLanding, { bigMoveLanding: true })).toEqual(['borak-axe', 'enemy-defeat']);
	});

	it('plays one sound for several foes: an arrow rain on four foes is one rain and one fall', () => {
		const rain: RankEvent[] = [{ type: 'big-move', allyId: 'drogg', healed: 0 }];
		for (let foe = 0; foe < 4; foe += 1) {
			rain.push({ type: 'foe-hit', unitId: `forest-wolf:${foe}`, damage: 40, flank: false });
		}
		rain.push({ type: 'foe-defeated', unitId: 'forest-wolf:0' }, { type: 'victory' });

		// At the press: the call’s sound, the falls silent until the blow, victory where it is.
		expect(soundsOf([{ type: 'big-move', allyId: 'drogg', healed: 0 }])).toEqual([
			'drogg-arrow-rain'
		]);
		// At the landing: no hit for the rain’s own four foes, one fall sound, victory none.
		expect(soundsOf(rain, { bigMoveLanding: true })).toEqual(['enemy-defeat']);
	});

	it('plays one bow when two allies shoot in the same batch, and Borak stays silent', () => {
		const batch: RankEvent[] = [
			{ type: 'throw', by: 'ally', allyId: 'borak', unitId: 'forest-wolf:0' },
			{ type: 'throw', by: 'ally', allyId: 'drogg', unitId: 'forest-wolf:1' },
			{ type: 'throw', by: 'ally', allyId: 'drogg', unitId: 'forest-wolf:0' }
		];

		expect(soundsOf(batch)).toEqual(['drogg-bow']);
	});

	it('follows the batch’s event order and repeats no sound within it', () => {
		const batch: RankEvent[] = [
			{ type: 'throw', by: 'hero', unitId: 'forest-wolf:0' },
			{ type: 'foe-hit', unitId: 'forest-wolf:0', damage: 4, flank: false },
			{ type: 'blocked', unitId: 'human-soldier:0' },
			{ type: 'hero-hit', unitId: 'human-soldier:0', damage: 12 },
			{ type: 'foe-hit', unitId: 'human-soldier:1', damage: 4, flank: false }
		];

		expect(soundsOf(batch)).toEqual(['hero-swing', 'hit', 'shield-glance', 'hero-hurt']);
	});

	it('announces nerve-ready only when the nerve crosses the big-move price with an ally in the fight', () => {
		const hold: RankEvent[] = [{ type: 'held', unitId: 'forest-wolf:0' }];

		expect(soundsOf(hold, { nerveBefore: 2, nerveAfter: 3 })).toEqual([
			'snare-spring',
			'nerve-ready'
		]);
		expect(soundsOf(hold, { nerveBefore: 2, nerveAfter: 3, hasAlly: false })).toEqual([
			'snare-spring'
		]);
		expect(soundsOf(hold, { nerveBefore: 3, nerveAfter: 4 })).toEqual(['snare-spring']);
		expect(soundsOf(hold, { nerveBefore: 2, nerveAfter: 2 })).toEqual(['snare-spring']);
		expect(soundsOf([], { nerveBefore: 2, nerveAfter: 3 })).toEqual(['nerve-ready']);
	});
});
