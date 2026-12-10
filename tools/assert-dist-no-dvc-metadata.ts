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
// present with SHA-256 parity in `dist/`. A packaging build must never
// succeed in an unhydrated checkout, while compile-only checks keep the
// lenient default above.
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
		const publicFiles = statSync(targetPublic).isDirectory()
			? [...walkEntries(targetPublic)].filter(
					(entry) => statSync(entry).isFile() && basename(entry) !== '.gitignore'
				)
			: [targetPublic];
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
