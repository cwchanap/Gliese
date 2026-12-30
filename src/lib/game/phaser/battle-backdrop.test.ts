import type * as Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';

import { dreamLight } from '$lib/game/content/lighting';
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
	it('grades the dream wolf fight with the dream light', () => {
		const { image, set } = fakeBackdrop();

		gradeBattleBackdrop(image, 'dream-wolf');

		expect(set).toHaveBeenCalledWith([...dreamLight]);
	});

	it('grades both halves the same, so the painting keeps one light', () => {
		const sky = fakeBackdrop();
		const ground = fakeBackdrop();

		gradeBattleBackdrop(sky.image, 'dream-wolf');
		gradeBattleBackdrop(ground.image, 'dream-wolf');

		expect(sky.set).toHaveBeenCalledWith([...dreamLight]);
		expect(ground.set).toHaveBeenCalledWith([...dreamLight]);
	});

	it('leaves every other fight as painted', () => {
		for (const encounterId of [
			'wildwood-wolves-mouth',
			'mistfen-toads-gate',
			'boar-king',
			'sun-crest-captain',
			'core-crawlers'
		] as const) {
			const { backdrop, set } = fakeBackdrop();

			gradeBattleBackdrop(backdrop as unknown as Phaser.GameObjects.Image, encounterId);

			expect(backdrop.enableFilters).not.toHaveBeenCalled();
			expect(set).not.toHaveBeenCalled();
		}
	});

	it('does nothing where the renderer has no filters', () => {
		const { image, addColorMatrix } = fakeBackdrop({ webgl: false });

		gradeBattleBackdrop(image, 'dream-wolf');

		expect(addColorMatrix).not.toHaveBeenCalled();
	});
});
