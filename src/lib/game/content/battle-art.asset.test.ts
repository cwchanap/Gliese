import { statSync } from 'node:fs';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { battleAlliesAsset, battleEffectAssets, battleStageAssets } from './assets';

type EffectAsset = (typeof battleEffectAssets)[keyof typeof battleEffectAssets];
/** Every table entry with a cell size is a strip; the placed ones add a placement point. */
type StripAsset = Extract<EffectAsset, { frameWidth: number }>;
type PlacedStripAsset = Extract<EffectAsset, { placement: unknown }>;

const strips = Object.values(battleEffectAssets).filter(
	(asset): asset is StripAsset => 'frameWidth' in asset
);
/** The design table's placed effects: the strips whose alpha must be hard-edged. */
const placedStrips = strips.filter((asset): asset is PlacedStripAsset => 'placement' in asset);

it('keeps every stage painting at battle resolution and under 2 MB each', async () => {
	for (const stage of Object.values(battleStageAssets)) {
		expect(statSync(`public${stage.path}`).size).toBeLessThan(2_000_000);
		expect(await sharp(`public${stage.path}`).metadata()).toMatchObject({
			format: 'jpeg',
			width: stage.width,
			height: stage.height
		});
	}
});

it('places all 36 ally frames on one foot line with transparent space between cells', async () => {
	const sheet = sharp(`public${battleAlliesAsset.path}`);
	expect(await sheet.metadata()).toMatchObject({ width: 768, height: 1728, hasAlpha: true });
	const frames = Object.values(battleAlliesAsset.clips).flatMap((clips) =>
		Object.values(clips).flat()
	);
	expect(new Set(frames.map(({ x, y }) => `${x},${y}`)).size).toBe(36);
	for (const { x, y, w, h } of frames) {
		const alpha = await sheet
			.clone()
			.extract({ left: x, top: y, width: w, height: h })
			.extractChannel('alpha')
			.raw()
			.toBuffer();
		const contact = battleAlliesAsset.groundContactY * w;
		expect(alpha.subarray(contact - w, contact).includes(255)).toBe(true);
		expect(alpha.subarray(contact).every((a) => a === 0)).toBe(true);
		expect(alpha.some((a, i) => a && (i < w || i % w === 0 || i % w === w - 1))).toBe(false);
	}
});

it('registers a named frame for every ally clip rectangle, at the hand-point cell size', () => {
	expect(battleAlliesAsset.cellWidth).toBe(192);
	expect(battleAlliesAsset.cellHeight).toBe(192);
	expect(Object.keys(battleAlliesAsset.frames)).toHaveLength(36);
	for (const [allyId, clips] of Object.entries(battleAlliesAsset.clips)) {
		for (const [pose, rects] of Object.entries(clips)) {
			rects.forEach((rect, index) => {
				const name = `${allyId}${pose[0]!.toUpperCase()}${pose.slice(1)}${index}`;
				expect(battleAlliesAsset.frames[name as keyof typeof battleAlliesAsset.frames]).toEqual(
					rect
				);
			});
		}
	}
});

it('starts the spring animation on the set snare when both are bottom-aligned', async () => {
	const { snareSet, snareSpring } = battleEffectAssets;
	const set = await sharp(`public${snareSet.path}`).raw().toBuffer();
	const first = await sharp(`public${snareSpring.path}`)
		.extract({
			left: 0,
			top: snareSpring.frameHeight - snareSet.frameHeight,
			width: snareSet.frameWidth,
			height: snareSet.frameHeight
		})
		.raw()
		.toBuffer();
	expect(first.equals(set)).toBe(true);
});

it('anchors the snap on its drawn loop, measured from the art', () => {
	// Frame 0's visible-ink bounding box centres on (160, 150); the origin maths
	// puts that loop where the coil hung instead of the cell centre.
	expect(battleEffectAssets.snareSnap.placement).toEqual({ x: 160, y: 150 });
});

it('gives every placed effect a placement point and a drawn scale', () => {
	expect(placedStrips).toHaveLength(11);
	for (const asset of placedStrips) {
		expect(asset.placement.x).toBeGreaterThan(0);
		expect(asset.placement.x).toBeLessThan(asset.frameWidth);
		expect(asset.placement.y).toBeGreaterThan(0);
		expect(asset.placement.y).toBeLessThan(asset.frameHeight);
		expect(asset.drawnScale === null || asset.drawnScale > 0).toBe(true);
	}
	// The snap is drawn to the width of the picture it replaces, not a fixed scale.
	expect(battleEffectAssets.snareSnap.drawnScale).toBeNull();
});

it.each(placedStrips.map((asset) => [asset.key, asset] as const))(
	"%s has the effects table's strip size and hard-edged transparency",
	async (_key, asset) => {
		const sheet = sharp(`public${asset.path}`);
		expect(await sheet.metadata()).toMatchObject({
			width: asset.frameWidth * asset.frames,
			height: asset.frameHeight,
			hasAlpha: true
		});
		for (let i = 0; i < asset.frames; i++) {
			const alpha = await sheet
				.clone()
				.extract({
					left: i * asset.frameWidth,
					top: 0,
					width: asset.frameWidth,
					height: asset.frameHeight
				})
				.extractChannel('alpha')
				.raw()
				.toBuffer();
			expect(new Set(alpha)).toEqual(new Set([0, 255]));
		}
	}
);

it.each(
	strips.filter((asset) => !('placement' in asset)).map((asset) => [asset.key, asset] as const)
)("%s has the effects table's strip size", async (_key, asset) => {
	expect(await sharp(`public${asset.path}`).metadata()).toMatchObject({
		width: asset.frameWidth * asset.frames,
		height: asset.frameHeight
	});
});
