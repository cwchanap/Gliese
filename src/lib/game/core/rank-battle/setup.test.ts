import { describe, expect, it } from 'vitest';

import { rankEncounterIds, rankPacks, type RankEncounterId } from '$lib/game/content/rank-battle';
import { isFacedFight } from '$lib/game/core/battle';
import {
	applyQuestEvent,
	getStoryProgress,
	type QuestEvent,
	type QuestState
} from '$lib/game/core/quests';
import {
	createRankBattleSetup,
	createRankReferenceSaveState,
	createReferenceRankBattleSetup
} from '$lib/game/core/rank-battle/setup';
import type { RankAllyId } from '$lib/game/core/rank-battle/tuning';
import { createRankTestPayload } from '$lib/game/phaser/rank-test-payload';
import { createNewSaveState, parseSaveState, serializeSaveState } from '$lib/game/save/save-state';
import { getSaveStorage, setSaveStorage } from '$lib/game/save/storage';

const referenceAllies: Partial<Record<RankEncounterId, RankAllyId[]>> = {
	'dream-wolf': ['drogg', 'borak'],
	'wildwood-wolves-climb': ['lirra'],
	'wildwood-wolves-crossing': ['lirra'],
	'wildwood-wolves-cave': ['lirra'],
	'thornback-boar': ['lirra'],
	'mistfen-toads-curve': ['lirra'],
	'mistfen-toads-reeds': ['lirra'],
	'mistfen-toads-pool': ['lirra'],
	'mistfen-toads-gate': ['lirra'],
	'silverpine-wolves-bridge': ['drogg'],
	'silverpine-wolves-falls': ['drogg'],
	'silverpine-wolves-terrace': ['drogg'],
	'boar-king': ['drogg']
};

describe('the reference point setup', () => {
	it('derives level, health and attack through progression and auto-equips the quest gear', () => {
		expect(createRankReferenceSaveState('dream-wolf').player).toMatchObject({
			level: 1,
			xp: 0,
			hp: 20,
			attack: 3
		});
		expect(createReferenceRankBattleSetup('dream-wolf').hero).toEqual({
			hp: 20,
			maxHp: 20,
			attack: 3,
			defense: 0
		});

		const mouth = createReferenceRankBattleSetup('wildwood-wolves-mouth');
		const mouthState = createRankReferenceSaveState('wildwood-wolves-mouth');
		expect(mouthState.player).toMatchObject({ level: 1, xp: 0, hp: 22, attack: 3 });
		expect(mouthState.equipment).toMatchObject({
			weapon: 'practice-spear',
			accessory: 'ancestral-amulet'
		});
		expect(mouthState.inventory.equipment).toEqual(['ancestral-amulet', 'practice-spear']);
		expect(mouth.hero).toEqual({ hp: 22, maxHp: 22, attack: 4, defense: 1 });

		const crossing = createReferenceRankBattleSetup('wildwood-wolves-crossing');
		expect(createRankReferenceSaveState('wildwood-wolves-crossing').player).toMatchObject({
			level: 2,
			xp: 8,
			hp: 26,
			attack: 4
		});
		expect(crossing.hero).toEqual({ hp: 26, maxHp: 26, attack: 5, defense: 1 });

		const king = createReferenceRankBattleSetup('boar-king');
		expect(createRankReferenceSaveState('boar-king').player).toMatchObject({
			level: 6,
			xp: 80,
			hp: 42,
			attack: 8
		});
		expect(king.hero).toEqual({ hp: 42, maxHp: 42, attack: 9, defense: 1 });

		const raid = createReferenceRankBattleSetup('raid-soldiers-lane');
		const raidState = createRankReferenceSaveState('raid-soldiers-lane');
		expect(raidState.player).toMatchObject({ level: 7, xp: 110, hp: 46, attack: 9 });
		expect(raidState.equipment).toMatchObject({
			weapon: 'hunters-knife',
			accessory: 'ancestral-amulet'
		});
		expect(raid.hero).toEqual({ hp: 46, maxHp: 46, attack: 13, defense: 1 });

		const core = createReferenceRankBattleSetup('core-crawlers');
		expect(createRankReferenceSaveState('core-crawlers').player).toMatchObject({
			level: 8,
			xp: 149,
			hp: 50,
			attack: 10
		});
		expect(core.hero).toEqual({ hp: 50, maxHp: 50, attack: 14, defense: 1 });
	});

	it('has full-health heroes and the reference allies and packs for all 22 encounters', () => {
		for (const encounterId of rankEncounterIds) {
			const setup = createReferenceRankBattleSetup(encounterId);
			expect(setup.hero.hp, encounterId).toBe(setup.hero.maxHp);
			expect(setup.allies ?? [], encounterId).toEqual(referenceAllies[encounterId] ?? []);
			expect(setup.foes, encounterId).toEqual(rankPacks[encounterId].map((foe) => ({ ...foe })));
		}
	});

	it('keeps every reference save state valid and turns dream settings on only there', () => {
		for (const encounterId of rankEncounterIds) {
			const saveState = createRankReferenceSaveState(encounterId);
			expect(parseSaveState(serializeSaveState(saveState)), encounterId).not.toBeNull();
			const setup = createRankBattleSetup(encounterId, saveState);
			expect(setup.settings !== undefined, encounterId).toBe(encounterId === 'dream-wolf');
		}
	});

	it('maps each encounter to the map that holds it', () => {
		expect(createRankTestPayload('dream-wolf').sourceMapId).toBe('overworld');
		expect(createRankTestPayload('raid-soldiers-forge').sourceMapId).toBe('overworld');
		expect(createRankTestPayload('threshold-crawlers').sourceMapId).toBe('ruins-threshold');
		expect(createRankTestPayload('core-crawlers').sourceMapId).toBe('ruins-core');
	});

	it('uses the live save state for the hero and turns dream settings on only for a faced fight', () => {
		const saveState = createRankReferenceSaveState('wildwood-wolves-climb');
		const start = createRankBattleSetup('wildwood-wolves-climb', saveState);
		expect(start.settings).toBeUndefined();
		expect(start.allies).toEqual(['lirra']);

		const hurt = { ...saveState, player: { ...saveState.player, hp: 7 } };
		expect(createRankBattleSetup('wildwood-wolves-climb', hurt).hero).toMatchObject({
			hp: 7,
			maxHp: 22
		});
	});
});

