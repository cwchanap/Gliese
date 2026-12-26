/**
 * Plays the rank battle playtest fights headless with scripted players and prints who wins and
 * how fast, to check `src/lib/game/core/rank-battle/tuning.ts` against the design's targets.
 * A bot is not a person: treat the numbers as a floor check, then play it.
 *
 *   bun tools/rank-battle-sim.ts             every fight and player, 200 runs each
 *   bun tools/rank-battle-sim.ts --runs 500
 *   bun tools/rank-battle-sim.ts --set foes.forest-wolf.hp=70 --set snare.refillMs=5000
 */
import { parseArgs } from 'node:util';

import { getItem } from '$lib/game/content/items';
import {
	createRankBattle,
	healRankHero,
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
import {
	rankFightIds,
	rankFights,
	rankFightSetup,
	type RankFightId
} from '$lib/game/core/rank-battle/fights';
import { rankTuning } from '$lib/game/core/rank-battle/tuning';

/**
 * - stand: never presses a key.
 * - dodge: steps off the lit spots, never snares.
 * - bait:  leaves a snare under a beast's attack, then sidesteps to another lane so the held
 *          beast takes flank damage.
 */
const styles = ['stand', 'dodge', 'bait'] as const;
type Style = (typeof styles)[number];
type Policy = (state: RankBattleState, random: () => number) => RankInput;

const frameMs = 1000 / 60;
const idle: RankInput = { press: null, held: null, snare: false };

/** Every player notices a wind-up, or a held beast in his lane, after 250-400 ms. */
function createPlayer(style: Style): Policy {
	const noticed = new Map<string, number>();
	/** A second key follows the first a moment later. */
	let stepFrom = 0;

	const reacted = (key: string, now: number, random: () => number) => {
		if (!noticed.has(key)) noticed.set(key, now + 250 + random() * 150);
		return now >= noticed.get(key)!;
	};

	return (state, random) => {
		if (style === 'stand') return idle;

		const { hero, now } = state;
		const threat = state.foes.find(
			(foe) => foe.hp > 0 && foe.lit.some((spot) => sameSpot(spot, hero.spot))
		);

		if (threat) {
			// `readyAt` stays put through one attack, so it names it.
			if (!reacted(`lit:${threat.unitId}:${threat.readyAt}`, now, random)) return idle;
			const beast = rankTuning.foes[threat.enemyId].attack !== 'spit';
			const trapped = state.traps.some((trap) => sameSpot(trap.spot, hero.spot));

			if (style === 'bait' && beast && !trapped && state.snares > 0 && now >= hero.staggeredUntil) {
				stepFrom = now + 100 + random() * 50;
				return { ...idle, snare: true };
			}

			return now >= stepFrom ? { ...idle, press: escape(state, style, random) } : idle;
		}

		const held = state.foes.find((foe) => foe.hp > 0 && foe.stage === 'held');
		if (
			style === 'bait' &&
			held?.spot.lane === hero.spot.lane &&
			reacted(`held:${held.unitId}:${held.readyAt}`, now, random)
		) {
			return { ...idle, press: escape(state, style, random) };
		}

		return idle;
	};
}

/** A step onto a free, unlit spot; a baiting player takes another lane when he can. */
function escape(state: RankBattleState, style: Style, random: () => number): Direction | null {
	const lit = state.foes.flatMap((foe) => (foe.hp > 0 ? foe.lit : []));
	const taken: Spot[] = state.foes
		.filter((foe) => foe.hp > 0 && (foe.stage === 'held' || foe.stage === 'recovery'))
		.map((foe) => foe.spot);
	if (state.ally) taken.push(state.ally.spot);

	const free = directions.filter((direction) => {
		const to = stepSpot(state.hero.spot, direction);
		return to && ![...lit, ...taken].some((spot) => sameSpot(spot, to));
	});
	const sideways = free.filter((direction) => direction === 'up' || direction === 'down');
	const choices = style === 'bait' && sideways.length > 0 ? sideways : free;

	return choices[Math.floor(random() * choices.length)] ?? null;
}

type RunResult = { outcome: string; seconds: number; hits: number };

/** A fight still running after this long stops as a timeout: neither a win nor a fall. */
const timeLimitMs = 180_000;
/** Caps a run even if the fight clock stays frozen (e.g. a still opening). */
const frameLimit = Math.ceil(timeLimitMs / frameMs);
/** Every simulated player takes one fresh opening step, which starts the clock. */
const openingStep: RankInput = { ...idle, press: 'up' };

function play(fightId: RankFightId, policy: Policy, random: () => number): RunResult {
	const state = createRankBattle(rankFightSetup(fightId));
	const potion = getItem('field-potion');
	const heal = potion?.type === 'consumable' ? potion.effect.amount : 0;
	let potions = rankFights[fightId].items.reduce((total, item) => total + item.quantity, 0);
	let hits = 0;
	let frames = 0;

	while (!state.outcome && frames < frameLimit && state.now < timeLimitMs) {
		// Every player drinks a potion once it would be spent in full.
		if (potions > 0 && state.hero.maxHp - state.hero.hp >= heal) {
			healRankHero(state, heal);
			potions -= 1;
		}
		const input = frames === 0 ? openingStep : policy(state, random);
		frames += 1;
		const events = stepRankBattle(state, input, frameMs);
		hits += events.filter((event) => event.type === 'hero-hit').length;
	}

	return { outcome: state.outcome ?? 'timeout', seconds: state.now / 1000, hits };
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

console.log(
	'fight          player  won       median     p10     p90   hits  (lost fights: median fall time)'
);
for (const fightId of rankFightIds) {
	const medians: Partial<Record<Style, number>> = {};

	for (const style of styles) {
		// Seeds far apart: neighbouring seeds of this generator start almost alike.
		const results = Array.from({ length: runs }, (_, run) =>
			play(fightId, createPlayer(style), seeded((run + 1) * 7_919))
		);
		const times = (outcome: string) =>
			results
				.filter((result) => result.outcome === outcome)
				.map((result) => result.seconds)
				.sort((a, b) => a - b);
		const at = (sorted: number[], part: number) =>
			sorted.length
				? `${sorted[Math.floor((sorted.length - 1) * part)]!.toFixed(1)} s`.padStart(7)
				: '      -';
		const wins = times('victory');
		const falls = times('defeat');
		medians[style] = wins[Math.floor((wins.length - 1) / 2)];

		console.log(
			[
				fightId.padEnd(14),
				style.padEnd(7),
				`${wins.length}/${results.length}`.padEnd(8),
				at(wins, 0.5),
				at(wins, 0.1),
				at(wins, 0.9),
				(results.reduce((total, result) => total + result.hits, 0) / results.length)
					.toFixed(2)
					.padStart(6),
				falls.length ? `  falls ${at(falls, 0.5).trim()}` : ''
			].join(' ')
		);
	}

	const { dodge, bait } = medians;
	if (dodge && bait)
		console.log(`${fightId.padEnd(14)} bait is ${(dodge / bait).toFixed(2)}x faster`);
}
