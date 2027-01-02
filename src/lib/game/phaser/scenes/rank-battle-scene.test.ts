import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { battleMusicFor } from '$lib/game/content/audio';
import {
	battleAlliesAsset,
	battleStageAssets,
	getActorAnimationAsset,
	getEnemyActorId,
	heroOriginX,
	battleEffectAssets,
	type ActorAnimationId,
	type ActorAnimationKey
} from '$lib/game/content/assets';
import { dreamLight } from '$lib/game/content/lighting';
import { rankEncounterIds, rankPacks, type RankEncounterId } from '$lib/game/content/rank-battle';
import { getBattleEnemyDefinition, type BattleStartPayload } from '$lib/game/core/battle';
import {
	battleHudBands,
	startFleeChannel,
	type FleeChannelState
} from '$lib/game/core/battle-presentation';
import {
	startRankBattle,
	type FoeStage,
	type RankBattleState
} from '$lib/game/core/rank-battle/battle';
import { sameSpot, type Lane, type Rank, type Spot } from '$lib/game/core/rank-battle/board';
import { t, type MessageKey } from '$lib/game/i18n/translate';
import { setAmbience, setMusic, playSfx } from '$lib/game/phaser/audio';
import { spitFlightMs } from '$lib/game/phaser/battle-effects';
import { fitStage, standingPoint, visitorPoint } from '$lib/game/phaser/battle-stage';
import { createRankTestPayload } from '$lib/game/phaser/rank-test-payload';
import { RankBattleScene, type RankBattleStartData } from '$lib/game/phaser/scenes/RankBattleScene';
import { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { HUD_STATE_EVENT, type HudCommand, type HudState } from '$lib/game/ui-bridge/events';
import { floorColors, floorSpots, tileColors } from './test-harness/floor-paint';
import { localeState } from './test-harness/module-mocks';
import { phaserState } from './test-harness/phaser-mock';
import { installHudCommandTarget } from './test-harness/scene-harness';

// vitest hoists `vi.mock` only within the file that calls it; see the harness.
vi.mock('phaser', async () => (await import('./test-harness/phaser-mock')).phaserModule());
vi.mock('$lib/game/i18n/store', async () =>
	(await import('./test-harness/module-mocks')).i18nStoreModule()
);
vi.mock('$lib/game/phaser/audio', () => ({
	playSfx: vi.fn(),
	setAmbience: vi.fn(),
	setMusic: vi.fn()
}));

const { actionKeys, cursorKeys, wasdKeys, mainCamera } = phaserState;
type Key = typeof actionKeys.snare;

const frameMs = 10;
const hitTint = 0xfff0a8;
const staggerTint = 0xff9d9d;
const amber = 0xffb020;
const gold = 0xffd166;
const ringBlue = 0x8fd3ff;
const shieldBlue = 0xa9c7ff;
const summaryHoldMs = 500;
const finalImpactHoldMs = 500;

const ours = (lane: Lane, rank: Rank): Spot => ({ side: 'ours', lane, rank });
const theirs = (lane: Lane, rank: Rank = 'front'): Spot => ({ side: 'theirs', lane, rank });
const start = ours(1, 'front');

const clip = (actor: ActorAnimationId, name: ActorAnimationKey) =>
	getActorAnimationAsset(actor).clips[name].key;
const text = (key: MessageKey, params?: Record<string, number>) => t('en', key, params);

let hud: ReturnType<typeof installHudCommandTarget>;
let published: HudState[];

beforeEach(() => {
	vi.clearAllMocks();
	phaserState.reset();
	localeState.activeLocale = 'en';
	localeState.motionReduced = false;
	hud = installHudCommandTarget();
	published = [];
	hud.target.addEventListener(HUD_STATE_EVENT, (event) =>
		published.push((event as CustomEvent<HudState>).detail)
	);
});

afterEach(() => {
	hud.restore();
	vi.restoreAllMocks();
});

// ---- Driving the scene --------------------------------------------------

function openFight(
	fightId: RankEncounterId = 'wildwood-wolves-mouth',
	prepare?: (scene: Mock, payload: BattleStartPayload) => void,
	options: { live?: boolean; start?: boolean } = {}
) {
	const scene = new RankBattleScene();
	const mock = scene as unknown as Mock;
	const data: RankBattleStartData = {
		fightId,
		payload: createRankTestPayload(fightId),
		...(options.live ? {} : { throwaway: true as const })
	};
	prepare?.(mock, data.payload);
	scene.create(data);
	// These tests drive a fight after its first step; the opening has its own tests.
	if (options.start !== false)
		startRankBattle((scene as unknown as { state: RankBattleState }).state);

	return {
		scene,
		mock,
		data,
		state: () => (scene as unknown as { state: RankBattleState }).state
	};
}

/** Adds three field potions to the dev payload, as Grik carries on the trials. */
function withPotions(_scene: Mock, payload: BattleStartPayload) {
	payload.saveState.inventory.stacks = [{ itemId: 'field-potion', quantity: 3 }];
}

type Mock = InstanceType<typeof phaserState.SceneMock>;
type Fight = ReturnType<typeof openFight>;

const isFinished = (fight: Fight) => (fight.scene as unknown as { finished: boolean }).finished;
const landingPending = (fight: Fight) =>
	(fight.scene as unknown as { allies: { landingPending(): boolean } }).allies.landingPending();

function play(fight: Fight, ms: number) {
	for (let elapsed = 0; elapsed < ms; elapsed += frameMs) {
		fight.mock.time.now += frameMs;
		fight.scene.update(fight.mock.time.now, frameMs);
	}
}

/** One frame of a chosen delta, for clock shapes play's 10 ms frames cannot reach. */
function playDelta(fight: Fight, delta: number) {
	fight.mock.time.now += delta;
	fight.scene.update(fight.mock.time.now, delta);
}

function until(fight: Fight, done: () => boolean, limit = 15_000) {
	for (let elapsed = 0; elapsed < limit; elapsed += frameMs) {
		play(fight, frameMs);
		if (done()) return;
	}
	throw new Error('the fight never got there');
}

const untilStage = (fight: Fight, foe: number, stage: FoeStage) =>
	until(fight, () => fight.state().foes[foe]!.stage === stage);

/** The first frame a texture shows, read before any further play — a flight's first frame. */
function firstShown(fight: Fight, texture: string) {
	let image = shown(texture)[0];
	for (let elapsed = 0; image === undefined && elapsed < 15_000; elapsed += frameMs) {
		play(fight, frameMs);
		image = shown(texture)[0];
	}
	if (!image) throw new Error('it never showed');
	return image;
}

/** A key going down and straight back up, then one frame. */
function tap(fight: Fight, key: Key) {
	key.keydown(false);
	key.isDown = false;
	play(fight, frameMs);
}

/** A key going down and staying down, then one frame. */
function hold(fight: Fight, key: Key) {
	key.keydown(false);
	play(fight, frameMs);
}

/** Baits the first wolf: a snare on the lit tile, then a step off it. */
function catchWolf(fight: Fight, away: Key = cursorKeys.up) {
	untilStage(fight, 0, 'windup');
	tap(fight, actionKeys.snare);
	tap(fight, away);
	untilStage(fight, 0, 'held');
}

/** Lands this many of Grik's spears on a foe in the next frame. */
function landSpears(fight: Fight, count: number, unitId = 'forest-wolf:0') {
	const state = fight.state();
	for (let shot = 0; shot < count; shot += 1) {
		state.shots.push({
			by: 'hero',
			from: state.hero.spot,
			targetId: unitId,
			firedAt: state.now,
			landsAt: state.now
		});
	}
	play(fight, frameMs);
}

/** Leaves every foe one spear from falling, and fights on until they have. */
function win(fight: Fight) {
	vi.spyOn(console, 'info').mockImplementation(() => {});
	for (const foe of fight.state().foes) {
		foe.hp = 1;
		foe.hpFloor = 0;
	}
	until(fight, () => fight.state().outcome === 'victory');
}

// ---- Reading what the player sees ---------------------------------------

const grik = phaserState.playerMarker;
const foeSprite = (index: number) => phaserState.enemyMarkers[index]!;
const imagesOf = (texture: string) =>
	phaserState.imageMarkers.filter((image) => image.texture === texture);
const shown = (texture: string) => imagesOf(texture).filter((image) => image.visible);
const framed = (frame: string) => phaserState.imageMarkers.filter((image) => image.frame === frame);

/** The floor, shadow and mark layers, in the order the scene makes them. */
const layer = (index: 0 | 1 | 2) => phaserState.graphicsMarkers.at(index - 3)!;
const floor = () => layer(0);
const shadows = () => layer(1).commands.filter((command) => command.kind === 'fillEllipse');
const marks = (color: number, kind: string) =>
	layer(2).commands.flatMap((command) =>
		'points' in command && command.color === color && command.kind === kind ? [command] : []
	);
/** The bars of the amber "!" marks. */
const warnings = () => marks(amber, 'fillRoundedRect');
const targetMark = () => marks(gold, 'fillTriangle')[0];
const holdRing = () => marks(ringBlue, 'strokePath')[0];

const numbers = () => phaserState.textMarkers.filter((label) => label.text.startsWith('-'));
const sounds = () => vi.mocked(playSfx).mock.calls.map(([, key]) => key);
const latest = () => published.at(-1)!;
const active = () => latest().battle.active!;

/** The ally's newest sprite; the last one made is the live one after a restart. */
const allySprite = (id: 'drogg' | 'borak' | 'lirra') =>
	phaserState.imageMarkers
		.filter((image) => image.texture === battleAlliesAsset.key)
		.filter((image) => typeof image.frame === 'string' && image.frame.startsWith(id))
		.at(-1);
const drogg = () => allySprite('drogg');
const borak = () => allySprite('borak');
const lirra = () => allySprite('lirra');
const poseOf = (ally: { frame?: string } | undefined) => String(ally?.frame);
const releasePoses = (id: 'drogg' | 'borak' | 'lirra') => [`${id}Attack2`, `${id}Attack3`];
/** The hand point the asset table gives this ally, converted to stage pixels. */
const handPointOf = (id: 'drogg' | 'borak' | 'lirra', spot: Spot) => {
	const at = standingPoint(spot);
	const hand = battleAlliesAsset.handPoints[id];
	const cellPx = (200 * at.scale) / battleAlliesAsset.cellWidth;
	return {
		x: at.x + (hand.x - battleAlliesAsset.cellWidth / 2) * cellPx,
		y: at.y + (hand.y - battleAlliesAsset.groundContactY) * cellPx
	};
};

function expectAt(sprite: { x: number; y: number }, point: { x: number; y: number }) {
	expect(Math.abs(sprite.x - point.x)).toBeLessThan(3);
	expect(Math.abs(sprite.y - point.y)).toBeLessThan(3);
}

/** The sprite's origin equals the table's placement point, in fractions of its cell. */
function expectPlacementOrigin(
	sprite: { originX: number; originY: number },
	asset: { placement: { x: number; y: number }; frameWidth: number; frameHeight: number }
) {
	expect(sprite.originX).toBeCloseTo(asset.placement.x / asset.frameWidth, 5);
	expect(sprite.originY).toBeCloseTo(asset.placement.y / asset.frameHeight, 5);
}

// -------------------------------------------------------------------------

describe('opening a rank battle', () => {
	it('stands Grik, the ally and the foes on their spots, the two sides facing each other', () => {
		openFight('wildwood-wolves-crossing');

		expectAt(grik, standingPoint(start));
		expect(grik.flipX).toBe(false);
		expectAt(foeSprite(0), standingPoint(theirs(2)));
		expectAt(foeSprite(1), standingPoint(theirs(0, 'back')));
		expect(foeSprite(0).flipX).toBe(true);
		expect(foeSprite(1).flipX).toBe(true);
		expectAt(lirra()!, standingPoint(ours(2, 'back')));
		expect(drogg()).toBeUndefined();
		expect(borak()).toBeUndefined();
		// The near lane is drawn over the far one, and everyone casts a shadow.
		expect(foeSprite(1).depth).toBeGreaterThan(foeSprite(0).depth);
		expect(shadows()).toHaveLength(4);
	});

	it('has no ally in the fight Grik takes on alone', () => {
		const fight = openFight();

		expect(drogg()).toBeUndefined();
		expect(borak()).toBeUndefined();
		expect(lirra()).toBeUndefined();
		expect(active().allies).toEqual([]);
		expect(shadows()).toHaveLength(3);

		play(fight, 2_000);

		// Only Grik's spears ever land.
		expect(numbers().length).toBeGreaterThan(1);
		expect(new Set(numbers().map((label) => label.text))).toEqual(new Set(['-4']));
	});

	it('starts the battle music and shows the HUD, then counts the fight on its clock', () => {
		const fight = openFight();
		const clock = phaserState.textMarkers[0]!;

		expect(setMusic).toHaveBeenCalledWith(fight.scene, battleMusicFor('forest-wolf'));
		expect(setAmbience).toHaveBeenCalledWith(fight.scene, null);
		expect(sounds()).toEqual(['battle-start']);
		expect(latest().status).toBe(text('status.battleStarted'));
		expect(active()).toMatchObject({
			targetUnitId: 'forest-wolf:0',
			snares: { carried: 3, slots: 3 },
			flee: { status: 'idle' }
		});
		expect(active().enemies.map((plate) => [plate.hp, plate.maxHp])).toEqual([
			[120, 120],
			[120, 120]
		]);
		expect(clock.text).toBe('0.0 s');
		expect(clock.visible).toBe(true);

		play(fight, 1_200);

		expect(clock.text).toBe('1.2 s');
	});

	it('keeps the debug clock hidden and stopped in live fights', () => {
		const fight = openFight('wildwood-wolves-mouth', undefined, { live: true });
		const clock = phaserState.textMarkers[0]!;

		expect(clock.visible).toBe(false);
		expect(clock.text).toBe('');

		play(fight, 1_200);

		expect(clock.text).toBe('');
	});
});

describe('the keys', () => {
	it.each([
		['the arrows', cursorKeys],
		['WASD', wasdKeys]
	])('step one spot at a time with %s', (_name, keys) => {
		const fight = openFight();

		for (const [key, spot] of [
			[keys.up, ours(2, 'front')],
			[keys.down, start],
			[keys.left, ours(1, 'back')],
			[keys.right, start]
		] as const) {
			tap(fight, key);
			expect(grik.play).toHaveBeenLastCalledWith(clip('hero', 'walk'));
			play(fight, 240);
			expectAt(grik, standingPoint(spot));
		}
	});

	it('walks on while a direction stays held, after a short wait', () => {
		const fight = openFight();
		tap(fight, cursorKeys.down);
		play(fight, 200);

		hold(fight, cursorKeys.up);
		play(fight, 200);
		expect(fight.state().hero.spot).toEqual(start);

		play(fight, 300);
		expectAt(grik, standingPoint(ours(2, 'front')));
	});

	it('follows the newer of two held keys, and goes back to the older when it is let go', () => {
		const fight = openFight();
		hold(fight, cursorKeys.up);
		play(fight, 200);

		hold(fight, cursorKeys.down);
		play(fight, 500);
		expect(fight.state().hero.spot).toEqual(ours(0, 'front'));

		cursorKeys.down.isDown = false;
		play(fight, 700);
		expectAt(grik, standingPoint(ours(2, 'front')));
	});

	it('leaves a snare on the tile with Space, which fades before it goes', () => {
		const fight = openFight();

		tap(fight, actionKeys.snare);

		const [set] = shown(battleEffectAssets.snareSet.key);
		expectAt(set!, standingPoint(start));
		expectPlacementOrigin(set!, battleEffectAssets.snareSet);
		expect(set!.scale).toBeCloseTo(0.75 * standingPoint(start).scale, 2);
		expect(set!.alpha).toBe(1);
		expect(tileColors(floor(), start)).toContain(floorColors.snare);
		expect(sounds()).toContain('snare-set');
		expect(active().snares).toMatchObject({ carried: 2 });

		play(fight, 1_800);
		expect(set!.visible).toBe(true);
		expect(set!.alpha).toBeLessThan(1);

		play(fight, 300);
		expect(shown(battleEffectAssets.snareSet.key)).toHaveLength(0);
		expect(tileColors(floor(), start)).not.toContain(floorColors.snare);
	});

	it('move the target with E, the gold mark and the spears with it', () => {
		const fight = openFight();
		expect(targetMark()!.x).toBeCloseTo(foeSprite(0).x);

		tap(fight, actionKeys.nextTarget);

		expect(active().targetUnitId).toBe('forest-wolf:1');
		expect(targetMark()!.x).toBeCloseTo(foeSprite(1).x);

		tap(fight, actionKeys.nextTarget);
		expect(active().targetUnitId).toBe('forest-wolf:0');

		hud.dispatch({ type: 'battle-select-target', unitId: 'forest-wolf:1' });
		expect(active().targetUnitId).toBe('forest-wolf:1');
		play(fight, 600);
		expect(fight.state().foes[1]!.hp).toBeLessThan(120);
		expect(fight.state().foes[0]!.hp).toBe(120);
	});

	it('the gold mark sits over where the foe is after the frame, not where it was', () => {
		const fight = openFight('silverpine-wolves-bridge');
		const state = fight.state();
		const wolf = state.foes[0]!;
		state.pinnedId = wolf.unitId;
		// Mid-charge at a far tile: the sprite glides toward it this frame, and the mark
		// must ride the placement, not lag a frame behind it.
		wolf.stage = 'run';
		wolf.stageStartedAt = state.now;
		wolf.stageEndsAt = state.now + 5_000;
		wolf.lit = [theirs(2)];
		wolf.spot = theirs(2);

		play(fight, frameMs);

		expect(targetMark()).toBeDefined();
		expect(targetMark()!.x).toBeCloseTo(foeSprite(0).x);
	});

	it('tell the player that other commands are locked during a fight', () => {
		openFight();

		hud.dispatch({ type: 'save-slot', slot: 1 });

		expect(latest().status).toBe(text('status.battleLocked'));
	});

	it('are not needed: the HUD tiles still work without a keyboard', () => {
		const fight = openFight('wildwood-wolves-mouth', (scene) => {
			Object.assign(scene, { input: { keyboard: null } });
		});
		play(fight, 600);

		hud.dispatch({ type: 'battle-flee' });

		expect(fight.state().foes[0]!.hp).toBeLessThan(120);
		expect(active().flee.status).toBe('channeling');
	});
});

describe('the potion', () => {
	it('is not spent at full HP', () => {
		const fight = openFight('wildwood-wolves-climb', withPotions);

		tap(fight, actionKeys.heal);

		expect(latest().status).toBe(text('status.hpAlreadyFull'));
		expect(active().heals).toBe(3);
		expect(sounds()).not.toContain('heal');
	});

	it('heals Grik after a hit, from Q or the HUD tile', () => {
		const fight = openFight('wildwood-wolves-climb', withPotions);
		until(fight, () => fight.state().hero.hp < 22);
		const hurt = fight.state().hero.hp;

		tap(fight, actionKeys.heal);

		expect(latest().hp).toBe(Math.min(22, hurt + 8));
		expect(latest().status).toBe(text('status.recoveredHp'));
		expect(active().heals).toBe(2);
		expect(sounds()).toContain('heal');

		fight.state().hero.hp = 5;
		hud.dispatch({ type: 'heal' });
		expect(latest().hp).toBe(13);
		expect(active().heals).toBe(1);
	});

	it('skips what in the bag does not heal', () => {
		const fight = openFight('wildwood-wolves-climb', (_scene, payload) => {
			withPotions(_scene, payload);
			payload.saveState.inventory.stacks.unshift({ itemId: 'moonmoss', quantity: 1 });
		});
		fight.state().hero.hp = 10;

		hud.dispatch({ type: 'heal' });

		expect(latest().hp).toBe(18);
		expect(latest().inventory.keyItems).toEqual([
			expect.objectContaining({ itemId: 'moonmoss', quantity: 1 })
		]);
	});

	it('says so when the bag holds none', () => {
		const fight = openFight();
		fight.state().hero.hp = 5;

		tap(fight, actionKeys.heal);

		expect(latest().status).toBe(text('status.noHealCharges'));
		expect(latest().hp).toBe(5);
	});
});

describe('a wind-up', () => {
	it('crouches and shakes the foe under an amber "!", and lights the tile it is after', () => {
		const fight = openFight();
		untilStage(fight, 0, 'windup');

		const wolf = foeSprite(0);
		const home = standingPoint(theirs(0));
		const offsets = Array.from({ length: 8 }, () => {
			play(fight, 40);
			return wolf.x - home.x;
		});

		expect(wolf.displayWidth).toBeGreaterThan(wolf.displayHeight);
		expect(Math.max(...offsets) - Math.min(...offsets)).toBeGreaterThan(2);
		expect(warnings()).toHaveLength(1);
		expect(warnings()[0]!.x).toBeCloseTo(home.x);
		expect(warnings()[0]!.y).toBeLessThan(wolf.y);
		expect(tileColors(floor(), start)).toContain(floorColors.lit);
	});

	it('does not shake with reduced motion', () => {
		localeState.motionReduced = true;
		const fight = openFight();
		untilStage(fight, 0, 'windup');

		for (let frame = 0; frame < 8; frame += 1) {
			play(fight, 40);
			expect(foeSprite(0).x).toBeCloseTo(standingPoint(theirs(0)).x);
		}
		expect(warnings()).toHaveLength(1);
	});

	it('keeps the "!" clear of the gold mark when the foe is also the target', () => {
		const fight = openFight();
		untilStage(fight, 0, 'windup');

		// The dot is the lowest part of the "!"; its radius is 6.
		const [dot] = marks(amber, 'fillCircle');
		const [, markTop] = targetMark()!.points;
		expect(dot!.y + 6).toBeLessThan(markTop!.y);

		const targeted = warnings()[0]!.y;
		hud.dispatch({ type: 'battle-select-target', unitId: 'forest-wolf:1' });
		play(fight, frameMs);
		// Without the mark it sits closer to the head.
		expect(warnings()[0]!.y).toBeGreaterThan(targeted);
	});

	it('leans a back-rank "!" outward, clear of the front rank in the same lane', () => {
		const fight = openFight('mistfen-toads-entry');
		untilStage(fight, 1, 'windup');

		const toad = standingPoint(theirs(1, 'back'));
		const wolf = standingPoint(theirs(1, 'front'));
		const columns = warnings().map((mark) => mark.x);

		expect(columns).toHaveLength(2);
		expect(columns[0]).toBeGreaterThan(toad.x + 30);
		expect(columns[1]).toBeCloseTo(wolf.x);
	});
});

describe('an attack', () => {
	it('sends a beast that misses over to the tile, then home with its back turned', () => {
		const fight = openFight();
		untilStage(fight, 0, 'windup');
		// Down a lane, so the wolf ends up behind him and stays solid.
		tap(fight, cursorKeys.down);
		const wolf = foeSprite(0);
		const home = standingPoint(theirs(0));
		const there = visitorPoint(start);

		untilStage(fight, 0, 'run');
		expect(wolf.play).toHaveBeenLastCalledWith(clip('forestWolf', 'attack'));
		play(fight, 120);
		expect(wolf.x).toBeGreaterThan(there.x);
		expect(wolf.x).toBeLessThan(home.x);

		untilStage(fight, 0, 'recovery');
		play(fight, 600);
		expectAt(wolf, there);
		expect(wolf.flipX).toBe(true);
		expect(wolf.alpha).toBe(1);
		expect(wolf.play).toHaveBeenLastCalledWith(clip('forestWolf', 'idle'));

		untilStage(fight, 0, 'return');
		play(fight, 150);
		expect(wolf.flipX).toBe(false);
		expect(wolf.play).toHaveBeenLastCalledWith(clip('forestWolf', 'walk'));

		untilStage(fight, 0, 'home');
		play(fight, 300);
		expectAt(wolf, home);
		expect(wolf.flipX).toBe(true);
		// A beast's leap leaves no burst: that is the toad's spit.
		expect(imagesOf(battleEffectAssets.stunDust.key)).toHaveLength(0);
	});

	it('has reached Grik in the back rank on the frame its hit lands', () => {
		const fight = openFight('thornback-boar');
		tap(fight, cursorKeys.left);
		expect(fight.state().hero.spot).toEqual(ours(1, 'back'));
		const full = fight.state().hero.hp;

		until(fight, () => fight.state().hero.hp < full);

		expect(fight.state().foes[0]!).toMatchObject({ enemyId: 'thornback-boar', stage: 'return' });
		expectAt(foeSprite(0), visitorPoint(ours(1, 'back')));
	});

	it("splashes the toad's spit on the tile it lit, even after Grik has left it", () => {
		const fight = openFight('mistfen-toads-curve');
		untilStage(fight, 0, 'windup');
		const [lit] = fight.state().foes[0]!.lit;
		tap(fight, cursorKeys.down);
		expect(fight.state().hero.spot).not.toEqual(lit);

		untilStage(fight, 0, 'home');

		const [splash] = shown(battleEffectAssets.spitSplash.key);
		expectAt(splash!, standingPoint(lit!));
		expect(splash!.scale).toBeCloseTo(0.75 * standingPoint(lit!).scale, 2);
		expect(splash!.played).toBe(battleEffectAssets.spitSplash.key);
		expect(splash!.destroy).not.toHaveBeenCalled();
		splash!.finish();
		expect(splash!.destroy).toHaveBeenCalledOnce();
		// The blue-tinted dust burst is gone with the old spit.
		expect(imagesOf(battleEffectAssets.stunDust.key)).toHaveLength(0);
	});
});

describe('a snared beast', () => {
	it('wears a rope, half behind it and half in front, with a ring that runs down', () => {
		const fight = openFight();
		catchWolf(fight, cursorKeys.down);
		const wolf = foeSprite(0);
		// The rope shows the hold: the beast keeps its own colours.
		expect(wolf.tint).toBeNull();
		play(fight, 200);

		const coils = shown(battleEffectAssets.ropeCoilWolf.key);
		expect(coils).toHaveLength(2);
		const [back, front] = [...coils].sort((a, b) => a.drawnDepth - b.drawnDepth);
		expect(back!.drawnDepth).toBeLessThan(wolf.depth);
		expect(front!.drawnDepth).toBeGreaterThan(wolf.depth);
		// Each is its own half of the rope picture.
		expect(back!.crop[1]).toBe(0);
		expect(front!.crop[1]).toBe(50);

		// Enough HP to outlast the flanks, so the hold runs its whole time.
		fight.state().foes[0]!.hp = 1_000;
		const early = holdRing()!.sweep;
		play(fight, 1_500);
		expect(holdRing()!.sweep).toBeGreaterThan(0);
		expect(holdRing()!.sweep).toBeLessThan(early);
		expect(active().enemies[0]!.status).toMatchObject({ kind: 'snared' });

		untilStage(fight, 0, 'return');
		expect(shown(battleEffectAssets.ropeCoilWolf.key)).toHaveLength(0);
		expect(holdRing()).toBeUndefined();
	});

	it("wears the boar's heavier rope if it is the boar", () => {
		const fight = openFight('thornback-boar');
		catchWolf(fight);

		expect(shown(battleEffectAssets.ropeCoilBoar.key)).toHaveLength(2);
		expect(shown(battleEffectAssets.ropeCoilWolf.key)).toHaveLength(0);
	});

	it('turns faint, its marks beside it, when it stands in front of Grik', () => {
		const fight = openFight();
		// He steps up a lane, so the held wolf is one lane nearer the viewer.
		catchWolf(fight, cursorKeys.up);
		play(fight, 200);

		const wolf = foeSprite(0);
		expect(wolf.alpha).toBe(0.6);
		for (const coil of shown(battleEffectAssets.ropeCoilWolf.key)) expect(coil.alpha).toBe(0.6);
		expect(holdRing()!.x).toBeGreaterThan(wolf.x + 30);
		expect(targetMark()!.x).toBeGreaterThan(wolf.x + 30);
	});

	it('stays solid behind him', () => {
		const fight = openFight();
		catchWolf(fight, cursorKeys.down);
		play(fight, 200);

		expect(foeSprite(0).alpha).toBe(1);
		expect(holdRing()!.x).toBeCloseTo(foeSprite(0).x);
	});

	it('makes Grik turn round when it is held behind his back', () => {
		const fight = openFight();
		tap(fight, cursorKeys.left);
		play(fight, 200);
		catchWolf(fight, cursorKeys.right);
		expect(fight.state().foes[0]!.spot).toEqual(ours(1, 'back'));

		play(fight, 300);

		expect(grik.flipX).toBe(true);
		// The origin swaps with the mirroring, so his feet stay put.
		expect(grik.originX).toBe(heroOriginX(true));
		expectAt(grik, standingPoint(start));
	});

	it('pulls the camera in a little, and lets it go when the hold ends', () => {
		const fight = openFight();
		const fitted = fitStage(fight.mock.scale).zoom;
		catchWolf(fight);
		play(fight, 1_000);

		expect(mainCamera.zoomX / fitted).toBeCloseTo(1.06, 2);

		untilStage(fight, 0, 'return');
		play(fight, 1_000);
		expect(mainCamera.zoomX / fitted).toBeCloseTo(1, 2);
	});

	it('leaves the camera still with reduced motion', () => {
		localeState.motionReduced = true;
		const fight = openFight();
		catchWolf(fight);
		play(fight, 1_000);

		expect(mainCamera.zoomX).toBeCloseTo(fitStage(fight.mock.scale).zoom);
	});
});

describe('spears and arrows', () => {
	it('fly from Grik to the target, pointing at it', () => {
		const fight = openFight();
		const from = standingPoint(start);
		const to = standingPoint(theirs(0));

		play(fight, 320);
		const [spear] = shown(battleEffectAssets.spear.key);
		const early = spear!.x;
		expect(grik.play).toHaveBeenLastCalledWith(clip('hero', 'attack'));
		expect(sounds()).toContain('hero-swing');
		play(fight, 100);

		expect(early).toBeGreaterThan(from.x);
		expect(spear!.x).toBeGreaterThan(early);
		expect(spear!.x).toBeLessThan(to.x);
		// The near lane is below Grik's, so it flies down to the right.
		expect(spear!.rotation).toBeGreaterThan(0);
		expect(spear!.rotation).toBeLessThan(Math.PI / 2);

		play(fight, 120);
		expect(spear!.visible).toBe(false);
	});

	it('keep to the line they were thrown on when Grik steps away', () => {
		const fight = openFight();
		until(fight, () => fight.state().shots.length > 0);
		const [spear] = shown(battleEffectAssets.spear.key);
		const { x, y, rotation } = spear!;

		tap(fight, cursorKeys.down);
		play(fight, 60);

		expect(fight.state().hero.spot).toEqual(ours(0, 'front'));
		expect(spear!.rotation).toBeCloseTo(rotation, 1);
		expect(Math.atan2(spear!.y - y, spear!.x - x)).toBeCloseTo(rotation, 1);
	});

	it("sends the ally's own picture instead of a spear, spinning, while she shows her release pose and settles back", () => {
		const fight = openFight('wildwood-wolves-climb');
		until(fight, () => fight.state().shots.some((shot) => shot.by === 'ally'));

		// Lirra's pouch leaves her hand and turns as it goes.
		const [pouch] = shown(battleEffectAssets.herbPouch.key);
		const hand = handPointOf('lirra', ours(2, 'back'));
		expectAt(pouch!, hand);
		expect(pouch!.scale).toBeCloseTo(0.6 * standingPoint(ours(2, 'back')).scale, 2);
		const firstTurn = pouch!.rotation;
		play(fight, frameMs);
		expect(pouch!.rotation).not.toBe(firstTurn);

		const standing = standingPoint(ours(2, 'back'));
		expect(releasePoses('lirra')).toContain(poseOf(lirra()));
		expectAt(lirra()!, standing);
		// The shadow stays on the standing spot while she shoots.
		expect(
			shadows().some(
				(shadow) => Math.abs(shadow.x - standing.x) < 1 && Math.abs(shadow.y - standing.y) < 1
			)
		).toBe(true);
		play(fight, 200);
		expect(poseOf(lirra())).toMatch(/^lirraIdle\d$/);
	});
});

describe('damage', () => {
	it('flashes the foe that is hit and pops the damage over it', () => {
		const fight = openFight();
		play(fight, 510);

		expect(foeSprite(0).tint).toBe(hitTint);
		expect(numbers()).toHaveLength(1);
		expect(numbers()[0]).toMatchObject({ text: '-4', style: { color: '#f8fafc' } });
		expect(imagesOf(battleEffectAssets.hitSpark.key)).toHaveLength(1);
		expect(sounds()).toContain('hit');

		play(fight, 150);
		expect(foeSprite(0).tint).toBeNull();
	});

	it('pops no "-0" number on a floor hit, while a real hit still shows its damage', () => {
		const fight = openFight('dream-wolf');
		const state = fight.state();
		const wolf = state.foes[0]!;
		wolf.hp = wolf.hpFloor;

		landSpears(fight, 1, wolf.unitId);

		expect(wolf.hp).toBe(wolf.hpFloor);
		expect(numbers()).toHaveLength(0);
		expect(phaserState.textMarkers.some((label) => label.text === '-0')).toBe(false);

		wolf.hpFloor = 0;
		landSpears(fight, 1, wolf.unitId);
		expect(numbers()).toHaveLength(1);
		expect(numbers()[0]!.text).toBe(`-${state.hero.attack}`);
	});

	it('names the flank on the first hit of each hold only, and keeps the rest gold', () => {
		const fight = openFight('wildwood-wolves-climb');
		const named = text('ui.battleFlank', { multiplier: 3 });
		const flanks = () => numbers().filter((label) => label.style.color === '#ffd166');
		catchWolf(fight);
		untilStage(fight, 0, 'return');

		expect(flanks().length).toBeGreaterThan(2);
		expect(flanks().filter((label) => label.text.includes(named))).toEqual([flanks()[0]]);
		// The ally's arrow flanks too, so the first one may be hers (9) or Grik's (12).
		expect(flanks()[0]!.text).toMatch(/^-(9|12) {2}/);
		expect(flanks()[0]!.text).toContain(named);
		expect(imagesOf(battleEffectAssets.backHitSpark.key).length).toBe(flanks().length);

		// The same wolf, caught again, is named again.
		fight.state().foes[0]!.hp = 100;
		fight.state().foes[1]!.hp = 0;
		const before = flanks().length;
		untilStage(fight, 0, 'home');
		catchWolf(fight, cursorKeys.down);
		until(fight, () => flanks().length > before + 1);

		expect(flanks().filter((label) => label.text.includes(named))).toHaveLength(2);
		expect(flanks()[before]!.text).toContain(named);
	});

	it('starts a second number under the first, but never below the feet', () => {
		phaserState.tweenState.hold = true;
		const fight = openFight();
		const feet = standingPoint(theirs(0));
		const usual = feet.y - 80 * feet.scale;

		landSpears(fight, 4);

		const [first, second, third, fourth] = numbers().map((label) => label.y);
		expect(first).toBeCloseTo(usual);
		expect(second).toBeCloseTo(usual + 34);
		expect(third).toBeCloseTo(usual + 68);
		expect(fourth).toBeCloseTo(feet.y);
	});

	it('removes a number once it has risen, and starts the next one at the top again', () => {
		const fight = openFight();
		const feet = standingPoint(theirs(0));

		landSpears(fight, 2);

		const [first, second] = numbers();
		expect(first!.destroy).toHaveBeenCalled();
		expect(second!.y).toBeCloseTo(feet.y - 80 * feet.scale);
	});

	it('shows a hit on Grik: red number, flash, then a stagger, and a jolt of the camera', () => {
		const fight = openFight();
		const feet = standingPoint(start);
		until(fight, () => fight.state().hero.hp < 22);

		const hurt = numbers().at(-1)!;
		expect(hurt).toMatchObject({ text: '-4', style: { color: '#ff8a8a' } });
		expect(hurt.x).toBeCloseTo(feet.x);
		expect(grik.tint).toBe(hitTint);
		expect(mainCamera.shake).toHaveBeenCalledOnce();
		expect(sounds()).toContain('hero-hurt');
		expect(fight.state().hero.staggeredUntil).toBeGreaterThan(fight.state().now);

		play(fight, 200);
		expect(grik.tint).toBe(staggerTint);

		play(fight, 400);
		expect(grik.tint).toBeNull();
		expect(fight.state().now).toBeGreaterThanOrEqual(fight.state().hero.staggeredUntil);
	});

	it('does not jolt the camera with reduced motion', () => {
		localeState.motionReduced = true;
		const fight = openFight();

		until(fight, () => fight.state().hero.hp < 22);

		expect(mainCamera.shake).not.toHaveBeenCalled();
		expect(grik.tint).toBe(hitTint);
	});

	it('lays a fallen foe down to fade, and turns the spears on the next', () => {
		const fight = openFight('wildwood-wolves-climb');
		fight.state().foes[0]!.hp = 1;
		const wolf = foeSprite(0);

		until(fight, () => fight.state().foes[0]!.hp === 0);

		expect(wolf.play).toHaveBeenLastCalledWith(clip('forestWolf', 'dead'));
		expect(sounds()).toContain('enemy-defeat');
		expect(fight.mock.tweens.add).toHaveBeenCalledWith(
			expect.objectContaining({ targets: wolf, alpha: 0 })
		);
		const places = wolf.setPosition.mock.calls.length;
		play(fight, 400);
		expect(wolf.setPosition).toHaveBeenCalledTimes(places);
		expect(wolf.play).toHaveBeenLastCalledWith(clip('forestWolf', 'dead'));
		expect(shadows()).toHaveLength(3);
		expect(active().targetUnitId).toBe('forest-wolf:1');
		expect(active().enemies[0]).toMatchObject({ defeated: true, hp: 0 });
	});

	it('lays a foe that falls in its wind-up down at its own size and colour', () => {
		const fight = openFight();
		landSpears(fight, 1);
		untilStage(fight, 0, 'windup');
		landSpears(fight, 1);
		fight.state().foes[0]!.hp = 1;
		const wolf = foeSprite(0);
		expect(wolf.displayWidth).not.toBeCloseTo(wolf.displayHeight);
		expect(wolf.tint).toBe(hitTint);

		landSpears(fight, 1);

		expect(wolf.displayWidth).toBeCloseTo(wolf.displayHeight);
		expect(wolf.tint).toBeNull();
	});
});

describe('the end of a fight', () => {
	it('shows the victory summary on a copy of the save, and freezes the field', () => {
		const fight = openFight();
		const save = structuredClone(fight.data.payload.saveState);

		win(fight);

		expect(latest().status).toBe(text('status.battleVictory'));
		expect(latest().battle).toMatchObject({
			phase: 'summary',
			summary: { outcome: 'victory', enemiesDefeated: 2 }
		});
		expect(latest().battle.summary!.xpGained).toBeGreaterThan(0);
		expect(sounds()).toContain('victory');
		expect(console.info).toHaveBeenCalledWith(
			expect.stringContaining('wildwood-wolves-mouth: victory')
		);
		expect(fight.data.payload.saveState).toEqual(save);

		const states = published.length;
		const moves = grik.setPosition.mock.calls.length;
		tap(fight, actionKeys.flee);
		hud.dispatch({ type: 'battle-flee' });
		hud.dispatch({ type: 'heal' });
		play(fight, 500);
		expect(published).toHaveLength(states);
		expect(grik.setPosition).toHaveBeenCalledTimes(moves);
		expect(fight.mock.scene.restart).not.toHaveBeenCalled();
	});

	it('lays Grik down and shows the defeat summary', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight();
		fight.state().hero.hp = 1;

		until(fight, () => fight.state().outcome === 'defeat');

		expect(grik.play).toHaveBeenLastCalledWith(clip('hero', 'dead'));
		// The field freezes here, so the blow's flash must not be left on him.
		expect(grik.tint).toBeNull();
		expect(latest().status).toBe(text('status.battleDefeat'));
		expect(latest().battle).toMatchObject({ phase: 'summary', summary: { outcome: 'defeat' } });
		expect(sounds()).toContain('defeat');
	});

	it('ignores Continue for half a second, so a late Space does not skip the summary', () => {
		const fight = openFight();
		win(fight);

		fight.mock.time.now += 499;
		hud.dispatch({ type: 'dismiss-battle-summary' });
		expect(fight.mock.scene.restart).not.toHaveBeenCalled();

		fight.mock.time.now += 1;
		hud.dispatch({ type: 'dismiss-battle-summary' });
		expect(fight.mock.scene.restart).toHaveBeenCalledExactlyOnceWith(fight.data);
	});

	it('restarts a throwaway dream fight without a summary and keeps its save copy', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('dream-wolf');
		const save = structuredClone(fight.data.payload.saveState);
		fight.state().foes[0]!.hpFloor = 0;
		win(fight);

		expect(fight.mock.scene.restart).toHaveBeenCalledWith(fight.data);
		expect(fight.data.payload.saveState).toEqual(save);
		expect(fight.state().allies.map((ally) => ally.allyId)).toEqual(['drogg', 'borak']);
		expect(fight.state().settings).toMatchObject({
			startingNerve: 1,
			ordersEnabled: false,
			lesson: true,
			halfHpUntilSnared: true,
			allyDamage: 1
		});
	});

	it('starts the next round fresh: foes up, potions back, no summary', () => {
		const fight = openFight('wildwood-wolves-climb', withPotions);
		fight.state().hero.hp = 5;
		hud.dispatch({ type: 'heal' });
		win(fight);
		fight.mock.events.emit('shutdown');

		fight.scene.create(fight.data);
		startRankBattle(fight.state());

		expect(latest().battle.phase).toBe('active');
		expect(latest().hp).toBe(22);
		expect(active().heals).toBe(3);
		expect(active().enemies.every((plate) => plate.hp === plate.maxHp)).toBe(true);
		play(fight, 600);
		expect(fight.state().now).toBe(600);
		expect(active().enemies.some((plate) => plate.hp < plate.maxHp)).toBe(true);
	});
});

