import type { Direction } from '$lib/game/core/types';

export const starterPackAsset = {
	key: 'starter-pack',
	path: '/game/assets/starter-pack.png',
	frames: {
		hero: { x: 90, y: 80, w: 235, h: 280 },
		slimeScout: { x: 355, y: 115, w: 250, h: 190 },
		ruinsWarden: { x: 675, y: 30, w: 430, h: 360 },
		healFlask: { x: 1210, y: 145, w: 150, h: 215 },
		// Ground tiles (grass/path/ruinsFloor/stoneWall) live in terrainTilesAsset.
		// doorwayTile is the default doorway transition marker rendered by
		// `renderTransitions` (`phaser/world/content.ts`) for any transition without a `stair` marker.
		// encounterTile is currently unreferenced (no renderer consumes it).
		doorwayTile: { x: 1020, y: 470, w: 230, h: 220 },
		encounterTile: { x: 1280, y: 470, w: 220, h: 220 },
		hudFrame: { x: 20, y: 790, w: 500, h: 210 },
		hpIcon: { x: 555, y: 800, w: 150, h: 150 },
		xpIcon: { x: 725, y: 790, w: 165, h: 165 },
		titleBadge: { x: 1050, y: 780, w: 440, h: 190 }
	}
} as const;

export type StarterPackFrameName = keyof typeof starterPackAsset.frames;

export const terrainTilesAsset = {
	key: 'terrain-tiles',
	path: '/game/assets/terrain-tiles.png',
	cellWidth: 256,
	cellHeight: 256,
	columns: 10,
	rows: 1,
	frames: {
		grassTile: { x: 0, y: 0, w: 256, h: 256 },
		pathTile: { x: 256, y: 0, w: 256, h: 256 },
		ruinsFloorTile: { x: 512, y: 0, w: 256, h: 256 },
		stoneWallTile: { x: 768, y: 0, w: 256, h: 256 },
		seaTile: { x: 1_024, y: 0, w: 256, h: 256 },
		sandTile: { x: 1_280, y: 0, w: 256, h: 256 },
		marshMudTile: { x: 1_536, y: 0, w: 256, h: 256 },
		autumnLeafTile: { x: 1_792, y: 0, w: 256, h: 256 },
		cobblestoneTile: { x: 2_048, y: 0, w: 256, h: 256 },
		plazaStoneTile: { x: 2_304, y: 0, w: 256, h: 256 }
	}
} as const;

export type TerrainTileFrameName = keyof typeof terrainTilesAsset.frames;

/**
 * Canonical left-to-right order of terrain tile frames.  MUST match
 * `Object.keys(terrainTilesAsset.frames)` and the index positions used by
 * `WorldTerrain.ensureTilesetTexture` (`phaser/world/terrain.ts`) when building the runtime
 * tileset canvas.
 */
export const terrainFrameOrder: TerrainTileFrameName[] = [
	'grassTile',
	'pathTile',
	'ruinsFloorTile',
	'stoneWallTile',
	'seaTile',
	'sandTile',
	'marshMudTile',
	'autumnLeafTile',
	'cobblestoneTile',
	'plazaStoneTile'
];

/** The five stage paintings behind the two-squad battle; keys mirror `rankStages`. */
export const battleStageAssets = {
	wildwood: {
		key: 'battle-stage-wildwood',
		path: '/game/assets/battle-stages/wildwood.jpg',
		width: 2560,
		height: 1440
	},
	mistfen: {
		key: 'battle-stage-mistfen',
		path: '/game/assets/battle-stages/mistfen.jpg',
		width: 2560,
		height: 1440
	},
	silverpine: {
		key: 'battle-stage-silverpine',
		path: '/game/assets/battle-stages/silverpine.jpg',
		width: 2560,
		height: 1440
	},
	sundrop: {
		key: 'battle-stage-sundrop',
		path: '/game/assets/battle-stages/sundrop.jpg',
		width: 2560,
		height: 1440
	},
	tunnel: {
		key: 'battle-stage-tunnel',
		path: '/game/assets/battle-stages/tunnel.jpg',
		width: 2560,
		height: 1440
	}
} as const;

