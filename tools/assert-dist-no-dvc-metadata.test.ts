import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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

	const md5Of = (contents: string) => createHash('md5').update(contents).digest('hex');

	async function writeManifest(
		relPath: string,
		dirMd5: string,
		members: Array<{ relpath: string; contents: string }>
	) {
		await write(
			root!,
			`.dvc/cache/files/md5/${dirMd5.slice(0, 2)}/${dirMd5.slice(2)}.dir`,
			JSON.stringify(members.map(({ relpath, contents }) => ({ md5: md5Of(contents), relpath })))
		);
		await write(root!, relPath, `outs:\n- md5: ${dirMd5}.dir\n  nfiles: ${members.length}\n`);
	}

	async function makeTree(hydrated: boolean) {
		root = await mkdtemp(join(tmpdir(), 'gliese-dist-guard-'));
		// Sampled assets: explicit-file target, directory-target member, audio member.
		await write(
			root,
			'public/game/assets/animation-pack.png.dvc',
			`outs:\n- md5: ${md5Of('png-bytes')}\n`
		);
		await writeManifest('public/game/assets/overworld.dvc', overworldMd5, [
			{ relpath: 'tiles.png', contents: 'tiles-bytes' }
		]);
		await writeManifest('public/game/audio.dvc', audioMd5, [
			{ relpath: 'bgm-title.mp3', contents: 'mp3-bytes' }
		]);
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
				{ md5: md5Of('mp3-bytes'), relpath: 'bgm-title.mp3' },
				{ md5: md5Of('battle-bytes'), relpath: 'bgm-battle.mp3' }
			])
		);
		const result = runGuard(tree, ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('bgm-battle.mp3');
	});

	it('--release fails when a manifest entry is malformed (no md5) instead of discarding it', async () => {
		const tree = await makeTree(true);
		// bgm-battle.mp3 has no md5 and is present in neither tree; discarding
		// the entry would let --release pass, so the manifest must fail closed.
		await write(
			tree,
			audioManifestRel,
			JSON.stringify([
				{ md5: md5Of('mp3-bytes'), relpath: 'bgm-title.mp3' },
				{ relpath: 'bgm-battle.mp3' }
			])
		);
		const result = runGuard(tree, ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('cannot verify directory completeness');
	});

	it('--release fails when a hydrated directory member is missing from dist/', async () => {
		const tree = await makeTree(true);
		await rm(join(tree, 'dist/game/audio/bgm-title.mp3'));
		const result = runGuard(tree, ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('bgm-title.mp3');
	});

	it('--release fails when explicit-file bytes are stale vs the pointer MD5 (dist parity holds)', async () => {
		const tree = await makeTree(true);
		// Both trees carry the same stale bytes: SHA-256 parity passes, but
		// they no longer match the pointer a fresh `dvc checkout` would pin.
		await write(tree, 'public/game/assets/animation-pack.png', 'stale-bytes');
		await write(tree, 'dist/game/assets/animation-pack.png', 'stale-bytes');
		const result = runGuard(tree, ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('animation-pack.png');
		expect(result.stderr).toContain('MD5 differs');
	});

	it('--release fails when a directory member is stale vs its manifest MD5 (dist parity holds)', async () => {
		const tree = await makeTree(true);
		await write(tree, 'public/game/assets/overworld/tiles.png', 'stale-bytes');
		await write(tree, 'dist/game/assets/overworld/tiles.png', 'stale-bytes');
		const result = runGuard(tree, ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('tiles.png');
		expect(result.stderr).toContain('MD5 differs');
	});
});
