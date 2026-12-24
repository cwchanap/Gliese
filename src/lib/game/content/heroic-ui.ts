import { getNpcText } from '$lib/game/i18n/content';
import type { Locale } from '$lib/game/i18n/locales';
import { t, type MessageKey } from '$lib/game/i18n/translate';

/**
 * Heroic UI presentation metadata keyed by stable dialogue/NPC ids.
 * One neutral bust per NPC — no mood variants.
 */
const bust = (name: string) => `/game/assets/heroic-ui/busts/${name}.png`;

const DIALOGUE_BUSTS: Record<string, string> = {
	borak: bust('borak'),
	'borak-home': bust('borak'),
	'borak-gate': bust('borak'),
	'dream-borak-trail': bust('borak'),
	'dream-borak-clearing': bust('borak'),
	'dream-borak-rise': bust('borak'),
	'dream-drogg-trail': bust('drogg'),
	'dream-drogg-clearing': bust('drogg'),
	'dream-drogg-rise': bust('drogg'),
	'drogg-home': bust('drogg'),
	'drogg-door': bust('drogg'),
	'drogg-lodge': bust('drogg'),
	'drogg-north-gate': bust('drogg'),
	'drogg-falls': bust('drogg'),
	'drogg-well': bust('drogg'),
	'mott-hearth': bust('mott'),
	'mott-shrine': bust('mott'),
	'tikka-home': bust('tikka'),
	'tikka-captive': bust('tikka'),
	'lirra-herb-hut': bust('lirra'),
	'lirra-forest': bust('lirra'),
	'lirra-mistfen': bust('lirra'),
	'lirra-captive': bust('lirra'),
	mira: bust('shopkeeper'),
	'lodge-keeper': bust('quartermaster'),
	oren: bust('smith')
};

export function getDialogueBustPath(npcId: string | null): string | null {
	if (npcId === null) return null;
	return DIALOGUE_BUSTS[npcId] ?? null;
}

// Story lines are signed with the character's localized name, so a speaker is found by it.
const SPEAKER_BUSTS: readonly (readonly [MessageKey, string])[] = [
	['content.maps.npcs.borak.name', bust('borak')],
	['content.maps.npcs.drogg.name', bust('drogg')],
	['content.maps.npcs.mott.name', bust('mott')],
	['content.maps.npcs.tikka.name', bust('tikka')],
	['content.maps.npcs.lirra.name', bust('lirra')],
	['content.maps.npcs.mira.name', bust('shopkeeper')],
	['content.maps.npcs.lodge-keeper.name', bust('quartermaster')],
	['content.maps.npcs.oren.name', bust('smith')]
];

export type DialoguePortrait = {
	src: string;
	/** Who is in the picture. */
	name: string;
	/** Grik's art is framed differently from the NPC busts. */
	hero: boolean;
};

/**
 * The portrait for a line of an NPC conversation: the speaker's, or the NPC's for narration and
 * speakers who have none. Null for story scenes and for NPCs without a bust.
 */
export function getDialoguePortrait(
	locale: Locale,
	npcId: string | null,
	speaker: string
): DialoguePortrait | null {
	const npcBust = getDialogueBustPath(npcId);
	if (npcId === null || npcBust === null) return null;

	if (speaker === t(locale, 'ui.heroName')) {
		return { src: '/game/assets/heroic-ui/grik-portrait.png', name: speaker, hero: true };
	}

	const speakerBust = SPEAKER_BUSTS.find(([nameKey]) => t(locale, nameKey) === speaker)?.[1];
	if (speakerBust) return { src: speakerBust, name: speaker, hero: false };

	return { src: npcBust, name: getNpcText(locale, npcId)?.name ?? speaker, hero: false };
}
