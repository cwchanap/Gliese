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
		// `path:` is a single-quoted, double-quoted, or bare value (spaces allowed); no YAML escapes.
		const pathMatch = pointer.match(/^\s*path:[ \t]*(?:'([^']*)'|"([^"]*)"|(\S.*?))[ \t]*$/m);
		const path = pathMatch?.[1] ?? pathMatch?.[2] ?? pathMatch?.[3];
		const size = pointer.match(/^\s*size:\s*(\d+)/m)?.[1];
		const nfiles = pointer.match(/^\s*nfiles:\s*(\d+)/m)?.[1];
		// DVC marks a directory pointer by the `.dir` suffix on its md5.
		const isDirectory = /md5:\s*\w+\.dir\b/.test(pointer);
		if (!path || !size) {
			problems.push(`${show(pointerPath)}: pointer has no path or size`);
			continue;
		}
		if (isDirectory && nfiles === undefined) {
			problems.push(`${show(pointerPath)}: directory pointer has no nfiles`);
			continue;
		}

		const target = join(dirname(pointerPath), path);
		const name = show(target);
		// Undefined for a missing target and for a dangling symlink (DVC symlink cache type).
		const stat = statSync(target, { throwIfNoEntry: false });
		if (!stat) {
			problems.push(`${name}: missing`);
		} else if (!isDirectory) {
			if (!stat.isFile()) {
				problems.push(`${name}: expected a file`);
			} else if (stat.size !== Number(size)) {
				problems.push(`${name}: size is ${stat.size} bytes, pointer expects ${size}`);
			}
		} else if (!stat.isDirectory()) {
			problems.push(`${name}: expected a directory`);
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

/** The text the CLI prints for `problems`, or null when there is nothing to report. */
export function formatDvcAssetReport(problems: string[], warn: boolean): string | null {
	if (problems.length === 0) return null;
	return [
		'Game assets are missing or out of date (public/ does not match its DVC pointers):',
		...problems.map((problem) => `  - ${problem}`),
		'',
		'Fix: run `dvc pull -j 4` (afterwards `dvc status --json` should print {}).',
		'Changed an asset on purpose? Publish it with `dvc add <target>`, then `dvc push -j 4`, and only then commit the pointer (see CLAUDE.md).',
		...(warn ? [] : ['To start anyway, run `bunx vite`.'])
	].join('\n');
}

/** Prints the report for `publicDir` to stderr, if any; returns the exit code (always 0 when `warn`). */
export function runDvcAssetCheck(publicDir: string, warn: boolean): number {
	const report = formatDvcAssetReport(findDvcAssetProblems(publicDir), warn);
	if (!report) return 0;
	console.error(report);
	return warn ? 0 : 1;
}

if (import.meta.main) {
	process.exitCode = runDvcAssetCheck(
		join(process.cwd(), 'public'),
		process.argv.includes('--warn')
	);
}
