import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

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
// Both hydrated and unhydrated checkouts must pass:
// - zero `*.dvc` pointers, zero files named `.gitignore`, and no `.dvc`
//   directory or `config.local` anywhere under `dist/`;
// - for each sampled DVC-tracked asset, a hydrated source under `public/`
//   must appear in `dist/` with identical SHA-256, and an unhydrated
//   source (pointer only, bytes never checked out) must stay absent.
const root = process.cwd();
const distDir = join(root, 'dist');
const publicDir = join(root, 'public');
// One explicit-file target and one directory-target member.
const sampledAssets = ['game/assets/animation-pack.png', 'game/assets/overworld/tiles.png'];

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
