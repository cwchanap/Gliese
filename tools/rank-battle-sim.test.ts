import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const toolPath = fileURLToPath(new URL('./rank-battle-sim.ts', import.meta.url));
const root = fileURLToPath(new URL('..', import.meta.url));

describe('rank battle simulator', () => {
	it('terminates a short run even when a fight could stall', () => {
		const result = spawnSync('bun', [toolPath, '--runs', '1'], {
			cwd: root,
			encoding: 'utf8',
			timeout: 10_000
		});

		expect(result.error).toBeUndefined();
		expect(result.signal).toBeNull();
		expect(result.status, result.stderr).toBe(0);
		expect(result.stdout).toContain('ranks-wolves');
	});
});