describe('fleeing', () => {
	it('takes a while with Esc, then starts the fight over with no summary', () => {
		const fight = openFight();

		tap(fight, actionKeys.flee);
		expect(active().flee).toMatchObject({ status: 'channeling' });
		untilStage(fight, 0, 'windup');
		expect(active().flee.progress).toBeGreaterThan(0.3);
		tap(fight, cursorKeys.up);
		// Pressing again does not start the count over.
		tap(fight, actionKeys.flee);
		play(fight, 1_300);
		expect(fight.mock.scene.restart).not.toHaveBeenCalled();
		play(fight, 100);

		expect(fight.mock.scene.restart).toHaveBeenCalledExactlyOnceWith(fight.data);
		expect(sounds()).toContain('flee');
		expect(published.every((state) => state.battle.phase === 'active')).toBe(true);
	});

	it('is broken off by a hit', () => {
		const fight = openFight();
		tap(fight, actionKeys.flee);
		const full = fight.state().hero.hp;

		until(fight, () => fight.state().hero.hp < full);

		expect(active().flee).toMatchObject({ status: 'idle', progress: 0 });
		play(fight, 800);
		expect(fight.mock.scene.restart).not.toHaveBeenCalled();
	});
});

describe('the HUD and the window', () => {
	it('publishes every 200 ms while nothing happens, and at once when something does', () => {
		const fight = openFight();

		play(fight, 190);
		expect(published).toHaveLength(1);
		play(fight, 10);
		expect(published).toHaveLength(2);

		tap(fight, actionKeys.snare);
		expect(published).toHaveLength(3);
	});

	it('refits the stage when the window changes size', () => {
		const fight = openFight();
		const resize = fight.mock.scale.on.mock.calls.find(([event]) => event === 'resize')![1];
		const clock = phaserState.textMarkers[0]!;

		for (const [width, height] of [
			[2_560, 720],
			[1_280, 720],
			[640, 360],
			[800, 1_200]
		] as const) {
			Object.assign(fight.mock.scale, { width, height });
			resize();

			const { zoom, centerY } = fitStage({ width, height });
			expect(mainCamera.zoomX).toBeCloseTo(zoom);
			expect(mainCamera.centerOn).toHaveBeenLastCalledWith(640, centerY);
			// The painting reaches every edge of the window.
			const sky = framed('rank-sky')[0]!;
			const ground = framed('rank-ground')[0]!;
			expect(sky.width * zoom).toBeGreaterThanOrEqual(width - 0.5);
			expect(ground.width * zoom).toBeGreaterThanOrEqual(width - 0.5);
			expect((sky.y - centerY) * zoom + height / 2).toBeLessThanOrEqual(0.5);
			expect((ground.y + ground.height - centerY) * zoom + height / 2).toBeGreaterThanOrEqual(
				height - 0.5
			);
			// The clock sits just under the enemy plates at its usual size.
			expect((clock.y - centerY) * zoom + height / 2).toBeCloseTo(battleHudBands(height).top + 12);
			expect(clock.scale * zoom).toBeCloseTo(1);
		}
	});

	it('stops listening to the HUD and the window once it shuts down', () => {
		const fight = openFight();
		const resize = fight.mock.scale.on.mock.calls.find(([event]) => event === 'resize')![1];

		fight.mock.events.emit('shutdown');
		hud.dispatch({ type: 'battle-flee' });

		expect(published).toHaveLength(1);
		expect(fight.mock.scale.off).toHaveBeenCalledWith('resize', resize);
	});
});

