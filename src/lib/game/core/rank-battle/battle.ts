/**
 * The two-squad rank battle (GLIESE-71): real-time rules on spots. Pure TypeScript, with no
 * Phaser, pixels or camera. The scene feeds keys in with `stepRankBattle`, which advances the
 * fight in place and returns what happened so the scene can show it.
 */
import {
	directions,
	sameSpot,
	spotColumn,
	stepSpot,
	type Direction,
	type Lane,
	type Rank,
	type Spot
} from '$lib/game/core/rank-battle/board';
import { rankTuning, type RankEnemyId } from '$lib/game/core/rank-battle/tuning';

export type RankInput = {
	/** A direction key that went down this frame. */
	press: Direction | null;
	/** A direction key being held. */
	held: Direction | null;
	/** Space went down this frame. */
	snare: boolean;
};

export type RankHero = {
	/** He stands here as soon as he steps; only the picture glides. */
	spot: Spot;
	hp: number;
	maxHp: number;
	attack: number;
	/** Taken off every hit Grik suffers, down to 1 damage. */
	defense: number;
	nextStepAt: number;
	/** The one press waiting for the step to finish. */
	buffered: Direction | null;
	/** The direction being held, and when it starts repeating. */
	holding: Direction | null;
	repeatAt: number;
	nextThrowAt: number;
	/** A hit stops steps, snares and throws until then. */
	staggeredUntil: number;
};

/**
 * What a foe is doing. `home` waits in its rank and `windup` telegraphs from it; a beast then
 * runs over, stands there (`recovery`) or is `held`, and runs back (`return`).
 */
export type FoeStage = 'home' | 'windup' | 'run' | 'recovery' | 'held' | 'return';

export type RankFoe = {
	unitId: string;
	unitIndex: number;
	enemyId: RankEnemyId;
	/** 0 once it is down. */
	hp: number;
	maxHp: number;
	/** Its spot in its own rank. */
	home: Spot;
	/** Where it stands, or runs to or from, on the hunters' side; `home` while at home. */
	spot: Spot;
	stage: FoeStage;
	stageStartedAt: number;
	stageEndsAt: number;
	/** The spots its attack will hit, from wind-up until it lands. */
	lit: Spot[];
	/** The earliest its next wind-up may start. */
	readyAt: number;
};

/** A spear or an arrow in the air; its damage is worked out when it lands. */
export type RankShot = {
	by: 'hero' | 'ally';
	from: Spot;
	targetId: string;
	firedAt: number;
	landsAt: number;
};

export type RankBattleState = {
	/** Fight clock in ms, from 0. */
	now: number;
	hero: RankHero;
	ally: { spot: Spot; nextShotAt: number } | null;
	foes: RankFoe[];
	/** Snares Grik carries. */
	snares: number;
	/** When the next spent snare comes back; null while he carries them all. */
	refillAt: number | null;
	/** Snares set on the floor and not yet sprung. */
	traps: { spot: Spot; expiresAt: number }[];
	shots: RankShot[];
	/** The foe the player pinned: spears prefer it until it is covered or a snare catches a beast. */
	pinnedId: string | null;
	lastWindupAt: number;
	outcome: 'victory' | 'defeat' | null;
};

export type RankEvent =
	| { type: 'snare-set' }
	| { type: 'windup'; unitId: string }
	/** The wind-up ended: a beast sets off for `spot`, or the spit lands on it. */
	| { type: 'strike'; unitId: string; spot: Spot }
	| { type: 'held'; unitId: string }
	| { type: 'throw'; by: RankShot['by']; unitId: string }
	/** `flank`: a held beast hit from outside its lane. */
	| { type: 'foe-hit'; unitId: string; damage: number; flank: boolean }
	| { type: 'foe-defeated'; unitId: string }
	| { type: 'hero-hit'; unitId: string; damage: number }
	| { type: 'victory' }
	| { type: 'defeat' };

/** What a fight is made of: the foes in their ranks, whether Drogg stands in, and Grik. */
export type RankBattleSetup = {
	foes: Array<{ enemyId: RankEnemyId; lane: Lane; rank: Rank }>;
	ally: boolean;
	hero: { hp: number; maxHp: number; attack: number; defense: number };
};