export type BattleStageId = keyof typeof battleStageAssets;

export interface RegionalBackgroundPreloadAsset {
	readonly key: string;
	readonly path: string;
}

export const regionalBackgroundAssets: readonly RegionalBackgroundPreloadAsset[] = [];

/** Circular plate art for the Heroic battle HUD enemy plates, one per enemy id. */
export function getEnemyPlateArtPath(enemyId: string): string {
	return `/game/assets/heroic-ui/enemies/${enemyId}.png`;
}

export const interiorPropAsset = {
	key: 'interior-props',
	path: '/game/assets/interior-props.png',
	cellWidth: 128,
	cellHeight: 128,
	columns: 4,
	rows: 4,
	frames: {
		bed: { x: 0, y: 0, w: 128, h: 128 },
		table: { x: 128, y: 0, w: 128, h: 128 },
		bench: { x: 256, y: 0, w: 128, h: 128 },
		bookshelf: { x: 384, y: 0, w: 128, h: 128 },
		shopCounter: { x: 0, y: 128, w: 128, h: 128 },
		noticeBoard: { x: 128, y: 128, w: 128, h: 128 },
		rug: { x: 256, y: 128, w: 128, h: 128 },
		crateStack: { x: 384, y: 128, w: 128, h: 128 },
		barrel: { x: 0, y: 256, w: 128, h: 128 },
		displayShelf: { x: 128, y: 256, w: 128, h: 128 },
		papers: { x: 256, y: 256, w: 128, h: 128 },
		weaponRack: { x: 384, y: 256, w: 128, h: 128 },
		hearthLamp: { x: 0, y: 384, w: 128, h: 128 },
		plant: { x: 128, y: 384, w: 128, h: 128 }
	}
} as const;

export type InteriorPropFrameName = keyof typeof interiorPropAsset.frames;

export const environmentDressingAsset = {
	key: 'environment-dressing',
	path: '/game/assets/environment-dressing.png',
	cellWidth: 96,
	cellHeight: 96,
	columns: 4,
	frames: {
		ruinWall: { x: 0, y: 96, w: 96, h: 96 },
		futureGate: { x: 96, y: 96, w: 96, h: 96 },
		stoneStair: { x: 192, y: 96, w: 96, h: 96 }
	}
} as const;

export type EnvironmentDressingFrameName = keyof typeof environmentDressingAsset.frames;

export const npcPackAsset = {
	key: 'npc-pack',
	path: '/game/assets/npc-pack.png',
	cellWidth: 96,
	cellHeight: 96,
	columns: 13,
	rows: 1,
	frames: {
		// Grik's family, then the generic Sundrop goblin villagers.
		borakNpc: { x: 0, y: 0, w: 96, h: 96 },
		droggNpc: { x: 96, y: 0, w: 96, h: 96 },
		mottNpc: { x: 192, y: 0, w: 96, h: 96 },
		tikkaNpc: { x: 288, y: 0, w: 96, h: 96 },
		lirraNpc: { x: 384, y: 0, w: 96, h: 96 },
		miraItemShopNpc: { x: 480, y: 0, w: 96, h: 96 },
		quartermasterNpc: { x: 576, y: 0, w: 96, h: 96 },
		guildMasterNpc: { x: 672, y: 0, w: 96, h: 96 },
		fisherNpc: { x: 768, y: 0, w: 96, h: 96 },
		travelerNpc: { x: 864, y: 0, w: 96, h: 96 },
		pilgrimNpc: { x: 960, y: 0, w: 96, h: 96 },
		woodcutterNpc: { x: 1_056, y: 0, w: 96, h: 96 },
		crierNpc: { x: 1_152, y: 0, w: 96, h: 96 }
	}
} as const;

