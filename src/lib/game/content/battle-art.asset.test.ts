import { statSync } from 'node:fs';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { battleAlliesAsset } from './assets';

const root = 'public/game/assets';

it('keeps the five stage paintings at battle resolution and under 2 MB each', async () => {
	for (const stage of ['wildwood', 'mistfen', 'silverpine', 'sundrop', 'tunnel']) {
		const path = `${root}/battle-stages/${stage}.jpg`;
		expect(statSync(path).size).toBeLessThan(2_000_000);
		expect(await sharp(path).metadata()).toMatchObject({
			format: 'jpeg',
			width: 2560,
			height: 1440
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
	const set = await sharp(`${root}/battle-effects/snare-set.png`).raw().toBuffer();
	const first = await sharp(`${root}/battle-effects/snare-spring.png`)
		.extract({ left: 0, top: 240 - 144, width: 320, height: 144 })
		.raw()
		.toBuffer();
	expect(first.equals(set)).toBe(true);
});

it.each([
	['snare-set', 320, 144, 1],
	['snare-spring', 320, 240, 4],
	['snare-snap', 320, 240, 4],
	['toad-spit', 96, 96, 1],
	['spit-splash', 256, 192, 4],
	['arrow', 96, 24, 1],
	['throwing-axe', 96, 96, 1],
	['herb-pouch', 64, 64, 1],
	['arrow-strike', 160, 320, 4],
	['herb-heal', 256, 256, 4],
	['shield-block', 160, 160, 4]
] as const)(
	'%s has the expected strip size and hard-edged transparency',
	async (name, w, h, count) => {
		const sheet = sharp(`${root}/battle-effects/${name}.png`);
		expect(await sheet.metadata()).toMatchObject({ width: w * count, height: h, hasAlpha: true });
		for (let i = 0; i < count; i++) {
			const alpha = await sheet
				.clone()
				.extract({ left: i * w, top: 0, width: w, height: h })
				.extractChannel('alpha')
				.raw()
				.toBuffer();
			expect(new Set(alpha)).toEqual(new Set([0, 255]));
		}
	}
);
