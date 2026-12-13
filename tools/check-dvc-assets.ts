import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';

// Dev-time guard: every DVC-managed target under `public/` must be on disk
// and match its `*.dvc` pointer. A `git pull` brings new pointers but not
// their bytes, and a missing sprite sheet only shows up later as a frozen
// game. Stat-only (size, and file count for directories), so it is fast and
// needs no `.dvc/cache`; byte-exact proof stays with `dvc status` and the
// asset tests.
//
//   bun tools/check-dvc-assets.ts           # exit 1 on problems (`bun run dev`)
//   bun tools/check-dvc-assets.ts --warn    # same text, always exit 0 (git hooks)

/** One line per DVC target under `publicDir` that is missing or differs from its pointer. */
export function findDvcAssetProblems(publicDir: string): string[] {
	const problems: string[] = [];
	const show = (file: string) => relative(dirname(publicDir), file);
	for (const { path: pointerPath } of listFiles(publicDir)) {
		if (!pointerPath.endsWith('.dvc')) continue;
		const pointer = readFileSync(pointerPath, 'utf8');
		const path = pointer.match(/^\s*path:\s*(\S+)/m)?.[1];
		const size = pointer.match(/^\s*size:\s*(\d+)/m)?.[1];
		const nfiles = pointer.match(/^\s*nfiles:\s*(\d+)/m)?.[1];
		if (!path || !size) {
			problems.push(`${show(pointerPath)}: pointer has no path or size`);
			continue;
		}

		const target = join(dirname(pointerPath), path);
		const name = show(target);
		// Undefined for a missing target and for a dangling symlink (DVC symlink cache type).
		const stat = statSync(target, { throwIfNoEntry: false });
		if (!stat) {
			problems.push(`${name}: missing`);
		} else if (nfiles === undefined) {
			if (stat.size !== Number(size)) {
				problems.push(`${name}: size is ${stat.size} bytes, pointer expects ${size}`);
			}
		} else {
			// Dotfiles (`.gitignore`, `.DS_Store`) are not part of a DVC directory.
			const files = listFiles(target).filter((file) => !basename(file.path).startsWith('.'));
			const actual = files.reduce((total, file) => total + file.size, 0);
			if (files.length !== Number(nfiles)) {
				problems.push(`${name}: has ${files.length} files, pointer expects ${nfiles}`);
			} else if (actual !== Number(size)) {
				problems.push(`${name}: files total ${actual} bytes, pointer expects ${size}`);
			}
		}
	}
	return problems;
}

/** Regular files under `dir`; entries that cannot be stat'ed (dangling symlinks) are skipped. */
function listFiles(dir: string): { path: string; size: number }[] {
	return readdirSync(dir, { recursive: true, encoding: 'utf8' }).flatMap((entry) => {
		const path = join(dir, entry);
		const stat = statSync(path, { throwIfNoEntry: false });
		return stat?.isFile() ? [{ path, size: stat.size }] : [];
	});
}

if (import.meta.main) {
	const warn = process.argv.includes('--warn');
	const problems = findDvcAssetProblems(join(process.cwd(), 'public'));
	if (problems.length > 0) {
		const publish =
			'Changed an asset on purpose? Publish it with `dvc add <target>` (see CLAUDE.md)';
		console.error(
			[
				'Game assets are missing or out of date (public/ does not match its DVC pointers):',
				...problems.map((problem) => `  - ${problem}`),
				'',
				'Fix: run `dvc pull -j 4` (afterwards `dvc status --json` should print {}).',
				warn ? `${publish}.` : `${publish}, or start anyway with \`bunx vite\`.`
			].join('\n')
		);
		if (!warn) process.exitCode = 1;
	}
}
