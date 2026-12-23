/**
 * Snare, Flank, Loose: the real-time battle rules of the graybox prototype
 * (HPA-747). Pure TypeScript, no Phaser. The scene feeds movement in with
 * `stepSnareBattle`, which advances the fight in place and returns what
 * happened this step so the scene can draw it.
 */
import { enemies } from '$lib/game/content/enemies';
import { buildBattleUnitId } from '$lib/game/core/battle';
import { advanceBossPhase } from '$lib/game/core/boss';
import {
	direction,
	distance,
	distanceToBoxEdge,
	distanceToSegment,
	pointInArc,
	pointInPolygon,
	type Vec
} from '$lib/game/core/snare-battle/geometry';
import {
	clearLine,
	createLine,
	extendLine,
	lineCrossesSegment,
	lineTouchesArc,
	lineTouchesCircle,
	type SnareLine
} from '$lib/game/core/snare-battle/line';
import {
	snareTuning,
	type ArcPattern,
	type AttackPattern,
	type CirclePattern,
	type EnemyProfile,
	type LanePattern,
	type SnareEnemyId
} from '$lib/game/core/snare-battle/tuning';

/** Every fighter faces left (-1) or right (1). */
export type Facing = -1 | 1;

export type SnareHero = {
	x: number;
	y: number;
	hp: number;
	maxHp: number;
	attack: number;
	/** Taken off every hit Grik suffers, down to 1 damage. */
	defense: number;
	facing: Facing;
	/** Standing still: spears fly and Focus builds. */
	planted: boolean;
	nextThrowAt: number;
	/** Throws in a row from this spot. */
	focusCount: number;
	/** A hit stops his throws until then. */
	staggeredUntil: number;
};

export type EnemyAttack = {
	pattern: AttackPattern;
	stage: 'windup' | 'active' | 'recovery';
	stageEndsAt: number;
	origin: Vec;
	/** Unit vector toward the spot Grik stood on when the wind-up began. */
	aim: Vec;
	/** The lane's length, the arc's reach, or how far along `aim` a circle's centre lies. */
	length: number;
	travelled: number;
	hitHero: boolean;
};

export type SnareEnemy = {
	unitId: string;
	unitIndex: number;
	enemyId: SnareEnemyId;
	x: number;
	y: number;
	hp: number;
	maxHp: number;
	facing: Facing;
	phase: 1 | 2;
	turnStartedAt: number | null;
	attack: EnemyAttack | null;
	readyAt: Partial<Record<AttackPattern['name'], number>>;
	boundRings: number;
	ringsExpireAt: number;
	snaredUntil: number;
	snareImmuneUntil: number;
	stunnedUntil: number;
	defeated: boolean;
	/** Spears cannot take its HP below this; 0 once it has been snared. */
	hpFloor: number;
};

export type Spear = {
	id: number;
	x: number;
	y: number;
	/** Where Grik threw from: decides the back hit when it lands. */
	originX: number;
	targetId: string;
	focus: boolean;
};

export type SnareBattleState = {
	/** Fight clock in ms, from 0. */
	now: number;
	hero: SnareHero;
	line: SnareLine;
	lineBlockedUntil: number;
	enemies: SnareEnemy[];
	spears: Spear[];
	nextSpearId: number;
	/** The selected target; throws prefer it while it is in range. */
	targetId: string | null;
	outcome: 'victory' | 'defeat' | null;
	phaseTwoAt: number | null;
};

export type SnareEvent =
	| { type: 'loop-closed'; loop: Vec[] }
	| { type: 'bound'; unitId: string; rings: number }
	| { type: 'snared'; unitId: string }
	| { type: 'line-cut'; unitId: string }
	| { type: 'windup'; unitId: string; pattern: AttackPattern['name'] }
	| { type: 'strike'; unitId: string; pattern: AttackPattern['name'] }
	| { type: 'stunned'; unitId: string }
	| { type: 'throw'; spearId: number; unitId: string }
	/** `back`: the hit dealt the back-hit multiplier (a snared or stunned enemy, hit from behind). */
	| { type: 'enemy-hit'; unitId: string; damage: number; back: boolean; focus: boolean }
	| { type: 'enemy-defeated'; unitId: string }
	| { type: 'hero-hit'; unitId: string; damage: number; back: boolean }
	| { type: 'phase-two'; unitId: string }
	| { type: 'victory' }
	| { type: 'defeat' };

