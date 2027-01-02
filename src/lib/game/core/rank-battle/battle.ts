/**
 * The two-squad rank battle (GLIESE-71, GLIESE-72): real-time rules on spots. Pure TypeScript,
 * with no Phaser, pixels or camera. The scene feeds keys in with `stepRankBattle`, which advances
 * the fight in place and returns what happened so the scene can show it.
 */
import { advanceBossPhase } from '$lib/game/core/boss';
import { enemies } from '$lib/game/content/enemies';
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
import {
	rankTuning,
	type FoeProfile,
	type RankAllyId,
	type RankEnemyId
} from '$lib/game/core/rank-battle/tuning';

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
	/** Its damage before Grik's defense, from its profile or the setup's override. */
	damage: number;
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
	/** 2 while enraged at half health (`advanceBossPhase`). */
	phase: 1 | 2;
	/** The lowest HP a hit can leave it at; cleared once a snare has held it in the lesson. */
	hpFloor: number;
	/** Grik has already been paid this hold's first-flank Nerve. */
	flankedByHero: boolean;
	/** Its current charge is the second of an enraged Boar King's pair. */
	secondCharge: boolean;
	/** It got home from an enraged first charge: start the second at once. */
	secondChargeDue: boolean;
};

/** A spear or an arrow in the air; its damage is worked out when it lands. */
export type RankShot = {
	by: 'hero' | 'ally';
	/** Which ally loosed it; hero shots have none. */
	allyId?: RankAllyId;
	from: Spot;
	targetId: string;
	firedAt: number;
	landsAt: number;
};

export type RankAllyOrder = 'held' | 'hero' | 'back';
export const rankAllyOrders: readonly RankAllyOrder[] = ['held', 'hero', 'back'];

export const rankLessonSteps = [
	'see-where-it-lands',
	'leave-a-snare',
	'step-aside',
	'strike-from-another-lane',
	'call-your-family'
] as const;
export type RankLessonStep = (typeof rankLessonSteps)[number];

export type RankLessonState = {
	/** 0 to 4 while a step is lit; 5 once all five are done. */
	index: number;
	/** The step now lit, or null once all five are done. */
	step: RankLessonStep | null;
	done: boolean;
};

export type RankAlly = {
	allyId: RankAllyId;
	spot: Spot;
	order: RankAllyOrder;
	nextShotAt: number;
};

export type RankBattleSettings = {
	/** Pips Grik starts the fight with; default 0. */
	startingNerve?: number;
	/** Whether allies can be given orders; default true. */
	ordersEnabled?: boolean;
	/** Run the dream's five lesson steps; default false. */
	lesson?: boolean;
	/** Foes stay at half HP or more until a snare has held them; default false. */
	halfHpUntilSnared?: boolean;
	/** Damage an ally's normal shot deals; default `rankTuning.ally.damage`. */
	allyDamage?: number;
};

export type ResolvedRankBattleSettings = Required<RankBattleSettings>;

export type RankBattleState = {
	/** Fight clock in ms, from 0; stays at 0 while the fight is still. */
	now: number;
	/** False until Grik's first fresh step or a flee channel starts the clock. */
	started: boolean;
	hero: RankHero;
	/** Every ally in card order (up to two). */
	allies: RankAlly[];
	/** `allies[0]` kept for GLIESE-71 callers; prefer `allies`. */
	ally: RankAlly | null;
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
	/** Nerve pips, 0 to `rankTuning.nerve.max`. */
	nerve: number;
	settings: ResolvedRankBattleSettings;
	/** The dream lesson; null while the fight is still and when the lesson is off. */
	lesson: RankLessonState | null;
};

