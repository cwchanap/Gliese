import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const toolPath = fileURLToPath(new URL('./assert-dist-no-dvc-metadata.ts', import.meta.url));

function runGuard(root: string, extraArgs: string[] = []) {
	return spawnSync('bun', [toolPath, ...extraArgs], { cwd: root, encoding: 'utf8' });
}

async function write(root: string, rel: string, contents: string) {
	const path = join(root, rel);
	await mkdir(join(path, '..'), { recursive: true });
	await writeFile(path, contents);
}

describe('assert-dist-no-dvc-metadata', () => {
	let root: string | undefined;

	afterEach(async () => {
		if (root) await rm(root, { recursive: true, force: true });
		root = undefined;
	});

	async function makeTree(hydrated: boolean) {
		root = await mkdtemp(join(tmpdir(), 'gliese-dist-guard-'));
		// Sampled assets: explicit-file target, directory-target member, audio member.
		await write(root, 'public/game/assets/animation-pack.png.dvc', 'outs:\n');
		await write(root, 'public/game/assets/overworld.dvc', 'outs:\n');
		await write(root, 'public/game/audio.dvc', 'outs:\n');
		if (hydrated) {
			await write(root, 'public/game/assets/animation-pack.png', 'png-bytes');
			await write(root, 'public/game/assets/overworld/tiles.png', 'tiles-bytes');
			await write(root, 'public/game/assets/overworld/.gitignore', '/tiles.png\n');
			await write(root, 'public/game/audio/bgm-title.mp3', 'mp3-bytes');
			await write(root, 'dist/game/assets/animation-pack.png', 'png-bytes');
			await write(root, 'dist/game/assets/overworld/tiles.png', 'tiles-bytes');
			await write(root, 'dist/game/audio/bgm-title.mp3', 'mp3-bytes');
		}
		await write(root, 'dist/index.html', '<html></html>');
		return root;
	}

	it('passes unhydrated by default (compile-only checks stay green)', async () => {
		const result = runGuard(await makeTree(false));
		expect(result.status, result.stderr).toBe(0);
		expect(result.stdout).toContain('unhydrated, absent');
	});

	it('--release fails when assets are missing (unhydrated packaging must not succeed)', async () => {
		const result = runGuard(await makeTree(false), ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('release builds require complete hydration');
	});

	it('--release passes when every DVC target is hydrated with dist parity', async () => {
		const result = runGuard(await makeTree(true), ['--release']);
		expect(result.status, result.stderr).toBe(0);
		expect(result.stdout).toContain('SHA-256 parity');
	});

	it('--release fails when a hydrated directory member is missing from dist/', async () => {
		const tree = await makeTree(true);
		await rm(join(tree, 'dist/game/audio/bgm-title.mp3'));
		const result = runGuard(tree, ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('bgm-title.mp3');
	});
});