/** Unit movement vector; zero means Grik stands still. */
export type SnareInput = { move: Vec };

const tuning = snareTuning;

export const snareArenaBox = {
	minX: tuning.arena.padding,
	minY: tuning.arena.padding,
	maxX: tuning.arena.width - tuning.arena.padding,
	maxY: tuning.arena.height - tuning.arena.padding
};

const heroStart = { x: 220, y: tuning.arena.height / 2 };
const enemyStartX = 680;
const enemySpawnSpacing = 112;

/** What a fight is made of: one kind of enemy, how many, and Grik as he walks in. */
export type SnareBattleSetup = {
	enemyId: SnareEnemyId;
	count: number;
	/** The world encounter the fight belongs to; names the units. The enemy's id stands in without one. */
	encounterId?: string;
	hero: { hp: number; maxHp: number; attack: number; defense: number };
	/** A lesson in the snare: an enemy never yet snared cannot drop below half its HP. */
	halfHpUntilSnared?: boolean;
};

export function createSnareBattle(setup: SnareBattleSetup): SnareBattleState {
	const profile = tuning.enemies[setup.enemyId];
	const units = Array.from({ length: setup.count }, (_, unitIndex): SnareEnemy => {
		const stagger = unitIndex * tuning.attackStaggerMs;

		return {
			unitId: buildBattleUnitId(setup.encounterId ?? setup.enemyId, unitIndex),
			unitIndex,
			enemyId: setup.enemyId,
			x: enemyStartX,
			y: heroStart.y + (unitIndex - (setup.count - 1) / 2) * enemySpawnSpacing,
			hp: profile.hp,
			maxHp: profile.hp,
			facing: -1,
			phase: 1,
			turnStartedAt: null,
			attack: null,
			readyAt: Object.fromEntries(
				profile.patterns.map((pattern) => [pattern.name, pattern.intervalMs + stagger])
			),
			boundRings: 0,
			ringsExpireAt: 0,
			snaredUntil: 0,
			snareImmuneUntil: 0,
			stunnedUntil: 0,
			defeated: false,
			hpFloor: setup.halfHpUntilSnared ? Math.ceil(profile.hp / 2) : 0
		};
	});

	return {
		now: 0,
		hero: {
			...heroStart,
			...setup.hero,
			facing: 1,
			planted: true,
			nextThrowAt: tuning.hero.firstThrowDelayMs,
			focusCount: 0,
			staggeredUntil: 0
		},
		line: createLine(heroStart),
		lineBlockedUntil: 0,
		enemies: units,
		spears: [],
		nextSpearId: 1,
		targetId: units[0]?.unitId ?? null,
		outcome: null,
		phaseTwoAt: null
	};
}

/** The part of a frame the fight simulates: a long frame is cut to `maxStepMs`. */
export function snareStepMs(deltaMs: number): number {
	return Math.min(Math.max(deltaMs, 0), tuning.maxStepMs);
}

/** Advances the fight by `deltaMs` (clamped to `maxStepMs`) and reports what happened. */
export function stepSnareBattle(
	state: SnareBattleState,
	input: SnareInput,
	deltaMs: number
): SnareEvent[] {
	const events: SnareEvent[] = [];

	if (state.outcome) {
		return events;
	}

	const dt = snareStepMs(deltaMs);
	state.now += dt;
	stepHero(state, input.move, dt, events);
	stepThrows(state, events);
	stepSpears(state, dt, events);

	for (const enemy of state.enemies) {
		if (state.outcome) break;
		if (!enemy.defeated) stepEnemy(state, enemy, dt, events);
	}

	separateEnemies(state);
	return events;
}

