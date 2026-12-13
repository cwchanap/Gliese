import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { findDvcAssetProblems, formatDvcAssetReport, runDvcAssetCheck } from './check-dvc-assets';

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

	it('reports a file pointer whose target is a directory', async () => {
		const assets = await hydrate();
		await rm(join(assets, 'sheet.png'));
		await mkdir(join(assets, 'sheet.png'));

		expect(findDvcAssetProblems(publicDir)).toEqual([
			join('public', 'game', 'assets', 'sheet.png') + ': expected a file'
		]);
	});

	it('reports a directory pointer whose target is a file', async () => {
		const assets = await hydrate();
		await rm(join(assets, 'sounds'), { recursive: true });
		await writeFile(join(assets, 'sounds'), 'abcde');

		expect(findDvcAssetProblems(publicDir)).toEqual([
			join('public', 'game', 'assets', 'sounds') + ': expected a directory'
		]);
	});

	it('reads a quoted or spaced path from a pointer', async () => {
		const assets = await hydrate();
		await writeFile(join(assets, 'single.png.dvc'), filePointer("'my sheet.png'", 4));
		await writeFile(join(assets, 'double.png.dvc'), filePointer('"my icon.png"', 4));
		await writeFile(join(assets, 'bare.png.dvc'), filePointer('my bare.png', 4));
		await writeFile(join(assets, 'my sheet.png'), 'abcd');
		await writeFile(join(assets, 'my icon.png'), 'abcd');
		await writeFile(join(assets, 'my bare.png'), 'abcd');

		expect(findDvcAssetProblems(publicDir)).toEqual([]);
	});

	it('reports a directory pointer that has no nfiles', async () => {
		const assets = await hydrate();
		await writeFile(
			join(assets, 'sounds.dvc'),
			dirPointer('sounds', 5, 2).replace('  nfiles: 2\n', '')
		);

		expect(findDvcAssetProblems(publicDir)).toEqual([
			join('public', 'game', 'assets', 'sounds.dvc') + ': directory pointer has no nfiles'
		]);
	});

	it('reports a pointer that has no path or size', async () => {
		await writeFile(join(publicDir, 'game', 'assets', 'broken.dvc'), 'outs: []\n');

		expect(findDvcAssetProblems(publicDir)).toEqual([
			join('public', 'game', 'assets', 'broken.dvc') + ': pointer has no path or size'
		]);
	});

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
			expect(text, pointer).toMatch(/^\s*path:[ \t]*\S/m);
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

describe('formatDvcAssetReport', () => {
	const problems = [
		'public/game/assets/sheet.png: missing',
		'public/game/audio: has 1 files, pointer expects 2'
	];

	it('returns null when there is nothing to report', () => {
		expect(formatDvcAssetReport([], false)).toBeNull();
		expect(formatDvcAssetReport([], true)).toBeNull();
	});

	it('lists each problem, the pull fix, and the vite escape hatch', () => {
		const report = formatDvcAssetReport(problems, false);

		expect(report).toContain('  - public/game/assets/sheet.png: missing\n');
		expect(report).toContain('  - public/game/audio: has 1 files, pointer expects 2\n');
		expect(report).toContain('Fix: run `dvc pull -j 4`');
		expect(report).toContain(
			'`dvc add <target>`, then `dvc push -j 4`, and only then commit the pointer'
		);
		expect(report).toContain('\nTo start anyway, run `bunx vite`.');
	});

	it('keeps the same text in warn mode but drops the vite hint', () => {
		const report = formatDvcAssetReport(problems, true);

		expect(report).toContain('  - public/game/assets/sheet.png: missing\n');
		expect(report).toContain('Fix: run `dvc pull -j 4`');
		expect(report).toContain('`dvc push -j 4`, and only then commit the pointer (see CLAUDE.md).');
		expect(report).not.toContain('bunx vite');
	});
});

describe('runDvcAssetCheck', () => {
	let root: string;
	let errors: ReturnType<typeof vi.spyOn>;

	beforeEach(async () => {
		root = await mkdtemp(join(tmpdir(), 'gliese-dvc-run-'));
		await writeFile(join(root, 'sheet.png.dvc'), filePointer('sheet.png', 4));
		errors = vi.spyOn(console, 'error').mockImplementation(() => {});
	});

	afterEach(async () => {
		errors.mockRestore();
		await rm(root, { recursive: true, force: true });
	});

	it('prints the report and fails when a target is missing', () => {
		expect(runDvcAssetCheck(root, false)).toBe(1);
		expect(errors).toHaveBeenCalledOnce();
		expect(errors.mock.calls[0]?.[0]).toContain('sheet.png: missing');
	});

	it('prints the same report but still succeeds with --warn', () => {
		expect(runDvcAssetCheck(root, true)).toBe(0);
		expect(errors).toHaveBeenCalledOnce();
		expect(errors.mock.calls[0]?.[0]).toContain('sheet.png: missing');
	});

	it('prints nothing and succeeds when every target matches', async () => {
		await writeFile(join(root, 'sheet.png'), 'abcd');

		expect(runDvcAssetCheck(root, false)).toBe(0);
		expect(errors).not.toHaveBeenCalled();
	});
});
