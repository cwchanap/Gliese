import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { overworldMap } from './maps/overworld/map';
import { getDialogueBustPath } from './heroic-ui';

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
