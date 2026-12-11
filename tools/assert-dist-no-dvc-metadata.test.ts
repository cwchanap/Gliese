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

	// The fake cache mirrors `.dvc/cache/files/md5/<2>/<rest>.dir`, and each
	// `.dir` filename is the real MD5 of its manifest bytes (content-addressed,
	// exactly as DVC names them) — the guard verifies that invariant.
	let audioManifestRel = '';

	const md5Of = (contents: string) => createHash('md5').update(contents).digest('hex');

	async function writeManifestRaw(pointerRel: string, manifestJson: string, nfiles: number) {
		const dirMd5 = md5Of(manifestJson);
		const manifestRel = `.dvc/cache/files/md5/${dirMd5.slice(0, 2)}/${dirMd5.slice(2)}.dir`;
		await write(root!, manifestRel, manifestJson);
		await write(root!, pointerRel, `outs:\n- md5: ${dirMd5}.dir\n  nfiles: ${nfiles}\n`);
		return manifestRel;
	}

	async function writeManifest(
		pointerRel: string,
		members: Array<{ relpath: string; contents: string }>
	) {
		return writeManifestRaw(
			pointerRel,
			JSON.stringify(members.map(({ relpath, contents }) => ({ md5: md5Of(contents), relpath }))),
			members.length
		);
	}

	async function makeTree(hydrated: boolean) {
		root = await mkdtemp(join(tmpdir(), 'gliese-dist-guard-'));
		// Sampled assets: explicit-file target, directory-target member, audio member.
		await write(
			root,
			'public/game/assets/animation-pack.png.dvc',
			`outs:\n- md5: ${md5Of('png-bytes')}\n`
		);
		await writeManifest('public/game/assets/overworld.dvc', [
			{ relpath: 'tiles.png', contents: 'tiles-bytes' }
		]);
		audioManifestRel = await writeManifest('public/game/audio.dvc', [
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
		await writeManifest('public/game/audio.dvc', [
			{ relpath: 'bgm-title.mp3', contents: 'mp3-bytes' },
			{ relpath: 'bgm-battle.mp3', contents: 'battle-bytes' }
		]);
		const result = runGuard(tree, ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('bgm-battle.mp3');
	});

	it('--release fails when a manifest entry is malformed (no md5) instead of discarding it', async () => {
		const tree = await makeTree(true);
		// bgm-battle.mp3 has no md5 and is present in neither tree; discarding
		// the entry would let --release pass, so the manifest must fail closed.
		await writeManifestRaw(
			'public/game/audio.dvc',
			JSON.stringify([
				{ md5: md5Of('mp3-bytes'), relpath: 'bgm-title.mp3' },
				{ relpath: 'bgm-battle.mp3' }
			]),
			2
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

	it('--release fails when the cached .dir manifest no longer matches its pointer MD5', async () => {
		const tree = await makeTree(true);
		// Truncated to an empty list under the original content-addressed
		// name: accepting it would silently drop every audio member.
		await write(tree, audioManifestRel, '[]');
		const result = runGuard(tree, ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('cannot verify directory completeness');
	});

	it('--release fails when an unlisted file sits inside a DVC directory (dist parity holds)', async () => {
		const tree = await makeTree(true);
		// Gitignored stray copied to dist/ with matching bytes: parity passes,
		// but the manifest never listed it, so it must not ship.
		await write(tree, 'public/game/audio/stray.mp3', 'stray-bytes');
		await write(tree, 'dist/game/audio/stray.mp3', 'stray-bytes');
		const result = runGuard(tree, ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('stray.mp3');
		expect(result.stderr).toContain('not listed');
	});

	it('--release fails when a directory member path is a directory, not a file', async () => {
		const tree = await makeTree(true);
		await writeManifest('public/game/audio.dvc', [
			{ relpath: 'bgm-title.mp3', contents: 'mp3-bytes' },
			{ relpath: 'bgm-extra.mp3', contents: 'extra-bytes' }
		]);
		// A directory colliding with the member path must record a violation,
		// not throw EISDIR from the MD5 read.
		await mkdir(join(tree, 'public/game/audio/bgm-extra.mp3'), { recursive: true });
		const result = runGuard(tree, ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('bgm-extra.mp3');
		expect(result.stderr).toContain('is not a file');
	});

	it('--release fails when a file pointer carries a .dir md5 instead of a file pin', async () => {
		const tree = await makeTree(true);
		await write(
			tree,
			'public/game/assets/animation-pack.png.dvc',
			`outs:\n- md5: ${md5Of('png-bytes')}.dir\n`
		);
		const result = runGuard(tree, ['--release']);
		expect(result.status).toBe(1);
		expect(result.stderr).toContain('cannot verify asset bytes');
	});
});
