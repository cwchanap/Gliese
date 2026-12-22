import { describe, expect, it } from 'vitest';
import { ambienceFor, battleMusicFor, musicFor, sceneSfx } from '$lib/game/content/audio';

const dream = { questId: 'prologue-dream-hunt', objectiveId: 'read-the-land' } as const;
const fog = { questId: 'prologue-dream-hunt', objectiveId: 'find-father-and-drogg' } as const;
const ending = { questId: 'prologue-dream-hunt', objectiveId: 'follow-the-fog' } as const;
const morning = { questId: 'prologue-proving-morning', objectiveId: null } as const;
const evening = { questId: 'prologue-hunters-name', objectiveId: 'hear-motts-tale' } as const;
const raid = { questId: 'prologue-raid', objectiveId: null } as const;
const shrine = { questId: 'prologue-escape', objectiveId: 'wake-in-the-shrine' } as const;
const ridge = { questId: 'prologue-escape', objectiveId: 'climb-to-the-ridge' } as const;
const finished = { questId: 'prologue-escape', objectiveId: null } as const;

describe('ambienceFor', () => {
	it('plays the calm village by day, silence at night, the fire after the raid, and the tunnel underground', () => {
		expect(ambienceFor('overworld', morning)).toBe('amb-village');
		expect(ambienceFor('hero-house', morning)).toBeNull();
		expect(ambienceFor('overworld', evening)).toBeNull();
		expect(ambienceFor('overworld', raid)).toBe('amb-raid');
		expect(ambienceFor('ruins-threshold', raid)).toBe('amb-tunnel');
	});
});

describe('musicFor', () => {
	it('follows the story indoors and out: the day, the hearth, then the raid', () => {
		expect(musicFor('overworld', morning)).toBe('bgm-day');
		expect(musicFor('hero-house', morning)).toBe('bgm-day');
		expect(musicFor('hero-house', evening)).toBe('bgm-hearth');
		expect(musicFor('overworld', evening)).toBe('bgm-hearth');
		expect(musicFor('overworld', raid)).toBe('bgm-raid');
		expect(musicFor('shrine-of-aurora-interior', shrine)).toBe('bgm-raid');
	});

	it('plays the tunnel in the ruins and for the escape up to the vow', () => {
		expect(musicFor('ruins-threshold', morning)).toBe('bgm-tunnel');
		expect(musicFor('ruins-core', ridge)).toBe('bgm-tunnel');
		expect(musicFor('overworld', ridge)).toBe('bgm-tunnel');
		expect(musicFor('overworld', finished)).toBe('bgm-tunnel');
	});
});

describe('the dream hunt', () => {
	it('plays no field music, and birds only until Father and Drogg are lost in the fog', () => {
		for (const progress of [dream, fog, ending]) {
			expect(musicFor('overworld', progress)).toBeNull();
		}
		expect(ambienceFor('overworld', dream)).toBe('amb-dream');
		expect(ambienceFor('overworld', fog)).toBeNull();
		expect(ambienceFor('overworld', ending)).toBeNull();
	});

	it('cues the horn and the charge on the ending scenes', () => {
		expect(sceneSfx['prologue.dream-horn']).toBe('war-horn');
		expect(sceneSfx['prologue.dream-charge']).toBe('dream-charge');
	});

	it('fights under the usual battle theme', () => {
		expect(battleMusicFor('forest-wolf')).toBe('bgm-battle');
	});
});

describe('battleMusicFor', () => {
	it('plays the boss theme only for the boar king', () => {
		expect(battleMusicFor('forest-wolf')).toBe('bgm-battle');
		expect(battleMusicFor('human-soldier')).toBe('bgm-battle');
		expect(battleMusicFor('sun-crest-captain')).toBe('bgm-battle');
		expect(battleMusicFor('boar-king')).toBe('bgm-boss');
	});
});