describe('all seven enemies and every pack', () => {
	it.each([
		['dream-wolf', 'forest-wolf', 'forestWolf'],
		['thornback-boar', 'thornback-boar', 'thornbackBoar'],
		['mistfen-toads-curve', 'mist-toad', 'mistToad'],
		['threshold-crawlers', 'tunnel-crawler', 'tunnelCrawler'],
		['raid-soldiers-lane', 'human-soldier', 'humanSoldier'],
		['boar-king', 'boar-king', 'boarKing'],
		['sun-crest-captain', 'sun-crest-captain', 'sunCrestCaptain']
	] as const)('renders %s with its own actor', (encounterId, enemyId, actorId) => {
		openFight(encounterId);

		expect(foeSprite(0).play).toHaveBeenLastCalledWith(clip(actorId, 'idle'));
		expect(active().enemies[0]).toMatchObject({ enemyId, unitId: `${enemyId}:0` });
	});

	it('renders every live pack with one sprite per foe on its rank spot', () => {
		for (const encounterId of rankEncounterIds) {
			phaserState.reset();
			const fight = openFight(encounterId);
			const pack = rankPacks[encounterId];

			expect(
				fight.state().foes.map((foe) => foe.enemyId),
				encounterId
			).toEqual(pack.map((entry) => entry.enemyId));
			expect(active().enemies, encounterId).toHaveLength(pack.length);
			pack.forEach((entry, index) => {
				expectAt(foeSprite(index), standingPoint(theirs(entry.lane, entry.rank)));
			});
			fight.mock.events.emit('shutdown');
		}
	});

	it.each([
		'dream-wolf',
		'thornback-boar',
		'mistfen-toads-curve',
		'threshold-crawlers',
		'raid-soldiers-lane',
		'boar-king'
	] as const)('lays every foe of %s down when defeated', (encounterId) => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight(encounterId);
		const state = fight.state();

		for (const foe of state.foes) {
			foe.hp = 1;
			foe.hpFloor = 0;
			foe.stage = 'recovery';
			foe.stageStartedAt = state.now;
			foe.stageEndsAt = state.now + 500;
			state.shots.push({
				by: 'hero',
				from: state.hero.spot,
				targetId: foe.unitId,
				firedAt: state.now,
				landsAt: state.now
			});
		}
		play(fight, frameMs);

		expect(state.outcome).toBe('victory');
		state.foes.forEach((foe, index) => {
			expect(foe.hp).toBe(0);
			expect(foeSprite(index).play).toHaveBeenLastCalledWith(
				clip(getEnemyActorId(foe.enemyId), 'dead')
			);
		});
		if (encounterId === 'dream-wolf') {
			// A faced fight has no summary; a throwaway one starts over in place.
			expect(fight.mock.scene.restart).toHaveBeenCalledWith(fight.data);
		} else {
			expect(latest().battle).toMatchObject({
				phase: 'summary',
				summary: { outcome: 'victory', enemiesDefeated: state.foes.length }
			});
		}
	});
});