export type NpcPackFrameName = keyof typeof npcPackAsset.frames;
export type NpcFrameName = StarterPackFrameName | NpcPackFrameName;

export function isNpcPackFrameName(frameName: NpcFrameName): frameName is NpcPackFrameName {
	return frameName in npcPackAsset.frames;
}

export const actorAnimationKeys = ['idle', 'walk', 'attack', 'dead'] as const;
export type ActorAnimationKey = (typeof actorAnimationKeys)[number];

export const actorAnimationIds = [
	'hero',
	'forestWolf',
	'mistToad',
	'thornbackBoar',
	'boarKing',
	'tunnelCrawler',
	'humanSoldier',
	'sunCrestCaptain'
] as const;
export type ActorAnimationId = (typeof actorAnimationIds)[number];

type AnimationFrameName = `${ActorAnimationId}${Capitalize<ActorAnimationKey>}${number}`;

type AnimationFrame = {
	x: number;
	y: number;
	w: number;
	h: number;
};

type ActorAnimationClip = {
	key: `${ActorAnimationId}-${ActorAnimationKey}`;
	frames: AnimationFrameName[];
	frameRate: number;
	repeat: number;
};

type ActorAnimationAsset = {
	id: ActorAnimationId;
	displaySize: { width: number; height: number };
	clips: Record<ActorAnimationKey, ActorAnimationClip>;
	groundContactY: Record<string, number>;
};

type GroundContacts = Record<ActorAnimationKey, readonly [number, number, number, number]>;

const animationCellSize = 192;
const animationFrameCount = 4;
/** Each actor owns a 4x4 block (rows: idle, walk, attack, dead); blocks tile 4 per row. */
const animationBlockColumns = 4;
const animationBlockSize = animationCellSize * animationFrameCount;

function capitalizeAnimationKey(key: ActorAnimationKey): Capitalize<ActorAnimationKey> {
	return `${key[0]!.toUpperCase()}${key.slice(1)}` as Capitalize<ActorAnimationKey>;
}

function buildAnimationFrames(): Record<AnimationFrameName, AnimationFrame> {
	return Object.fromEntries(
		actorAnimationIds.flatMap((actorId, block) =>
			actorAnimationKeys.flatMap((clip, row) =>
				Array.from({ length: animationFrameCount }, (_, column) => [
					`${actorId}${capitalizeAnimationKey(clip)}${column}`,
					{
						x: (block % animationBlockColumns) * animationBlockSize + column * animationCellSize,
						y:
							Math.floor(block / animationBlockColumns) * animationBlockSize +
							row * animationCellSize,
						w: animationCellSize,
						h: animationCellSize
					}
				])
			)
		)
	) as Record<AnimationFrameName, AnimationFrame>;
}

const frameRateByClip: Record<ActorAnimationKey, number> = {
	idle: 3,
	walk: 6,
	attack: 10,
	dead: 8
};
const repeatByClip: Record<ActorAnimationKey, number> = {
	idle: -1,
	walk: -1,
	attack: 0,
	dead: 0
};

function buildClip(actorId: ActorAnimationId, clip: ActorAnimationKey): ActorAnimationClip {
	return {
		key: `${actorId}-${clip}`,
		frames: Array.from(
			{ length: animationFrameCount },
			(_, index) => `${actorId}${capitalizeAnimationKey(clip)}${index}` as AnimationFrameName
		),
		frameRate: frameRateByClip[clip],
		repeat: repeatByClip[clip]
	};
}

function buildActorAnimationAsset(
	id: ActorAnimationId,
	displaySize: ActorAnimationAsset['displaySize'],
	groundContacts: GroundContacts
): ActorAnimationAsset {
	return {
		id,
		displaySize,
		groundContactY: Object.fromEntries(
			actorAnimationKeys.flatMap((clip) =>
				groundContacts[clip].map((y, index) => [`${id}${capitalizeAnimationKey(clip)}${index}`, y])
			)
		),
		clips: {
			idle: buildClip(id, 'idle'),
			walk: buildClip(id, 'walk'),
			attack: buildClip(id, 'attack'),
			dead: buildClip(id, 'dead')
		}
	};
}

