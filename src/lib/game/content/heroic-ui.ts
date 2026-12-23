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