const tuning = rankTuning;

const heroStart: Spot = { side: 'ours', lane: 1, rank: 'front' };
/** Drogg's place: the back of the far lane. */
const allySpot: Spot = { side: 'ours', lane: 2, rank: 'back' };

export function createRankBattle(setup: RankBattleSetup): RankBattleState {
	return {
		now: 0,
		hero: {
			spot: heroStart,
			...setup.hero,
			nextStepAt: 0,
			buffered: null,
			holding: null,
			repeatAt: 0,
			nextThrowAt: tuning.hero.throwDelayMs,
			staggeredUntil: 0
		},
		ally: setup.ally ? { spot: allySpot, nextShotAt: tuning.ally.intervalMs } : null,
		foes: setup.foes.map(({ enemyId, lane, rank }, unitIndex): RankFoe => {
			const home: Spot = { side: 'theirs', lane, rank };
			const { hp } = tuning.foes[enemyId];

			return {
				unitId: `${enemyId}:${unitIndex}`,
				unitIndex,
				enemyId,
				hp,
				maxHp: hp,
				home,
				spot: home,
				stage: 'home',
				stageStartedAt: 0,
				stageEndsAt: 0,
				lit: [],
				readyAt: tuning.openingMs
			};
		}),
		snares: tuning.snare.slots,
		refillAt: null,
		traps: [],
		shots: [],
		pinnedId: null,
		lastWindupAt: Number.NEGATIVE_INFINITY,
		outcome: null
	};
}

/** The part of a frame the fight simulates: a long frame is cut to `maxStepMs`. */
export function rankStepMs(deltaMs: number): number {
	return Math.min(Math.max(deltaMs, 0), tuning.maxStepMs);
}

/** Advances the fight by `deltaMs` (clamped to `maxStepMs`) and reports what happened. */
export function stepRankBattle(
	state: RankBattleState,
	input: RankInput,
	deltaMs: number
): RankEvent[] {
	const events: RankEvent[] = [];

	if (state.outcome) {
		return events;
	}

	state.now += rankStepMs(deltaMs);
	refillSnares(state);
	state.traps = state.traps.filter((trap) => trap.expiresAt > state.now);
	// The snare goes down before the step, so both keys on one frame leave it behind him.
	if (input.snare) setSnare(state, events);
	stepHero(state, input);
	throwSpear(state, events);
	shootArrow(state, events);
	landShots(state, events);

	for (const foe of state.foes) {
		if (state.outcome) return events;
		if (foe.hp > 0) stepFoe(state, foe, events);
	}

	if (!state.outcome) startWindup(state, events);
	dropCoveredPin(state);
	return events;
}

/** Heals Grik and returns the HP actually restored. */
export function healRankHero(state: RankBattleState, amount: number): number {
	const before = state.hero.hp;
	state.hero.hp = Math.min(state.hero.maxHp, before + Math.max(0, amount));
	return state.hero.hp - before;
}

/** How far the foe is through its current stage, 0 to 1. */
export function stageProgress(foe: RankFoe, now: number): number {
	const span = foe.stageEndsAt - foe.stageStartedAt;
	return span <= 0 ? 1 : Math.min(Math.max((now - foe.stageStartedAt) / span, 0), 1);
}

/** In its rank, where it covers the foe behind it. */
function isAtHome(foe: RankFoe): boolean {
	return foe.stage === 'home' || foe.stage === 'windup';
}

/**
 * A foe can be hit in the front rank, out on the hunters' side, or when no living foe stands at
 * home in front of it.
 */
export function isOpen(state: RankBattleState, foe: RankFoe): boolean {
	if (foe.hp === 0) return false;
	if (!isAtHome(foe) || foe.home.rank === 'front') return true;

	return !state.foes.some(
		(other) =>
			other.hp > 0 &&
			isAtHome(other) &&
			other.home.lane === foe.home.lane &&
			other.home.rank === 'front'
	);
}

