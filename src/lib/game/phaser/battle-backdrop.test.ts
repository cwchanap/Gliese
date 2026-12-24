import type * as Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';

import { dreamLight, raidLight } from '$lib/game/content/lighting';
import { createMorningQuestState, createInitialQuestState } from '$lib/game/core/quests';
import { createMorningSaveState } from '$lib/game/save/save-state';
import { gradeBattleBackdrop } from './battle-backdrop';

function fakeBackdrop({ webgl = true } = {}) {
	const set = vi.fn();
	const addColorMatrix = vi.fn(() => ({ colorMatrix: { set } }));
	const backdrop = {
		filters: null as { internal: { addColorMatrix: typeof addColorMatrix } } | null,
		enableFilters: vi.fn(() => {
			if (webgl) backdrop.filters = { internal: { addColorMatrix } };
		})
	};
	return { backdrop, image: backdrop as unknown as Phaser.GameObjects.Image, addColorMatrix, set };
}

describe('gradeBattleBackdrop', () => {
	it('grades the dream fight with the dream light', () => {
		const { image, set } = fakeBackdrop();

		gradeBattleBackdrop(image, 'overworld', createInitialQuestState());

		expect(set).toHaveBeenCalledWith([...dreamLight]);
	});

	it('grades a raid fight with the smoke light', () => {
		const { image, set } = fakeBackdrop();
		const quests = createMorningSaveState().quests;
		const raid = {
			...quests,
			entries: {
				...quests.entries,
				'prologue-proving-morning': {
					...quests.entries['prologue-proving-morning']!,
					status: 'completed' as const
				},
				'prologue-raid': {
					questId: 'prologue-raid' as const,
					status: 'active' as const,
					currentObjectiveId: 'repel-the-soldiers',
					progress: 0,
					countedSourceIds: []
				}
			}
		};

		gradeBattleBackdrop(image, 'overworld', raid);

		expect(set).toHaveBeenCalledWith([...raidLight]);
	});

	it('leaves a daylight backdrop and an unlit map as painted', () => {
		const morning = fakeBackdrop();
		const tunnel = fakeBackdrop();

		gradeBattleBackdrop(morning.image, 'overworld', createMorningQuestState());
		gradeBattleBackdrop(tunnel.image, 'ruins-core', createInitialQuestState());

		expect(morning.backdrop.enableFilters).not.toHaveBeenCalled();
		expect(tunnel.backdrop.enableFilters).not.toHaveBeenCalled();
	});

	it('does nothing where the renderer has no filters', () => {
		const { image, addColorMatrix } = fakeBackdrop({ webgl: false });

		gradeBattleBackdrop(image, 'overworld', createInitialQuestState());

		expect(addColorMatrix).not.toHaveBeenCalled();
	});
});