export type RankEvent =
	| { type: 'snare-set' }
	| { type: 'windup'; unitId: string }
	/** The wind-up ended: a beast sets off for `spot`, or the spit lands on it. */
	| { type: 'strike'; unitId: string; spot: Spot; finisher?: true }
	| { type: 'held'; unitId: string }
	| { type: 'throw'; by: 'hero'; unitId: string }
	| { type: 'throw'; by: 'ally'; allyId: RankAllyId; unitId: string }
	/** A held beast broke free, or a snare-proof foe tore a set snare. */
	| { type: 'snare-broken'; unitId: string; spot: Spot; heldBeast: boolean }
	/** `flank`: a held beast hit from outside its lane. */
	| { type: 'foe-hit'; unitId: string; damage: number; flank: boolean }
	/** A soldier's shield stopped a hero throw. */
	| { type: 'blocked'; unitId: string }
	/** A boss-like foe reached half health and enraged. */
	| { type: 'phase-two'; unitId: string }
	| { type: 'foe-defeated'; unitId: string }
	| { type: 'hero-hit'; unitId: string; damage: number }
	/** An ally's big move was called; `healed` is the HP Lirra actually restored. */
	| { type: 'big-move'; allyId: RankAllyId; healed: number }
	| { type: 'victory' }
	| { type: 'defeat' };

export type RankFoeSetup = {
	enemyId: RankEnemyId;
	lane: Lane;
	rank: Rank;
	/** Overrides the profile's HP and max HP for this foe. */
	hp?: number;
	/** Overrides the profile's damage for this foe. */
	damage?: number;
};

/** What a fight is made of: the foes in their ranks, up to two allies, Grik, and settings. */
export type RankBattleSetup = {
	foes: RankFoeSetup[];
	/** Up to two allies, in card order. */
	allies?: RankAllyId[];
	/** GLIESE-71 single-ally flag: true puts Drogg in. `allies` wins when it is given. */
	ally?: boolean;
	hero: { hp: number; maxHp: number; attack: number; defense: number };
	settings?: RankBattleSettings;
};

const tuning = rankTuning;

/** The optional parts of a profile are read through its widened type. */
function profileFor(enemyId: RankEnemyId): FoeProfile {
	return tuning.foes[enemyId] as FoeProfile;
}

const heroStart: Spot = { side: 'ours', lane: 1, rank: 'front' };

/** Where each ally stands: Drogg and Lirra in the far back corner, Borak in the near one. */
const allyPreferredSpots: Record<RankAllyId, Spot> = {
	drogg: { side: 'ours', lane: 2, rank: 'back' },
	lirra: { side: 'ours', lane: 2, rank: 'back' },
	borak: { side: 'ours', lane: 0, rank: 'back' }
};

function resolveAllyIds(setup: RankBattleSetup): RankAllyId[] {
	const ids = setup.allies !== undefined ? [...setup.allies] : setup.ally ? ['drogg' as const] : [];

	if (ids.length > 2) throw new Error('A rank battle holds at most two allies');
	if (new Set(ids).size !== ids.length) throw new Error('A rank battle cannot field an ally twice');
	return ids;
}

function resolveSettings(settings: RankBattleSettings = {}): ResolvedRankBattleSettings {
	return {
		startingNerve: clampNerve(settings.startingNerve ?? 0),
		ordersEnabled: settings.ordersEnabled ?? true,
		lesson: settings.lesson ?? false,
		halfHpUntilSnared: settings.halfHpUntilSnared ?? false,
		allyDamage: settings.allyDamage ?? tuning.ally.damage
	};
}

function clampNerve(value: number): number {
	const whole = Number.isFinite(value) ? Math.floor(value) : 0;
	return Math.max(0, Math.min(tuning.nerve.max, whole));
}

function placeAllies(allyIds: RankAllyId[]): RankAlly[] {
	const taken: Spot[] = [];

	return allyIds.map((allyId) => {
		const preferred = allyPreferredSpots[allyId];
		// Drogg and Lirra share the far corner but never fight together; if a test
		// fields them together anyway, the second one takes Borak's empty corner.
		const spot = taken.some((other) => sameSpot(other, preferred))
			? { side: 'ours' as const, lane: 0 as const, rank: 'back' as const }
			: preferred;
		taken.push(spot);

		return { allyId, spot: { ...spot }, order: 'held', nextShotAt: tuning.ally.intervalMs };
	});
}

