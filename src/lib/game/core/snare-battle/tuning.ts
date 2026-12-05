/**
 * Every number of Snare, Flank, Loose lives here, so a playtest can retune the
 * fight from one file. Times are ms, distances are arena px, speeds are px/s.
 * They started as the design note's paper values; a value changed after
 * measuring keeps the paper value in a comment.
 */

export type SnareEnemyId =
	| 'forest-wolf'
	| 'mist-toad'
	| 'thornback-boar'
	| 'tunnel-crawler'
	| 'human-soldier'
	| 'sun-crest-captain'
	| 'boar-king';

/** A straight lane the enemy runs along after the wind-up. */
export type LanePattern = {
	shape: 'lane';
	name: 'lunge' | 'charge';
	windupMs: number;
	speed: number;
	/** Lane length, cut short at the arena edge; leave it out and the lane runs to the edge. */
	length?: number;
	width: number;
	damage: number;
	/** Facing the way it ran, open to a back throw. */
	recoveryMs: number;
	/** Stunned this long when the lane ends at the arena edge. */
	edgeStunMs?: number;
	/** From the wind-up's start, or from the end of the edge stun when there is one. */
	intervalMs: number;
	/** Starts only while Grik stands this close. */
	range: number;
	/**
	 * Crossing the snare line cuts all of it. Only the charge does: every attack
	 * is aimed at Grik's spot, and his line always runs through that spot.
	 */
	cutsLine: boolean;
};

/** A swing that lands on a cone in front of the enemy when the wind-up ends. */
export type ArcPattern = {
	shape: 'arc';
	name: 'gore' | 'slash';
	windupMs: number;
	reach: number;
	halfAngleDeg: number;
	damage: number;
	recoveryMs: number;
	intervalMs: number;
	range: number;
	/** Landing on any part of the snare line cuts all of it. */
	cutsLine: boolean;
};

/** A blow that lands on a circle around the spot Grik stood on when the wind-up began. */
export type CirclePattern = {
	shape: 'circle';
	name: 'spit' | 'finisher';
	windupMs: number;
	radius: number;
	damage: number;
	recoveryMs: number;
	/** The first one is ready this long into the fight, like every pattern. */
	intervalMs: number;
	range: number;
	/** Landing on any part of the snare line cuts all of it. */
	cutsLine: boolean;
};

export type AttackPattern = LanePattern | ArcPattern | CirclePattern;

export type EnemyProfile = {
	hp: number;
	walkSpeed: number;
	/** Stops walking once this close to Grik. */
	holdDistance: number;
	/** Other enemies are pushed out of this radius. */
	radius: number;
	turnDelayMs: number;
	/** Loops needed to snare it; every loop short of that adds a Bound ring. */
	loopsToSnare: number;
	/** No loop holds it: the Sun Crest captain. */
	snareProof?: true;
	snareMs: number;
	/** Bound rings fall off this long after the last loop. */
	ringsFallOffMs: number;
	/** In priority order: the first ready pattern in range starts. */
	patterns: AttackPattern[];
	/** From half HP on. */
	phaseTwo?: { walkSpeed: number; patterns: AttackPattern[] };
};

const wolfLunge: LanePattern = {
	shape: 'lane',
	name: 'lunge',
	windupMs: 600,
	speed: 400,
	length: 160,
	width: 44,
	damage: 4,
	recoveryMs: 800,
	intervalMs: 2_500,
	range: 150,
	cutsLine: false
};

const boarGore: ArcPattern = {
	shape: 'arc',
	name: 'gore',
	windupMs: 900,
	reach: 90,
	halfAngleDeg: 60,
	damage: 10,
	recoveryMs: 600,
	intervalMs: 3_000,
	range: 80,
	cutsLine: false
};

const boarCharge: LanePattern = {
	shape: 'lane',
	name: 'charge',
	windupMs: 1_000,
	speed: 420,
	width: 80,
	damage: 14,
	recoveryMs: 800,
	edgeStunMs: 2_500,
	intervalMs: 8_000,
	range: Number.POSITIVE_INFINITY,
	cutsLine: true
};

/** Mistfen: spat from range onto Grik's spot. Never cuts the line. */
const toadSpit: CirclePattern = {
	shape: 'circle',
	name: 'spit',
	windupMs: 800,
	radius: 40,
	damage: 5,
	recoveryMs: 700,
	intervalMs: 2_400,
	range: 320,
	cutsLine: false
};

/** The thornback boar's charge: short, and it cuts the line it runs over. */
const thornbackCharge: LanePattern = {
	shape: 'lane',
	name: 'charge',
	windupMs: 800,
	speed: 420,
	length: 220,
	width: 64,
	damage: 10, // paper 6: standing still won
	recoveryMs: 1_000,
	intervalMs: 3_500,
	range: 200,
	cutsLine: true
};

/** Up close the thornback boar gores like its king, smaller and quicker. */
const thornbackGore: ArcPattern = {
	...boarGore,
	windupMs: 800,
	reach: 70,
	damage: 6,
	intervalMs: 2_500,
	range: 65
};

/** A soldier's sword across its front: it cuts a line passing in front of him. */
const soldierSlash: ArcPattern = {
	shape: 'arc',
	name: 'slash',
	windupMs: 700,
	reach: 70,
	halfAngleDeg: 55,
	damage: 7,
	recoveryMs: 700,
	// Room to lay a loop between two slashes: at 2.2 s, wider and longer, no loop closed.
	intervalMs: 2_800,
	range: 65,
	cutsLine: true
};

