import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { supportedLocales, type Locale } from '$lib/game/i18n/locales';
import { t, type MessageKey } from '$lib/game/i18n/translate';
import { browserStoryCatalogs } from '$lib/game/story/browser-fixture';
import { overworldMap } from './maps/overworld/map';
import { getDialogueBustPath, getDialoguePortrait } from './heroic-ui';

describe('getDialogueBustPath', () => {
	it('maps every placement of a family member to that member’s bust', () => {
		for (const borak of ['borak', 'borak-home', 'borak-gate']) {
			expect(getDialogueBustPath(borak)).toBe('/game/assets/heroic-ui/busts/borak.png');
		}
		expect(getDialogueBustPath('drogg-well')).toBe('/game/assets/heroic-ui/busts/drogg.png');
		expect(getDialogueBustPath('mott-shrine')).toBe('/game/assets/heroic-ui/busts/mott.png');
		expect(getDialogueBustPath('tikka-home')).toBe('/game/assets/heroic-ui/busts/tikka.png');
		expect(getDialogueBustPath('lirra-forest')).toBe('/game/assets/heroic-ui/busts/lirra.png');
	});

	it('gives every named overworld story NPC the bust painted for that name', () => {
		const painted = new Set(
			readdirSync('public/game/assets/heroic-ui/busts').map((file) => file.replace(/\.png$/, ''))
		);
		// A placement's name key is `content.maps.npcs.<who>.name`.
		const named = (overworldMap.npcs ?? [])
			.map((npc) => ({ id: npc.dialogueId, who: npc.nameKey.split('.').at(-2)! }))
			.filter(({ who }) => painted.has(who));

		expect(named.map(({ id }) => id)).toContain('dream-borak-trail');
		for (const { id, who } of named) {
			expect(getDialogueBustPath(id), id).toBe(`/game/assets/heroic-ui/busts/${who}.png`);
		}
	});

	it('returns null for unsupported NPCs and null ids (never speaker-string matching)', () => {
		expect(getDialogueBustPath('villager-lynn')).toBeNull();
		expect(getDialogueBustPath('Borak')).toBeNull();
		expect(getDialogueBustPath(null)).toBeNull();
	});
});

describe('getDialoguePortrait', () => {
	const speakerKeys: MessageKey[] = [
		'ui.heroName',
		...['borak', 'drogg', 'mott', 'tikka', 'lirra', 'mira', 'lodge-keeper', 'oren'].map(
			(who) => `content.maps.npcs.${who}.name` as MessageKey
		)
	];
	const linesOf = (locale: Locale) =>
		browserStoryCatalogs
			.find((catalog) => catalog.locale === locale)!
			.npcDialogues.flatMap(({ npcId, branches }) =>
				branches.flatMap(({ lines }) => lines.map(({ speaker }) => ({ npcId, speaker })))
			);

	it('gives a story scene and an NPC without a bust no portrait, whoever speaks', () => {
		expect(getDialoguePortrait('en', null, 'Grik')).toBeNull();
		expect(getDialoguePortrait('en', 'villager-lynn', 'Grik')).toBeNull();
	});

	// The beats sign lines with their own copy of each name; the portrait is found by the UI's.
	it('finds every signed character by name in each locale’s beats', () => {
		const english = linesOf('en');
		const signed = english.flatMap(({ speaker }, index) => {
			const nameKey = speakerKeys.find((key) => t('en', key) === speaker);
			return nameKey ? [{ index, nameKey }] : [];
		});
		expect(signed.length).toBeGreaterThan(50);

		for (const locale of supportedLocales) {
			const lines = linesOf(locale);
			for (const { index, nameKey } of signed) {
				const { npcId, speaker } = lines[index]!;
				expect(speaker, `${locale} ${npcId} line ${index}`).toBe(t(locale, nameKey));
				if (getDialogueBustPath(npcId) === null) continue;
				expect(getDialoguePortrait(locale, npcId, speaker)?.name, `${locale} ${npcId}`).toBe(
					speaker
				);
			}
		}
	});
});
