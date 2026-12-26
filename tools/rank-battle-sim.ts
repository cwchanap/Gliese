/**
 * Plays every real encounter at its story reference point with scripted players, 200 runs each,
 * and checks the design's simulator targets. Exits non-zero when any required target fails or is
 * missing.
 *
 *   bun tools/rank-battle-sim.ts
 *   bun tools/rank-battle-sim.ts --runs 20
 *   bun tools/rank-battle-sim.ts --set foes.forest-wolf.hp=70 --set snare.refillMs=5000
 */
import { parseArgs } from 'node:util';

import { rankEncounterIds, rankPacks, type RankEncounterId } from '$lib/game/content/rank-battle';
import {
	callRankAlly,
	createRankBattle,
	isSnareProof,
	stepRankBattle,
	type RankBattleState,
	type RankInput
} from '$lib/game/core/rank-battle/battle';
import {
	directions,
	sameSpot,
	stepSpot,
	type Direction,
	type Spot
} from '$lib/game/core/rank-battle/board';
import { createReferenceRankBattleSetup } from '$lib/game/core/rank-battle/setup';
import { rankTuning, type RankAllyId } from '$lib/game/core/rank-battle/tuning';

const frameMs = 1000 / 60;
const timeLimitMs = 180_000;
/** The simulator's own frame cap, so a clock that stops still ends after 3 simulated minutes. */
const frameLimit = Math.ceil(timeLimitMs / frameMs);
const idle: RankInput = { press: null, held: null, snare: false };
/** Every player opens with one fresh step, which starts the fight clock. */
const openingStep: RankInput = { ...idle, press: 'up' };

type PolicyKind = 'stand' | 'dodge' | 'bait' | 'big-call';
const policyKinds: readonly PolicyKind[] = ['stand', 'dodge', 'bait', 'big-call'];

/** The 13 packs out on the hunting days: they can be met before or after the trial's ally joins. */
const roamingAlly: Partial<Record<RankEncounterId, RankAllyId>> = {
	'wildwood-wolves-mouth': 'lirra',
	'wildwood-wolves-climb': 'lirra',
	'wildwood-wolves-crossing': 'lirra',
	'wildwood-wolves-cave': 'lirra',
	'mistfen-toads-entry': 'lirra',
	'mistfen-toads-curve': 'lirra',
	'mistfen-toads-reeds': 'lirra',
	'mistfen-toads-pool': 'lirra',
	'mistfen-toads-gate': 'lirra',
	'silverpine-wolves-corridor': 'drogg',
	'silverpine-wolves-bridge': 'drogg',
	'silverpine-wolves-falls': 'drogg',
	'silverpine-wolves-terrace': 'drogg'
};

type TargetRow = {
	encounterId: RankEncounterId;
	allies: readonly RankAllyId[];
	allyLabel: string;
	label: string;
};

function allyLabel(allies: readonly RankAllyId[]): string {
	return allies.length > 0 ? allies.join('+') : 'alone';
}

function buildRows(): TargetRow[] {
	const rows: TargetRow[] = [];
	for (const encounterId of rankEncounterIds) {
		const reference = createReferenceRankBattleSetup(encounterId);
		const roaming = roamingAlly[encounterId];
		if (roaming) {
			const alone: TargetRow = {
				encounterId,
				allies: [],
				allyLabel: 'alone',
				label: `${encounterId} alone`
			};
			const withAlly: TargetRow = {
				encounterId,
				allies: [roaming],
				allyLabel: roaming,
				label: `${encounterId} +${roaming}`
			};
			rows.push(alone, withAlly);
			continue;
		}
		rows.push({
			encounterId,
			allies: reference.allies ?? [],
			allyLabel: allyLabel(reference.allies ?? []),
			label: encounterId
		});
	}
	return rows;
}

function reactionAt(
	noticed: Map<string, number>,
	key: string,
	now: number,
	random: () => number
): number {
	const at = noticed.get(key);
	if (at !== undefined) return at;
	const ready = now + 250 + random() * 150;
	noticed.set(key, ready);
	return ready;
}

