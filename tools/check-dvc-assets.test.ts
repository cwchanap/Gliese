import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { findDvcAssetProblems } from './check-dvc-assets';

const filePointer = (path: string, size: number) =>
	`outs:\n- md5: 89c1d223424654be4c134a2f850b0f10\n  size: ${size}\n  hash: md5\n  path: ${path}\n`;
const dirPointer = (path: string, size: number, nfiles: number) =>
	`outs:\n- md5: 8d373a8d6473d54d152b099edef5ee82.dir\n  size: ${size}\n  nfiles: ${nfiles}\n  hash: md5\n  path: ${path}\n`;

describe('findDvcAssetProblems', () => {
	let root: string;
	let publicDir: string;

	beforeEach(async () => {
		root = await mkdtemp(join(tmpdir(), 'gliese-dvc-assets-'));
		publicDir = join(root, 'public');
		await mkdir(join(publicDir, 'game', 'assets'), { recursive: true });
	});

	afterEach(async () => {
		await rm(root, { recursive: true, force: true });
	});

	// A hydrated file target (4 bytes) and directory target (2 files, 5 bytes).
	async function hydrate() {
		const assets = join(publicDir, 'game', 'assets');
		await writeFile(join(assets, 'sheet.png.dvc'), filePointer('sheet.png', 4));
		await writeFile(join(assets, 'sheet.png'), 'abcd');
		await writeFile(join(assets, 'sounds.dvc'), dirPointer('sounds', 5, 2));
		await mkdir(join(assets, 'sounds', 'nested'), { recursive: true });
		await writeFile(join(assets, 'sounds', 'a.mp3'), 'abc');
		await writeFile(join(assets, 'sounds', 'nested', 'b.mp3'), 'de');
		return assets;
	}

	it('reports nothing when every target matches its pointer', async () => {
		await hydrate();

		expect(findDvcAssetProblems(publicDir)).toEqual([]);
	});

	it('reports a missing file target', async () => {
		const assets = await hydrate();
		await rm(join(assets, 'sheet.png'));

		expect(findDvcAssetProblems(publicDir)).toEqual([
			join('public', 'game', 'assets', 'sheet.png') + ': missing'
		]);
	});

	it('reports a file target whose size differs', async () => {
		const assets = await hydrate();
		await writeFile(join(assets, 'sheet.png'), 'abcdef');

		expect(findDvcAssetProblems(publicDir)).toEqual([
			join('public', 'game', 'assets', 'sheet.png') + ': size is 6 bytes, pointer expects 4'
		]);
	});

	it('reports a missing directory target', async () => {
		const assets = await hydrate();
		await rm(join(assets, 'sounds'), { recursive: true });

		expect(findDvcAssetProblems(publicDir)).toEqual([
			join('public', 'game', 'assets', 'sounds') + ': missing'
		]);
	});

	it('reports a directory target with a missing member', async () => {
		const assets = await hydrate();
		await rm(join(assets, 'sounds', 'nested', 'b.mp3'));

		expect(findDvcAssetProblems(publicDir)).toEqual([
			join('public', 'game', 'assets', 'sounds') + ': has 1 files, pointer expects 2'
		]);
	});

	it('reports a directory target whose total size differs', async () => {
		const assets = await hydrate();
		await writeFile(join(assets, 'sounds', 'a.mp3'), 'abcdef');

		expect(findDvcAssetProblems(publicDir)).toEqual([
			join('public', 'game', 'assets', 'sounds') + ': files total 8 bytes, pointer expects 5'
		]);
	});

	it('ignores dotfiles inside a directory target', async () => {
		const assets = await hydrate();
		await writeFile(join(assets, 'sounds', '.gitignore'), '/a.mp3\n');
		await writeFile(join(assets, 'sounds', 'nested', '.DS_Store'), 'junk');

		expect(findDvcAssetProblems(publicDir)).toEqual([]);
	});

	// A DVC symlink cache leaves dangling links once the cache is cleared.
	it.skipIf(process.platform === 'win32')(
		'counts a dangling symlink in a directory target as missing',
		async () => {
			const assets = await hydrate();
			const member = join(assets, 'sounds', 'nested', 'b.mp3');
			await rm(member);
			await symlink(join(assets, 'gone.mp3'), member);

			expect(findDvcAssetProblems(publicDir)).toEqual([
				join('public', 'game', 'assets', 'sounds') + ': has 1 files, pointer expects 2'
			]);
		}
	);

	it.skipIf(process.platform === 'win32')(
		'reports a dangling symlink as a file target as missing',
		async () => {
			const assets = await hydrate();
			await rm(join(assets, 'sheet.png'));
			await symlink(join(assets, 'gone.png'), join(assets, 'sheet.png'));

			expect(findDvcAssetProblems(publicDir)).toEqual([
				join('public', 'game', 'assets', 'sheet.png') + ': missing'
			]);
		}
	);

	it('finds a pointer in a nested folder', async () => {
		await mkdir(join(publicDir, 'game', 'assets', 'ui', 'deep'), { recursive: true });
		await writeFile(
			join(publicDir, 'game', 'assets', 'ui', 'deep', 'icon.png.dvc'),
			filePointer('icon.png', 1)
		);

		expect(findDvcAssetProblems(publicDir)).toEqual([
			join('public', 'game', 'assets', 'ui', 'deep', 'icon.png') + ': missing'
		]);
	});

	it('parses every real pointer in the repo without needing its bytes', async () => {
		const realPublic = join(process.cwd(), 'public');
		const pointers = (await readdir(realPublic, { recursive: true, encoding: 'utf8' })).filter(
			(entry) => entry.endsWith('.dvc')
		);

		expect(pointers.length).toBeGreaterThan(0);
		for (const pointer of pointers) {
			const text = await readFile(join(realPublic, pointer), 'utf8');
			expect(text, pointer).toMatch(/^\s*path:\s*\S+/m);
			expect(text, pointer).toMatch(/^\s*size:\s*\d+/m);
			if (/md5:\s*\w+\.dir\b/.test(text)) expect(text, pointer).toMatch(/^\s*nfiles:\s*\d+/m);
		}
	});

	// Guards against false positives on the real tree. Like the asset byte tests,
	// it needs a hydrated checkout (`dvc pull -j 4`); CI's Unit Tests job hydrates.
	it('finds no problems in the real public/ tree', () => {
		expect(findDvcAssetProblems(join(process.cwd(), 'public'))).toEqual([]);
	});
});