/** The foe in the lane nearest to `lane`, taking the one furthest toward the hunters first. */
function nearest(foes: RankFoe[], lane: Lane): RankFoe | null {
	const gap = (foe: RankFoe) => Math.abs(foe.spot.lane - lane);

	return (
		[...foes].sort((a, b) => gap(a) - gap(b) || spotColumn(a.spot) - spotColumn(b.spot))[0] ?? null
	);
}

/**
 * What Grik throws at: the pinned foe while it is open, then a held beast in another lane, then
 * the first open foe in his lane, then the open foe in the nearest lane.
 */
export function pickRankTarget(state: RankBattleState): RankFoe | null {
	const open = state.foes.filter((foe) => isOpen(state, foe));
	const { lane } = state.hero.spot;

	return (
		open.find((foe) => foe.unitId === state.pinnedId) ??
		open.find((foe) => foe.stage === 'held' && foe.spot.lane !== lane) ??
		nearest(open, lane)
	);
}

/** What Drogg shoots: the held beast, else a back-rank foe even if covered, else an open one. */
export function pickAllyTarget(state: RankBattleState): RankFoe | null {
	if (!state.ally) return null;
	const { lane } = state.ally.spot;
	const living = state.foes.filter((foe) => foe.hp > 0);

	return (
		living.find((foe) => foe.stage === 'held') ??
		nearest(
			living.filter((foe) => foe.home.rank === 'back'),
			lane
		) ??
		nearest(
			living.filter((foe) => isOpen(state, foe)),
			lane
		)
	);
}

/** Pins an open foe by its plate; a covered or fallen one cannot be pinned. */
export function pinRankTarget(state: RankBattleState, unitId: string): void {
	if (state.foes.some((foe) => foe.unitId === unitId && isOpen(state, foe))) {
		state.pinnedId = unitId;
	}
}

function dropCoveredPin(state: RankBattleState) {
	const pinned = state.foes.find((foe) => foe.unitId === state.pinnedId);
	if (pinned && !isOpen(state, pinned)) state.pinnedId = null;
}

/** Moves the pin to the next open foe along the plates. */
export function cycleRankPin(state: RankBattleState, direction: -1 | 1): void {
	const open = state.foes.filter((foe) => isOpen(state, foe));
	const current = pickRankTarget(state);
	const index = current ? open.indexOf(current) : -1;
	state.pinnedId = open[(index + direction + open.length) % open.length]?.unitId ?? null;
}

function refillSnares(state: RankBattleState) {
	if (state.refillAt === null || state.now < state.refillAt) return;
	state.snares += 1;
	state.refillAt =
		state.snares < tuning.snare.slots ? state.refillAt + tuning.snare.refillMs : null;
}

function setSnare(state: RankBattleState, events: RankEvent[]) {
	const { hero, now } = state;

	if (now < hero.staggeredUntil || state.snares === 0) return;
	if (state.traps.some((trap) => sameSpot(trap.spot, hero.spot))) return;

	state.traps.push({ spot: hero.spot, expiresAt: now + tuning.snare.lastsMs });
	state.snares -= 1;
	state.refillAt ??= now + tuning.snare.refillMs;
	events.push({ type: 'snare-set' });
}

/** The ally's spot, or one a beast is standing on. */
function isTaken(state: RankBattleState, spot: Spot): boolean {
	if (state.ally && sameSpot(state.ally.spot, spot)) return true;

	return state.foes.some(
		(foe) =>
			foe.hp > 0 && (foe.stage === 'recovery' || foe.stage === 'held') && sameSpot(foe.spot, spot)
	);
}

function stepHero(state: RankBattleState, { press, held }: RankInput) {
	const { hero, now } = state;
	if (press) hero.buffered = press;
	if (press || held !== hero.holding) {
		hero.holding = held;
		hero.repeatAt = now + tuning.hero.repeatDelayMs;
	}
	if (now < hero.nextStepAt || now < hero.staggeredUntil) return;

	const direction = hero.buffered ?? (now >= hero.repeatAt ? held : null);
	if (!direction) return;
	hero.buffered = null;

	const to = stepSpot(hero.spot, direction);
	if (!to || isTaken(state, to)) return;

	hero.spot = to;
	hero.nextStepAt = now + tuning.hero.stepMs;
	hero.nextThrowAt = Math.max(hero.nextThrowAt, now + tuning.hero.throwDelayMs);
}

