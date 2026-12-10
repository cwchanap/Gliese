/**
 * Heroic UI art validation: structural checks on the source art package
 * (public/game/assets/heroic-ui).
 *
 * Dimensions, alpha content, and presence only — never pixel goldens.
 * Historical runtime review captures were archived out of Git in the DVC
 * migration; current visual evidence comes from the Playwright suite.
 */
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

import sharp from 'sharp';

export const HEROIC_UI_ASSET_ROOT = 'public/game/assets/heroic-ui';

const TITLE_KEY_ART = { file: 'title-key-art.png', width: 1440, height: 900 };
const GRIK_PORTRAIT = { file: 'grik-portrait.png', width: 1024, height: 1024 };
const GRIK_PAPER_DOLL = { file: 'grik-paper-doll.png', width: 700, height: 1200 };
const BATTLE_BACKDROP = { file: 'battle-backdrop.png', width: 1440, height: 900 };

const BUSTS = ['borak', 'drogg', 'mott', 'tikka', 'lirra', 'shopkeeper', 'quartermaster', 'smith'];
const BUST_WIDTH = 512;
const BUST_HEIGHT = 576;
const ENEMY_PLATES = [
	'forest-wolf',
	'mist-toad',
	'thornback-boar',
	'boar-king',
	'tunnel-crawler',
	'human-soldier',
	'sun-crest-captain'
];
const COMMAND_ICONS = ['bag', 'gear', 'map', 'quest', 'rest', 'save', 'skill', 'system'];

function assert(condition: unknown, message: string): asserts condition {
	if (!condition) throw new Error(message);
}

async function assertDimensions(
	path: string,
	width: number,
	height: number,
	label: string
): Promise<void> {
	const metadata = await sharp(await readFile(path)).metadata();
	assert(
		metadata.width === width && metadata.height === height,
		`${label} must be ${width}x${height}, got ${metadata.width}x${metadata.height}`
	);
}

/** Decodes as RGBA and requires both fully transparent and visible pixels. */
async function assertTransparency(path: string, label: string): Promise<void> {
	const { data, info } = await sharp(await readFile(path))
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	assert(info.channels === 4, `${label} did not decode as RGBA`);
	let hasTransparent = false;
	let hasVisible = false;
	for (let index = 3; index < data.length; index += 4) {
		const alpha = data[index]!;
		if (alpha === 0) hasTransparent = true;
		else hasVisible = true;
		if (hasTransparent && hasVisible) return;
	}
	assert(hasTransparent && hasVisible, `${label} must contain both transparent and visible pixels`);
}

async function assertNonEmpty(path: string, label: string): Promise<void> {
	const { size } = await stat(path);
	assert(size > 0, `${label} is zero-byte: ${path}`);
}

/**
 * Validates the required Heroic UI assets: dimensions, alpha content, and
 * presence only — never pixel goldens.
 * @param repositoryRoot - The repository root containing the validated files.
 * @returns Promise<void> — resolves after all required files pass validation.
 */
export async function validateHeroicUiArt(repositoryRoot = process.cwd()): Promise<void> {
	const assetRoot = join(repositoryRoot, HEROIC_UI_ASSET_ROOT);

	// Key art, portrait, paper doll, and battle backdrop at their authored sizes.
	for (const art of [TITLE_KEY_ART, GRIK_PORTRAIT, GRIK_PAPER_DOLL, BATTLE_BACKDROP]) {
		await assertDimensions(join(assetRoot, art.file), art.width, art.height, art.file);
	}

	// Neutral busts: UI-sized with true transparency.
	for (const bust of BUSTS) {
		const path = join(assetRoot, 'busts', `${bust}.png`);
		await assertDimensions(path, BUST_WIDTH, BUST_HEIGHT, `bust ${bust}`);
		await assertTransparency(path, `bust ${bust}`);
	}

	// Enemy plate art exists; flourish is transparent.
	for (const plate of ENEMY_PLATES) {
		await assertNonEmpty(join(assetRoot, 'enemies', `${plate}.png`), `enemy plate ${plate}`);
	}
	await assertTransparency(join(assetRoot, 'victory-flourish.png'), 'victory flourish');

	// Eight field command icons exist, and no package art file is missing/empty.
	for (const icon of COMMAND_ICONS) {
		await assertNonEmpty(join(assetRoot, 'icons', `${icon}.svg`), `command icon ${icon}`);
	}
}

if (import.meta.main) {
	await validateHeroicUiArt()
		.then(() => console.log('Heroic UI art validated'))
		.catch((error: unknown) => {
			console.error(error instanceof Error ? error.message : error);
			process.exitCode = 1;
		});
}