describe('the allies on stage', () => {
	it('fields both Drogg and Borak in the dream with their own pictures and cards', () => {
		const fight = openFight('dream-wolf');
		play(fight, 200);

		expect(drogg()).toBeDefined();
		expect(borak()).toBeDefined();
		expect(lirra()).toBeUndefined();
		expect(poseOf(drogg())).toMatch(/^droggIdle\d$/);
		expect(poseOf(borak())).toMatch(/^borakIdle\d$/);
		expectAt(drogg()!, standingPoint(ours(2, 'back')));
		expectAt(borak()!, standingPoint(ours(0, 'back')));
		expect(shadows()).toHaveLength(4);
		expect(active().allies).toEqual([
			{ allyId: 'drogg', name: 'Drogg', order: 'held' },
			{ allyId: 'borak', name: 'Borak', order: 'held' }
		]);
		expect(active()).toMatchObject({
			nerve: { current: 1, max: 5, cost: 3 },
			lesson: { index: 0, step: 'see-where-it-lands', done: false },
			ordersEnabled: false,
			started: true
		});
	});

	it('fields Lirra alone with her own picture', () => {
		openFight('wildwood-wolves-climb');

		expect(lirra()).toBeDefined();
		expect(drogg()).toBeUndefined();
		expect(borak()).toBeUndefined();
		expectAt(lirra()!, standingPoint(ours(2, 'back')));
		expect(active().allies).toEqual([{ allyId: 'lirra', name: 'Lirra', order: 'held' }]);
		expect(active().ordersEnabled).toBe(true);
		expect(active().lesson).toBeNull();
	});

	it('fields Drogg alone in the third trial', () => {
		openFight('boar-king');

		expect(drogg()).toBeDefined();
		expect(lirra()).toBeUndefined();
		expect(borak()).toBeUndefined();
		expectAt(drogg()!, standingPoint(ours(2, 'back')));
		expect(active().allies).toEqual([{ allyId: 'drogg', name: 'Drogg', order: 'held' }]);
		expect(shadows()).toHaveLength(3);
	});

	it('shoots from the hand points the spec pins, in the 192 px cell', () => {
		expect(battleAlliesAsset.cellWidth).toBe(192);
		expect(battleAlliesAsset.handPoints).toEqual({
			borak: { x: 176, y: 105 },
			drogg: { x: 150, y: 100 },
			lirra: { x: 161, y: 106 }
		});
	});

	it('shows the release pose on each of two allies when both loose arrows, and settles both back', () => {
		const fight = openFight('dream-wolf');
		until(fight, () => fight.state().shots.filter((shot) => shot.by === 'ally').length >= 2);
		const droggSpot = standingPoint(ours(2, 'back'));
		const borakSpot = standingPoint(ours(0, 'back'));

		expect(releasePoses('drogg')).toContain(poseOf(drogg()));
		expect(releasePoses('borak')).toContain(poseOf(borak()));
		// Two allies firing asks for one bow sound; Borak's own throw stays silent.
		expect(sounds().filter((key) => key === 'drogg-bow')).toHaveLength(1);
		expectAt(drogg()!, droggSpot);
		expectAt(borak()!, borakSpot);
		play(fight, 200);
		expect(poseOf(drogg())).toMatch(/^droggIdle\d$/);
		expect(poseOf(borak())).toMatch(/^borakIdle\d$/);
	});

	it('calls Drogg with 1 for arrow rain on every foe', () => {
		const fight = openFight('dream-wolf');
		const state = fight.state();
		state.nerve = 3;

		tap(fight, actionKeys.callFirst);

		// The rules apply at the press, but the blow waits for the clip to land. The
		// call's own sound plays at the press; the rain's hits are silent.
		expect(state.nerve).toBe(0);
		expect(state.foes[0]!.hp).toBe(100);
		expect(numbers()).toEqual([]);
		expect(sounds()).not.toContain('hero-swing');
		expect(sounds().filter((key) => key === 'drogg-arrow-rain')).toHaveLength(1);
		expect(active().nerve!.current).toBe(0);

		play(fight, 200);

		expect(phaserState.textMarkers.some((label) => label.text === '-40')).toBe(true);
		// The rain sounded once, at the press: its landing plays no hit for its own damage.
		expect(sounds().filter((key) => key === 'drogg-arrow-rain')).toHaveLength(1);
		// The rain's first strike falls with the blow; the rest a moment apart.
		expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(1);
		play(fight, 200);
		expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(3);
	});

	it('lets a second rain start before the first rain has finished falling', () => {
		const fight = openFight('dream-wolf');
		const state = fight.state();
		state.nerve = 3;

		tap(fight, actionKeys.callFirst);
		play(fight, 200);
		expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(1);

		// The first rain still has two volleys due when one slow frame carries the
		// second call all the way to its blow.
		state.nerve = 3;
		tap(fight, actionKeys.callFirst);
		playDelta(fight, 180);
		play(fight, 200);

		expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(6);
	});

	it('calls Borak with 2 for a ground slam on Grik’s target', () => {
		const fight = openFight('dream-wolf');
		const state = fight.state();
		state.nerve = 3;

		tap(fight, actionKeys.callSecond);

		expect(state.nerve).toBe(0);
		expect(state.foes[0]!.hp).toBe(100);
		expect(mainCamera.shake).not.toHaveBeenCalled();
		// Borak's axe waits for the blow.
		expect(sounds()).not.toContain('borak-axe');

		play(fight, 200);

		expect(phaserState.textMarkers.some((label) => label.text === '-40')).toBe(true);
		expect(sounds()).toContain('borak-axe');
		expect(imagesOf(battleEffectAssets.stunDust.key).some((image) => image.tint === gold)).toBe(
			true
		);
		expect(mainCamera.shake).toHaveBeenCalled();
	});

	it('still rains arrows when Drogg lands the last blow', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('dream-wolf');
		const state = fight.state();
		state.foes[0]!.hp = 20;
		state.foes[0]!.hpFloor = 0;
		state.nerve = 3;

		tap(fight, actionKeys.callFirst);

		// The fight is decided at the press, but its last blow is still on its way.
		expect(state.outcome).toBe('victory');
		expect(fight.mock.scene.restart).not.toHaveBeenCalled();

		play(fight, 200);

		expect(phaserState.textMarkers.some((label) => label.text === '-40')).toBe(true);
		// The rain's first strike fell with the blow; the rest a moment apart.
		expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(1);
		play(fight, 200);
		expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(3);

		play(fight, finalImpactHoldMs);
		expect(fight.mock.scene.restart).toHaveBeenCalledExactlyOnceWith(fight.data);
	});

	it('still slams the target when Borak lands the last blow', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('dream-wolf');
		const state = fight.state();
		state.foes[0]!.hp = 20;
		state.foes[0]!.hpFloor = 0;
		state.nerve = 3;

		tap(fight, actionKeys.callSecond);

		expect(state.outcome).toBe('victory');
		expect(fight.mock.scene.restart).not.toHaveBeenCalled();

		play(fight, 200);

		expect(imagesOf(battleEffectAssets.stunDust.key).some((image) => image.tint === gold)).toBe(
			true
		);
	});

	it('calls Lirra to heal Grik and still shows feedback at full health', () => {
		const fight = openFight('wildwood-wolves-climb');
		const state = fight.state();
		state.hero.hp = state.hero.maxHp;
		state.nerve = 3;

		tap(fight, actionKeys.callFirst);

		expect(state.nerve).toBe(0);
		expect(state.hero.hp).toBe(state.hero.maxHp);
		expect(phaserState.textMarkers.some((label) => label.text === '+0')).toBe(false);
		// Lirra's heal sounds at the press — not the potion's heal, which is not a fight event.
		expect(sounds()).toContain('lirra-heal');
		expect(sounds()).not.toContain('heal');

		play(fight, 200);

		expect(phaserState.textMarkers.some((label) => label.text === '+0')).toBe(true);
		expect(sounds()).not.toContain('heal');
		// The leaves and light rise at Grik's feet.
		const [heal] = shown(battleEffectAssets.herbHeal.key);
		expectAt(heal!, standingPoint(start));
		expectPlacementOrigin(heal!, battleEffectAssets.herbHeal);
		expect(heal!.scale).toBeCloseTo(0.75 * standingPoint(start).scale, 2);
		expect(heal!.played).toBe(battleEffectAssets.herbHeal.key);

		state.hero.hp = 1;
		state.nerve = 3;
		tap(fight, actionKeys.callFirst);

		const healed = Math.round(state.hero.maxHp * 0.4);
		expect(state.hero.hp).toBe(1 + healed);
		play(fight, 200);
		expect(phaserState.textMarkers.some((label) => label.text === `+${healed}`)).toBe(true);
		expect(active().nerve!.current).toBe(0);
	});

	it('calls an ally from the HUD command too, and ignores an empty slot', () => {
		const fight = openFight('wildwood-wolves-climb');
		const state = fight.state();
		state.hero.hp = 1;
		state.nerve = 3;

		hud.dispatch({ type: 'battle-call-ally', slot: 0 });

		const healed = Math.round(state.hero.maxHp * 0.4);
		expect(state.nerve).toBe(0);
		expect(state.hero.hp).toBe(1 + healed);
		expect(active().nerve!.current).toBe(0);

		state.nerve = 3;
		hud.dispatch({ type: 'battle-call-ally', slot: 1 });
		expect(state.nerve).toBe(3);
	});

	it('does not call when Nerve is short or no ally stands by', () => {
		const fight = openFight('wildwood-wolves-climb');
		const state = fight.state();
		state.nerve = 2;

		tap(fight, actionKeys.callFirst);

		expect(state.nerve).toBe(2);
		expect(phaserState.textMarkers.some((label) => label.text.startsWith('+'))).toBe(false);

		const alone = openFight('wildwood-wolves-mouth');
		alone.state().nerve = 3;
		tap(alone, actionKeys.callFirst);
		expect(alone.state().nerve).toBe(3);
	});

	it('cycles the shared ally order with Z and the HUD command, and keeps it shut in the dream', () => {
		const fight = openFight('wildwood-wolves-climb');
		const state = fight.state();

		expect(state.allies[0]!.order).toBe('held');
		tap(fight, actionKeys.order);
		expect(state.allies[0]!.order).toBe('hero');
		expect(active().allies![0]!.order).toBe('hero');

		hud.dispatch({ type: 'battle-cycle-order' });
		expect(state.allies[0]!.order).toBe('back');
		tap(fight, actionKeys.order);
		expect(state.allies[0]!.order).toBe('held');
		fight.mock.events.emit('shutdown');

		const dream = openFight('dream-wolf');
		const dreamState = dream.state();
		tap(dream, actionKeys.order);
		hud.dispatch({ type: 'battle-cycle-order' });
		expect(dreamState.allies.map((ally) => ally.order)).toEqual(['held', 'held']);
	});

	it('an undisturbed idle walks its four frames instead of freezing on the first', () => {
		const fight = openFight('dream-wolf');
		const state = fight.state();
		// Hold both allies' shots back: nothing may interrupt the idle.
		for (const ally of state.allies) ally.nextShotAt = Number.POSITIVE_INFINITY;
		const seen = new Set<string>();
		for (let elapsed = 0; elapsed < 800; elapsed += frameMs) {
			play(fight, frameMs);
			const pose = poseOf(drogg());
			if (pose.startsWith('droggIdle')) seen.add(pose);
		}

		expect(seen).toEqual(new Set(['droggIdle0', 'droggIdle1', 'droggIdle2', 'droggIdle3']));
	});

	it('the wind-up follows the stepped fight clock: attack frames at 1.0 s and 1.1 s, the release at 1.2 s', () => {
		const fight = openFight('wildwood-wolves-climb');
		// Steps of exactly 100 ms — the rules' own max step — so each drawn frame must
		// read the time its step ended on, not the one before it.
		const step = 100;
		const stepFrame = () => {
			fight.mock.time.now += step;
			fight.scene.update(fight.mock.time.now, step);
		};

		for (let elapsed = 0; elapsed < 1_000; elapsed += step) stepFrame();
		expect(poseOf(lirra())).toBe('lirraAttack0');

		stepFrame();
		expect(poseOf(lirra())).toBe('lirraAttack1');

		stepFrame();
		// Her first shot falls due at 1.2 s: the release pose shows on the launching frame.
		expect(fight.state().shots.some((shot) => shot.by === 'ally')).toBe(true);
		expect(poseOf(lirra())).toBe('lirraAttack2');
	});

	it('a fractional scene clock still shows the release frame on the frame that launches the shot', () => {
		const fight = openFight('wildwood-wolves-climb');
		const state = fight.state();
		// A clock reading whose 200 ms release window rounds wider than 200 ms: the naive
		// `releaseMs - (releaseUntil - clock)` goes a hair negative and floor picks the
		// wind-up frame on the very frame that launches the shot.
		let fractional = 0;
		for (let i = 1; fractional === 0; i += 1) {
			const candidate = 1000 + i * 0.001;
			if (candidate + 200 - candidate > 200) fractional = candidate;
		}
		// Her shot falls due just past 900 ms, and the launching frame steps there with a
		// fractional delta, leaving the module clock on that reading.
		state.allies[0]!.nextShotAt = 901;
		play(fight, 900);

		const launchDelta = fractional - 900;
		fight.mock.time.now += launchDelta;
		fight.scene.update(fight.mock.time.now, launchDelta);

		expect(fight.state().shots.some((shot) => shot.by === 'ally')).toBe(true);
		expect(poseOf(lirra())).toBe('lirraAttack2');
	});
});