function isTaken(state: RankBattleState, spot: Spot): boolean {
	if (state.allies.some((ally) => sameSpot(ally.spot, spot))) return true;
	return state.foes.some(
		(foe) =>
			foe.hp > 0 && (foe.stage === 'recovery' || foe.stage === 'held') && sameSpot(foe.spot, spot)
	);
}

function isLitSpot(state: RankBattleState, spot: Spot): boolean {
	return state.foes.some((foe) => foe.hp > 0 && foe.lit.some((lit) => sameSpot(lit, spot)));
}

function freeDirections(state: RankBattleState): Direction[] {
	return directions.filter((direction) => {
		const to = stepSpot(state.hero.spot, direction);
		return to !== null && !isTaken(state, to) && !isLitSpot(state, to);
	});
}

/** A safe step; baiting prefers sideways so it ends up in another lane from a held beast. */
function escapeDirection(
	state: RankBattleState,
	baiting: boolean,
	random: () => number
): Direction | null {
	const free = freeDirections(state);
	const sideways = free.filter((direction) => direction === 'up' || direction === 'down');
	const choices = baiting && sideways.length > 0 ? sideways : free;
	return choices[Math.floor(random() * choices.length)] ?? null;
}

function createPolicy(kind: PolicyKind): Policy {
	const noticed = new Map<string, number>();
	const baiting = kind === 'bait' || kind === 'big-call';

	return (state, random) => {
		if (kind === 'stand') return idle;

		const { hero, now } = state;
		const threats = state.foes.filter(
			(foe) => foe.hp > 0 && foe.lit.some((spot) => sameSpot(spot, hero.spot))
		);

		if (threats.length > 0) {
			const ready = threats.some((threat) => {
				if (threat.stage !== 'windup') return true;
				return (
					now >=
					reactionAt(noticed, `windup:${threat.unitId}:${threat.stageStartedAt}`, now, random)
				);
			});
			if (!ready) return idle;

			const direction = escapeDirection(state, baiting, random);
			if (!direction) return idle;

			const trapHere = state.traps.some((trap) => sameSpot(trap.spot, hero.spot));
			const canSnare =
				baiting &&
				!trapHere &&
				state.snares > 0 &&
				now >= hero.staggeredUntil &&
				threats.some((threat) => !isSnareProof(threat));

			return { ...idle, press: direction, snare: canSnare };
		}

		if (baiting) {
			const held = state.foes.find(
				(foe) => foe.hp > 0 && foe.stage === 'held' && foe.spot.lane === hero.spot.lane
			);
			if (held) {
				const readyAt = reactionAt(
					noticed,
					`held:${held.unitId}:${held.stageStartedAt}`,
					now,
					random
				);
				if (now >= readyAt && now >= hero.nextStepAt && now >= hero.staggeredUntil) {
					const free = freeDirections(state);
					const sideways = free.filter((direction) => direction === 'up' || direction === 'down');
					const direction =
						sideways[Math.floor(random() * sideways.length)] ??
						free[Math.floor(random() * free.length)] ??
						null;
					if (direction) return { ...idle, press: direction };
				}
			}
		}

		return idle;
	};
}

type Policy = (state: RankBattleState, random: () => number) => RankInput;

type RunResult = {
	outcome: 'victory' | 'defeat' | 'timeout';
	seconds: number;
	hits: number;
	calls: number;
	missedCalls: number;
	minDreamWolfHp: number | null;
};

const referenceSetups = new Map(
	rankEncounterIds.map((encounterId) => [encounterId, createReferenceRankBattleSetup(encounterId)])
);

