import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const fontCss = 'node_modules/@fontsource-variable/chiron-goround-tc/wght.css';

/** The code point ranges the font's faces declare. */
const ranges = [...readFileSync(fontCss, 'utf8').matchAll(/unicode-range:\s*([^;]+);/g)].flatMap(
	([, list]) =>
		list!.split(',').map((range) => {
			const [from, to = from] = range.trim().slice(2).split('-');
			return [Number.parseInt(from!, 16), Number.parseInt(to!, 16)] as const;
		})
);

const zhHantFiles = [
	...readdirSync('story/translations/zh-Hant', { recursive: true, encoding: 'utf8' })
		.filter((file) => file.endsWith('.md'))
		.map((file) => join('story/translations/zh-Hant', file)),
	'src/lib/game/i18n/messages/zh-Hant.ts'
];

describe('the zh-Hant display face', () => {
	it('covers every character the Traditional Chinese story and UI use', () => {
		expect(zhHantFiles.length).toBeGreaterThan(1);
		const used = new Set(zhHantFiles.flatMap((file) => [...readFileSync(file, 'utf8')]));
		const missing = [...used].filter((character) => {
			const code = character.codePointAt(0)!;
			return code > 0x20 && !ranges.some(([from, to]) => code >= from && code <= to);
		});

		expect(missing).toEqual([]);
	});
});