/**
 * One battle-effect strip: everything the loader, the animations and the drawing
 * read — the cell size, the frame count, the strip's animation speed, where the
 * picture sits on the battle spot (cell pixels, from the art brief), and the
 * drawn size as a fraction of the file.
 */
export interface BattleEffectStrip {
	readonly key: string;
	readonly path: string;
	readonly frameWidth: number;
	readonly frameHeight: number;
	/** Frames in the one-row strip. */
	readonly frames: number;
	/** Animation speed in frames per second; single frames never animate. */
	readonly frameRate: number;
	/** The placement point on the battle spot, in cell pixels. */
	readonly placement: { x: number; y: number };
	/** Drawn width as a fraction of the file; null when drawn to a target width. */
	readonly drawnScale: number | null;
}

/**
 * Effect art shared by the two-squad battle: the original pictures in the
 * DVC-managed `snare-battle` directory, and the placed effects of the design's
 * table in `battle-effects`. Every strip carries its cell size, frame count,
 * speed, placement point (from the art brief; the cell centre where it gives
 * none) and drawn scale (from the plan's starting sizes; snap is drawn to the
 * target width instead, so it carries null).
 */
export const battleEffectAssets = {
	ropeCoilWolf: {
		key: 'snare-rope-coil-wolf',
		path: '/game/assets/snare-battle/rope-coil-wolf.png'
	},
	ropeCoilBoar: {
		key: 'snare-rope-coil-boar',
		path: '/game/assets/snare-battle/rope-coil-boar.png'
	},
	spear: { key: 'snare-spear', path: '/game/assets/snare-battle/spear.png' },
	hitSpark: {
		key: 'snare-hit-spark',
		path: '/game/assets/snare-battle/hit-spark.png',
		frameWidth: 96,
		frameHeight: 96,
		frames: 4,
		frameRate: 24
	},
	backHitSpark: {
		key: 'snare-back-hit-spark',
		path: '/game/assets/snare-battle/back-hit-spark.png',
		frameWidth: 160,
		frameHeight: 160,
		frames: 4,
		frameRate: 24
	},
	stunDust: {
		key: 'snare-stun-dust',
		path: '/game/assets/snare-battle/stun-dust.png',
		frameWidth: 192,
		frameHeight: 128,
		frames: 4,
		frameRate: 12
	},
	snareSet: {
		key: 'battle-effect-snare-set',
		path: '/game/assets/battle-effects/snare-set.png',
		frameWidth: 320,
		frameHeight: 144,
		frames: 1,
		frameRate: 24,
		placement: { x: 124, y: 84 },
		drawnScale: 0.75
	},
	snareSpring: {
		key: 'battle-effect-snare-spring',
		path: '/game/assets/battle-effects/snare-spring.png',
		frameWidth: 320,
		frameHeight: 240,
		frames: 4,
		frameRate: 24,
		placement: { x: 124, y: 180 },
		drawnScale: 0.75
	},
	snareSnap: {
		key: 'battle-effect-snare-snap',
		path: '/game/assets/battle-effects/snare-snap.png',
		frameWidth: 320,
		frameHeight: 240,
		frames: 4,
		frameRate: 24,
		placement: { x: 160, y: 120 },
		drawnScale: null
	},
	toadSpit: {
		key: 'battle-effect-toad-spit',
		path: '/game/assets/battle-effects/toad-spit.png',
		frameWidth: 96,
		frameHeight: 96,
		frames: 1,
		frameRate: 24,
		placement: { x: 48, y: 48 },
		drawnScale: 0.75
	},
	spitSplash: {
		key: 'battle-effect-spit-splash',
		path: '/game/assets/battle-effects/spit-splash.png',
		frameWidth: 256,
		frameHeight: 192,
		frames: 4,
		frameRate: 12,
		placement: { x: 128, y: 180 },
		drawnScale: 0.75
	},
	arrow: {
		key: 'battle-effect-arrow',
		path: '/game/assets/battle-effects/arrow.png',
		frameWidth: 96,
		frameHeight: 24,
		frames: 1,
		frameRate: 24,
		placement: { x: 48, y: 12 },
		drawnScale: 0.75
	},
	throwingAxe: {
		key: 'battle-effect-throwing-axe',
		path: '/game/assets/battle-effects/throwing-axe.png',
		frameWidth: 96,
		frameHeight: 96,
		frames: 1,
		frameRate: 24,
		placement: { x: 48, y: 48 },
		drawnScale: 0.5
	},
	herbPouch: {
		key: 'battle-effect-herb-pouch',
		path: '/game/assets/battle-effects/herb-pouch.png',
		frameWidth: 64,
		frameHeight: 64,
		frames: 1,
		frameRate: 24,
		placement: { x: 32, y: 32 },
		drawnScale: 0.6
	},
	arrowStrike: {
		key: 'battle-effect-arrow-strike',
		path: '/game/assets/battle-effects/arrow-strike.png',
		frameWidth: 160,
		frameHeight: 320,
		frames: 4,
		frameRate: 24,
		placement: { x: 80, y: 307 },
		drawnScale: 0.75
	},
	herbHeal: {
		key: 'battle-effect-herb-heal',
		path: '/game/assets/battle-effects/herb-heal.png',
		frameWidth: 256,
		frameHeight: 256,
		frames: 4,
		frameRate: 12,
		placement: { x: 128, y: 242 },
		drawnScale: 0.75
	},
	shieldBlock: {
		key: 'battle-effect-shield-block',
		path: '/game/assets/battle-effects/shield-block.png',
		frameWidth: 160,
		frameHeight: 160,
		frames: 4,
		frameRate: 24,
		placement: { x: 80, y: 80 },
		drawnScale: 0.6
	}
} as const;