/** Heals Grik and returns the HP actually restored. */
export function healSnareHero(state: SnareBattleState, amount: number): number {
	const before = state.hero.hp;
	state.hero.hp = Math.min(state.hero.maxHp, state.hero.hp + Math.max(0, amount));
	return state.hero.hp - before;
}

export function getEnemyProfile(enemy: Pick<SnareEnemy, 'enemyId'>): EnemyProfile {
	return tuning.enemies[enemy.enemyId];
}

export function isSnared(enemy: SnareEnemy, now: number): boolean {
	return now < enemy.snaredUntil;
}

export function isStunned(enemy: SnareEnemy, now: number): boolean {
	return now < enemy.stunnedUntil;
}

/** How long an edge stun lasts: the lane pattern's `edgeStunMs`, or 1 ms when it has none. */
export function stunLengthMs(enemy: Pick<SnareEnemy, 'enemyId'>): number {
	for (const pattern of getEnemyProfile(enemy).patterns) {
		if (pattern.shape === 'lane' && pattern.edgeStunMs) return pattern.edgeStunMs;
	}
	return 1;
}

/** True when `x` lies on the side `fighter` faces away from, past the dead zone. */
export function isBehind(fighter: { x: number; facing: Facing }, x: number): boolean {
	return (fighter.x - x) * fighter.facing > tuning.facingDeadZonePx;
}

/** The selected target while it is in range, else the nearest enemy in range. */
export function pickThrowTarget(state: SnareBattleState): SnareEnemy | null {
	const inRange = state.enemies.filter(
		(enemy) => !enemy.defeated && distance(state.hero, enemy) <= tuning.hero.throwRange
	);
	const selected = inRange.find((enemy) => enemy.unitId === state.targetId);

	if (selected) {
		return selected;
	}

	return inRange.reduce<SnareEnemy | null>(
		(nearest, enemy) =>
			!nearest || distance(state.hero, enemy) < distance(state.hero, nearest) ? enemy : nearest,
		null
	);
}

function stepHero(state: SnareBattleState, move: Vec, dt: number, events: SnareEvent[]) {
	const { hero } = state;

	if (move.x === 0 && move.y === 0) {
		if (!hero.planted) {
			hero.planted = true;
			hero.focusCount = 0;
			hero.nextThrowAt = state.now + tuning.hero.firstThrowDelayMs;
		}
		return;
	}

	const step = (tuning.hero.runSpeed * dt) / 1000;
	hero.x = clamp(hero.x + move.x * step, snareArenaBox.minX, snareArenaBox.maxX);
	hero.y = clamp(hero.y + move.y * step, snareArenaBox.minY, snareArenaBox.maxY);
	if (move.x !== 0) hero.facing = move.x > 0 ? 1 : -1;
	hero.planted = false;
	hero.focusCount = 0;

	if (state.now < state.lineBlockedUntil) {
		return;
	}

	const loop = extendLine(state.line, hero, tuning.line);
	if (loop) {
		closeLoop(state, loop, events);
	}
}

function closeLoop(state: SnareBattleState, loop: Vec[], events: SnareEvent[]) {
	events.push({ type: 'loop-closed', loop });

	for (const enemy of state.enemies) {
		if (!enemy.defeated && pointInPolygon(enemy, loop)) {
			bindEnemy(state, enemy, events);
		}
	}
}

