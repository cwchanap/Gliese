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

	// Fake directory-target md5s; the matching `.dir` manifests live in the
	// fake cache below, mirroring `.dvc/cache/files/md5/<2>/<rest>.dir`.
	const overworldMd5 = 'fedcba9876543210fedcba9876543210';
	const audioMd5 = '0123456789abcdef0123456789abcdef';
	const audioManifestRel = `.dvc/cache/files/md5/${audioMd5.slice(0, 2)}/${audioMd5.slice(2)}.dir`;

	async function writeManifest(relPath: string, md5: string, members: string[]) {
		await write(
			root!,
			`.dvc/cache/files/md5/${md5.slice(0, 2)}/${md5.slice(2)}.dir`,
			JSON.stringify(members.map((relpath) => ({ md5: 'unused', relpath })))
		);
		await write(root!, relPath, `outs:\n- md5: ${md5}.dir\n  nfiles: ${members.length}\n`);
	}

	async function makeTree(hydrated: boolean) {
		root = await mkdtemp(join(tmpdir(), 'gliese-dist-guard-'));
		// Sampled assets: explicit-file target, directory-target member, audio member.
		await write(root, 'public/game/assets/animation-pack.png.dvc', 'outs:\n');
		await writeManifest('public/game/assets/overworld.dvc', overworldMd5, ['tiles.png']);
		await writeManifest('public/game/audio.dvc', audioMd5, ['bgm-title.mp3']);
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

	it('--release fails when a non-sampled directory member is missing from both trees', async () => {
		const tree = await makeTree(true);
		// bgm-battle.mp3 is listed in the audio `.dir` manifest but present in
		// neither public/ nor dist/ (and is not a sampled asset).
		await write(
			tree,
			audioManifestRel,
			JSON.stringify([
				{ md5: 'unused', relpath: 'bgm-title.mp3' },
				{ md5: 'unused', relpath: 'bgm-battle.mp3' }
			])
		);
		const result = runGuard(tree, ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('bgm-battle.mp3');
	});

	it('--release fails when a hydrated directory member is missing from dist/', async () => {
		const tree = await makeTree(true);
		await rm(join(tree, 'dist/game/audio/bgm-title.mp3'));
		const result = runGuard(tree, ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('bgm-title.mp3');
	});
});
