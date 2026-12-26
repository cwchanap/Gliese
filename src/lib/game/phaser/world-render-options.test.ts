import { describe, expect, it } from 'vitest';

import {
	hasRenderOptionOverrides,
	parseWorldRenderOptions,
	resolveWorldRenderOptions
} from './world-render-options';

describe('hasRenderOptionOverrides', () => {
	it('detects direct-boot tooling links by render-option parameter presence', () => {
		expect(hasRenderOptionOverrides('?movementDiagnostics=on')).toBe(true);
		expect(hasRenderOptionOverrides('?mapBackgroundReview=hero-house-review')).toBe(true);
		expect(hasRenderOptionOverrides('?regionalBackground=off')).toBe(true);
		expect(hasRenderOptionOverrides('?startMap=overworld')).toBe(true);
		expect(hasRenderOptionOverrides('?battleTest=boar-king')).toBe(true);
		expect(hasRenderOptionOverrides('?battleTest=wildwood-wolves-climb')).toBe(true);
		expect(
			hasRenderOptionOverrides('?regionalBackgroundFault=sundrop-village-foreground-image:render')
		).toBe(true);
	});

	it('treats player URLs without render options as Title entry points', () => {
		expect(hasRenderOptionOverrides('')).toBe(false);
		expect(hasRenderOptionOverrides('?utm_source=newsletter')).toBe(false);
	});
});