export const animationPackAsset = {
	key: 'animation-pack',
	path: '/game/assets/animation-pack.png',
	cellWidth: animationCellSize,
	cellHeight: animationCellSize,
	columns: animationFrameCount,
	frames: buildAnimationFrames()
} as const;

function allyRow(row: number) {
	return Array.from({ length: animationFrameCount }, (_, column) => ({
		x: column * animationCellSize,
		y: row * animationCellSize,
		w: animationCellSize,
		h: animationCellSize
	}));
}

const battleAllyClips = {
	borak: { idle: allyRow(0), attack: allyRow(1), bigMove: allyRow(2) },
	drogg: { idle: allyRow(3), attack: allyRow(4), bigMove: allyRow(5) },
	lirra: { idle: allyRow(6), attack: allyRow(7), bigMove: allyRow(8) }
};

type BattleAllyClipPose = keyof typeof battleAllyClips.borak;
export type BattleAllyFrameName =
	`${keyof typeof battleAllyClips}${Capitalize<BattleAllyClipPose>}${number}`;

type BattleAllyFrameRect = { x: number; y: number; w: number; h: number };

function buildAllyFrames(): Record<BattleAllyFrameName, BattleAllyFrameRect> {
	return Object.fromEntries(
		Object.entries(battleAllyClips).flatMap(([allyId, poses]) =>
			Object.entries(poses).flatMap(([pose, rects]) =>
				rects.map((rect, index) => [
					`${allyId}${pose[0]!.toUpperCase()}${pose.slice(1)}${index}`,
					rect
				])
			)
		)
	) as Record<BattleAllyFrameName, BattleAllyFrameRect>;
}