describe('the big move lands late', () => {
	/** The blow lands under 200 ms after the press, on the scene's own frame clock. */
	const blowAt = 200;

	it('sounds the call at the press, and the axe and the fall at the blow, with no hit sound', () => {
		const fight = openFight('dream-wolf');
		const state = fight.state();
		state.nerve = 3;
		// One slam fells the wolf, so nothing can step, throw or shoot while the blow waits.
		state.foes[0]!.hp = 40;
		state.foes[0]!.hpFloor = 0;

		tap(fight, actionKeys.callSecond);
		const atPress = sounds();
		expect(atPress).not.toContain('borak-axe');
		expect(atPress).not.toContain('hit');
		expect(atPress).not.toContain('enemy-defeat');

		play(fight, blowAt);

		// The landing: the axe and the fall, and the slam's own damage is silent —
		// the big move's sound stood in for the hit.
		expect(sounds().slice(atPress.length)).toEqual(['borak-axe', 'enemy-defeat']);
	});

	it('sounds the rain at the press and only the fall at the blow when it wins', () => {
		const fight = openFight('dream-wolf');
		const state = fight.state();
		state.nerve = 3;
		state.foes[0]!.hp = 40;
		state.foes[0]!.hpFloor = 0;

		tap(fight, actionKeys.callFirst);
		const atPress = sounds();
		expect(atPress.filter((key) => key === 'drogg-arrow-rain')).toHaveLength(1);
		expect(atPress).not.toContain('enemy-defeat');

		play(fight, blowAt);

		// The rain's own hits are silent at the landing; its fall keeps its sound.
		expect(sounds().slice(atPress.length)).toEqual(['enemy-defeat']);
		expect(sounds().filter((key) => key === 'drogg-arrow-rain')).toHaveLength(1);
	});

	it('a shot appears on the release frame', () => {
		const fight = openFight('wildwood-wolves-climb');
		let windUpSeen = false;
		let shotSeen = false;

		for (let elapsed = 0; elapsed < 2_000 && !shotSeen; elapsed += frameMs) {
			play(fight, frameMs);
			const pose = poseOf(lirra());
			if (pose.startsWith('lirraAttack')) windUpSeen = true;
			if (fight.state().shots.some((shot) => shot.by === 'ally')) {
				shotSeen = true;
				// The wind-up led up to it, and the shot is in the air on the release frame.
				expect(windUpSeen).toBe(true);
				expect(releasePoses('lirra')).toContain(pose);
				expectAt(
					shown(battleEffectAssets.herbPouch.key)[0]!,
					handPointOf('lirra', ours(2, 'back'))
				);
			}
		}

		expect(shotSeen).toBe(true);
	});

	it('nothing of a called big move shows before its blow', () => {
		const fight = openFight('dream-wolf');
		const state = fight.state();
		state.nerve = 3;

		tap(fight, actionKeys.callSecond);

		// Frame by frame up to the blow: no slam number, no gold dust, no shake, no flash.
		for (let elapsed = frameMs; elapsed < blowAt - 2 * frameMs; elapsed += frameMs) {
			play(fight, frameMs);
			expect(numbers().some((label) => label.text === '-40')).toBe(false);
			expect(imagesOf(battleEffectAssets.stunDust.key).some((image) => image.tint === gold)).toBe(
				false
			);
			expect(mainCamera.shake).not.toHaveBeenCalled();
			expect(foeSprite(0).tint).toBeNull();
		}

		play(fight, 2 * frameMs);

		// Then the blow lands all of it at once.
		expect(numbers().some((label) => label.text === '-40')).toBe(true);
		expect(imagesOf(battleEffectAssets.stunDust.key).some((image) => image.tint === gold)).toBe(
			true
		);
		expect(mainCamera.shake).toHaveBeenCalled();
	});

	it('waits with a wolf at 2 HP: the rain lands first, then the arrow that killed it and one fall; other foes are not delayed', () => {
		const fight = openFight('silverpine-wolves-bridge');
		const state = fight.state();
		state.nerve = 3;
		const [first, second] = state.foes;
		first!.hp = 42;
		first!.hpFloor = 0;
		// An arrow already in the air kills the rain's foe one frame after the press.
		state.shots.push({
			by: 'ally',
			allyId: 'drogg',
			from: state.allies[0]!.spot,
			targetId: first!.unitId,
			firedAt: state.now,
			landsAt: state.now + frameMs
		});
		// Grik's spear takes the second wolf long after the blow: its own number, on time.
		state.shots.push({
			by: 'hero',
			from: state.hero.spot,
			targetId: second!.unitId,
			firedAt: state.now,
			landsAt: state.now + 300
		});

		tap(fight, actionKeys.callFirst);
		// The call's sound plays at the press.
		const atPress = sounds();
		expect(atPress.filter((key) => key === 'drogg-arrow-rain')).toHaveLength(1);
		play(fight, frameMs);

		// The arrow landed, but nothing of the rain shows yet, and the wolf still stands.
		expect(numbers()).toEqual([]);
		expect(foeSprite(0).play).not.toHaveBeenCalledWith(clip('forestWolf', 'dead'));

		play(fight, blowAt - frameMs);

		// The rain's numbers came before the arrow's number and its one fall.
		const texts = phaserState.textMarkers.map((label) => label.text);
		expect(texts.filter((line) => line === '-40')).toHaveLength(3);
		expect(texts.indexOf('-40')).toBeLessThan(texts.indexOf('-3'));
		expect(foeSprite(0).play).toHaveBeenLastCalledWith(clip('forestWolf', 'dead'));
		expect(foeSprite(1).play).not.toHaveBeenCalledWith(clip('forestWolf', 'dead'));
		expect(foeSprite(2).play).not.toHaveBeenCalledWith(clip('forestWolf', 'dead'));
		// The blow sounds what waited behind it, in the queued batch's own order: the
		// arrow's hit lands before the fall it caused, and the rain's own hits stay
		// silent — its sound played at the press.
		const atBlow = sounds().slice(atPress.length);
		expect(atBlow).not.toContain('drogg-arrow-rain');
		expect(atBlow.filter((key) => key === 'hit')).toHaveLength(1);
		expect(atBlow.indexOf('hit')).toBeLessThan(atBlow.indexOf('enemy-defeat'));

		play(fight, 200);
		// The second wolf's spear number showed when it landed, not held behind the blow.
		expect(numbers().some((label) => label.text === `-${state.hero.attack}`)).toBe(true);
	});

	it('waits with the Boar King: his colour, roar and shake wait for the rain to land', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('boar-king');
		const state = fight.state();
		state.nerve = 3;
		const boar = state.foes[0]!;
		boar.hp = 630;
		boar.hpFloor = 0;
		const rage = getBattleEnemyDefinition('boar-king').boss!.phaseTwoColor;

		tap(fight, actionKeys.callFirst);

		// The rules raged at the press; the picture, roar and shake wait for the blow.
		expect(boar.phase).toBe(2);
		expect(sounds()).not.toContain('boss-roar');
		expect(mainCamera.shake).not.toHaveBeenCalled();
		expect(published.some((entry) => entry.status === text('status.bossEnraged'))).toBe(false);
		play(fight, 60);
		expect(foeSprite(0).tint).not.toBe(rage);

		play(fight, blowAt - 60);

		// The blow sounds the rage once — not doubled by the drawing of it.
		expect(sounds().filter((key) => key === 'boss-roar')).toHaveLength(1);
		expect(published.some((entry) => entry.status === text('status.bossEnraged'))).toBe(true);
		expect(mainCamera.shake).toHaveBeenCalled();
		expect(imagesOf(battleEffectAssets.stunDust.key).some((image) => image.tint === rage)).toBe(
			true
		);
		play(fight, 150);
		expect(foeSprite(0).tint).toBe(rage);
	});

	it('fires from the hand on the release pose when a shot falls due during the big move, and the rain still lands on time', () => {
		const fight = openFight('boar-king');
		const state = fight.state();
		state.nerve = 3;
		state.allies[0]!.nextShotAt = state.now + frameMs;

		tap(fight, actionKeys.callFirst);

		// On the frame that launches the shot: the release pose replaces the big move's
		// frame, and the arrow leaves the hand.
		expect(poseOf(drogg())).toBe('droggAttack2');
		expectAt(shown(battleEffectAssets.arrow.key)[0]!, handPointOf('drogg', state.allies[0]!.spot));

		play(fight, frameMs);
		// The big move's clip goes on from where it would have been.
		expect(poseOf(drogg())).toMatch(/^droggBigMove/);

		play(fight, blowAt - frameMs);
		expect(numbers().some((label) => label.text === '-40')).toBe(true);

		// The shot asked for its own sound, once, when it left the bow.
		expect(sounds().filter((key) => key === 'drogg-bow')).toHaveLength(1);

		// Past the clip's end the attack release must not resurface: the shot's pose was
		// for the launching frame only, and the big move holds its last frame to the end.
		for (let elapsed = 0; elapsed < 200; elapsed += frameMs) {
			play(fight, frameMs);
			expect(releasePoses('drogg')).not.toContain(poseOf(drogg()));
		}
		expect(poseOf(drogg())).toMatch(/^droggIdle\d$/);
		expect(sounds().filter((key) => key === 'drogg-bow')).toHaveLength(1);
	});

	it('a shot due inside the tail of the clip shows the release pose once, and the clip carries on', () => {
		const fight = openFight('boar-king');
		const state = fight.state();
		state.nerve = 3;
		state.allies[0]!.nextShotAt = state.now + 300;

		tap(fight, actionKeys.callFirst);
		expect(poseOf(drogg())).toMatch(/^droggBigMove/);

		until(fight, () => fight.state().shots.some((shot) => shot.by === 'ally'));

		// The shot launches inside the clip: the release pose shows for that frame only,
		// and the arrow leaves the hand (drawn after Grik's own spear, if he threw too).
		expect(releasePoses('drogg')).toContain(poseOf(drogg()));
		expectAt(
			shown(battleEffectAssets.arrow.key).at(-1)!,
			handPointOf('drogg', state.allies[0]!.spot)
		);

		// The big move's clip carries on and holds its last frame; the timed attack
		// release never resurfaces after the clip ends.
		play(fight, frameMs);
		expect(poseOf(drogg())).toMatch(/^droggBigMove/);
		for (let elapsed = 2 * frameMs; elapsed < 260; elapsed += frameMs) {
			play(fight, frameMs);
			expect(releasePoses('drogg')).not.toContain(poseOf(drogg()));
		}
	});

	it('a winning big move cancels a fleeing channel before the landing wait', () => {
		const fight = openFight('silverpine-wolves-bridge');
		const state = fight.state();
		state.nerve = 3;
		for (const foe of state.foes) {
			foe.hp = 40;
			foe.hpFloor = 0;
		}

		tap(fight, actionKeys.flee);
		expect(active().flee).toMatchObject({ status: 'channeling' });
		// Almost complete when the winning press lands: if the channel lived on into the
		// landing wait, it would otherwise cross its deadline there.
		(fight.scene as unknown as { fleeChannel: FleeChannelState }).fleeChannel = startFleeChannel(
			state.now - 2_350
		);

		tap(fight, actionKeys.callFirst);

		expect(state.outcome).toBe('victory');
		expect(active().flee).toMatchObject({ status: 'idle' });
	});

	it('a Silverpine win shows its number and fall with the battle HUD up, then one exit, and input in between does nothing', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('silverpine-wolves-bridge', undefined, { live: true });
		const state = fight.state();
		state.nerve = 3;
		for (const foe of state.foes) {
			foe.hp = 40;
			foe.hpFloor = 0;
		}

		tap(fight, actionKeys.callFirst);

		// The fight is decided at the press, but the blow and the end are two moments.
		expect(state.outcome).toBe('victory');
		expect(isFinished(fight)).toBe(false);
		expect(latest().battle.phase).toBe('active');
		expect(active().enemies.every((plate) => plate.hp === 0)).toBe(true);
		expect(fight.mock.scene.start).not.toHaveBeenCalled();

		// Input in the landing's wait does nothing either: no orders, snares, pins, calls,
		// flees or steps.
		const waiting = {
			orders: state.allies.map((ally) => ally.order),
			snares: state.snares,
			traps: state.traps.length,
			pinned: state.pinnedId,
			spot: { ...state.hero.spot }
		};
		hud.dispatch({ type: 'battle-cycle-order' });
		hud.dispatch({ type: 'battle-cycle-target', direction: 1 });
		hud.dispatch({ type: 'battle-flee' });
		cursorKeys.up.justDown = true;
		tap(fight, actionKeys.order);
		tap(fight, actionKeys.snare);
		tap(fight, actionKeys.nextTarget);
		tap(fight, actionKeys.callSecond);
		tap(fight, actionKeys.flee);
		play(fight, blowAt - 6 * frameMs);
		expect(state.allies.map((ally) => ally.order)).toEqual(waiting.orders);
		expect(state.snares).toBe(waiting.snares);
		expect(state.traps).toHaveLength(waiting.traps);
		expect(state.pinnedId).toBe(waiting.pinned);
		expect(state.hero.spot).toEqual(waiting.spot);

		play(fight, frameMs);

		// The blow: numbers and falls, with the battle HUD still up.
		expect(numbers().filter((label) => label.text === '-40')).toHaveLength(3);
		state.foes.forEach((foe, index) => {
			expect(foeSprite(index).play).toHaveBeenLastCalledWith(clip('forestWolf', 'dead'));
		});
		expect(latest().battle.phase).toBe('active');
		expect(fight.mock.scene.start).not.toHaveBeenCalled();

		// Input in between does nothing.
		const frozenSpot = { ...state.hero.spot };
		const publishedCount = published.length;
		hud.dispatch({ type: 'heal' });
		hud.dispatch({ type: 'battle-call-ally', slot: 0 });
		hud.dispatch({ type: 'battle-flee' });
		cursorKeys.up.justDown = true;
		play(fight, finalImpactHoldMs - 3 * frameMs);
		expect(state.hero.spot).toEqual(frozenSpot);
		expect(fight.mock.scene.start).not.toHaveBeenCalled();
		expect(published).toHaveLength(publishedCount);

		play(fight, frameMs);

		// Then the summary comes once, and Continue is the one exit.
		expect(latest().battle.phase).toBe('summary');
		fight.mock.time.now += summaryHoldMs;
		hud.dispatch({ type: 'dismiss-battle-summary' });
		expect(fight.mock.scene.start).toHaveBeenCalledTimes(1);
		expect(fight.mock.scene.start).toHaveBeenCalledWith(
			WorldScene.key,
			expect.objectContaining({
				reason: 'battle-result',
				battleResult: expect.objectContaining({ outcome: 'victory' })
			})
		);
	});

	it('a dream-wolf test fight shows its number and fall with the battle HUD up, then restarts once, and input in between does nothing', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('dream-wolf');
		const state = fight.state();
		state.nerve = 3;
		state.foes[0]!.hp = 40;
		state.foes[0]!.hpFloor = 0;

		tap(fight, actionKeys.callFirst);

		expect(state.outcome).toBe('victory');
		expect(isFinished(fight)).toBe(false);
		expect(fight.mock.scene.restart).not.toHaveBeenCalled();

		// Input in the landing's wait does nothing: no orders, snares, calls or flees.
		hud.dispatch({ type: 'battle-cycle-order' });
		hud.dispatch({ type: 'battle-flee' });
		tap(fight, actionKeys.order);
		tap(fight, actionKeys.snare);
		tap(fight, actionKeys.callSecond);
		tap(fight, actionKeys.flee);
		play(fight, blowAt - 5 * frameMs);
		expect(state.snares).toBe(3);
		expect(state.traps).toHaveLength(0);
		expect(state.nerve).toBe(0);
		expect(state.allies.map((ally) => ally.order)).toEqual(['held', 'held']);

		play(fight, frameMs);

		expect(numbers().some((label) => label.text === '-40')).toBe(true);
		expect(foeSprite(0).play).toHaveBeenLastCalledWith(clip('forestWolf', 'dead'));
		expect(latest().battle.phase).toBe('active');

		hud.dispatch({ type: 'heal' });
		hud.dispatch({ type: 'battle-call-ally', slot: 0 });
		play(fight, finalImpactHoldMs - 3 * frameMs);
		expect(fight.mock.scene.restart).not.toHaveBeenCalled();

		play(fight, frameMs);

		expect(fight.mock.scene.restart).toHaveBeenCalledExactlyOnceWith(fight.data);
		expect(fight.mock.scene.start).not.toHaveBeenCalled();
	});

	it('a charging wolf the rain will fell holds its pre-press spot, lit tile and all, until the blow', () => {
		const fight = openFight('silverpine-wolves-bridge');
		const state = fight.state();
		state.nerve = 3;
		const wolf = state.foes[0]!;
		wolf.hp = 30;
		// Mid-charge, its deadline inside the landing's wait, with Grik's tile lit.
		wolf.stage = 'run';
		wolf.stageStartedAt = state.now;
		wolf.stageEndsAt = state.now + 150;
		wolf.spot = state.hero.spot;
		wolf.lit = [state.hero.spot];
		play(fight, frameMs);
		const x = foeSprite(0).x;
		const y = foeSprite(0).y;
		expect(Number.isFinite(x)).toBe(true);

		tap(fight, actionKeys.callFirst);
		expect(wolf.hp).toBe(0);

		// Frame by frame through the landing: it stands at its pre-press spot, finite and
		// unmoved, its lit tile still burning, with no fall before the blow.
		for (let elapsed = frameMs; elapsed < blowAt - 2 * frameMs; elapsed += frameMs) {
			play(fight, frameMs);
			expect(Number.isFinite(foeSprite(0).x)).toBe(true);
			expect(Number.isFinite(foeSprite(0).y)).toBe(true);
			expect(foeSprite(0).x).toBe(x);
			expect(foeSprite(0).y).toBe(y);
			expect(tileColors(floor(), state.hero.spot)).toContain(floorColors.lit);
			expect(foeSprite(0).play).not.toHaveBeenCalledWith(clip('forestWolf', 'dead'));
		}

		play(fight, 2 * frameMs);

		// The blow: the rain's numbers and the fall, and the lit tile goes out.
		expect(numbers().some((label) => label.text === '-40')).toBe(true);
		expect(foeSprite(0).play).toHaveBeenLastCalledWith(clip('forestWolf', 'dead'));
		expect(tileColors(floor(), state.hero.spot)).not.toContain(floorColors.lit);
	});

	it('a held wolf whose snare lapses inside the landing wait snaps only when the blow lands', () => {
		const fight = openFight('silverpine-wolves-bridge');
		catchWolf(fight);
		const state = fight.state();
		state.nerve = 3;
		const wolf = state.foes[0]!;

		tap(fight, actionKeys.callFirst);
		// The hold runs out 120 ms after the press, while the landing still waits.
		wolf.stageEndsAt = state.now + 120;
		play(fight, 130);

		// The hold broke behind the landing: the beast keeps its rope, and no snap plays.
		expect(wolf.stage).toBe('return');
		expect(shown(battleEffectAssets.snareSnap.key)).toHaveLength(0);
		expect(shown(battleEffectAssets.ropeCoilWolf.key)).toHaveLength(2);

		play(fight, blowAt);

		// Then the blow lands, and the queued break free snaps where the coil hung.
		expect(shown(battleEffectAssets.snareSnap.key)).toHaveLength(1);
		// The beast was caught on the tile it lit — where Grik stood — where its coil hung.
		const hung = visitorPoint(start);
		const [snap] = shown(battleEffectAssets.snareSnap.key);
		expectAt(snap!, { x: hung.x, y: hung.y - 18 * hung.scale });
	});

	it('shows the fall of Grik as soon as a defeat is decided during a landing wait, and holds it to the one exit', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('dream-wolf', undefined, { live: true });
		const state = fight.state();
		state.nerve = 3;
		state.hero.hp = 1;
		const wolf = state.foes[0]!;
		// Mid-charge onto Grik's tile, landing its hit inside the landing's wait.
		wolf.stage = 'run';
		wolf.stageStartedAt = state.now;
		wolf.stageEndsAt = state.now + 40;
		wolf.spot = state.hero.spot;
		wolf.lit = [state.hero.spot];

		tap(fight, actionKeys.callFirst);
		play(fight, 50);

		// The defeat is decided in the wait: he lies fallen at once, with no flash on him.
		expect(state.outcome).toBe('defeat');
		expect(grik.play).toHaveBeenLastCalledWith(clip('hero', 'dead'));
		expect(grik.tint).toBeNull();
		expect(isFinished(fight)).toBe(false);
		expect(fight.mock.scene.start).not.toHaveBeenCalled();

		play(fight, 130);

		// The blow lands (the rain), and the fall is still held.
		expect(numbers().some((label) => label.text === '-40')).toBe(true);
		expect(grik.play).toHaveBeenLastCalledWith(clip('hero', 'dead'));
		expect(grik.tint).toBeNull();

		play(fight, finalImpactHoldMs - frameMs);

		// Held through the end hold: fallen, untinted, and not yet gone.
		expect(grik.play).toHaveBeenLastCalledWith(clip('hero', 'dead'));
		expect(grik.tint).toBeNull();
		expect(fight.mock.scene.start).not.toHaveBeenCalled();

		play(fight, 2 * frameMs);

		expect(fight.mock.scene.start).toHaveBeenCalledTimes(1);
		expect(fight.mock.scene.start).toHaveBeenCalledWith(
			WorldScene.key,
			expect.objectContaining({
				reason: 'battle-result',
				battleResult: expect.objectContaining({ outcome: 'defeat' })
			})
		);
	});

	it('a flee that completes during a landing wait lands the blow first, holds, then restarts once', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('silverpine-wolves-bridge');
		const scene = fight.scene as unknown as { fleeChannel: FleeChannelState };
		const state = fight.state();
		state.nerve = 3;
		// A spear already in the air fells the second wolf a frame after the press; its
		// fall waits behind the landing too.
		state.foes[1]!.hp = state.hero.attack;
		state.shots.push({
			by: 'hero',
			from: state.hero.spot,
			targetId: state.foes[1]!.unitId,
			firedAt: state.now,
			landsAt: state.now + frameMs
		});

		tap(fight, actionKeys.callFirst);
		// A channel short enough to finish inside the landing's wait.
		scene.fleeChannel = startFleeChannel(state.now, 60);

		play(fight, 60);

		// The flee is up, but nothing ends: the fight keeps drawing, the blow on its way.
		expect(isFinished(fight)).toBe(false);
		expect(fight.mock.scene.restart).not.toHaveBeenCalled();
		expect(numbers()).toEqual([]);

		play(fight, 120);

		// The blow first: the rain's numbers and the spear's fall, with the HUD still up.
		expect(numbers().some((label) => label.text === '-40')).toBe(true);
		expect(foeSprite(1).play).toHaveBeenLastCalledWith(clip('forestWolf', 'dead'));
		expect(latest().battle.phase).toBe('active');
		expect(isFinished(fight)).toBe(false);

		play(fight, finalImpactHoldMs - frameMs);
		expect(fight.mock.scene.restart).not.toHaveBeenCalled();

		play(fight, frameMs);

		expect(fight.mock.scene.restart).toHaveBeenCalledExactlyOnceWith(fight.data);
		expect(sounds()).toContain('flee');
	});

	it('a live fled fight holds after the blow and returns once, with no second hold', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('silverpine-wolves-bridge', undefined, { live: true });
		const scene = fight.scene as unknown as { fleeChannel: FleeChannelState };
		const state = fight.state();
		state.nerve = 3;

		tap(fight, actionKeys.callFirst);
		scene.fleeChannel = startFleeChannel(state.now, 60);
		play(fight, blowAt);

		expect(numbers().some((label) => label.text === '-40')).toBe(true);
		expect(isFinished(fight)).toBe(false);

		play(fight, finalImpactHoldMs);

		expect(fight.mock.scene.start).toHaveBeenCalledTimes(1);
		expect(fight.mock.scene.start).toHaveBeenCalledWith(
			WorldScene.key,
			expect.objectContaining({
				reason: 'battle-result',
				battleResult: expect.objectContaining({ outcome: 'fled' }),
				recentlyFled: { encounterId: 'silverpine-wolves-bridge' }
			})
		);

		// No second hold: it is already gone.
		play(fight, 1_000);
		expect(fight.mock.scene.start).toHaveBeenCalledTimes(1);
	});

	it('ignores a second big-move call while a landing waits: no Nerve spent, first blow intact', () => {
		const fight = openFight('dream-wolf');
		const state = fight.state();
		state.nerve = 3;

		tap(fight, actionKeys.callFirst);
		// Nerve comes back inside the wait, and the other ally's key is pressed.
		state.nerve = 3;
		tap(fight, actionKeys.callSecond);

		expect(state.nerve).toBe(3);

		play(fight, blowAt);

		// The first landing still shows: the rain's arrows, not Borak's slam.
		expect(numbers().some((label) => label.text === '-40')).toBe(true);
		expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(1);
		expect(mainCamera.shake).not.toHaveBeenCalled();
	});

	it('an ally the big move was not called for idles once the fight is decided', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('dream-wolf');
		const state = fight.state();
		state.nerve = 3;
		state.foes[0]!.hp = 20;
		state.foes[0]!.hpFloor = 0;
		// Borak's next shot falls due inside the wind-up window while the press freezes
		// the clock: without the gate he would hang in an attack wind-up for ever.
		state.allies[1]!.nextShotAt = state.now + 100;

		tap(fight, actionKeys.callFirst);

		expect(state.outcome).toBe('victory');
		expect(poseOf(borak())).toMatch(/^borakIdle\d$/);

		play(fight, blowAt);
		expect(poseOf(borak())).toMatch(/^borakIdle\d$/);

		play(fight, finalImpactHoldMs);
		expect(fight.mock.scene.restart).toHaveBeenCalledExactlyOnceWith(fight.data);
		expect(poseOf(borak())).toMatch(/^borakIdle\d$/);
	});

	it('the impact frame shows with the blow: Borak’s fourth frame at the landing, Lirra’s at hers', () => {
		const fight = openFight('dream-wolf');
		const state = fight.state();
		state.nerve = 3;

		tap(fight, actionKeys.callSecond);
		// Exactly 180 ms after the press — the landing — the clip's fourth frame shows
		// with the axe, the slam's number and the dust, all on that frame.
		play(fight, 180);
		expect(poseOf(borak())).toBe('borakBigMove3');
		expect(sounds()).toContain('borak-axe');
		expect(numbers().some((label) => label.text === '-40')).toBe(true);
		expect(imagesOf(battleEffectAssets.stunDust.key).some((image) => image.tint === gold)).toBe(
			true
		);

		const climb = openFight('wildwood-wolves-climb');
		climb.state().nerve = 3;
		tap(climb, actionKeys.callFirst);
		play(climb, 180);
		expect(poseOf(lirra())).toBe('lirraBigMove3');
	});

	it('a fractional press clock still shows the impact pose on the landing frame', () => {
		const fight = openFight('dream-wolf');
		const state = fight.state();
		state.nerve = 3;
		// The wolf stays home so the long press frame cannot march it into a bite.
		state.foes[0]!.readyAt = state.now + 10_000;

		actionKeys.callSecond.keydown(false);
		actionKeys.callSecond.isDown = false;
		// The press frame's delta puts the allies' clock on 1000 + 2**-43 — a clock whose
		// +180 rounds down: the landing's absolute deadline fires one hair before the
		// pose's subtract-then-floor elapsed reaches 180.
		playDelta(fight, 1000 + 2 ** -43);
		// Nine 20 ms frames reach the landing exactly: the fourth pose shows with the blow.
		for (let frame = 0; frame < 9; frame += 1) playDelta(fight, 20);
		expect(poseOf(borak())).toBe('borakBigMove3');
	});

	it('a Nerve crossing behind a landing sounds once, carried by the first queued batch', () => {
		const fight = openFight('boar-king');
		const state = fight.state();
		state.nerve = 5;
		// The king runs into a set snare 150 ms after the press — inside the landing's
		// wait. The catch raises Nerve 2 -> 3 behind the landing, where the split gives
		// the step an empty free half: the crossing belongs to the queued batch alone.
		const king = state.foes[0]!;
		const trapSpot = theirs(2);
		state.traps.push({ spot: trapSpot, expiresAt: state.now + 10_000 });
		king.stage = 'run';
		king.stageStartedAt = state.now;
		king.stageEndsAt = state.now + 160;
		king.spot = trapSpot;
		king.lit = [trapSpot];

		tap(fight, actionKeys.callFirst);
		// The press spent three: 5 -> 2, nothing to announce there.
		expect(state.nerve).toBe(2);
		const atPress = sounds().length;

		play(fight, 170);

		// The catch happened behind the landing and raised Nerve to 3 — and the empty
		// free half announced nothing.
		expect(king.stage).toBe('held');
		expect(state.nerve).toBe(3);
		expect(sounds().slice(atPress)).not.toContain('nerve-ready');

		play(fight, 2 * frameMs);

		// The blow replays the queued batch: its spring and the crossing, exactly once.
		expect(sounds().filter((key) => key === 'nerve-ready')).toHaveLength(1);
		expect(sounds().slice(atPress)).toContain('snare-spring');
	});

	it('a killing shot after the blow does not truncate the rain: every staggered strike still falls', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('silverpine-wolves-bridge');
		const state = fight.state();
		state.nerve = 3;
		// The first wolf is the last one alive: the rain leaves it at 2, and a spear
		// already in the air fells it on the blow's own frame.
		const [first, second, third] = state.foes;
		second!.hp = 0;
		third!.hp = 0;
		first!.hp = 42;
		first!.hpFloor = 0;
		state.shots.push({
			by: 'hero',
			from: state.hero.spot,
			targetId: first!.unitId,
			firedAt: state.now,
			landsAt: state.now + 190
		});

		tap(fight, actionKeys.callFirst);
		play(fight, 180);

		// The fight finished on that frame, and the first volley fell with the blow.
		expect(state.outcome).toBe('victory');
		expect(isFinished(fight)).toBe(true);
		expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(1);

		play(fight, 80);
		expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(2);

		play(fight, 80);
		// The rain kept falling to its last volley though the fight had finished.
		expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(3);
	});

	it('a fresh rain does not double-charge its stagger: 100 ms frames fall one volley per frame', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('silverpine-wolves-bridge');
		const state = fight.state();
		state.nerve = 3;
		// The first wolf is the last one alive: the rain leaves it at 2, and a spear
		// already in the air fells it a frame after the second volley.
		const [first, second, third] = state.foes;
		second!.hp = 0;
		third!.hp = 0;
		first!.hp = 42;
		first!.hpFloor = 0;
		state.shots.push({
			by: 'hero',
			from: state.hero.spot,
			targetId: first!.unitId,
			firedAt: state.now,
			landsAt: state.now + 310
		});

		tap(fight, actionKeys.callFirst);
		const step = 100;
		const stepFrame = () => {
			fight.mock.time.now += step;
			fight.scene.update(fight.mock.time.now, step);
		};
		stepFrame();
		stepFrame();

		// The blow lands 200 ms in: only the first volley falls on that frame.
		expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(1);

		stepFrame();
		// The spear kills here, and the second volley falls — alone, a frame later.
		expect(state.outcome).toBe('victory');
		expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(2);

		stepFrame();
		// And the last volley still falls after the finish.
		expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(3);
	});

	it('a snare the rain’s wolf reaches during the wait stays drawn until the blow springs it', () => {
		const fight = openFight('silverpine-wolves-bridge');
		const state = fight.state();
		state.nerve = 3;
		const wolf = state.foes[0]!;
		wolf.hp = 100;
		wolf.hpFloor = 0;
		// Mid-run at a set snare on its lit tile, arriving 150 ms after the press — the
		// rules take the trap at once, but the blow has not landed yet.
		const trapSpot = theirs(1);
		state.traps.push({ spot: trapSpot, expiresAt: state.now + 10_000 });
		wolf.stage = 'run';
		wolf.stageStartedAt = state.now;
		wolf.stageEndsAt = state.now + 160;
		wolf.spot = trapSpot;
		wolf.lit = [trapSpot];

		tap(fight, actionKeys.callFirst);
		// Frame by frame through the landing: the snare stays on its tile the whole wait.
		for (let elapsed = frameMs; elapsed < blowAt - 2 * frameMs; elapsed += frameMs) {
			play(fight, frameMs);
			expect(shown(battleEffectAssets.snareSet.key)).toHaveLength(1);
		}

		play(fight, 2 * frameMs);

		// The wolf is held the whole wait; the blow only replays the picture.
		expect(wolf.stage).toBe('held');
		play(fight, 2 * frameMs);

		// The blow: the spring and the coil replace it.
		expect(wolf.stage).toBe('held');
		expect(shown(battleEffectAssets.snareSpring.key)).toHaveLength(1);
		expect(shown(battleEffectAssets.ropeCoilWolf.key)).toHaveLength(2);
		expect(shown(battleEffectAssets.snareSet.key)).toHaveLength(0);
	});

	it('a snare set and consumed in the same frame stays drawn until the queued catch springs it', () => {
		const fight = openFight('silverpine-wolves-bridge');
		const state = fight.state();
		state.nerve = 3;
		const wolf = state.foes[0]!;
		wolf.hp = 100;
		wolf.hpFloor = 0;
		// Mid-run at Grik's own tile, arriving on the frame after the press.
		const heroSpot = { ...state.hero.spot };
		wolf.stage = 'run';
		wolf.stageStartedAt = state.now;
		wolf.stageEndsAt = state.now + 20;
		wolf.spot = heroSpot;
		wolf.lit = [heroSpot];

		tap(fight, actionKeys.callFirst);
		// On the arrival frame Grik lays the snare on his tile and steps off — the two
		// keys of one frame, no direct trap push. The trap exists in neither the pre-step
		// snapshot nor the live board once the catch takes it.
		actionKeys.snare.keydown(false);
		actionKeys.snare.isDown = false;
		cursorKeys.up.keydown(false);
		cursorKeys.up.isDown = false;
		play(fight, frameMs);

		// The rules caught the wolf at once and the trap is really gone.
		expect(wolf.stage).toBe('held');
		expect(state.traps.some((trap) => sameSpot(trap.spot, heroSpot))).toBe(false);

		// Frame by frame through the landing: the set snare stays on its tile the whole
		// wait, and the wolf stays held under it.
		while (landingPending(fight)) {
			play(fight, frameMs);
			expect(wolf.stage).toBe('held');
			if (landingPending(fight)) expect(shown(battleEffectAssets.snareSet.key)).toHaveLength(1);
		}

		// The blow: the spring and the coil replace it, exactly one of each.
		expect(shown(battleEffectAssets.snareSpring.key)).toHaveLength(1);
		expect(shown(battleEffectAssets.ropeCoilWolf.key)).toHaveLength(2);
		expect(shown(battleEffectAssets.snareSet.key)).toHaveLength(0);
	});

	it('a snare set after the press stays drawn until the queued catch springs it at the blow', () => {
		const fight = openFight('silverpine-wolves-bridge');
		const state = fight.state();
		state.nerve = 3;
		const wolf = state.foes[0]!;
		wolf.hp = 100;
		wolf.hpFloor = 0;
		// Mid-run at the tile it lit, arriving 150 ms after the press.
		const trapSpot = theirs(1);
		wolf.stage = 'run';
		wolf.stageStartedAt = state.now;
		wolf.stageEndsAt = state.now + 160;
		wolf.spot = trapSpot;
		wolf.lit = [trapSpot];

		tap(fight, actionKeys.callFirst);
		// The snare goes down after the press, on the tile the wolf reaches mid-wait.
		state.traps.push({ spot: trapSpot, expiresAt: state.now + 10_000 });

		// Frame by frame to the blow: the fresh snare stays on its tile, even once the
		// rules have taken it for the catch that waits behind the blow.
		for (let elapsed = frameMs; elapsed < blowAt - 2 * frameMs; elapsed += frameMs) {
			play(fight, frameMs);
			expect(shown(battleEffectAssets.snareSet.key)).toHaveLength(1);
		}

		play(fight, 2 * frameMs);

		// The blow: the spring and the coil replace it.
		expect(wolf.stage).toBe('held');
		expect(shown(battleEffectAssets.snareSpring.key)).toHaveLength(1);
		expect(shown(battleEffectAssets.snareSet.key)).toHaveLength(0);
	});

	it('a trap re-set at a retained snare’s spot leaves one picture there, not two', () => {
		const fight = openFight('silverpine-wolves-bridge');
		const state = fight.state();
		state.nerve = 3;
		const wolf = state.foes[0]!;
		wolf.hp = 100;
		wolf.hpFloor = 0;
		const trapSpot = theirs(1);
		wolf.stage = 'run';
		wolf.stageStartedAt = state.now;
		wolf.stageEndsAt = state.now + 160;
		wolf.spot = trapSpot;
		wolf.lit = [trapSpot];

		tap(fight, actionKeys.callFirst);
		state.traps.push({ spot: trapSpot, expiresAt: state.now + 10_000 });
		// The wolf reaches the snare mid-wait: the rules take it and the catch waits.
		play(fight, 150);
		expect(wolf.stage).toBe('held');

		// A fresh snare is laid on that tile before the blow — a distinct spot object at
		// the same place. The live snare wins the spot; no second picture under it.
		state.traps.push({ spot: { ...trapSpot }, expiresAt: state.now + 10_000 });
		play(fight, frameMs);
		expect(shown(battleEffectAssets.snareSet.key)).toHaveLength(1);
	});

	it('a snare a free catch consumes during the wait is not left drawn under its spring', () => {
		const fight = openFight('wildwood-wolves-climb');
		const state = fight.state();
		state.nerve = 3;
		// Lirra's press owes no foe a blow, so a wolf caught during her wait is caught
		// for real, spring and coil at once — its snare must not linger as a picture.
		const wolf = state.foes[0]!;
		const trapSpot = theirs(1);
		state.traps.push({ spot: trapSpot, expiresAt: state.now + 10_000 });
		wolf.stage = 'run';
		wolf.stageStartedAt = state.now;
		wolf.stageEndsAt = state.now + 160;
		wolf.spot = trapSpot;
		wolf.lit = [trapSpot];

		tap(fight, actionKeys.callFirst);
		until(fight, () => wolf.stage === 'held');

		expect(shown(battleEffectAssets.snareSpring.key)).toHaveLength(1);
		expect(shown(battleEffectAssets.ropeCoilWolf.key)).toHaveLength(2);
		expect(shown(battleEffectAssets.snareSet.key)).toHaveLength(0);
	});
});