export function createRankBattle(setup: RankBattleSetup): RankBattleState {
	const settings = resolveSettings(setup.settings);
	const allies = placeAllies(resolveAllyIds(setup));

	return {
		now: 0,
		started: false,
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
		allies,
		ally: allies[0] ?? null,
		foes: setup.foes.map(({ enemyId, lane, rank, hp, damage }, unitIndex): RankFoe => {
			const profile = tuning.foes[enemyId];
			const maxHp = hp ?? profile.hp;
			const home: Spot = { side: 'theirs', lane, rank };

			return {
				unitId: `${enemyId}:${unitIndex}`,
				unitIndex,
				enemyId,
				hp: maxHp,
				maxHp,
				damage: damage ?? profile.damage,
				home,
				spot: home,
				stage: 'home',
				stageStartedAt: 0,
				stageEndsAt: 0,
				lit: [],
				readyAt: tuning.openingMs,
				phase: 1,
				hpFloor: settings.halfHpUntilSnared ? Math.ceil(maxHp / 2) : 0,
				flankedByHero: false,
				secondCharge: false,
				secondChargeDue: false
			};
		}),
		snares: tuning.snare.slots,
		refillAt: null,
		traps: [],
		shots: [],
		pinnedId: null,
		lastWindupAt: Number.NEGATIVE_INFINITY,
		outcome: null,
		nerve: settings.startingNerve,
		settings,
		lesson: null
	};
}

/** Starts the fight clock; its first step or fleeing calls this. */
export function startRankBattle(state: RankBattleState): void {
	if (state.started || state.outcome) return;

	state.started = true;
	if (state.settings.lesson) {
		state.lesson = { index: 0, step: rankLessonSteps[0], done: false };
	}
}

/** The part of a frame the fight simulates: a long frame is cut to `maxStepMs`. */
export function rankStepMs(deltaMs: number): number {
	return Math.min(Math.max(deltaMs, 0), tuning.maxStepMs);
}