/** A tunnel crawler's lunge: the wolf's, quicker off the mark and shorter. */
const crawlerLunge: LanePattern = {
	...wolfLunge,
	windupMs: 500,
	length: 140,
	damage: 6,
	recoveryMs: 700,
	intervalMs: 2_200,
	range: 140
};

/**
 * The raid's captain cuts every line he touches and no loop holds him. Past
 * `intervalMs` he lands the finisher: a blow on a circle that covers the whole
 * arena, so a Grik who only dodges still loses the scripted fight.
 */
const captainFinisher: CirclePattern = {
	shape: 'circle',
	name: 'finisher',
	windupMs: 1_200,
	radius: 1_100,
	damage: 999,
	recoveryMs: 0,
	intervalMs: 25_000,
	range: Number.POSITIVE_INFINITY,
	cutsLine: true
};

const captainSlash: ArcPattern = {
	...soldierSlash,
	windupMs: 600,
	reach: 100,
	damage: 30,
	recoveryMs: 500,
	intervalMs: 1_800,
	range: 95
};

const captainLunge: LanePattern = {
	shape: 'lane',
	name: 'lunge',
	windupMs: 700,
	speed: 480,
	length: 260,
	width: 56,
	damage: 30,
	recoveryMs: 700,
	intervalMs: 3_500,
	range: 260,
	cutsLine: true
};

const enemyProfiles: Record<SnareEnemyId, EnemyProfile> = {
	'forest-wolf': {
		hp: 48, // 36 in HPA-747 (paper 24: standing still won); HPA-1232 raised it with the back-hit rule
		walkSpeed: 110,
		holdDistance: 90,
		radius: 28,
		turnDelayMs: 400,
		loopsToSnare: 1,
		snareMs: 6_000, // 4_500 in HPA-747 (paper 3_000)
		ringsFallOffMs: 10_000,
		patterns: [wolfLunge]
	},
	'mist-toad': {
		hp: 40,
		walkSpeed: 80,
		/** Keeps its distance and spits; a slow turn leaves its blind side open. */
		holdDistance: 200,
		radius: 26,
		turnDelayMs: 800,
		loopsToSnare: 1,
		snareMs: 6_000,
		ringsFallOffMs: 10_000,
		patterns: [toadSpit]
	},
	'thornback-boar': {
		hp: 150, // paper 84: standing still won
		walkSpeed: 95,
		holdDistance: 60,
		radius: 40,
		turnDelayMs: 800,
		loopsToSnare: 2,
		snareMs: 5_500, // paper 4_000: looping paid off no better than dodging
		ringsFallOffMs: 10_000,
		patterns: [thornbackCharge, thornbackGore]
	},
	'tunnel-crawler': {
		hp: 60,
		walkSpeed: 85,
		holdDistance: 90,
		radius: 24,
		turnDelayMs: 500,
		loopsToSnare: 1,
		snareMs: 6_000,
		ringsFallOffMs: 10_000,
		patterns: [crawlerLunge]
	},
	'human-soldier': {
		hp: 150, // paper 115: standing still won with three Field Potions
		walkSpeed: 100,
		holdDistance: 60,
		radius: 28,
		turnDelayMs: 600,
		loopsToSnare: 2,
		snareMs: 4_000,
		ringsFallOffMs: 10_000,
		patterns: [soldierSlash]
	},
	/** The raid's scripted loss: `unbeatable`, so its HP never drops below 1. */
	'sun-crest-captain': {
		hp: 999,
		walkSpeed: 120,
		holdDistance: 70,
		radius: 30,
		turnDelayMs: 0,
		loopsToSnare: 1,
		snareProof: true,
		snareMs: 0,
		ringsFallOffMs: 0,
		patterns: [captainFinisher, captainSlash, captainLunge]
	},
	'boar-king': {
		hp: 760, // paper 520
		walkSpeed: 90,
		holdDistance: 60,
		radius: 60,
		turnDelayMs: 1_000,
		loopsToSnare: 3,
		snareMs: 7_000, // paper 6_000
		ringsFallOffMs: 10_000,
		patterns: [boarCharge, boarGore],
		phaseTwo: {
			walkSpeed: 135,
			patterns: [
				{ ...boarCharge, intervalMs: 5_000 },
				{ ...boarGore, windupMs: 700 }
			]
		}
	}
};

export const snareTuning = {
	arena: { width: 896, height: 504, padding: 48 },
	/** Longer frames are clamped, so a hitch never teleports anyone through a line. */
	maxStepMs: 100,
	/** Grik counts as in front or behind only once he is this far to one side. */
	facingDeadZonePx: 16,
	hero: {
		runSpeed: 180,
		firstThrowDelayMs: 300,
		throwIntervalMs: 600,
		throwRange: 300,
		spearSpeed: 900,
		/** Only on a snared or stunned enemy's back; a free enemy's back takes plain damage. */
		backHitMultiplier: 3,
		focusEvery: 4,
		focusMultiplier: 2,
		backHurtMultiplier: 1.5,
		/** A hit stops Grik's throws for this long and resets Focus. */
		hitStaggerMs: 1_000
	},
	line: {
		maxLength: 720,
		minLoopLength: 180, // 240 in HPA-747: loops around moving wolves closed on nothing
		/** A new line point is laid every this many px. */
		sampleSpacing: 8,
		cutPauseMs: 500
	},
	snareImmuneMs: 1_500,
	/** The first attacks of a pack are spread out by this much per unit. */
	attackStaggerMs: 800,
	enemies: enemyProfiles
};

export type SnareTuning = typeof snareTuning;