function play(row: TargetRow, kind: PolicyKind, random: () => number): RunResult {
	const reference = referenceSetups.get(row.encounterId)!;
	const state = createRankBattle({ ...reference, allies: [...row.allies] });
	const policy = createPolicy(kind);
	let frames = 0;
	let hits = 0;
	let calls = 0;
	let missedCalls = 0;
	let minDreamWolfHp = row.encounterId === 'dream-wolf' ? state.foes[0]!.hp : null;

	while (!state.outcome && frames < frameLimit) {
		if (
			kind === 'big-call' &&
			frames > 0 &&
			state.started &&
			state.nerve >= rankTuning.nerve.bigMoveCost
		) {
			const events = callRankAlly(state, 0);
			if (events.some((event) => event.type === 'big-move')) calls += 1;
			else missedCalls += 1;
			if (state.outcome) break;
		}

		const input = frames === 0 ? openingStep : policy(state, random);
		frames += 1;
		const events = stepRankBattle(state, input, frameMs);
		hits += events.filter((event) => event.type === 'hero-hit').length;
		if (minDreamWolfHp !== null) {
			minDreamWolfHp = Math.min(minDreamWolfHp, state.foes[0]!.hp);
		}
	}

	if (minDreamWolfHp !== null) {
		minDreamWolfHp = Math.min(minDreamWolfHp, state.foes[0]!.hp);
	}

	return {
		outcome: state.outcome ?? 'timeout',
		seconds: state.now / 1000,
		hits,
		calls,
		missedCalls,
		minDreamWolfHp
	};
}

function seeded(seed: number) {
	let value = seed;
	return () => {
		value = (value * 1_103_515_245 + 12_345) % 2_147_483_648;
		return value / 2_147_483_648;
	};
}

const { values } = parseArgs({
	options: {
		runs: { type: 'string', default: '200' },
		set: { type: 'string', multiple: true, default: [] }
	}
});
const runs = Number(values.runs);
if (!Number.isInteger(runs) || runs < 1) {
	throw new Error(`--runs expects a positive integer, got "${values.runs}"`);
}

// `--set foes.forest-wolf.hp=70` tries a number without editing tuning.ts.
for (const assignment of values.set) {
	const [path = '', raw = ''] = assignment.split('=');
	const keys = path.split('.');
	const parent = keys
		.slice(0, -1)
		.reduce<
			Record<string, unknown>
		>((node, key) => node?.[key] as Record<string, unknown>, rankTuning);
	if (typeof parent?.[keys.at(-1)!] !== 'number' || !Number.isFinite(Number(raw))) {
		throw new Error(`--set ${assignment}: expects a tuning number`);
	}
	parent[keys.at(-1)!] = Number(raw);
}

type Stats = {
	results: RunResult[];
	wins: number;
	defeats: number;
	timeouts: number;
	hits: number;
	calls: number;
	missedCalls: number;
	median: number | null;
	p10: number | null;
	p90: number | null;
	minWolfHp: number | null;
	calledRuns: number;
	calledMedian: number | null;
};

function medianWinSeconds(results: RunResult[]): number | null {
	const wins = results
		.filter((result) => result.outcome === 'victory')
		.map((result) => result.seconds)
		.sort((a, b) => a - b);
	return wins.length > 0 ? wins[Math.floor((wins.length - 1) / 2)]! : null;
}

/** The same runs that called, played by the baiting-only player. */
function matchedBaitMedian(big: Stats, bait: Stats | undefined): number | null {
	if (!bait) return null;
	return medianWinSeconds(
		big.results.flatMap((result, index) =>
			result.calls > 0 && bait.results[index] ? [bait.results[index]!] : []
		)
	);
}

function summarize(results: RunResult[]): Stats {
	const wins = results.filter((result) => result.outcome === 'victory');
	const defeats = results.filter((result) => result.outcome === 'defeat');
	const timeouts = results.filter((result) => result.outcome === 'timeout');
	const times = (list: RunResult[]) => list.map((result) => result.seconds).sort((a, b) => a - b);
	const sorted = times(wins);
	const at = (list: number[], part: number) =>
		list.length > 0 ? list[Math.floor((list.length - 1) * part)]! : null;
	const minWolfHpValues = results
		.map((result) => result.minDreamWolfHp)
		.filter((value): value is number => value !== null);
	const calledResults = results.filter((result) => result.calls > 0);

	return {
		results,
		wins: wins.length,
		defeats: defeats.length,
		timeouts: timeouts.length,
		hits: results.reduce((total, result) => total + result.hits, 0),
		calls: results.reduce((total, result) => total + result.calls, 0),
		missedCalls: results.reduce((total, result) => total + result.missedCalls, 0),
		median: at(sorted, 0.5),
		p10: at(sorted, 0.1),
		p90: at(sorted, 0.9),
		minWolfHp: minWolfHpValues.length > 0 ? Math.min(...minWolfHpValues) : null,
		calledRuns: calledResults.length,
		calledMedian: medianWinSeconds(calledResults)
	};
}

