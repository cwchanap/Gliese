import type { SfxKey } from '$lib/game/content/audio';
import { rankTuning } from './tuning';
import type { RankEvent } from './battle';

/** The little context a batch's sounds need: Nerve before and after the batch,
 * whether an ally is in the fight, and whether the batch is a big move's landing. */
export type BattleSoundContext = {
	nerveBefore: number;
	nerveAfter: number;
	hasAlly: boolean;
	/** True for the landing batch of a called big move: its own damage is silent,
	 * because the big move's sound stood in for the hit at the blow. */
	bigMoveLanding: boolean;
};

/**
 * The sounds one batch of fight events asks for, in event order, each sound once.
 * A big move called at a press plays Drogg's rain or Lirra's heal there and nothing
 * else; its landing plays Borak's axe and the falls, with the big move's own hits
 * silent. The start, victory, defeat, flee and potion sounds are not fight events,
 * so they stay wherever they are played today.
 */
export function battleSounds(events: readonly RankEvent[], context: BattleSoundContext): SfxKey[] {
	const keys = new Set<SfxKey>();
	const add = (key: SfxKey | null) => {
		if (key !== null) keys.add(key);
	};

	for (const event of events) {
		switch (event.type) {
			case 'snare-set':
				add('snare-set');
				break;
			case 'held':
				add('snare-spring');
				break;
			case 'snare-broken':
				add('snare-break');
				break;
			case 'blocked':
				add('shield-glance');
				break;
			case 'throw':
				if (event.by === 'hero') add('hero-swing');
				else if (event.allyId === 'drogg') add('drogg-bow');
				// Borak's and Lirra's own throws stay silent.
				break;
			case 'foe-hit':
				// A big move's own sound stands in for the normal hit sound.
				if (!context.bigMoveLanding) add('hit');
				break;
			case 'hero-hit':
				add('hero-hurt');
				break;
			case 'phase-two':
				add('boss-roar');
				break;
			case 'strike':
				// The captain's last blow roars; an ordinary strike stays silent.
				if (event.finisher === true) add('boss-roar');
				break;
			case 'foe-defeated':
				add('enemy-defeat');
				break;
			case 'big-move':
				if (context.bigMoveLanding) {
					// Borak's axe sounds when the blow lands; Drogg's and Lirra's
					// already sounded at the press.
					if (event.allyId === 'borak') add('borak-axe');
				} else if (event.allyId === 'drogg') add('drogg-arrow-rain');
				else if (event.allyId === 'lirra') add('lirra-heal');
				break;
			default:
				break;
		}
	}

	const price = rankTuning.nerve.bigMoveCost;
	if (context.nerveBefore < price && context.nerveAfter >= price && context.hasAlly) {
		keys.add('nerve-ready');
	}
	return [...keys];
}
