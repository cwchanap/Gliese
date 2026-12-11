import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { removeDvcMetadataFromOutputDir } from '../vite.config';

describe('removeDvcMetadataFromOutputDir', () => {
	let outDir: string | undefined;

	afterEach(async () => {
		if (outDir) await rm(outDir, { recursive: true, force: true });
		outDir = undefined;
	});

	it('removes only *.dvc pointers and .gitignore files, recursively', async () => {
		outDir = await mkdtemp(join(tmpdir(), 'gliese-dvc-output-'));
		await mkdir(join(outDir, 'game', 'assets', 'overworld'), { recursive: true });
		await writeFile(join(outDir, 'game', 'assets', 'starter-pack.png.dvc'), 'outs:\n');
		await writeFile(join(outDir, 'game', 'assets', '.gitignore'), '/starter-pack.png\n');
		await writeFile(join(outDir, 'game', 'assets', 'starter-pack.png'), 'real-bytes');
		await writeFile(join(outDir, 'game', 'assets', 'overworld', 'tiles.png.dvc'), 'outs:\n');
		await writeFile(join(outDir, 'game', '.gitignore'), '/assets\n');
		await writeFile(join(outDir, 'game', 'keep.gitignore'), 'not-a-dvc-ignore');
		await writeFile(join(outDir, 'index.html'), '<html></html>');

		await removeDvcMetadataFromOutputDir(outDir);

		await expect(
			readFile(join(outDir, 'game', 'assets', 'starter-pack.png'), 'utf8')
		).resolves.toBe('real-bytes');
		await expect(readFile(join(outDir, 'game', 'keep.gitignore'), 'utf8')).resolves.toBe(
			'not-a-dvc-ignore'
		);
		await expect(readFile(join(outDir, 'index.html'), 'utf8')).resolves.toBe('<html></html>');
		await expect(
			readFile(join(outDir, 'game', 'assets', 'starter-pack.png.dvc'), 'utf8')
		).rejects.toThrow();
		await expect(readFile(join(outDir, 'game', 'assets', '.gitignore'), 'utf8')).rejects.toThrow();
		await expect(
			readFile(join(outDir, 'game', 'assets', 'overworld', 'tiles.png.dvc'), 'utf8')
		).rejects.toThrow();
		await expect(readFile(join(outDir, 'game', '.gitignore'), 'utf8')).rejects.toThrow();
	});

	it('is a no-op when the output dir does not exist (failed build)', async () => {
		outDir = await mkdtemp(join(tmpdir(), 'gliese-dvc-output-missing-'));
		await rm(outDir, { recursive: true, force: true });

		await expect(removeDvcMetadataFromOutputDir(outDir)).resolves.toBeUndefined();
	});

	it('leaves an empty output dir untouched', async () => {
		outDir = await mkdtemp(join(tmpdir(), 'gliese-dvc-output-empty-'));

		await expect(removeDvcMetadataFromOutputDir(outDir)).resolves.toBeUndefined();
	});
});