describe('world render URL options', () => {
	it('enables regional backgrounds and disables collision debug by default', () => {
		expect(parseWorldRenderOptions('')).toEqual({
			regionalBackgrounds: true,
			mapBackgroundReviewIds: [],
			collisionDebug: false,
			movementDiagnostics: false,
			startMapId: null,
			battleTestId: null,
			regionalBackgroundFault: null
		});
	});

	it('accepts only a known battle test fight', () => {
		expect(parseWorldRenderOptions('?battleTest=wolves-2').battleTestId).toBe('wolves-2');
		expect(parseWorldRenderOptions('?battleTest=wolves-3').battleTestId).toBe('wolves-3');
		expect(parseWorldRenderOptions('?battleTest=boar-king').battleTestId).toBe('boar-king');
		expect(parseWorldRenderOptions('?battleTest=boar-king-snare').battleTestId).toBe(
			'boar-king-snare'
		);
		for (const id of ['dream-wolf', 'wildwood-wolves-climb', 'core-crawlers']) {
			expect(parseWorldRenderOptions(`?battleTest=${id}`).battleTestId, id).toBe(id);
		}
		for (const search of [
			'?battleTest=',
			'?battleTest=wolves-9',
			'?battleTest=mist-toad',
			'?battleTest=ranks-wolves'
		]) {
			expect(parseWorldRenderOptions(search).battleTestId, search).toBeNull();
		}
	});

	it('accepts a slug-shaped start map and ignores anything else', () => {
		expect(parseWorldRenderOptions('?startMap=overworld').startMapId).toBe('overworld');
		expect(parseWorldRenderOptions('?startMap=hero-house').startMapId).toBe('hero-house');
		for (const search of ['?startMap=', '?startMap=Overworld', '?startMap=../save']) {
			expect(parseWorldRenderOptions(search).startMapId, search).toBeNull();
		}
	});

	it('parses valid repeated generic review package IDs once in first-seen order', () => {
		const options = parseWorldRenderOptions(
			'?mapBackgroundReview=hero-house-review&mapBackgroundReview=ruins-core-review&mapBackgroundReview=hero-house-review'
		);
		expect(options.mapBackgroundReviewIds).toEqual(['hero-house-review', 'ruins-core-review']);
		expect(Object.isFrozen(options.mapBackgroundReviewIds)).toBe(true);
	});

	it.each(['', 'Hero-house-review', 'hero/house-review', 'hero-house-review%20'])(
		'rejects invalid generic review package ID %j',
		(value) => {
			expect(
				parseWorldRenderOptions(`?mapBackgroundReview=${value}`).mapBackgroundReviewIds
			).toEqual([]);
		}
	);

	it('disables regional backgrounds only for the exact off value', () => {
		expect(parseWorldRenderOptions('?regionalBackground=off')).toMatchObject({
			regionalBackgrounds: false,
			mapBackgroundReviewIds: []
		});
	});

	it('enables collision debug only for the exact collision value', () => {
		expect(parseWorldRenderOptions('?mapDebug=collision')).toMatchObject({
			regionalBackgrounds: true,
			collisionDebug: true,
			mapBackgroundReviewIds: []
		});
	});

	it('combines background fallback and collision debug', () => {
		expect(parseWorldRenderOptions('?regionalBackground=off&mapDebug=collision')).toMatchObject({
			regionalBackgrounds: false,
			collisionDebug: true,
			mapBackgroundReviewIds: []
		});
	});

	it('preserves defaults for unknown parameter values', () => {
		expect(parseWorldRenderOptions('?regionalBackground=OFF&mapDebug=collisions')).toMatchObject({
			regionalBackgrounds: true,
			collisionDebug: false,
			mapBackgroundReviewIds: []
		});
	});

	it('enables collision debug and movement diagnostics only for exact values', () => {
		expect(parseWorldRenderOptions('?mapDebug=collision&movementDiagnostics=on')).toMatchObject({
			collisionDebug: true,
			movementDiagnostics: true
		});
		expect(parseWorldRenderOptions('?mapDebug=collisions&movementDiagnostics=ON')).toMatchObject({
			collisionDebug: false,
			movementDiagnostics: false
		});
	});

	it('uses the first value for repeated legacy parameters', () => {
		expect(
			parseWorldRenderOptions('?regionalBackground=on&regionalBackground=off').regionalBackgrounds
		).toBe(true);
		expect(
			parseWorldRenderOptions('?regionalBackground=off&regionalBackground=on').regionalBackgrounds
		).toBe(false);
		expect(
			parseWorldRenderOptions(
				'?mapBackgroundReview=hero-house-review&mapBackgroundReview=ruins-core-review'
			).mapBackgroundReviewIds
		).toEqual(['hero-house-review', 'ruins-core-review']);
	});

	it('enables movement diagnostics only for the exact on value', () => {
		expect(parseWorldRenderOptions('?movementDiagnostics=on')).toMatchObject({
			regionalBackgrounds: true,
			movementDiagnostics: true
		});
		expect(parseWorldRenderOptions('?movementDiagnostics=off')).toMatchObject({
			regionalBackgrounds: true,
			movementDiagnostics: false
		});
		expect(parseWorldRenderOptions('?movementDiagnostics=ON')).toMatchObject({
			regionalBackgrounds: true,
			movementDiagnostics: false
		});
	});

	it('resolves options through an injected search reader', () => {
		expect(
			resolveWorldRenderOptions(() => '?regionalBackground=off&mapDebug=collision')
		).toMatchObject({
			regionalBackgrounds: false,
			collisionDebug: true,
			mapBackgroundReviewIds: []
		});
	});

	it('parses a typed per-descriptor render fault and rejects malformed values', () => {
		expect(
			parseWorldRenderOptions('?regionalBackgroundFault=sundrop-village-foreground-image:render')
				.regionalBackgroundFault
		).toEqual({ backgroundId: 'sundrop-village-foreground-image', mode: 'render' });
		for (const search of [
			'?regionalBackgroundFault=',
			'?regionalBackgroundFault=:render',
			'?regionalBackgroundFault=base:render:extra',
			'?regionalBackgroundFault=background',
			'?regionalBackgroundFault=base:missing',
			'?regionalBackgroundFault=base:load'
		]) {
			expect(parseWorldRenderOptions(search).regionalBackgroundFault).toBeNull();
		}
	});
});