describe('the still opening', () => {
	it('waits for a fresh step: no snare, no call, and only order works before then', () => {
		const fight = openFight('wildwood-wolves-climb', undefined, { start: false });
		const state = fight.state();
		state.nerve = 3;

		play(fight, 300);
		expect(state.started).toBe(false);
		expect(state.now).toBe(0);
		expect(active().started).toBe(false);
		expect(active().lesson).toBeNull();

		tap(fight, actionKeys.snare);
		expect(state.snares).toBe(3);
		expect(state.traps).toHaveLength(0);

		tap(fight, actionKeys.callFirst);
		expect(state.nerve).toBe(3);
		hud.dispatch({ type: 'battle-call-ally', slot: 0 });
		expect(state.nerve).toBe(3);

		tap(fight, actionKeys.order);
		expect(state.allies[0]!.order).toBe('hero');
		expect(state.started).toBe(false);
		expect(state.now).toBe(0);

		// A direction held from the field is not a fresh press.
		cursorKeys.up.keydown(true);
		play(fight, 200);
		expect(state.started).toBe(false);
		cursorKeys.up.isDown = false;

		cursorKeys.up.keydown(false);
		play(fight, frameMs);
		cursorKeys.up.isDown = false;
		expect(state.started).toBe(true);
		expect(state.now).toBeGreaterThan(0);

		tap(fight, actionKeys.snare);
		expect(state.snares).toBe(2);
		tap(fight, actionKeys.callFirst);
		expect(state.nerve).toBe(0);
	});

	it('ignores OS auto-repeat keydowns of a key held from the field', () => {
		const fight = openFight('wildwood-wolves-climb', undefined, { start: false });
		const state = fight.state();

		cursorKeys.up.keydown(true);
		actionKeys.order.keydown(true);
		actionKeys.flee.keydown(true);
		play(fight, 300);

		expect(state.started).toBe(false);
		expect(state.now).toBe(0);
		expect(active().started).toBe(false);
		expect(active().lesson).toBeNull();
		expect(active().flee.status).toBe('idle');
		expect(state.allies[0]!.order).toBe('held');

		// Release and press again: only a fresh keydown starts the fight.
		cursorKeys.up.isDown = false;
		tap(fight, cursorKeys.up);
		expect(state.started).toBe(true);
		expect(state.now).toBeGreaterThan(0);
	});

	it('lets a flee start the still fight clock and return to the field', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('wildwood-wolves-mouth', undefined, {
			live: true,
			start: false
		});
		for (const foe of fight.state().foes) foe.readyAt = 99_999;

		tap(fight, actionKeys.flee);
		expect(fight.state().started).toBe(true);

		until(fight, () => fight.mock.scene.start.mock.calls.length > 0, 5_000);

		expect(fight.mock.scene.start).toHaveBeenCalledWith(
			WorldScene.key,
			expect.objectContaining({
				reason: 'battle-result',
				battleResult: expect.objectContaining({ outcome: 'fled' }),
				recentlyFled: { encounterId: 'wildwood-wolves-mouth' }
			})
		);
	});
});

