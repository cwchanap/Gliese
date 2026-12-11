import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

// Post-build guard: `dist/` must never ship DVC metadata. Vite copies
// `public/` verbatim, so without the strip plugin in vite.config.ts the
// `*.dvc` pointers and per-directory `.gitignore` files would leak into
// the bundle Tauri packages. Run after any frontend build, before
// packaging or serving the output:
//
//   bun run build                       # plain mode
//   bun tools/assert-dist-no-dvc-metadata.ts
//   bun run build --mode tauri          # Tauri mode
//   bun tools/assert-dist-no-dvc-metadata.ts
//   bun run story:assert-no-frontend-prose
//
// Both hydrated and unhydrated checkouts must pass the default check:
// - zero `*.dvc` pointers, zero files named `.gitignore`, and no `.dvc`
//   directory or `config.local` anywhere under `dist/`;
// - for each sampled DVC-tracked asset, a hydrated source under `public/`
//   must appear in `dist/` with identical SHA-256, and an unhydrated
//   source (pointer only, bytes never checked out) must stay absent.
//
// `--release` (the `tauri build` / `build:tauri` path) additionally requires
// complete hydration: every `*.dvc` pointer target under `public/` must be
// present with SHA-256 parity in `dist/`, every member listed in a
// directory target's `.dir` manifest must be present in `public/` (walking
// `public/` alone cannot see a member deleted from both trees), and every
// target's bytes must MD5-match its pointer / manifest entry — dist-vs-
// public parity alone accepts a stale checkout left behind by a skipped
// `dvc checkout`. A packaging build must never succeed in an unhydrated
// or stale checkout, while compile-only checks keep the lenient default.
const root = process.cwd();
const distDir = join(root, 'dist');
const publicDir = join(root, 'public');
const requireHydrated = process.argv.includes('--release');
// One explicit-file target, one directory-target member, one audio member.
const sampledAssets = [
	'game/assets/animation-pack.png',
	'game/assets/overworld/tiles.png',
	'game/audio/bgm-title.mp3'
];

if (!existsSync(distDir)) {
	console.error('dist/ does not exist. Run a frontend build before checking its output.');
	process.exit(1);
}

const violations: string[] = [];

for (const entryPath of walkEntries(distDir)) {
	const name = basename(entryPath);
	if (name.endsWith('.dvc')) violations.push(`${entryPath}: DVC pointer file in dist/`);
	if (name === '.gitignore') violations.push(`${entryPath}: nested .gitignore in dist/`);
	if (name === '.dvc') violations.push(`${entryPath}: DVC metadata directory in dist/`);
	if (name === 'config.local') violations.push(`${entryPath}: DVC local config in dist/`);
}

const sampled: string[] = [];
for (const relPath of sampledAssets) {
	const sourcePath = join(publicDir, relPath);
	const distPath = join(distDir, relPath);
	const hydrated = existsSync(sourcePath);
	if (hydrated && !existsSync(distPath)) {
		violations.push(`${distPath}: hydrated asset missing from dist/`);
		continue;
	}
	if (!hydrated && existsSync(distPath)) {
		violations.push(`${distPath}: asset present in dist/ but source is unhydrated`);
		continue;
	}
	if (!hydrated && requireHydrated) {
		violations.push(
			`${sourcePath}: sampled asset missing from public/ (unhydrated); release builds require complete hydration — run 'dvc checkout' (or 'dvc pull -j 4') first`
		);
		continue;
	}
	if (hydrated) {
		const sourceHash = sha256(sourcePath);
		const distHash = sha256(distPath);
		if (sourceHash !== distHash) {
			violations.push(`${distPath}: SHA-256 differs from ${sourcePath}`);
			continue;
		}
		sampled.push(`${relPath} (hydrated, SHA-256 parity)`);
	} else {
		sampled.push(`${relPath} (unhydrated, absent)`);
	}
}

