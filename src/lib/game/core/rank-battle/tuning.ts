/**
 * Every number of the two-squad rank battle lives here, so a playtest can retune the fight from
 * one file. Times are ms; positions are spots, so there are no distances.
 * `tools/rank-battle-sim.ts` checks them against the design's targets.
 */

export type RankEnemyId =
	| 'forest-wolf'
	| 'thornback-boar'
	| 'mist-toad'
	| 'tunnel-crawler'
	| 'human-soldier'
	| 'boar-king'
	| 'sun-crest-captain';

export type RankAllyId = 'drogg' | 'borak' | 'lirra';

type FoeProfileBase = {
	hp: number;
	/** How long the spots it will hit stay lit before it moves or spits. */
	windupMs: number;
	damage: number;
	/** Its wait at home between attacks. */
	intervalMs: number;
	/** Stops every hero throw, from any lane, in its rank or running; down on the hunters' side. */
	shield?: true;
	/** Tears through snares: it cannot be held. */
	snareProof?: true;
	/** From half HP on (`advanceBossPhase`): a second charge and a shorter hold. */
	phaseTwo?: { heldMs: number };
	/** Lights all six spots once the fight clock reaches `atMs`, whatever Grik's defense. */
	finisher?: { atMs: number };
};

export type FoeProfile = FoeProfileBase &
	(
		| {
				/** A lunge hits one spot, a charge both spots of a lane. */
				attack: 'lunge' | 'charge';
				/** How long it stands on the hunters' side after missing. */
				recoveryMs: number;
				/** How long a snare holds it. */
				heldMs: number;
		  }
		/** Spat from its rank: it never leaves it, so no snare holds it. */
		| { attack: 'spit' }
	);

const foes = {
	'forest-wolf': {
		hp: 120,
		attack: 'lunge',
		windupMs: 900,
		damage: 5,
		intervalMs: 2_800,
		recoveryMs: 700,
		heldMs: 3_500
	},
	'thornback-boar': {
		hp: 180,
		attack: 'charge',
		windupMs: 1_100,
		damage: 9,
		intervalMs: 3_800,
		recoveryMs: 1_000,
		heldMs: 3_000
	},
	'mist-toad': { hp: 50, attack: 'spit', windupMs: 1_000, damage: 10, intervalMs: 3_000 },
	'tunnel-crawler': {
		hp: 210,
		attack: 'lunge',
		windupMs: 650,
		damage: 12,
		intervalMs: 2_400,
		recoveryMs: 700,
		heldMs: 3_000
	},
	'human-soldier': {
		hp: 220,
		attack: 'lunge',
		windupMs: 900,
		damage: 11,
		intervalMs: 3_000,
		recoveryMs: 750,
		heldMs: 2_500,
		shield: true
	},
	'boar-king': {
		hp: 1_200,
		attack: 'charge',
		windupMs: 1_200,
		damage: 14,
		intervalMs: 3_600,
		recoveryMs: 1_000,
		heldMs: 3_000,
		phaseTwo: { heldMs: 2_000 }
	},
	'sun-crest-captain': {
		hp: 999,
		attack: 'lunge',
		windupMs: 700,
		damage: 30,
		intervalMs: 3_200,
		recoveryMs: 700,
		heldMs: 0,
		snareProof: true,
		finisher: { atMs: 25_000 }
	}
} satisfies Record<RankEnemyId, FoeProfile>;

export const rankTuning = {
	/** Longer frames are clamped, so a hitch never skips a wind-up. */
	maxStepMs: 100,
	hero: {
		/** A direction held this long starts repeating, */
		repeatDelayMs: 300,
		/** and then steps again after this long. */
		stepMs: 160,
		/** Standing still this long starts the spears. */
		throwDelayMs: 300,
		throwIntervalMs: 600,
		staggerMs: 500
	},
	snare: { slots: 3, refillMs: 4_000, lastsMs: 2_000 },
	ally: { intervalMs: 1_200, damage: 3 },
	nerve: { max: 5, bigMoveCost: 3 },
	bigMove: {
		arrowRainDamage: 40,
		groundSlamDamage: 40,
		lirraHealRatio: 0.4
	},
	/** A held beast hit from outside the lane it is held in. */
	flankMultiplier: 3,
	/** How long a spear or an arrow flies. */
	shotMs: 200,
	/** A beast's run over to the lit spots, and its run back home. */
	runMs: 250,
	returnMs: 400,
	/** The least time between two wind-ups. */
	windupGapMs: 700,
	/** The first wind-up comes this long into the fight. */
	openingMs: 1_000,
	foes
};