describe('the dev link payload', () => {
	it('keeps the raw encounter id and opens the same dream fight as the live one', () => {
		const payload = createRankTestPayload('dream-wolf');
		const devSetup = createRankBattleSetup('dream-wolf', payload.saveState);

		expect(payload.sourceEncounterId).toBe('dream-wolf');
		expect(payload.foes).toEqual([
			{ enemyId: 'forest-wolf', lane: 1, rank: 'front', hp: 140, damage: 4 }
		]);
		expect(payload.allies).toEqual(['drogg', 'borak']);
		expect(payload.settings).toEqual({
			startingNerve: 1,
			ordersEnabled: false,
			lesson: true,
			halfHpUntilSnared: true,
			allyDamage: 1
		});
		expect(isFacedFight(payload.saveState, 'dream-wolf')).toBe(true);
		expect(devSetup).toEqual(createReferenceRankBattleSetup('dream-wolf'));
		expect(devSetup.allies).toEqual(['drogg', 'borak']);
		expect(devSetup.foes).toEqual([
			{ enemyId: 'forest-wolf', lane: 1, rank: 'front', hp: 140, damage: 4 }
		]);
		expect(devSetup.hero).toEqual({ hp: 20, maxHp: 20, attack: 3, defense: 0 });
		expect(devSetup.settings).toEqual({
			startingNerve: 1,
			ordersEnabled: false,
			lesson: true,
			halfHpUntilSnared: true,
			allyDamage: 1
		});

		// The live dream save walks the real quest events up to the faced fight.
		let quests: QuestState = createNewSaveState().quests;
		const apply = (event: QuestEvent) => {
			quests = applyQuestEvent({ state: quests, event }).state;
		};
		apply({ type: 'talk-to-npc', npcId: 'dream-borak-trail' });
		for (const discoveryId of [
			'dream-sign-wind',
			'dream-sign-web',
			'dream-sign-bedding',
			'dream-sign-silence'
		]) {
			apply({ type: 'inspect', discoveryId });
		}
		apply({ type: 'talk-to-npc', npcId: 'dream-drogg-clearing' });
		expect(getStoryProgress(quests)).toEqual({
			questId: 'prologue-dream-hunt',
			objectiveId: 'face-the-wolf'
		});
		const liveSave = { ...createNewSaveState(), quests };
		expect(createRankBattleSetup('dream-wolf', liveSave)).toEqual(devSetup);
	});

	it('never writes a save slot when building the throwaway payload', () => {
		const writes: string[] = [];
		const previous = getSaveStorage();
		setSaveStorage({
			getItem: () => null,
			setItem: (key) => {
				writes.push(key);
			},
			removeItem: () => {}
		});
		try {
			createRankTestPayload('wildwood-wolves-climb');
			createRankTestPayload('core-crawlers');
		} finally {
			setSaveStorage(previous);
		}
		expect(writes).toEqual([]);
	});
});