function fire(
	state: RankBattleState,
	by: RankShot['by'],
	from: Spot,
	target: RankFoe,
	events: RankEvent[]
) {
	state.shots.push({
		by,
		from,
		targetId: target.unitId,
		firedAt: state.now,
		landsAt: state.now + tuning.shotMs
	});
	events.push({ type: 'throw', by, unitId: target.unitId });
}

function throwSpear(state: RankBattleState, events: RankEvent[]) {
	const { hero, now } = state;
	if (now < hero.nextThrowAt || now < hero.staggeredUntil) return;

	const target = pickRankTarget(state);
	if (!target) return;

	fire(state, 'hero', hero.spot, target, events);
	hero.nextThrowAt = now + tuning.hero.throwIntervalMs;
}

function shootArrow(state: RankBattleState, events: RankEvent[]) {
	const { ally, now } = state;
	if (!ally || now < ally.nextShotAt) return;

	const target = pickAllyTarget(state);
	if (!target) return;

	fire(state, 'ally', ally.spot, target, events);
	ally.nextShotAt = now + tuning.ally.intervalMs;
}

function landShots(state: RankBattleState, events: RankEvent[]) {
	state.shots = state.shots.filter((shot) => {
		if (state.now < shot.landsAt) return true;

		const foe = state.foes.find((each) => each.unitId === shot.targetId);
		if (foe && foe.hp > 0) hitFoe(state, foe, shot, events);
		return false;
	});
}

function hitFoe(state: RankBattleState, foe: RankFoe, shot: RankShot, events: RankEvent[]) {
	const flank = foe.stage === 'held' && foe.spot.lane !== shot.from.lane;
	const damage =
		(shot.by === 'hero' ? state.hero.attack : tuning.ally.damage) *
		(flank ? tuning.flankMultiplier : 1);
	foe.hp = Math.max(0, foe.hp - damage);
	events.push({ type: 'foe-hit', unitId: foe.unitId, damage, flank });

	if (foe.hp > 0) return;

	foe.lit = [];
	events.push({ type: 'foe-defeated', unitId: foe.unitId });
	if (!state.outcome && state.foes.every((each) => each.hp === 0)) {
		state.outcome = 'victory';
		events.push({ type: 'victory' });
	}
}

function enter(foe: RankFoe, stage: FoeStage, now: number, ms: number) {
	foe.stage = stage;
	foe.stageStartedAt = now;
	foe.stageEndsAt = now + ms;
}

function goHome(state: RankBattleState, foe: RankFoe) {
	foe.spot = foe.home;
	foe.lit = [];
	enter(foe, 'home', state.now, 0);
	foe.readyAt = state.now + tuning.foes[foe.enemyId].intervalMs;
}

function stepFoe(state: RankBattleState, foe: RankFoe, events: RankEvent[]) {
	// It runs at the spot it would reach now, so it is there when the hit or the hold lands.
	if (foe.stage === 'run') foe.spot = landingSpot(state, foe);
	if (foe.stage === 'home' || state.now < foe.stageEndsAt) return;

	switch (foe.stage) {
		case 'windup':
			strike(state, foe, events);
			return;
		case 'run':
			arrive(state, foe, events);
			return;
		case 'recovery':
		case 'held':
			enter(foe, 'return', state.now, tuning.returnMs);
			return;
		case 'return':
			goHome(state, foe);
	}
}

function isLit(foe: RankFoe, spot: Spot): boolean {
	return foe.lit.some((lit) => sameSpot(lit, spot));
}

/** The wind-up ran out: the spit lands, or the beast sets off. */
function strike(state: RankBattleState, foe: RankFoe, events: RankEvent[]) {
	events.push({ type: 'strike', unitId: foe.unitId, spot: foe.lit[0]! });

	if (tuning.foes[foe.enemyId].attack === 'spit') {
		if (isLit(foe, state.hero.spot)) hurtHero(state, foe, events);
		goHome(state, foe);
		return;
	}

	foe.spot = landingSpot(state, foe);
	enter(foe, 'run', state.now, tuning.runMs);
}