describe('the fight sounds', () => {
	it('announces nerve-ready when a hold raises Nerve to 3 with an ally in the fight, and not alone', () => {
		const fight = openFight('wildwood-wolves-climb');
		fight.state().nerve = 2;

		catchWolf(fight);

		expect(fight.state().nerve).toBe(3);
		expect(sounds()).toContain('snare-spring');
		expect(sounds()).toContain('nerve-ready');

		const withAlly = sounds().length;
		const alone = openFight('wildwood-wolves-mouth');
		alone.state().nerve = 2;

		catchWolf(alone);

		expect(alone.state().nerve).toBe(3);
		expect(sounds().slice(withAlly)).toContain('snare-spring');
		expect(sounds().slice(withAlly)).not.toContain('nerve-ready');
	});

	it('keeps the sounds that are not fight events where they are', () => {
		const fight = openFight('wildwood-wolves-climb', withPotions);
		const state = fight.state();
		state.hero.hp = 10;

		tap(fight, actionKeys.heal);

		// The potion's heal is not a fight event; it still plays where it always did.
		expect(sounds()).toContain('heal');
		expect(sounds()).toContain('battle-start');
	});
});

describe('the shield, the enraged king and the captain', () => {
	it('stops hero spears on a raised shield with a Blocked popup, and hides it while down', () => {
		const fight = openFight('raid-soldiers-lane');
		const state = fight.state();

		expect(active().enemies.map((plate) => plate.shieldUp)).toEqual([true, true]);
		expect(marks(shieldBlue, 'strokePath')).toHaveLength(2);

		const before = state.foes[0]!.hp;
		landSpears(fight, 1, 'human-soldier:0');

		expect(state.foes[0]!.hp).toBe(before);
		expect(phaserState.textMarkers.some((label) => label.text === text('ui.battleBlocked'))).toBe(
			true
		);
		expect(active().enemies[0]!.blocked).toBe(true);
		// The shield's glance sounds; no UI sound doubles it.
		expect(sounds()).toContain('shield-glance');
		expect(sounds()).not.toContain('ui-select');
		// The cold steel spark sits on the soldier's shield: 26/76 px of depth scale
		// up-left of his feet (mockup 6's measurement).
		const soldier = standingPoint(state.foes[0]!.home);
		const [spark] = shown(battleEffectAssets.shieldBlock.key);
		expectAt(spark!, { x: soldier.x - 26 * soldier.scale, y: soldier.y - 76 * soldier.scale });
		expectPlacementOrigin(spark!, battleEffectAssets.shieldBlock);
		expect(spark!.scale).toBeCloseTo(0.6 * soldier.scale, 2);
		expect(spark!.played).toBe(battleEffectAssets.shieldBlock.key);

		for (const stage of ['recovery', 'held'] as const) {
			for (const foe of state.foes) {
				foe.stage = stage;
				foe.stageStartedAt = state.now;
				foe.stageEndsAt = state.now + 2_000;
				foe.lit = [];
			}
			play(fight, 210);

			expect(active().enemies.every((plate) => !plate.shieldUp)).toBe(true);
			expect(marks(shieldBlue, 'strokePath')).toHaveLength(0);
		}
	});

	it('carries the shield spark on the moving soldier it stopped', () => {
		const fight = openFight('raid-soldiers-lane');
		const fighterAt = () =>
			(
				fight.scene as unknown as {
					foes: Map<string, { at: { x: number; y: number; scale: number } }>;
				}
			).foes.get('human-soldier:0')!.at;
		const onShield = (point: { x: number; y: number; scale: number }) => ({
			x: point.x - 26 * point.scale,
			y: point.y - 76 * point.scale
		});

		// Wait for the soldier's real charge, then stop the run with a spear while
		// his picture is still gliding across.
		untilStage(fight, 0, 'run');
		landSpears(fight, 1, 'human-soldier:0');

		const spark = () => shown(battleEffectAssets.shieldBlock.key)[0];
		expect(spark()).toBeDefined();
		const xs = [spark()!.x];
		expectAt(spark()!, onShield(fighterAt()));

		// Frame after frame of the run, the spark has gone where he went and sits
		// on the shield of where he is now, not where he stood when it played.
		for (let frame = 0; frame < 8; frame += 1) {
			play(fight, frameMs);
			expectAt(spark()!, onShield(fighterAt()));
			xs.push(spark()!.x);
		}
		// And the spark really travelled: the soldier covered ground under it.
		expect(Math.min(...xs)).toBeLessThan(xs[0]! - 1);
	});

	it('enrages the Boar King at half health: roar, enraged colour and a second charge', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('boar-king');
		const state = fight.state();
		state.hero.hp = 200;
		state.hero.maxHp = 200;
		const boar = state.foes[0]!;
		const enrageTint = getBattleEnemyDefinition('boar-king').boss!.phaseTwoColor;
		boar.hp = 600;

		landSpears(fight, 1, boar.unitId);

		expect(boar.phase).toBe(2);
		// The rage sounds once — the drawing of it must not replay the roar.
		expect(sounds().filter((key) => key === 'boss-roar')).toHaveLength(1);
		expect(published.some((state) => state.status === text('status.bossEnraged'))).toBe(true);
		expect(
			imagesOf(battleEffectAssets.stunDust.key).some((image) => image.tint === enrageTint)
		).toBe(true);
		play(fight, 150);
		expect(foeSprite(0).tint).toBe(enrageTint);
		expect(active().enemies[0]!.enraged).toBe(true);

		until(fight, () => boar.stage === 'windup', 5_000);
		expect(boar.secondCharge).toBe(false);
		until(fight, () => boar.stage === 'run', 3_000);
		until(fight, () => boar.stage === 'windup' && boar.secondCharge, 5_000);
		expect(boar.secondCharge).toBe(true);
	});

	it('leaves the Sun-Crest Captain at 1 HP and lights all six spots for the finisher', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('sun-crest-captain', undefined, { live: true });
		const state = fight.state();
		const captain = state.foes[0]!;
		captain.hp = 10;

		landSpears(fight, 1, captain.unitId);

		expect(captain.hp).toBe(1);
		expect(active().enemies[0]).toMatchObject({ hp: 1, snareProof: true });

		state.hero.hp = 20;
		state.now = 24_990;
		until(fight, () => state.outcome === 'defeat');

		expect(state.outcome).toBe('defeat');
		expect(isFinished(fight)).toBe(true);
		// His last blow roars, once.
		expect(sounds().filter((key) => key === 'boss-roar')).toHaveLength(1);
		// The final active HUD state is published before the hold, with Grik down at 0 HP.
		expect(latest().hp).toBe(0);
		expect(latest().battle.phase).toBe('active');
		const captainTint = getBattleEnemyDefinition('sun-crest-captain').boss!.phaseTwoColor;
		expect(
			imagesOf(battleEffectAssets.stunDust.key).filter((image) => image.tint === captainTint)
		).toHaveLength(6);
		for (const spot of floorSpots.filter((spot) => spot.side === 'ours')) {
			expect(tileColors(floor(), spot)).toContain(floorColors.lit);
		}
		// The six-spot impact stays on screen during the hold; nothing fires or moves.
		expect(fight.mock.scene.start).not.toHaveBeenCalled();
		const frozenNow = state.now;
		const publishedCount = published.length;
		play(fight, finalImpactHoldMs - frameMs);
		expect(fight.mock.scene.start).not.toHaveBeenCalled();
		expect(state.now).toBe(frozenNow);
		expect(published).toHaveLength(publishedCount);
		expect(latest().hp).toBe(0);
		play(fight, frameMs);

		expect(fight.mock.scene.start).toHaveBeenCalledWith(
			WorldScene.key,
			expect.objectContaining({
				saveState: fight.data.payload.saveState,
				reason: 'battle-result',
				battleResult: expect.objectContaining({ outcome: 'defeat' })
			})
		);
		expect(latest().hp).toBe(0);
		expect(fight.mock.scene.start.mock.calls[0]![1]).not.toHaveProperty('recentlyFled');
		expect(published.every((state) => state.battle.phase === 'active')).toBe(true);
	});
});

describe('the effects of the design table', () => {
	it('springs the snare on its own spot and ropes the beast when it catches', () => {
		const fight = openFight();
		catchWolf(fight, cursorKeys.down);

		const [spring] = shown(battleEffectAssets.snareSpring.key);
		const at = standingPoint(start);
		expectAt(spring!, at);
		expectPlacementOrigin(spring!, battleEffectAssets.snareSpring);
		expect(spring!.scale).toBeCloseTo(0.75 * at.scale, 2);
		expect(spring!.played).toBe(battleEffectAssets.snareSpring.key);
		// And today's rope coil still rounds the beast, half behind and half in front.
		expect(shown(battleEffectAssets.ropeCoilWolf.key)).toHaveLength(2);
	});

	it('snaps as wide as its coil where the coil hung when a beast breaks free', () => {
		const fight = openFight();
		catchWolf(fight, cursorKeys.down);
		fight.state().foes[0]!.hp = 1_000;
		// The mock's coil picture is 200 px wide; the drawn coil is its scale times that.
		const coilWidth = shown(battleEffectAssets.ropeCoilWolf.key)[0]!.scale * 200;

		untilStage(fight, 0, 'return');

		// The break-free asks for its own sound.
		expect(sounds()).toContain('snare-break');
		const [snap] = shown(battleEffectAssets.snareSnap.key);
		// A held beast stands toward the front of its spot, where its coil hung.
		const hung = visitorPoint(start);
		expectAt(snap!, { x: hung.x, y: hung.y - 18 * hung.scale });
		expectPlacementOrigin(snap!, battleEffectAssets.snareSnap);
		expect(snap!.scale * battleEffectAssets.snareSnap.frameWidth).toBeCloseTo(coilWidth, 0);
		expect(snap!.played).toBe(battleEffectAssets.snareSnap.key);
	});

	it("snaps on the snare's own spot at the snare's size when the captain tears it", () => {
		const fight = openFight('sun-crest-captain');
		const scene = fight.scene as unknown as {
			handleEvents: (events: unknown[], sound: unknown) => void;
		};
		const at = standingPoint(start);

		scene.handleEvents(
			[{ type: 'snare-broken', unitId: 'sun-crest-captain:0', spot: start, heldBeast: false }],
			{ nerveBefore: fight.state().nerve, bigMoveLanding: false }
		);

		const [snap] = shown(battleEffectAssets.snareSnap.key);
		expectAt(snap!, at);
		expectPlacementOrigin(snap!, battleEffectAssets.snareSnap);
		expect(snap!.scale * battleEffectAssets.snareSnap.frameWidth).toBeCloseTo(
			battleEffectAssets.snareSet.frameWidth * 0.75 * at.scale,
			0
		);
		expect(snap!.played).toBe(battleEffectAssets.snareSnap.key);
	});

	it('sends the spit only over the last 200 ms of the wind-up, flying to the lit tile', () => {
		const fight = openFight('mistfen-toads-curve');
		// The design's 200 ms, pinned so the constant cannot drift with the test passing.
		expect(spitFlightMs).toBe(200);
		untilStage(fight, 0, 'windup');
		const [lit] = fight.state().foes[0]!.lit;
		const target = standingPoint(lit!);
		const distance = (image: { x: number; y: number }) =>
			Math.hypot(image.x - target.x, image.y - target.y);

		// Frame by frame: nothing flies until the last 200 ms, then it flies.
		for (;;) {
			const remaining = fight.state().foes[0]!.stageEndsAt - fight.state().now;
			expect(shown(battleEffectAssets.toadSpit.key)).toHaveLength(remaining > spitFlightMs ? 0 : 1);
			if (remaining <= spitFlightMs) break;
			play(fight, frameMs);
		}

		const [spit] = shown(battleEffectAssets.toadSpit.key);
		const early = distance(spit!);
		play(fight, frameMs);
		expect(distance(spit!)).toBeLessThan(early);
		expect(spit!.scale).toBeCloseTo(0.75 * standingPoint(theirs(2, 'back')).scale, 2);

		// At the strike it splashes on the lit tile, and the spit goes.
		untilStage(fight, 0, 'home');
		const [splash] = shown(battleEffectAssets.spitSplash.key);
		expect(splash).toBeDefined();
		expectAt(splash!, target);
		expectPlacementOrigin(splash!, battleEffectAssets.spitSplash);
		expect(shown(battleEffectAssets.toadSpit.key)).toHaveLength(0);
	});

	it("a landing toad's spit ends when its live strike splashes, not when the blow lands", () => {
		const fight = openFight('mistfen-toads-curve');
		const state = fight.state();
		state.nerve = 3;
		// Drogg fights here in place of Lirra, so the press queues the whole pack behind
		// its blow; the toad survives the rain until after the wait.
		state.allies[0]!.allyId = 'drogg';
		const toad = state.foes[0]!;
		toad.hp = 100;
		toad.hpFloor = 0;
		untilStage(fight, 0, 'windup');
		// Its strike fires about 90 ms into the 180 ms landing wait.
		toad.stageEndsAt = state.now + 100;

		tap(fight, actionKeys.callFirst);

		// The strike is free: the splash shows during the wait, the landing still pending…
		until(fight, () => shown(battleEffectAssets.spitSplash.key).length > 0);
		expect(landingPending(fight)).toBe(true);
		expect(shown(battleEffectAssets.spitSplash.key)).toHaveLength(1);
		// …and the spit is gone with it: the live strike, not the frozen wind-up,
		// ends the flight.
		expect(shown(battleEffectAssets.toadSpit.key)).toHaveLength(0);
	});

	it("takes a toad's spit with it when the toad dies mid-flight, and plays no splash", () => {
		const fight = openFight('mistfen-toads-curve');
		untilStage(fight, 0, 'windup');
		until(fight, () => fight.state().foes[0]!.stageEndsAt - fight.state().now <= spitFlightMs);
		expect(shown(battleEffectAssets.toadSpit.key)).toHaveLength(1);

		// The volley fells the toad with its spit still in the air.
		landSpears(fight, 13, 'mist-toad:0');

		expect(shown(battleEffectAssets.toadSpit.key)).toHaveLength(0);
		play(fight, 300);
		expect(shown(battleEffectAssets.spitSplash.key)).toHaveLength(0);
	});

	it("points Drogg's arrow along its flight and spins Borak's axe over", () => {
		const fight = openFight('dream-wolf');
		const state = fight.state();

		until(fight, () => state.shots.some((shot) => shot.allyId === 'drogg'));
		const [arrow] = shown(battleEffectAssets.arrow.key);
		const hand = handPointOf('drogg', state.allies[0]!.spot);
		const target = standingPoint(state.foes[0]!.home);
		const end = { x: target.x, y: target.y - 55 * target.scale };
		expectAt(arrow!, hand);
		expect(arrow!.rotation).toBeCloseTo(Math.atan2(end.y - hand.y, end.x - hand.x), 1);

		// The axe may already be on the wing with the arrow: firstShown catches its
		// first drawn frame either way, before another play moves it.
		const axe = firstShown(fight, battleEffectAssets.throwingAxe.key);
		expectAt(axe, handPointOf('borak', state.allies[1]!.spot));
		const firstTurn = axe.rotation;
		play(fight, frameMs);
		expect(axe.rotation).not.toBe(firstTurn);
		play(fight, frameMs);
		expect(axe.rotation).not.toBe(firstTurn);

		// The third ally's pouch leaves her own hand and spins over too.
		const climb = openFight('wildwood-wolves-climb');
		const pouch = firstShown(climb, battleEffectAssets.herbPouch.key);
		expectAt(pouch, handPointOf('lirra', climb.state().allies[0]!.spot));
		const pouchTurn = pouch.rotation;
		play(climb, frameMs);
		expect(pouch.rotation).not.toBe(pouchTurn);
	});

	it('rains three arrow-strikes on every living foe, a moment apart', () => {
		const fight = openFight('silverpine-wolves-bridge');
		const state = fight.state();
		state.nerve = 3;
		const strikes = () => imagesOf(battleEffectAssets.arrowStrike.key);

		tap(fight, actionKeys.callFirst);

		// Frame by frame up to the blow: no arrows yet.
		for (let elapsed = frameMs; elapsed < 200 - 2 * frameMs; elapsed += frameMs) {
			play(fight, frameMs);
			expect(strikes()).toHaveLength(0);
		}
		play(fight, 2 * frameMs);

		// The landing lands: one strike per living foe, one spread left of its spot
		// (the first volley straddles left; see the spread test below).
		expect(strikes()).toHaveLength(3);
		for (const foe of state.foes) {
			const at = standingPoint(foe.home);
			expect(
				strikes().filter(
					(image) => Math.abs(image.x - (at.x - 34 * at.scale)) < 3 && Math.abs(image.y - at.y) < 3
				).length
			).toBe(1);
		}
		expect(strikes()[0]!.played).toBe(battleEffectAssets.arrowStrike.key);
		expectPlacementOrigin(strikes()[0]!, battleEffectAssets.arrowStrike);

		play(fight, 80);
		expect(strikes()).toHaveLength(6);
		play(fight, 80);
		expect(strikes()).toHaveLength(9);
		play(fight, 200);
		expect(strikes()).toHaveLength(9);
	});

	it("lays each foe's three volleys a spread apart, straddling its standing point", () => {
		const fight = openFight('silverpine-wolves-bridge');
		const state = fight.state();
		state.nerve = 3;
		const strikes = () => imagesOf(battleEffectAssets.arrowStrike.key);
		const volleyXs = (foe: (typeof state.foes)[number]) => {
			const at = standingPoint(foe.home);
			return strikes()
				.filter((image) => Math.abs(image.y - at.y) < 3)
				.map((image) => image.x)
				.sort((a, b) => a - b);
		};

		tap(fight, actionKeys.callFirst);

		// Frame by frame up to the blow: no arrows yet.
		for (let elapsed = frameMs; elapsed < 200 - 2 * frameMs; elapsed += frameMs) {
			play(fight, frameMs);
			expect(strikes()).toHaveLength(0);
		}
		play(fight, 2 * frameMs);

		// The first volley: one strike per foe, one spread (34 px × depth) left.
		expect(strikes()).toHaveLength(3);
		for (const foe of state.foes) {
			const at = standingPoint(foe.home);
			const [x] = volleyXs(foe);
			expect(volleyXs(foe)).toHaveLength(1);
			expect(Math.abs(x! - (at.x - 34 * at.scale))).toBeLessThan(3);
		}

		play(fight, 80);
		play(fight, 80);

		// All three volleys: three distinct x per foe — left flank, on it, right
		// flank — centred on its standing point, 68 px × depth across (mockup 5:
		// ≈45 px on the far lane, ≈62 on the near one).
		for (const foe of state.foes) {
			const at = standingPoint(foe.home);
			const x = volleyXs(foe);
			expect(x).toHaveLength(3);
			expect(new Set(x).size).toBe(3);
			expect(Math.abs(x[0]! - (at.x - 34 * at.scale))).toBeLessThan(3);
			expect(Math.abs(x[1]! - at.x)).toBeLessThan(3);
			expect(Math.abs(x[2]! - (at.x + 34 * at.scale))).toBeLessThan(3);
		}
		expect(strikes()).toHaveLength(9);
	});
});

