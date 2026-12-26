import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { rankEncounterIds } from '$lib/game/content/rank-battle';

const toolPath = fileURLToPath(new URL('./rank-battle-sim.ts', import.meta.url));
const root = fileURLToPath(new URL('..', import.meta.url));

function runSim(args: string[], timeout = 30_000) {
	return spawnSync('bun', [toolPath, ...args], {
		cwd: root,
		encoding: 'utf8',
		timeout
	});
}

describe('rank battle simulator', () => {
	it('plays every real encounter and passes the target gate', () => {
		const result = runSim(['--runs', '10']);

		expect(result.error).toBeUndefined();
		expect(result.signal).toBeNull();
		expect(result.status, result.stderr).toBe(0);
		expect(result.stdout).toContain('All targets passed (35 forms, 10 runs per player).');
		for (const encounterId of rankEncounterIds) {
			expect(result.stdout, encounterId).toContain(encounterId);
		}
		expect(result.stdout).toContain('big-call');
		expect(result.stdout).toContain('called median');
	});

	it('fails when big-call comparisons have no called runs', () => {
		const result = runSim(['--runs', '1', '--set', 'nerve.bigMoveCost=6']);

		expect(result.error).toBeUndefined();
		expect(result.signal).toBeNull();
		expect(result.status).not.toBe(0);
		expect(result.stdout).toContain('FAILURES');
		expect(result.stdout).toContain('big-call: no run called the big move');
		expect(result.stdout).not.toContain('All targets passed');
	});

	it('exits non-zero when a required target fails', () => {
		const result = runSim(['--runs', '1', '--set', 'foes.sun-crest-captain.finisher.atMs=250000']);

		expect(result.error).toBeUndefined();
		expect(result.signal).toBeNull();
		expect(result.status).not.toBe(0);
		expect(result.stdout).toContain('FAILURES');
		expect(result.stdout).toContain('sun-crest-captain');
		expect(result.stdout).toContain('must fall within 30 s');
	});

	it('rejects a non-numeric tuning override', () => {
		const result = runSim(['--runs', '1', '--set', 'foes.forest-wolf.hp=heavy']);

		expect(result.status).not.toBe(0);
		expect(result.stderr).toContain('expects a tuning number');
	});
});