/** One loop around the enemy: a Bound ring, or the snare once enough rings are on. */
function bindEnemy(state: SnareBattleState, enemy: SnareEnemy, events: SnareEvent[]) {
	const now = state.now;

	const profile = getEnemyProfile(enemy);

	if (profile.snareProof || now < enemy.snaredUntil || now < enemy.snareImmuneUntil) {
		return;
	}

	const ringsLeft = now < enemy.ringsExpireAt ? enemy.boundRings : 0;
	enemy.boundRings = ringsLeft + 1;
	enemy.ringsExpireAt = now + profile.ringsFallOffMs;

	if (enemy.boundRings < profile.loopsToSnare) {
		events.push({ type: 'bound', unitId: enemy.unitId, rings: enemy.boundRings });
		return;
	}

	enemy.boundRings = 0;
	enemy.hpFloor = 0;
	enemy.snaredUntil = now + profile.snareMs;
	enemy.snareImmuneUntil = enemy.snaredUntil + tuning.snareImmuneMs;
	enemy.attack = null;
	enemy.turnStartedAt = null;
	events.push({ type: 'snared', unitId: enemy.unitId });
}

function stepThrows(state: SnareBattleState, events: SnareEvent[]) {
	const { hero } = state;

	if (!hero.planted) {
		return;
	}

	const target = pickThrowTarget(state);
	if (!target) {
		return;
	}

	if (target.x !== hero.x) hero.facing = target.x > hero.x ? 1 : -1;

	if (state.now < hero.nextThrowAt || state.now < hero.staggeredUntil) {
		return;
	}

	hero.focusCount += 1;
	const spear: Spear = {
		id: state.nextSpearId,
		x: hero.x,
		y: hero.y,
		originX: hero.x,
		targetId: target.unitId,
		focus: hero.focusCount % tuning.hero.focusEvery === 0
	};
	state.nextSpearId += 1;
	state.spears.push(spear);
	hero.nextThrowAt = state.now + tuning.hero.throwIntervalMs;
	events.push({ type: 'throw', spearId: spear.id, unitId: target.unitId });
}

function stepSpears(state: SnareBattleState, dt: number, events: SnareEvent[]) {
	const step = (tuning.hero.spearSpeed * dt) / 1000;

	state.spears = state.spears.filter((spear) => {
		const target = state.enemies.find((enemy) => enemy.unitId === spear.targetId);

		if (!target || target.defeated) {
			return false;
		}

		const gap = distance(spear, target);
		if (gap > step) {
			spear.x += ((target.x - spear.x) / gap) * step;
			spear.y += ((target.y - spear.y) / gap) * step;
			return true;
		}

		landSpear(state, spear, target, events);
		return false;
	});
}

function landSpear(
	state: SnareBattleState,
	spear: Spear,
	target: SnareEnemy,
	events: SnareEvent[]
) {
	// A free enemy's back is plain damage: the back hit is the reward for a snare or a dodged charge.
	const back =
		isBehind(target, spear.originX) &&
		(isSnared(target, state.now) || isStunned(target, state.now));
	const damage = Math.round(
		state.hero.attack *
			(back ? tuning.hero.backHitMultiplier : 1) *
			(spear.focus ? tuning.hero.focusMultiplier : 1)
	);
	// The raid's captain is a scripted loss: spears never take him below 1 HP.
	const floor = Math.max(enemies[target.enemyId]?.unbeatable ? 1 : 0, target.hpFloor);
	// A hit the floor holds back reports only the HP it took, so the number shows it did nothing.
	const held = floor > 0 && target.hp - damage < floor;
	const dealt = held ? target.hp - floor : damage;
	target.hp = Math.max(0, target.hp - dealt);
	events.push({
		type: 'enemy-hit',
		unitId: target.unitId,
		damage: dealt,
		back,
		focus: spear.focus
	});

	if (target.hp > 0) {
		enterPhaseTwo(state, target, events);
		return;
	}

	target.defeated = true;
	target.attack = null;
	events.push({ type: 'enemy-defeated', unitId: target.unitId });
	if (state.targetId === target.unitId) {
		state.targetId = state.enemies.find((enemy) => !enemy.defeated)?.unitId ?? null;
	}

	if (state.enemies.every((enemy) => enemy.defeated)) {
		state.outcome = 'victory';
		events.push({ type: 'victory' });
	}
}