const failures: string[] = [];
const check = (condition: boolean, message: string) => {
	if (!condition) failures.push(message);
};

const rows = buildRows();
const statsByRow = new Map<string, Partial<Record<PolicyKind, Stats>>>();

const seconds = (value: number | null) =>
	value === null ? '      -' : `${value.toFixed(1)} s`.padStart(7);

console.log(
	[
		'encounter'.padEnd(45),
		'player'.padEnd(9),
		'won'.padEnd(8),
		'median'.padStart(7),
		'p10'.padStart(7),
		'p90'.padStart(7),
		'hits'.padStart(6),
		'notes'
	].join(' ')
);

const captain = 'sun-crest-captain';

for (const row of rows) {
	const kinds = policyKinds.filter((kind) => kind !== 'big-call' || row.allies.length > 0);
	const rowStats: Partial<Record<PolicyKind, Stats>> = {};
	statsByRow.set(row.label, rowStats);

	const hasToad = rankPacks[row.encounterId].some((foe) => foe.enemyId === 'mist-toad');

	for (const kind of kinds) {
		const results = Array.from({ length: runs }, (_, run) =>
			play(row, kind, seeded((run + 1) * 7_919))
		);
		const stats = summarize(results);
		rowStats[kind] = stats;
		const notes: string[] = [];
		if (stats.defeats > 0) {
			const fallTimes = stats.results
				.filter((result) => result.outcome === 'defeat')
				.map((result) => result.seconds)
				.sort((a, b) => a - b);
			notes.push(`falls ${fallTimes[Math.floor((fallTimes.length - 1) / 2)]!.toFixed(1)} s`);
		}
		if (stats.timeouts > 0) notes.push(`timeouts ${stats.timeouts}`);
		if (stats.minWolfHp !== null) notes.push(`min wolf hp ${stats.minWolfHp}`);
		if (kind === 'big-call') {
			const matched = matchedBaitMedian(stats, rowStats.bait);
			notes.push(
				`calls ${stats.calledRuns}/${runs}, called median ${seconds(stats.calledMedian).trim()}, matched bait ${seconds(matched).trim()}`
			);
		}

		console.log(
			[
				row.label.padEnd(45),
				kind.padEnd(9),
				`${stats.wins}/${stats.results.length}`.padEnd(8),
				seconds(stats.median),
				seconds(stats.p10),
				seconds(stats.p90),
				(stats.hits / stats.results.length).toFixed(2).padStart(6),
				notes.join(', ')
			].join(' ')
		);
	}

	checkRow(row, kinds, hasToad);
}

function requireStats(
	row: TargetRow,
	kind: PolicyKind,
	statsByRowMap: Map<string, Partial<Record<PolicyKind, Stats>>>
): Stats | null {
	const stats = statsByRowMap.get(row.label)?.[kind];
	if (!stats || stats.results.length === 0) {
		failures.push(`${row.label} ${kind}: missing result`);
		return null;
	}
	return stats;
}