function canStartWithInput(state: RankBattleState, input: RankInput): boolean {
	if (!input.press) return false;
	const to = stepSpot(state.hero.spot, input.press);
	return to !== null && !isTaken(state, to);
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

	const clockWasRunning = state.started;
	if (!state.started) {
		if (!canStartWithInput(state, input)) return events;
		startRankBattle(state);
	}

	state.now += rankStepMs(deltaMs);
	if (triggerFinisher(state, events)) return events;
	refillSnares(state);
	state.traps = state.traps.filter((trap) => trap.expiresAt > state.now);
	// The snare goes down before the step, so both keys on one frame leave it behind him.
	// In the starting frame the clock was not running yet: snares wait for it.
	if (input.snare && clockWasRunning) setSnare(state, events);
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

/**
 * What one ally shoots at, by its order: held first (then back rank even if covered), Grik's
 * target, or the back rank even behind cover.
 */
export function pickAllyTarget(
	state: RankBattleState,
	ally: RankAlly | null = state.allies[0] ?? null
): RankFoe | null {
	if (!ally) return null;
	const { lane } = ally.spot;
	const living = state.foes.filter((foe) => foe.hp > 0);
	const held = living.find((foe) => foe.stage === 'held') ?? null;
	const back = nearest(
		living.filter((foe) => foe.home.rank === 'back'),
		lane
	);
	const open = nearest(
		living.filter((foe) => isOpen(state, foe)),
		lane
	);

	switch (ally.order) {
		case 'hero':
			return pickRankTarget(state) ?? held ?? back ?? open;
		case 'back':
			return back ?? held ?? open;
		case 'held':
		default:
			return held ?? back ?? open;
	}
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

/** Changes an ally's order; orders stay shut in a dream fight. */
export function setRankAllyOrder(
	state: RankBattleState,
	allyId: RankAllyId,
	order: RankAllyOrder
): boolean {
	if (!state.settings.ordersEnabled || !rankAllyOrders.includes(order)) return false;
	const ally = state.allies.find((each) => each.allyId === allyId);
	if (!ally || ally.order === order) return false;

	ally.order = order;
	return true;
}

/** Cycles an ally's order with the order key; returns its new order, or null when shut. */
export function cycleRankAllyOrder(
	state: RankBattleState,
	allyId: RankAllyId,
	direction: -1 | 1 = 1
): RankAllyOrder | null {
	if (!state.settings.ordersEnabled) return null;
	const ally = state.allies.find((each) => each.allyId === allyId);
	if (!ally) return null;

	const index = rankAllyOrders.indexOf(ally.order);
	ally.order = rankAllyOrders[(index + direction + rankAllyOrders.length) % rankAllyOrders.length]!;
	return ally.order;
}

/** Calls the ally in `slot` (card order) for its big move, spending Nerve if it can be paid. */
export function callRankAlly(state: RankBattleState, slot: 0 | 1): RankEvent[] {
	const events: RankEvent[] = [];
	if (state.outcome || !state.started) return events;
	if (state.nerve < tuning.nerve.bigMoveCost) return events;
	const ally = state.allies[slot];
	if (!ally) return events;

	switch (ally.allyId) {
		case 'drogg': {
			const living = state.foes.filter((foe) => foe.hp > 0);
			if (living.length === 0) return events;
			state.nerve -= tuning.nerve.bigMoveCost;
			events.push({ type: 'big-move', allyId: 'drogg', healed: 0 });
			advanceLesson(state, 'call-your-family');
			for (const foe of living) {
				damageFoe(state, foe, tuning.bigMove.arrowRainDamage, {
					flank: false,
					by: 'ally',
					events
				});
			}
			break;
		}
		case 'borak': {
			const target = pickRankTarget(state);
			if (!target) return events;
			state.nerve -= tuning.nerve.bigMoveCost;
			events.push({ type: 'big-move', allyId: 'borak', healed: 0 });
			advanceLesson(state, 'call-your-family');
			damageFoe(state, target, tuning.bigMove.groundSlamDamage, {
				flank: false,
				by: 'ally',
				events
			});
			break;
		}
		case 'lirra': {
			state.nerve -= tuning.nerve.bigMoveCost;
			const healed = healRankHero(
				state,
				Math.round(state.hero.maxHp * tuning.bigMove.lirraHealRatio)
			);
			events.push({ type: 'big-move', allyId: 'lirra', healed });
			advanceLesson(state, 'call-your-family');
			break;
		}
	}

	return events;
}

/** Whether a shielded foe's shield is up: in its rank or running, not on the hunters' side. */
export function isShieldUp(foe: RankFoe): boolean {
	return (
		foe.hp > 0 &&
		profileFor(foe.enemyId).shield === true &&
		foe.stage !== 'recovery' &&
		foe.stage !== 'held'
	);
}

/** Whether a snare cannot hold a foe: a toad spits from its rank and the captain tears through. */
export function isSnareProof(foe: RankFoe): boolean {
	const profile = profileFor(foe.enemyId);
	return profile.attack === 'spit' || profile.snareProof === true;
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
	advanceLesson(state, 'leave-a-snare');
}

/** The ally's spot, or one a beast is standing on. */
function isTaken(state: RankBattleState, spot: Spot): boolean {
	if (state.allies.some((ally) => sameSpot(ally.spot, spot))) return true;

	return state.foes.some(
		(foe) =>
			foe.hp > 0 && (foe.stage === 'recovery' || foe.stage === 'held') && sameSpot(foe.spot, spot)
	);
}

function spotIsLit(state: RankBattleState, spot: Spot): boolean {
	return state.foes.some((foe) => foe.hp > 0 && foe.lit.some((lit) => sameSpot(lit, spot)));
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

	const from = hero.spot;
	const to = stepSpot(from, direction);
	if (!to || isTaken(state, to)) return;

	hero.spot = to;
	hero.nextStepAt = now + tuning.hero.stepMs;
	hero.nextThrowAt = Math.max(hero.nextThrowAt, now + tuning.hero.throwDelayMs);
	if (spotIsLit(state, from)) advanceLesson(state, 'step-aside');
}

function fire(
	state: RankBattleState,
	by: RankShot['by'],
	allyId: RankAllyId | null,
	from: Spot,
	target: RankFoe,
	events: RankEvent[]
) {
	const shot: RankShot = {
		by,
		from,
		targetId: target.unitId,
		firedAt: state.now,
		landsAt: state.now + tuning.shotMs
	};
	if (allyId) shot.allyId = allyId;
	state.shots.push(shot);
	events.push(
		allyId
			? { type: 'throw', by: 'ally', allyId, unitId: target.unitId }
			: { type: 'throw', by: 'hero', unitId: target.unitId }
	);
}

function throwSpear(state: RankBattleState, events: RankEvent[]) {
	const { hero, now } = state;
	if (now < hero.nextThrowAt || now < hero.staggeredUntil) return;

	const target = pickRankTarget(state);
	if (!target) return;

	fire(state, 'hero', null, hero.spot, target, events);
	hero.nextThrowAt = now + tuning.hero.throwIntervalMs;
}

function shootArrow(state: RankBattleState, events: RankEvent[]) {
	const { now } = state;

	for (const ally of state.allies) {
		if (now < ally.nextShotAt) continue;
		const target = pickAllyTarget(state, ally);
		if (!target) continue;

		fire(state, 'ally', ally.allyId, ally.spot, target, events);
		ally.nextShotAt = now + tuning.ally.intervalMs;
	}
}

function landShots(state: RankBattleState, events: RankEvent[]) {
	state.shots = state.shots.filter((shot) => {
		if (state.now < shot.landsAt) return true;

		const foe = state.foes.find((each) => each.unitId === shot.targetId);
		if (foe && foe.hp > 0) hitWithShot(state, foe, shot, events);
		return false;
	});
}

function hitWithShot(state: RankBattleState, foe: RankFoe, shot: RankShot, events: RankEvent[]) {
	if (shot.by === 'hero' && isShieldUp(foe)) {
		events.push({ type: 'blocked', unitId: foe.unitId });
		return;
	}

	const flank = foe.stage === 'held' && foe.spot.lane !== shot.from.lane;
	const damage =
		(shot.by === 'hero' ? state.hero.attack : state.settings.allyDamage) *
		(flank ? tuning.flankMultiplier : 1);
	damageFoe(state, foe, damage, { flank, by: shot.by, events });
}

function damageFoe(
	state: RankBattleState,
	foe: RankFoe,
	rawDamage: number,
	{ flank, by, events }: { flank: boolean; by: RankShot['by']; events: RankEvent[] }
) {
	const floor = Math.max(enemies[foe.enemyId]?.unbeatable ? 1 : 0, foe.hpFloor);
	const damage = floor > 0 ? Math.min(rawDamage, Math.max(0, foe.hp - floor)) : rawDamage;
	foe.hp = Math.max(0, foe.hp - damage);
	events.push({ type: 'foe-hit', unitId: foe.unitId, damage, flank });

	if (by === 'hero' && flank) {
		if (!foe.flankedByHero) {
			foe.flankedByHero = true;
			gainNerve(state, 1);
		}
		advanceLesson(state, 'strike-from-another-lane');
	}

	if (foe.hp > 0) {
		enterPhaseTwo(state, foe, events);
		return;
	}

	foe.hp = 0;
	foe.lit = [];
	events.push({ type: 'foe-defeated', unitId: foe.unitId });
	if (!state.outcome && state.foes.every((each) => each.hp === 0)) {
		state.outcome = 'victory';
		events.push({ type: 'victory' });
	}
}

function enterPhaseTwo(state: RankBattleState, foe: RankFoe, events: RankEvent[]) {
	const profile = profileFor(foe.enemyId);
	if (!profile.phaseTwo || foe.phase === 2) return;

	const next = advanceBossPhase({ phase: foe.phase, hp: foe.hp, maxHp: foe.maxHp });
	if (next.phase !== 2) return;

	foe.phase = 2;
	events.push({ type: 'phase-two', unitId: foe.unitId });
}

function gainNerve(state: RankBattleState, amount: number) {
	state.nerve = Math.min(tuning.nerve.max, state.nerve + amount);
}

function advanceLesson(state: RankBattleState, step: RankLessonStep) {
	const lesson = state.lesson;
	if (!lesson || lesson.done || lesson.step !== step) return;

	const index = lesson.index + 1;
	const next = rankLessonSteps[index] ?? null;
	state.lesson = { index, step: next, done: next === null };
}

function hasLastingSnare(state: RankBattleState, lit: Spot[], until: number): boolean {
	return lit.some((spot) =>
		state.traps.some((trap) => sameSpot(trap.spot, spot) && trap.expiresAt > until)
	);
}

function rewindLessonForSnare(state: RankBattleState, lit: Spot[], until: number) {
	const lesson = state.lesson;
	if (!lesson || lesson.done) return;
	if (lesson.step !== 'step-aside' && lesson.step !== 'strike-from-another-lane') return;
	if (hasLastingSnare(state, lit, until)) return;

	state.lesson = { index: 1, step: 'leave-a-snare', done: false };
}

function enter(foe: RankFoe, stage: FoeStage, now: number, ms: number) {
	foe.stage = stage;
	foe.stageStartedAt = now;
	foe.stageEndsAt = now + ms;
}

function heldMs(profile: { heldMs: number; phaseTwo?: { heldMs: number } }, foe: RankFoe): number {
	return foe.phase === 2 && profile.phaseTwo ? profile.phaseTwo.heldMs : profile.heldMs;
}

function goHome(state: RankBattleState, foe: RankFoe) {
	foe.spot = foe.home;
	foe.lit = [];
	enter(foe, 'home', state.now, 0);

	if (foe.secondChargeDue) {
		foe.readyAt = state.now;
		return;
	}

	foe.secondCharge = false;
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
			enter(foe, 'return', state.now, tuning.returnMs);
			return;
		case 'held':
			// The hold ran out: the beast breaks free of the snare it was caught on.
			events.push({ type: 'snare-broken', unitId: foe.unitId, spot: foe.spot, heldBeast: true });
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
	const profile = profileFor(foe.enemyId);
	if (profile.attack === 'spit') return;
	const enraged = foe.phase === 2 && profile.phaseTwo !== undefined;
	const caught = snaredSpot(state, foe);
	const snareProof = isSnareProof(foe);

	// It tears through the snare it reaches, even when it lands on Grik standing there.
	if (caught && snareProof) {
		state.traps = state.traps.filter((trap) => !sameSpot(trap.spot, caught));
		events.push({ type: 'snare-broken', unitId: foe.unitId, spot: caught, heldBeast: false });
	}

	if (isLit(foe, state.hero.spot)) {
		// It bites and springs back: the two never share a spot.
		foe.secondChargeDue = enraged && !foe.secondCharge;
		enter(foe, 'return', state.now, tuning.returnMs);
		hurtHero(state, foe, events);
	} else if (caught && !snareProof) {
		state.traps = state.traps.filter((trap) => !sameSpot(trap.spot, caught));
		state.pinnedId = null;
		foe.hpFloor = 0;
		foe.flankedByHero = false;
		foe.secondChargeDue = false;
		foe.secondCharge = false;
		enter(foe, 'held', state.now, heldMs(profile, foe));
		events.push({ type: 'held', unitId: foe.unitId });
		gainNerve(state, 1);
	} else {
		foe.secondChargeDue = enraged && !foe.secondCharge;
		enter(foe, 'recovery', state.now, profile.recoveryMs);
	}

	// Frames can overshoot stage deadlines, so a snare that looked live at wind-up may be gone here.
	if (foe.stage !== 'held') rewindLessonForSnare(state, foe.lit, state.now);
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
 * step off its spit. An enraged Boar King's second charge goes first, right after it gets home.
 */
function startWindup(state: RankBattleState, events: RankEvent[]) {
	const { now, hero } = state;
	const isBeast = (foe: RankFoe) => tuning.foes[foe.enemyId].attack !== 'spit';
	const beastOut = state.foes.some((foe) => foe.hp > 0 && isBeast(foe) && foe.stage !== 'home');
	const room = canStepOff(state);
	const due = state.foes.some(
		(foe) =>
			foe.hp > 0 && foe.stage === 'home' && foe.secondChargeDue && now >= foe.readyAt && !beastOut
	);
	if (!due && now - state.lastWindupAt < tuning.windupGapMs) return;

	const next = state.foes
		.filter(
			(foe) =>
				foe.hp > 0 &&
				foe.stage === 'home' &&
				now >= foe.readyAt &&
				(isBeast(foe) ? !beastOut : room)
		)
		.sort(
			(a, b) =>
				Number(b.secondChargeDue) - Number(a.secondChargeDue) ||
				a.readyAt - b.readyAt ||
				a.unitIndex - b.unitIndex
		)[0];
	if (!next) return;

	if (next.secondChargeDue) {
		next.secondChargeDue = false;
		next.secondCharge = true;
	}

	const { attack, windupMs } = profileFor(next.enemyId);
	next.lit =
		attack === 'charge'
			? [
					{ ...hero.spot, rank: 'front' },
					{ ...hero.spot, rank: 'back' }
				]
			: [hero.spot];
	const earliestCatchAt = now + windupMs + (attack === 'spit' ? 0 : tuning.runMs);
	rewindLessonForSnare(state, next.lit, earliestCatchAt);
	enter(next, 'windup', now, windupMs);
	state.lastWindupAt = now;
	events.push({ type: 'windup', unitId: next.unitId });
	advanceLesson(state, 'see-where-it-lands');
	if (!isSnareProof(next) && hasLastingSnare(state, next.lit, earliestCatchAt)) {
		advanceLesson(state, 'leave-a-snare');
	}
}

function hurtHero(state: RankBattleState, foe: RankFoe, events: RankEvent[]) {
	const { hero } = state;
	const damage = Math.max(1, foe.damage - hero.defense);
	hero.hp = Math.max(0, hero.hp - damage);
	hero.staggeredUntil = state.now + tuning.hero.staggerMs;
	events.push({ type: 'hero-hit', unitId: foe.unitId, damage });

	if (hero.hp === 0) {
		state.outcome = 'defeat';
		events.push({ type: 'defeat' });
	}
}

/** The captain's blow at 25 s: every spot lights and Grik loses all the health he has left. */
function allHunterSpots(): Spot[] {
	return ([0, 1, 2] as Lane[]).flatMap((lane) =>
		(['front', 'back'] as Rank[]).map((rank): Spot => ({ side: 'ours', lane, rank }))
	);
}

function triggerFinisher(state: RankBattleState, events: RankEvent[]): boolean {
	for (const foe of state.foes) {
		if (foe.hp === 0) continue;
		const finisher = profileFor(foe.enemyId).finisher;
		if (!finisher || state.now < finisher.atMs) continue;

		foe.stage = 'windup';
		foe.stageStartedAt = state.now;
		foe.stageEndsAt = state.now;
		foe.lit = allHunterSpots();
		events.push({ type: 'windup', unitId: foe.unitId });
		events.push({ type: 'strike', unitId: foe.unitId, spot: state.hero.spot, finisher: true });

		const damage = state.hero.hp;
		state.hero.hp = 0;
		state.hero.staggeredUntil = state.now + tuning.hero.staggerMs;
		events.push({ type: 'hero-hit', unitId: foe.unitId, damage });
		state.outcome = 'defeat';
		events.push({ type: 'defeat' });
		return true;
	}
	return false;
}