function enterPhaseTwo(state: SnareBattleState, enemy: SnareEnemy, events: SnareEvent[]) {
	const phaseTwo = getEnemyProfile(enemy).phaseTwo;

	if (!phaseTwo || enemy.phase === 2) {
		return;
	}

	if (advanceBossPhase({ phase: enemy.phase, hp: enemy.hp, maxHp: enemy.maxHp }).phase !== 2) {
		return;
	}

	enemy.phase = 2;
	state.phaseTwoAt = state.now;
	// Cooldowns count from now, or from the end of an edge stun it is still in.
	const from = Math.max(state.now, enemy.stunnedUntil);
	for (const pattern of phaseTwo.patterns) {
		enemy.readyAt[pattern.name] = Math.min(
			enemy.readyAt[pattern.name] ?? 0,
			from + pattern.intervalMs
		);
	}
	events.push({ type: 'phase-two', unitId: enemy.unitId });
}

function getPhaseProfile(enemy: SnareEnemy): Pick<EnemyProfile, 'walkSpeed' | 'patterns'> {
	const profile = getEnemyProfile(enemy);
	return enemy.phase === 2 && profile.phaseTwo ? profile.phaseTwo : profile;
}

function stepEnemy(state: SnareBattleState, enemy: SnareEnemy, dt: number, events: SnareEvent[]) {
	const { now, hero } = state;
	const profile = getEnemyProfile(enemy);

	if (enemy.boundRings > 0 && now >= enemy.ringsExpireAt) {
		enemy.boundRings = 0;
	}

	if (isSnared(enemy, now) || isStunned(enemy, now)) {
		return;
	}

	if (enemy.attack) {
		stepAttack(state, enemy, dt, events);
		return;
	}

	// It turns toward Grik only after he has stood behind it for the turn delay.
	if (isBehind(enemy, hero.x)) {
		enemy.turnStartedAt ??= now;
		if (now - enemy.turnStartedAt >= profile.turnDelayMs) {
			enemy.facing = enemy.facing === 1 ? -1 : 1;
			enemy.turnStartedAt = null;
		}
		return;
	}

	enemy.turnStartedAt = null;
	const gap = distance(enemy, hero);
	const phase = getPhaseProfile(enemy);
	const pattern = phase.patterns.find(
		(candidate) => now >= (enemy.readyAt[candidate.name] ?? 0) && gap <= candidate.range
	);

	if (pattern) {
		startAttack(state, enemy, pattern, events);
		return;
	}

	if (gap > profile.holdDistance) {
		const step = Math.min((phase.walkSpeed * dt) / 1000, gap - profile.holdDistance);
		enemy.x += ((hero.x - enemy.x) / gap) * step;
		enemy.y += ((hero.y - enemy.y) / gap) * step;
	}
}

function startAttack(
	state: SnareBattleState,
	enemy: SnareEnemy,
	pattern: AttackPattern,
	events: SnareEvent[]
) {
	const origin = { x: enemy.x, y: enemy.y };
	const aim = direction(origin, state.hero, { x: enemy.facing, y: 0 });

	enemy.attack = {
		pattern,
		stage: 'windup',
		stageEndsAt: state.now + pattern.windupMs,
		origin,
		aim,
		length: attackLength(pattern, origin, aim, state.hero),
		travelled: 0,
		hitHero: false
	};
	enemy.readyAt[pattern.name] = state.now + pattern.intervalMs;
	events.push({ type: 'windup', unitId: enemy.unitId, pattern: pattern.name });
}

/** A lane stops at the arena edge, so the enemy never runs past the lane it drew. */
function attackLength(pattern: AttackPattern, origin: Vec, aim: Vec, hero: Vec): number {
	switch (pattern.shape) {
		case 'lane':
			return Math.min(
				pattern.length ?? Number.POSITIVE_INFINITY,
				distanceToBoxEdge(origin, aim, snareArenaBox)
			);
		case 'arc':
			return pattern.reach;
		case 'circle':
			return distance(origin, hero);
	}
}