function checkRow(row: TargetRow, kinds: PolicyKind[], hasToad: boolean) {
	const prefix = `${row.label} [${row.encounterId}]`;
	const stats = (kind: PolicyKind) => requireStats(row, kind, statsByRow);
	const stand = stats('stand');
	const bait = stats('bait');
	const dodge = stats('dodge');
	const big = kinds.includes('big-call') ? stats('big-call') : null;

	if (row.encounterId === captain) {
		for (const [kind, resultStats] of [
			['stand', stand],
			['bait', bait],
			['dodge', dodge]
		] as const) {
			if (!resultStats) continue;
			check(resultStats.wins === 0, `${prefix} ${kind}: captain cannot be won`);
			check(
				resultStats.defeats === runs && resultStats.timeouts === 0,
				`${prefix} ${kind}: every captain run must end in defeat`
			);
			check(
				resultStats.results.every((result) => result.outcome === 'defeat' && result.seconds <= 30),
				`${prefix} ${kind}: must fall within 30 s`
			);
		}
		return;
	}

	if (stand) {
		check(stand.wins === 0, `${prefix} stand: never wins, got ${stand.wins}`);
		check(
			stand.timeouts === 0 && stand.defeats === runs,
			`${prefix} stand: every run must resolve as defeat`
		);
	}

	if (bait) {
		check(bait.wins === runs, `${prefix} bait: must win every run, won ${bait.wins}/${runs}`);
		check(bait.hits === 0, `${prefix} bait: never hit, took ${bait.hits} hits`);
		if (bait.median === null) {
			failures.push(`${prefix} bait: missing median win time`);
		} else if (row.encounterId === 'boar-king') {
			check(
				bait.median >= 40 && bait.median <= 75,
				`${prefix} bait: median ${bait.median.toFixed(1)} s outside 40-75 s`
			);
		} else {
			check(
				bait.median >= 10 && bait.median <= 30,
				`${prefix} bait: median ${bait.median.toFixed(1)} s outside 10-30 s`
			);
		}
	}

	if (dodge) {
		if (row.encounterId === 'dream-wolf') {
			check(dodge.wins === 0, `${prefix} dodge: must not win in the dream`);
			check(
				dodge.timeouts === runs,
				`${prefix} dodge: must run out the 3 minutes (timeouts ${dodge.timeouts}/${runs})`
			);
			check(
				dodge.minWolfHp !== null && dodge.minWolfHp >= 70,
				`${prefix} dodge: wolf dropped to ${dodge.minWolfHp ?? 'no result'} HP (must stay >= 70)`
			);
		} else {
			check(dodge.wins === runs, `${prefix} dodge: must win every run, won ${dodge.wins}/${runs}`);
			if (dodge.median === null) {
				failures.push(`${prefix} dodge: missing median win time`);
			} else if (bait?.median !== null && bait?.median !== undefined) {
				const factor = hasToad ? 1.3 : 1.5;
				const ratio = dodge.median / bait.median;
				check(
					dodge.median + 1e-9 >= bait.median * factor,
					`${prefix} dodge: ${ratio.toFixed(2)}x bait, needs >= ${factor}x`
				);
			} else {
				failures.push(`${prefix} dodge: missing bait median to compare`);
			}
		}
	}

	if (big) {
		check(big.wins === runs, `${prefix} big-call: must win every run, won ${big.wins}/${runs}`);
		check(big.hits === 0, `${prefix} big-call: never hit, took ${big.hits} hits`);
		check(
			big.missedCalls === 0,
			`${prefix} big-call: ${big.missedCalls} eligible calls did not fire`
		);
		check(big.calledRuns > 0, `${prefix} big-call: no run called the big move (0/${runs})`);
		if (big.calledRuns > 0) {
			const matched = matchedBaitMedian(big, bait ?? undefined);
			if (big.calledMedian === null || matched === null) {
				failures.push(
					`${prefix} big-call: missing comparable called-run result (called ${big.calledRuns})`
				);
			} else if (row.allies.includes('drogg')) {
				check(
					big.calledMedian < matched,
					`${prefix} big-call: called median ${big.calledMedian.toFixed(1)} s is not faster than matched bait ${matched.toFixed(1)} s`
				);
			} else if (row.allies.includes('lirra')) {
				check(
					big.calledMedian <= matched + 1e-9,
					`${prefix} big-call: called median ${big.calledMedian.toFixed(1)} s is slower than matched bait ${matched.toFixed(1)} s`
				);
			}
		}
		if (row.encounterId === 'dream-wolf') {
			const needed = Math.ceil(runs * 0.95);
			check(
				big.calledRuns >= needed,
				`${prefix} big-call: call before wolf falls in ${big.calledRuns}/${runs} runs, needs 95% (${needed})`
			);
		}
	}
}

if (failures.length > 0) {
	console.log(`\nFAILURES (${failures.length}):`);
	for (const failure of failures) console.log(`- ${failure}`);
	process.exitCode = 1;
} else {
	console.log(`\nAll targets passed (${rows.length} forms, ${runs} runs per player).`);
}
