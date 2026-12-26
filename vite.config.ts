import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { playwright } from '@vitest/browser-playwright';
import type { Plugin } from 'vite';
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';

// DVC pointer files (`*.dvc`) and DVC's per-directory `.gitignore` files sit
// next to the tracked assets under `public/`, and Vite copies `public/`
// verbatim into the output dir. This build-only plugin strips those two
// metadata shapes back out of the resolved output dir after the public copy
// (closeBundle) so `dist/` never ships DVC metadata. Recursion starts at the
// output dir, so source/public/DVC metadata and real asset bytes are never
// touched, and runtime asset URLs do not change.
export async function removeDvcMetadataFromOutputDir(outDir: string): Promise<void> {
	// Vite runs closeBundle even when the build failed before writing any
	// output, so a missing dir is a no-op here — never mask the real error.
	let entries;
	try {
		entries = await readdir(outDir, { withFileTypes: true });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
		throw error;
	}
	for (const entry of entries) {
		const entryPath = path.join(outDir, entry.name);
		if (entry.isDirectory()) {
			await removeDvcMetadataFromOutputDir(entryPath);
		} else if (entry.name.endsWith('.dvc') || entry.name === '.gitignore') {
			await rm(entryPath);
		}
	}
}

function stripDvcMetadataFromOutput(): Plugin {
	let outDir = '';
	let writeOutput = true;
	return {
		name: 'strip-dvc-output-metadata',
		apply: 'build',
		enforce: 'post',
		configResolved(config) {
			outDir = path.resolve(config.root, config.build.outDir);
			writeOutput = config.build.write !== false;
		},
		async closeBundle() {
			if (!writeOutput || !outDir) return;
			await removeDvcMetadataFromOutputDir(outDir);
		}
	};
}

export default defineConfig({
	plugins: [tailwindcss(), svelte(), stripDvcMetadataFromOutput()],
	resolve: {
		alias: {
			$lib: path.resolve(__dirname, 'src/lib')
		}
	},
	server: {
		port: 5173,
		strictPort: true
	},
	preview: {
		port: 4173,
		strictPort: true
	},
	// Pre-bundle the Tauri modules that only main.ts reaches. Discovering them mid-run makes
	// Vite reload the browser test page, which flakily fails whichever spec is importing.
	optimizeDeps: {
		include: ['@tauri-apps/api/window', '@tauri-apps/plugin-fs']
	},
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					},
					setupFiles: ['./src/browser-test-setup.ts'],
					include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**']
				}
			},
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					testTimeout: 60_000,
					hookTimeout: 60_000,
					include: [
						'src/**/*.{test,spec}.{js,ts}',
						// vitest-native and CI-safe tools specs: no
						// bun:test/node:test imports, CPU-cheap.
						'tools/validate-heroic-ui-art.test.ts',
						// e2e run-budget logic: pure node, no Playwright worker.
						'tools/e2e-timeout-budget.test.ts',
						// Vite output metadata stripper: temp-dir fs only.
						'tools/strip-dvc-output-metadata.test.ts',
						// Dist DVC-metadata guard: temp-dir trees + bun subprocess.
						'tools/assert-dist-no-dvc-metadata.test.ts',
						// Rank-battle simulator termination: bun subprocess, short timeout.
						'tools/rank-battle-sim.test.ts',
						// Dev-time DVC hydration check: temp-dir trees, stat-only.
						'tools/check-dvc-assets.test.ts'
					],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