function stepAttack(state: SnareBattleState, enemy: SnareEnemy, dt: number, events: SnareEvent[]) {
	const attack = enemy.attack!;
	const { pattern } = attack;

	if (attack.stage === 'recovery') {
		if (state.now >= attack.stageEndsAt) enemy.attack = null;
		return;
	}

	if (attack.stage === 'windup') {
		if (state.now < attack.stageEndsAt) return;

		events.push({ type: 'strike', unitId: enemy.unitId, pattern: pattern.name });
		if (pattern.shape === 'arc') {
			strikeArc(state, enemy, attack, pattern, events);
			return;
		}
		if (pattern.shape === 'circle') {
			strikeCircle(state, enemy, attack, pattern, events);
			return;
		}

		attack.stage = 'active';
		if (attack.aim.x !== 0) enemy.facing = attack.aim.x > 0 ? 1 : -1;
	}

	runLane(state, enemy, attack, pattern as LanePattern, dt, events);
}

/**
 * The line as the scene draws it: on to Grik, past the last stored sample, so a strike cuts
 * what the player sees. A lone point under Grik is not a line yet, so standing at spawn leaves
 * nothing to cut.
 */
function drawnLine(state: SnareBattleState): SnareLine {
	const [first] = state.line.points;
	const laid =
		state.line.points.length > 1 || (first !== undefined && distance(first, state.hero) > 0);
	return { ...state.line, points: laid ? [...state.line.points, state.hero] : [] };
}

function strikeArc(
	state: SnareBattleState,
	enemy: SnareEnemy,
	attack: EnemyAttack,
	pattern: ArcPattern,
	events: SnareEvent[]
) {
	const { origin, aim } = attack;

	if (
		pattern.cutsLine &&
		lineTouchesArc(drawnLine(state), origin, aim, pattern.reach, pattern.halfAngleDeg)
	) {
		cutLine(state, enemy, events);
	}

	if (pointInArc(state.hero, origin, aim, pattern.reach, pattern.halfAngleDeg)) {
		hurtHero(state, enemy, origin, pattern.damage, events);
	}

	attack.stage = 'recovery';
	attack.stageEndsAt = state.now + pattern.recoveryMs;
}

/** Where a circle attack lands: the spot Grik stood on when the wind-up began. */
export function circleCentre(attack: Pick<EnemyAttack, 'origin' | 'aim' | 'length'>): Vec {
	return {
		x: attack.origin.x + attack.aim.x * attack.length,
		y: attack.origin.y + attack.aim.y * attack.length
	};
}

function strikeCircle(
	state: SnareBattleState,
	enemy: SnareEnemy,
	attack: EnemyAttack,
	pattern: CirclePattern,
	events: SnareEvent[]
) {
	const centre = circleCentre(attack);

	if (pattern.cutsLine && lineTouchesCircle(drawnLine(state), centre, pattern.radius)) {
		cutLine(state, enemy, events);
	}

	if (distance(state.hero, centre) <= pattern.radius) {
		hurtHero(state, enemy, attack.origin, pattern.damage, events);
	}

	attack.stage = 'recovery';
	attack.stageEndsAt = state.now + pattern.recoveryMs;
}