function snaredSpot(state: RankBattleState, foe: RankFoe): Spot | undefined {
	return foe.lit.find((spot) => state.traps.some((trap) => sameSpot(trap.spot, spot)));
}

/** Where a running beast ends up: on Grik, in a snare, or past both at the end of its run. */
function landingSpot(state: RankBattleState, foe: RankFoe): Spot {
	if (isLit(foe, state.hero.spot)) return state.hero.spot;

	return (
		snaredSpot(state, foe) ??
		// The last lit spot Drogg is not standing on.
		[...foe.lit].reverse().find((spot) => !isTaken(state, spot)) ??
		foe.lit[0]!
	);
}

/** A beast reaches the lit spots: it hits Grik, is caught by a snare, or finds nothing. */
function arrive(state: RankBattleState, foe: RankFoe, events: RankEvent[]) {
	const profile = tuning.foes[foe.enemyId];
	if (profile.attack === 'spit') return;

	if (isLit(foe, state.hero.spot)) {
		// It bites and springs back: the two never share a spot.
		enter(foe, 'return', state.now, tuning.returnMs);
		hurtHero(state, foe, events);
	} else {
		const caught = snaredSpot(state, foe);

		if (caught) {
			state.traps = state.traps.filter((trap) => !sameSpot(trap.spot, caught));
			state.pinnedId = null;
			enter(foe, 'held', state.now, profile.heldMs);
			events.push({ type: 'held', unitId: foe.unitId });
		} else {
			enter(foe, 'recovery', state.now, profile.recoveryMs);
		}
	}

	foe.lit = [];
}

/** Whether Grik has a neighbouring spot that no one holds and nothing is about to hit. */
function canStepOff(state: RankBattleState): boolean {
	return directions.some((direction) => {
		const to = stepSpot(state.hero.spot, direction);
		return to !== null && !isTaken(state, to) && !state.foes.some((foe) => isLit(foe, to));
	});
}

/**
 * Starts the wind-up of the foe that has been ready longest. Wind-ups keep their distance, a
 * beast waits while another one is winding up or out, and a spitter waits while Grik could not
 * step off its spit.
 */
function startWindup(state: RankBattleState, events: RankEvent[]) {
	const { now, hero } = state;
	if (now - state.lastWindupAt < tuning.windupGapMs) return;

	const isBeast = (foe: RankFoe) => tuning.foes[foe.enemyId].attack !== 'spit';
	const beastOut = state.foes.some((foe) => foe.hp > 0 && isBeast(foe) && foe.stage !== 'home');
	const room = canStepOff(state);
	const next = state.foes
		.filter(
			(foe) =>
				foe.hp > 0 &&
				foe.stage === 'home' &&
				now >= foe.readyAt &&
				(isBeast(foe) ? !beastOut : room)
		)
		.sort((a, b) => a.readyAt - b.readyAt || a.unitIndex - b.unitIndex)[0];
	if (!next) return;

	const { attack, windupMs } = tuning.foes[next.enemyId];
	next.lit =
		attack === 'charge'
			? [
					{ ...hero.spot, rank: 'front' },
					{ ...hero.spot, rank: 'back' }
				]
			: [hero.spot];
	enter(next, 'windup', now, windupMs);
	state.lastWindupAt = now;
	events.push({ type: 'windup', unitId: next.unitId });
}

function hurtHero(state: RankBattleState, foe: RankFoe, events: RankEvent[]) {
	const { hero } = state;
	const damage = Math.max(1, tuning.foes[foe.enemyId].damage - hero.defense);
	hero.hp = Math.max(0, hero.hp - damage);
	hero.staggeredUntil = state.now + tuning.hero.staggerMs;
	events.push({ type: 'hero-hit', unitId: foe.unitId, damage });

	if (hero.hp === 0) {
		state.outcome = 'defeat';
		events.push({ type: 'defeat' });
	}
}