/** All three attacks release on the third frame (index 2). */
export const battleAlliesAsset = {
	key: 'battle-allies',
	path: '/game/assets/battle-allies.png',
	cellWidth: 192,
	cellHeight: 192,
	groundContactY: 188,
	/** Where each ally's shot leaves from, in its 192 px cell, on the release frame. */
	handPoints: {
		borak: { x: 176, y: 105 },
		drogg: { x: 150, y: 100 },
		lirra: { x: 161, y: 106 }
	},
	clips: battleAllyClips,
	frames: buildAllyFrames()
} as const;

export function battleAllyFrameName(
	allyId: keyof typeof battleAlliesAsset.clips,
	pose: BattleAllyClipPose,
	index: number
): BattleAllyFrameName {
	return `${allyId as string}${pose[0]!.toUpperCase()}${pose.slice(1)}${index}` as BattleAllyFrameName;
}

export const actorAnimationAssets: Record<ActorAnimationId, ActorAnimationAsset> = {
	hero: buildActorAnimationAsset(
		'hero',
		{ width: 90, height: 90 },
		{
			idle: [187, 187, 187, 187],
			walk: [184, 184, 185, 184],
			attack: [180, 180, 180, 180],
			dead: [167, 169, 163, 163]
		}
	),
	forestWolf: buildActorAnimationAsset(
		'forestWolf',
		{ width: 96, height: 96 },
		{
			idle: [188, 188, 188, 188],
			walk: [183, 183, 183, 183],
			attack: [180, 180, 159, 184],
			dead: [153, 153, 154, 158]
		}
	),
	mistToad: buildActorAnimationAsset(
		'mistToad',
		{ width: 84, height: 84 },
		{
			idle: [186, 186, 186, 186],
			walk: [187, 187, 187, 185],
			attack: [186, 186, 185, 183],
			dead: [183, 181, 179, 179]
		}
	),
	thornbackBoar: buildActorAnimationAsset(
		'thornbackBoar',
		{ width: 108, height: 108 },
		{
			idle: [188, 188, 188, 188],
			walk: [180, 180, 180, 180],
			attack: [173, 173, 178, 176],
			dead: [170, 166, 165, 162]
		}
	),
	boarKing: buildActorAnimationAsset(
		'boarKing',
		{ width: 168, height: 168 },
		{
			idle: [188, 188, 188, 188],
			walk: [185, 181, 185, 184],
			attack: [185, 186, 183, 183],
			dead: [172, 168, 168, 167]
		}
	),
	tunnelCrawler: buildActorAnimationAsset(
		'tunnelCrawler',
		{ width: 96, height: 96 },
		{
			idle: [176, 180, 180, 178],
			walk: [166, 173, 172, 175],
			attack: [172, 170, 169, 174],
			dead: [168, 169, 167, 167]
		}
	),
	humanSoldier: buildActorAnimationAsset(
		'humanSoldier',
		{ width: 96, height: 96 },
		{
			idle: [188, 188, 188, 188],
			walk: [186, 186, 186, 186],
			attack: [173, 173, 173, 173],
			dead: [163, 162, 160, 163]
		}
	),
	sunCrestCaptain: buildActorAnimationAsset(
		'sunCrestCaptain',
		{ width: 116, height: 116 },
		{
			idle: [186, 186, 186, 187],
			walk: [181, 181, 182, 181],
			attack: [187, 187, 187, 187],
			dead: [176, 170, 170, 164]
		}
	)
};

/**
 * The three field-only hero rows `hero-facings.png` adds to the side-view `hero-*` clips:
 * Grik walking toward and away from the viewer, and standing with his back to it.
 */
const heroFacingRows = [
	{ clip: 'hero-walk-down', frame: 'heroWalkDown', pose: 'walk' },
	{ clip: 'hero-walk-up', frame: 'heroWalkUp', pose: 'walk' },
	{ clip: 'hero-idle-up', frame: 'heroIdleUp', pose: 'idle' }
] as const;