function runLane(
	state: SnareBattleState,
	enemy: SnareEnemy,
	attack: EnemyAttack,
	pattern: LanePattern,
	dt: number,
	events: SnareEvent[]
) {
	const from = { x: enemy.x, y: enemy.y };
	const step = Math.min((pattern.speed * dt) / 1000, attack.length - attack.travelled);
	enemy.x = clamp(enemy.x + attack.aim.x * step, snareArenaBox.minX, snareArenaBox.maxX);
	enemy.y = clamp(enemy.y + attack.aim.y * step, snareArenaBox.minY, snareArenaBox.maxY);
	attack.travelled += step;

	if (pattern.cutsLine && lineCrossesSegment(drawnLine(state), from, enemy)) {
		cutLine(state, enemy, events);
	}

	// Only the drawn lane counts: Grik is safe behind its start and past its end.
	const along =
		(state.hero.x - attack.origin.x) * attack.aim.x +
		(state.hero.y - attack.origin.y) * attack.aim.y;
	const inLane = along >= 0 && along <= attack.length;
	if (
		!attack.hitHero &&
		inLane &&
		distanceToSegment(state.hero, from, enemy) <= pattern.width / 2
	) {
		attack.hitHero = true;
		hurtHero(state, enemy, attack.origin, pattern.damage, events);
		if (state.outcome) return;
	}

	if (attack.travelled < attack.length - 1e-6) {
		return;
	}

	if (pattern.edgeStunMs !== undefined) {
		enemy.attack = null;
		enemy.stunnedUntil = state.now + pattern.edgeStunMs;
		// Its cooldown starts once it is back on its feet, so it does not charge again from the wall.
		// The phase decides the cooldown, in case phase 2 began during the charge.
		const current = getPhaseProfile(enemy).patterns.find((each) => each.name === pattern.name);
		enemy.readyAt[pattern.name] = enemy.stunnedUntil + (current ?? pattern).intervalMs;
		events.push({ type: 'stunned', unitId: enemy.unitId });
		return;
	}

	attack.stage = 'recovery';
	attack.stageEndsAt = state.now + pattern.recoveryMs;
}

/** An attack crossed the line: all of it is lost, and a new one starts after a pause. */
function cutLine(state: SnareBattleState, enemy: SnareEnemy, events: SnareEvent[]) {
	if (state.line.points.length === 0) {
		return;
	}

	clearLine(state.line);
	state.lineBlockedUntil = state.now + tuning.line.cutPauseMs;
	events.push({ type: 'line-cut', unitId: enemy.unitId });
}

/** `from` is where the attack came from: behind Grik, it lands on his back. */
function hurtHero(
	state: SnareBattleState,
	enemy: SnareEnemy,
	from: Vec,
	damage: number,
	events: SnareEvent[]
) {
	const { hero } = state;
	const back = isBehind(hero, from.x);
	const amount = Math.max(
		1,
		Math.round(damage * (back ? tuning.hero.backHurtMultiplier : 1)) - hero.defense
	);
	hero.hp = Math.max(0, hero.hp - amount);
	hero.staggeredUntil = state.now + tuning.hero.hitStaggerMs;
	hero.focusCount = 0;
	events.push({ type: 'hero-hit', unitId: enemy.unitId, damage: amount, back });

	if (hero.hp === 0) {
		state.outcome = 'defeat';
		events.push({ type: 'defeat' });
	}
}

/** Keeps free-moving enemies from stacking on one spot. */
function separateEnemies(state: SnareBattleState) {
	const isFree = (enemy: SnareEnemy) =>
		!enemy.attack && !isSnared(enemy, state.now) && !isStunned(enemy, state.now);
	const living = state.enemies.filter((enemy) => !enemy.defeated);

	for (let i = 0; i < living.length; i += 1) {
		for (let j = i + 1; j < living.length; j += 1) {
			const a = living[i]!;
			const b = living[j]!;
			const overlap = getEnemyProfile(a).radius + getEnemyProfile(b).radius - distance(a, b);

			if (overlap <= 0) continue;

			const away = direction(a, b, { x: 0, y: 1 });
			const share = isFree(a) && isFree(b) ? overlap / 2 : overlap;
			if (isFree(a)) moveEnemy(a, -away.x * share, -away.y * share);
			if (isFree(b)) moveEnemy(b, away.x * share, away.y * share);
		}
	}
}

function moveEnemy(enemy: SnareEnemy, dx: number, dy: number) {
	enemy.x = clamp(enemy.x + dx, snareArenaBox.minX, snareArenaBox.maxX);
	enemy.y = clamp(enemy.y + dy, snareArenaBox.minY, snareArenaBox.maxY);
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), max);
}