// Release completeness: every DVC pointer target shipped from `public/`
// must be hydrated and byte-identical in `dist/`. Directory targets are
// checked file by file (`*.dvc` pointers and nested `.gitignore` files are
// stripped from dist by design, so they are skipped).
if (requireHydrated && existsSync(publicDir)) {
	for (const pointerPath of walkEntries(publicDir)) {
		if (!pointerPath.endsWith('.dvc')) continue;
		const targetRel = relative(publicDir, pointerPath).slice(0, -'.dvc'.length);
		const targetPublic = join(publicDir, targetRel);
		if (!existsSync(targetPublic)) {
			violations.push(
				`${targetPublic}: DVC target missing from public/ (unhydrated); release builds require complete hydration — run 'dvc checkout' (or 'dvc pull -j 4') first`
			);
			continue;
		}
		const isDirectoryTarget = statSync(targetPublic).isDirectory();
		const publicFiles = isDirectoryTarget
			? [...walkEntries(targetPublic)].filter(
					(entry) => statSync(entry).isFile() && basename(entry) !== '.gitignore'
				)
			: [targetPublic];
		if (isDirectoryTarget) {
			const members = directoryManifestEntries(pointerPath);
			if (members === null) {
				violations.push(
					`${pointerPath}: cannot verify directory completeness — DVC directory manifest (.dir) missing or malformed under .dvc/cache; release builds require a hydrated checkout — run 'dvc checkout' (or 'dvc pull -j 4') first`
				);
			} else {
				for (const member of members) {
					const memberPath = join(targetPublic, member.relpath);
					if (!existsSync(memberPath)) {
						violations.push(
							`${memberPath}: DVC directory member listed in the ${pointerPath} manifest is missing from public/; release builds require complete hydration — run 'dvc checkout' (or 'dvc pull -j 4') first`
						);
					} else if (!statSync(memberPath).isFile()) {
						violations.push(
							`${memberPath}: DVC directory member listed in the ${pointerPath} manifest is not a file in public/; release builds require complete hydration — run 'dvc checkout' (or 'dvc pull -j 4') first`
						);
					} else if (md5(memberPath) !== member.md5) {
						violations.push(
							`${memberPath}: MD5 differs from the ${pointerPath} manifest (stale or altered asset); release builds require complete hydration — run 'dvc checkout' (or 'dvc pull -j 4') first`
						);
					}
				}
				// DVC directories are gitignored, so a stray file here is invisible
				// to git yet Vite copies it into dist/ and parity passes — flag any
				// file the manifest does not list instead of shipping it silently.
				const expected = new Set(members.map((member) => join(targetPublic, member.relpath)));
				for (const file of publicFiles) {
					if (!expected.has(file)) {
						violations.push(
							`${file}: file inside DVC directory ${targetPublic} is not listed in the ${pointerPath} manifest (untracked asset would ship in dist/); remove it or 'dvc add' the owning target, push, and commit the updated pointer`
						);
					}
				}
			}
		} else {
			const expectedMd5 = pointerMd5(pointerPath);
			if (expectedMd5 === null) {
				violations.push(
					`${pointerPath}: cannot verify asset bytes — DVC pointer carries no md5; release builds require complete hydration — run 'dvc checkout' (or 'dvc pull -j 4') first`
				);
			} else if (md5(targetPublic) !== expectedMd5) {
				violations.push(
					`${targetPublic}: MD5 differs from the ${pointerPath} pointer (stale or altered asset); release builds require complete hydration — run 'dvc checkout' (or 'dvc pull -j 4') first`
				);
			}
		}
		for (const file of publicFiles) {
			const distFile = join(distDir, relative(publicDir, file));
			if (!existsSync(distFile)) {
				violations.push(`${distFile}: hydrated asset missing from dist/`);
			} else if (sha256(file) !== sha256(distFile)) {
				violations.push(`${distFile}: SHA-256 differs from ${file}`);
			}
		}
	}
}

if (violations.length > 0) {
	console.error('dist/ contains DVC metadata or mismatched assets:');
	for (const violation of violations) {
		console.error(`- ${violation}`);
	}
	process.exit(1);
}

console.log('No DVC metadata in dist/. Sampled assets:');
for (const line of sampled) {
	console.log(`- ${line}`);
}

// Members of a directory target, from its `.dir` manifest in the local DVC
// cache (`.dvc/cache/files/md5/<2>/<rest>.dir`, a JSON list of `{md5,
// relpath}` entries). Returns null when the pointer carries no `.dir` md5,
// the manifest cannot be read/parsed, or any entry is malformed (discarding
// one could hide a member missing from both trees). shortcut: assumes the
// default cache layout; a custom `cache.dir` fails closed at the caller — extend the
// lookup if a custom cache location is ever used for release builds.
function directoryManifestEntries(
	pointerPath: string
): Array<{ md5: string; relpath: string }> | null {
	const match = readFileSync(pointerPath, 'utf8').match(/md5:\s*([0-9a-f]+)\.dir\b/);
	if (!match) return null;
	const dirMd5 = match[1];
	const manifestPath = join(
		root,
		'.dvc',
		'cache',
		'files',
		'md5',
		dirMd5.slice(0, 2),
		`${dirMd5.slice(2)}.dir`
	);
	try {
		const raw = readFileSync(manifestPath);
		// The cache filename is the manifest's own md5 (content-addressed);
		// a truncated or edited manifest under the old name fails closed
		// here instead of silently dropping members.
		if (createHash('md5').update(raw).digest('hex') !== dirMd5) return null;
		const entries: unknown = JSON.parse(raw.toString('utf8'));
		if (!Array.isArray(entries)) return null;
		const members: Array<{ md5: string; relpath: string }> = [];
		for (const entry of entries) {
			if (
				typeof entry !== 'object' ||
				entry === null ||
				!('relpath' in entry) ||
				typeof entry.relpath !== 'string' ||
				!('md5' in entry) ||
				typeof entry.md5 !== 'string'
			) {
				return null;
			}
			members.push({ md5: entry.md5, relpath: entry.relpath });
		}
		return members;
	} catch {
		return null;
	}
}

// The file md5 a pointer pins (`md5: <hash>`); a `.dir` directory pointer
// returns null so it never passes as a file pin.
function pointerMd5(pointerPath: string): string | null {
	const match = readFileSync(pointerPath, 'utf8').match(/md5:\s*([0-9a-f]+)(?!\.dir)\b/);
	return match ? match[1] : null;
}

function md5(filePath: string): string {
	return createHash('md5').update(readFileSync(filePath)).digest('hex');
}

function sha256(filePath: string): string {
	return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

function* walkEntries(dir: string): Generator<string> {
	for (const entry of readdirSync(dir)) {
		const entryPath = join(dir, entry);
		yield entryPath;
		if (statSync(entryPath).isDirectory()) {
			yield* walkEntries(entryPath);
		}
	}
}