describe('the stage painting', () => {
	// The ticket's stage groups: which fights play on which painting.
	const stages = {
		wildwood: [
			'dream-wolf',
			'wildwood-wolves-mouth',
			'wildwood-wolves-climb',
			'wildwood-wolves-crossing',
			'wildwood-wolves-cave',
			'thornback-boar'
		],
		mistfen: [
			'mistfen-toads-entry',
			'mistfen-toads-curve',
			'mistfen-toads-reeds',
			'mistfen-toads-pool',
			'mistfen-toads-gate'
		],
		silverpine: [
			'silverpine-wolves-corridor',
			'silverpine-wolves-bridge',
			'silverpine-wolves-falls',
			'silverpine-wolves-terrace',
			'boar-king'
		],
		sundrop: [
			'raid-soldiers-lane',
			'raid-soldiers-street',
			'raid-soldiers-forge',
			'sun-crest-captain'
		],
		tunnel: ['threshold-crawlers', 'core-crawlers']
	} as const satisfies Record<string, readonly RankEncounterId[]>;

	it('assigns every one of the 22 encounters a stage', () => {
		expect(Object.values(stages).flat()).toEqual([...rankEncounterIds]);
	});

	it.each(Object.keys(stages) as (keyof typeof stages)[])(
		'paints the %s fights with the one cut and only the dream graded',
		(stage) => {
			for (const fightId of stages[stage]) {
				phaserState.reset();
				openFight(fightId);
				const { key } = battleStageAssets[stage];
				const sky = framed('rank-sky')[0]!;
				const ground = framed('rank-ground')[0]!;

				expect(sky.texture, fightId).toBe(key);
				expect(ground.texture, fightId).toBe(key);
				// The single cut of the 2560x1440 painting: scenery above row 590, ground below.
				expect(phaserState.textureMock.add, fightId).toHaveBeenCalledWith(
					'rank-sky',
					0,
					0,
					0,
					2560,
					590
				);
				expect(phaserState.textureMock.add, fightId).toHaveBeenCalledWith(
					'rank-ground',
					0,
					0,
					590,
					2560,
					850
				);
				if (fightId === 'dream-wolf') {
					expect(sky.colorMatrix, fightId).toEqual([...dreamLight]);
					expect(ground.colorMatrix, fightId).toEqual([...dreamLight]);
				} else {
					expect(sky.colorMatrix, fightId).toBeNull();
					expect(ground.colorMatrix, fightId).toBeNull();
				}
			}
		}
	);

	it('refuses an unknown encounter when the fight starts', () => {
		const scene = new RankBattleScene();
		const data: RankBattleStartData = {
			fightId: 'not-a-pack',
			payload: createRankTestPayload('wildwood-wolves-mouth'),
			throwaway: true
		};

		expect(() => scene.create(data)).toThrow('not-a-pack');
	});
});

describe('returning to the field', () => {
	it('shows a live victory summary and returns with the result on Continue after the hold', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('wildwood-wolves-mouth', undefined, { live: true });
		win(fight);

		expect(latest().battle).toMatchObject({
			phase: 'summary',
			summary: { outcome: 'victory', enemiesDefeated: 2 }
		});
		expect(fight.mock.scene.start).not.toHaveBeenCalled();

		fight.mock.time.now += summaryHoldMs;
		hud.dispatch({ type: 'dismiss-battle-summary' });

		expect(fight.mock.scene.restart).not.toHaveBeenCalled();
		expect(fight.mock.scene.start).toHaveBeenCalledOnce();
		const [key, data] = fight.mock.scene.start.mock.calls[0]!;
		expect(key).toBe(WorldScene.key);
		expect(data).toMatchObject({
			saveState: fight.data.payload.saveState,
			reason: 'battle-result',
			battleResult: expect.objectContaining({
				outcome: 'victory',
				sourceEncounterId: 'wildwood-wolves-mouth'
			})
		});
		expect(data).not.toHaveProperty('recentlyFled');
	});

	it('queues only one field transition when Continue arrives twice', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('wildwood-wolves-mouth', undefined, { live: true });
		win(fight);
		fight.mock.time.now += summaryHoldMs;

		hud.dispatch({ type: 'dismiss-battle-summary' });
		hud.dispatch({ type: 'dismiss-battle-summary' });

		expect(fight.mock.scene.start).toHaveBeenCalledOnce();
	});

	it('lets Continue retry when starting the field throws', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('wildwood-wolves-mouth', undefined, { live: true });
		win(fight);
		fight.mock.time.now += summaryHoldMs;
		fight.mock.scene.start.mockImplementationOnce(() => {
			throw new Error('field busy');
		});

		const continueCommand = (
			fight.scene as unknown as { handleHudCommand: (command: HudCommand) => void }
		).handleHudCommand.bind(fight.scene);
		expect(() => continueCommand({ type: 'dismiss-battle-summary' })).toThrow('field busy');
		continueCommand({ type: 'dismiss-battle-summary' });

		expect(fight.mock.scene.start).toHaveBeenCalledTimes(2);
	});

	it('keeps a drunk potion spent in the returned result', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('wildwood-wolves-mouth', withPotions, { live: true });
		fight.state().hero.hp = 5;

		hud.dispatch({ type: 'heal' });
		expect(active().heals).toBe(2);
		win(fight);
		fight.mock.time.now += summaryHoldMs;
		hud.dispatch({ type: 'dismiss-battle-summary' });

		const [, data] = fight.mock.scene.start.mock.calls[0]!;
		expect(data).toMatchObject({
			battleResult: {
				inventory: { stacks: [{ itemId: 'field-potion', quantity: 2 }] }
			}
		});
	});

	it('returns with a defeat result after the summary when Grik falls', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('wildwood-wolves-mouth', undefined, { live: true });
		fight.state().hero.hp = 1;

		until(fight, () => fight.state().outcome === 'defeat');

		expect(latest().battle.phase).toBe('summary');
		expect(fight.mock.scene.start).not.toHaveBeenCalled();
		fight.mock.time.now += summaryHoldMs;
		hud.dispatch({ type: 'dismiss-battle-summary' });

		expect(fight.mock.scene.start).toHaveBeenCalledWith(
			WorldScene.key,
			expect.objectContaining({
				saveState: fight.data.payload.saveState,
				reason: 'battle-result',
				battleResult: expect.objectContaining({ outcome: 'defeat' })
			})
		);
		expect(fight.mock.scene.start.mock.calls[0]![1]).not.toHaveProperty('recentlyFled');
	});

	it('returns after the final hold when Grik flees, marking the encounter as recently fled', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('wildwood-wolves-mouth', undefined, { live: true });
		// Nothing winds up, so the flee channel is not broken off before it completes.
		for (const foe of fight.state().foes) foe.readyAt = 99_999;
		fight.state().hero.hp = 7;

		tap(fight, actionKeys.flee);
		until(fight, () => isFinished(fight), 5_000);

		expect(latest().hp).toBe(7);
		expect(latest().battle.phase).toBe('active');
		expect(fight.mock.scene.restart).not.toHaveBeenCalled();
		expect(fight.mock.scene.start).not.toHaveBeenCalled();
		play(fight, finalImpactHoldMs - frameMs);
		expect(fight.mock.scene.start).not.toHaveBeenCalled();
		expect(latest().hp).toBe(7);
		play(fight, frameMs);
		expect(fight.mock.scene.start).toHaveBeenCalledWith(
			WorldScene.key,
			expect.objectContaining({
				saveState: fight.data.payload.saveState,
				reason: 'battle-result',
				battleResult: expect.objectContaining({ outcome: 'fled' }),
				recentlyFled: { encounterId: 'wildwood-wolves-mouth' }
			})
		);
		expect(published.every((state) => state.battle.phase === 'active')).toBe(true);
	});

	it.each(['victory', 'defeat', 'fled'] as const)(
		'returns a faced fight on %s with no summary and never marks it fled',
		(outcome) => {
			vi.spyOn(console, 'info').mockImplementation(() => {});
			const fight = openFight('dream-wolf', undefined, { live: true });
			const state = fight.state();

			if (outcome === 'victory') win(fight);
			if (outcome === 'defeat') {
				state.hero.hp = 1;
				until(fight, () => state.outcome === 'defeat');
			}
			if (outcome === 'fled') {
				for (const foe of state.foes) foe.readyAt = 99_999;
				state.hero.hp = 5;
				tap(fight, actionKeys.flee);
				until(fight, () => isFinished(fight), 5_000);
			}

			expect(isFinished(fight)).toBe(true);
			expect(latest().battle.phase).toBe('active');
			expect(latest().hp).toBe(state.hero.hp);
			expect(latest().maxHp).toBe(state.hero.maxHp);
			if (outcome === 'defeat') expect(latest().hp).toBe(0);
			expect(fight.mock.scene.start).not.toHaveBeenCalled();
			play(fight, finalImpactHoldMs - frameMs);
			expect(fight.mock.scene.start).not.toHaveBeenCalled();
			expect(latest().hp).toBe(state.hero.hp);
			play(fight, frameMs);

			expect(published.every((pub) => pub.battle.phase === 'active')).toBe(true);
			expect(fight.mock.scene.start).toHaveBeenCalledWith(
				WorldScene.key,
				expect.objectContaining({
					saveState: fight.data.payload.saveState,
					reason: 'battle-result',
					battleResult: expect.objectContaining({ outcome })
				})
			);
			expect(fight.mock.scene.start.mock.calls[0]![1]).not.toHaveProperty('recentlyFled');
		}
	);

	it.each(['drogg', 'borak'] as const)(
		'holds a live faced fight after a lethal %s big move, then returns with the result',
		(ally) => {
			vi.spyOn(console, 'info').mockImplementation(() => {});
			const fight = openFight('dream-wolf', undefined, { live: true });
			const state = fight.state();
			state.foes[0]!.hp = 20;
			state.foes[0]!.hpFloor = 0;
			state.nerve = 3;

			tap(fight, ally === 'drogg' ? actionKeys.callFirst : actionKeys.callSecond);

			expect(state.outcome).toBe('victory');
			// The fight is decided at the press, but the blow and the end are two moments.
			expect(isFinished(fight)).toBe(false);
			expect(latest().battle.phase).toBe('active');
			expect(latest().hp).toBe(state.hero.hp);
			expect(fight.mock.scene.start).not.toHaveBeenCalled();

			play(fight, 200);

			// The blow lands, and the fight still holds its last picture.
			expect(isFinished(fight)).toBe(false);
			if (ally === 'drogg') {
				expect(imagesOf(battleEffectAssets.arrowStrike.key)).toHaveLength(1);
			} else {
				expect(imagesOf(battleEffectAssets.stunDust.key).some((image) => image.tint === gold)).toBe(
					true
				);
			}

			// The scene is frozen during the hold: commands, keys and hits do nothing.
			expect(fight.mock.scene.start).not.toHaveBeenCalled();
			const frozenNow = state.now;
			const frozenSpot = { ...state.hero.spot };
			const frozenHp = state.hero.hp;
			const frozenNerve = state.nerve;
			const publishedCount = published.length;
			hud.dispatch({ type: 'heal' });
			hud.dispatch({ type: 'battle-call-ally', slot: 0 });
			cursorKeys.up.justDown = true;
			play(fight, finalImpactHoldMs - 3 * frameMs);
			expect(fight.mock.scene.start).not.toHaveBeenCalled();
			expect(state.now).toBe(frozenNow);
			expect(state.hero.spot).toEqual(frozenSpot);
			expect(state.hero.hp).toBe(frozenHp);
			expect(state.nerve).toBe(frozenNerve);
			expect(published).toHaveLength(publishedCount);
			play(fight, frameMs);

			expect(fight.mock.scene.restart).not.toHaveBeenCalled();
			expect(fight.mock.scene.start).toHaveBeenCalledTimes(1);
			expect(fight.mock.scene.start).toHaveBeenCalledWith(
				WorldScene.key,
				expect.objectContaining({
					saveState: fight.data.payload.saveState,
					reason: 'battle-result',
					battleResult: expect.objectContaining({ outcome: 'victory' })
				})
			);
			expect(fight.mock.scene.start.mock.calls[0]![1]).not.toHaveProperty('recentlyFled');
			expect(published.every((pub) => pub.battle.phase === 'active')).toBe(true);
			expect(phaserState.playerMarker.x).toBeCloseTo(standingPoint(frozenSpot).x);
		}
	);

	it('restarts a throwaway fight in place without starting the field or touching its save copy', () => {
		vi.spyOn(console, 'info').mockImplementation(() => {});
		const fight = openFight('wildwood-wolves-mouth', withPotions);
		const save = structuredClone(fight.data.payload.saveState);
		win(fight);

		expect(latest().battle.phase).toBe('summary');
		fight.mock.time.now += summaryHoldMs;
		hud.dispatch({ type: 'dismiss-battle-summary' });

		expect(fight.mock.scene.restart).toHaveBeenCalledExactlyOnceWith(fight.data);
		expect(fight.mock.scene.start).not.toHaveBeenCalled();
		expect(fight.data.payload.saveState).toEqual(save);
	});
});