type HeroFacingFrameName = `${(typeof heroFacingRows)[number]['frame']}${number}`;
type HeroFacingClipKey = (typeof heroFacingRows)[number]['clip'];

export const heroFacingsAsset = {
	key: 'hero-facings',
	path: '/game/assets/hero-facings.png',
	cellWidth: animationCellSize,
	cellHeight: animationCellSize,
	columns: animationFrameCount,
	rows: heroFacingRows.length,
	frames: Object.fromEntries(
		heroFacingRows.flatMap(({ frame }, row) =>
			Array.from({ length: animationFrameCount }, (_, column) => [
				`${frame}${column}`,
				{
					x: column * animationCellSize,
					y: row * animationCellSize,
					w: animationCellSize,
					h: animationCellSize
				}
			])
		)
	) as Record<HeroFacingFrameName, AnimationFrame>
} as const;

/**
 * Where Grik's feet centre sits across a 192px cell, in cell pixels, on both hero sheets. The art is
 * not centred in its cell (96), so the field sprite's x origin sits on his feet and puts them on
 * `player.x`. Phaser mirrors a flipped frame across the frame's centre, not across the origin, so a
 * mirrored frame has its feet at `192 - 89`: `heroOriginX` swaps the origin along with the mirroring,
 * and a left/right turn keeps his feet on the spot.
 */
export const heroFootCentreX = 89;

/** The field sprite's x origin (0 to 1) that keeps Grik's feet on `player.x`, mirrored or not. */
export function heroOriginX(flipX: boolean): number {
	const feet = heroFootCentreX / animationCellSize;
	return flipX ? 1 - feet : feet;
}

/** Clips on the `hero-facings` texture, at the hero's own walk and idle rates. */
export const heroFacingClips = Object.fromEntries(
	heroFacingRows.map(({ clip, frame, pose }) => [
		clip,
		{
			key: clip,
			frames: Array.from({ length: animationFrameCount }, (_, index) => `${frame}${index}`),
			frameRate: frameRateByClip[pose],
			repeat: repeatByClip[pose]
		}
	])
) as Record<
	HeroFacingClipKey,
	{ key: HeroFacingClipKey; frames: HeroFacingFrameName[]; frameRate: number; repeat: number }
>;

/** What Grik's sprite shows: a clip key and whether the art is mirrored. */
export type HeroClip = { key: string; flipX: boolean };

/** Clips that replace the side-view one when Grik faces up or down; the rest reuse it. */
const heroVerticalClipKeys: Partial<
	Record<Direction, Partial<Record<ActorAnimationKey, HeroFacingClipKey>>>
> = {
	up: { idle: 'hero-idle-up', walk: 'hero-walk-up' },
	down: { walk: 'hero-walk-down' }
};

/**
 * The clip Grik plays on the field for `facing` and `pose`. The side-view art faces right, so
 * facing left mirrors it; facing down stands on the existing idle; every clip follows the same
 * mirroring rule, so the dead pose is mirrored on the left too.
 */
export function heroClipForFacing(facing: Direction, pose: ActorAnimationKey): HeroClip {
	return {
		key: heroVerticalClipKeys[facing]?.[pose] ?? actorAnimationAssets.hero.clips[pose].key,
		flipX: facing === 'left'
	};
}

const enemyActorIds: Record<string, ActorAnimationId> = {
	'forest-wolf': 'forestWolf',
	'mist-toad': 'mistToad',
	'thornback-boar': 'thornbackBoar',
	'boar-king': 'boarKing',
	'tunnel-crawler': 'tunnelCrawler',
	'human-soldier': 'humanSoldier',
	'sun-crest-captain': 'sunCrestCaptain'
};

export function getEnemyActorId(enemyId: string): ActorAnimationId {
	return enemyActorIds[enemyId] ?? 'forestWolf';
}

export function getActorAnimationAsset(actorId: ActorAnimationId): ActorAnimationAsset {
	return actorAnimationAssets[actorId];
}
