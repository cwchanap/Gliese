import type * as Phaser from 'phaser';

import { terrainFrameOrder, terrainTilesAsset } from '$lib/game/content/assets';
import type { MapGroundPatch, MapGroundTile, WorldMapDefinition } from '$lib/game/content/maps';
import {
	GRID_OBJECT_SHEET,
	type GridObject,
	type GridObjectAnimation
} from '$lib/game/content/maps/grid/objects';
import {
	isGridWorldMap,
	resolveGridObjects,
	resolveGridTileLayers,
	type GridWorldMap
} from '$lib/game/content/maps/grid/runtime';
import {
	GRID_SEA_TILESET,
	GRID_TILESET,
	waterTileFrames
} from '$lib/game/content/maps/grid/tileset';
import { WATER_LOOP, frameMs, loopFrame, loopMs } from '$lib/game/core/field-animation';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { TILE_SIZE } from './constants';
import { isPointInsideMapRect } from './movement';

const TERRAIN_TILESET_KEY = 'starter-ground-tiles';
/**
 * Invariant: `TERRAIN_TILE_INDEXES[name]` MUST equal the index of `name` in
 * `terrainFrameOrder`. `ensureTilesetTexture` builds the canvas tileset by
 * drawing `terrainFrameOrder` left-to-right (one tile per index), and
 * `buildGroundTileData` emits `TERRAIN_TILE_INDEXES[patch.tile]` as the
 * tilemap cell value that Phaser resolves against that canvas. The two
 * collections must therefore contain the same tiles in the same order,
 * mirroring `terrainTilesAsset.frames`.
 */
const TERRAIN_TILE_INDEXES = Object.fromEntries(
	terrainFrameOrder.map((name, index) => [name, index])
) as Record<MapGroundTile, number>;

/** Grid-map tree crowns draw over actors, like a foreground background plane. */
export const GRID_CANOPY_DEPTH = 100;
/** Grid-map buildings and props, between the ground and the actors. */
const GRID_OBJECT_DEPTH = -5;

type TilemapLayer = {
	setDepth?: (depth: number) => unknown;
	/** The layer's own animation timer, which the field clock drives (see `animate`). */
	timeElapsed?: number;
	setTimerPaused?: (paused: boolean) => unknown;
};

type TileAnimationData = {
	animation: { tileid: number; duration: number; startTime: number }[];
	animationDuration: number;
};

/** A grid prop that loops through its art, and the frame it shows now. */
type AnimatedGridObject = {
	images: Phaser.GameObjects.Image[];
	animation: GridObjectAnimation;
	shown: number;
};

let waterTileData: Record<number, TileAnimationData> | undefined;

/** Phaser tile animation data for every river tile (see `waterTileFrames`). */
function waterTileAnimations(): Record<number, TileAnimationData> {
	if (!waterTileData) {
		const duration = frameMs(WATER_LOOP);
		waterTileData = {};
		for (const [tile, frames] of waterTileFrames()) {
			waterTileData[tile] = {
				animation: frames.map((tileid, frame) => ({
					tileid,
					duration,
					startTime: frame * duration
				})),
				animationDuration: loopMs(WATER_LOOP)
			};
		}
	}
	return waterTileData;
}

/** The map's ground: tile layers and the grid's buildings and props, and the loops they play. */
export class WorldTerrain {
	private animatedGridObjects: AnimatedGridObject[] = [];
	private animatedWaterLayers: TilemapLayer[] = [];

	constructor(private readonly scene: WorldScene) {}

	/** Builds the canvas tileset the direct maps' ground tiles are cut from. */
	ensureTilesetTexture() {
		const { scene } = this;
		const textureManager = scene.textures as typeof scene.textures & {
			exists?: (key: string) => boolean;
			addCanvas?: (key: string, source: HTMLCanvasElement) => unknown;
		};

		if (textureManager.exists?.(TERRAIN_TILESET_KEY)) {
			return;
		}

		const sourceImage = scene.textures.get(terrainTilesAsset.key)?.source?.[0]?.image;

		if (typeof document === 'undefined' || !sourceImage || !textureManager.addCanvas) {
			return;
		}

		const canvas = document.createElement('canvas');
		canvas.width = terrainFrameOrder.length * TILE_SIZE;
		canvas.height = TILE_SIZE;
		const context = canvas.getContext('2d');

		if (!context) {
			return;
		}

		for (const [index, frameName] of terrainFrameOrder.entries()) {
			const frame = terrainTilesAsset.frames[frameName];
			context.drawImage(
				sourceImage,
				frame.x,
				frame.y,
				frame.w,
				frame.h,
				index * TILE_SIZE,
				0,
				TILE_SIZE,
				TILE_SIZE
			);
		}

		textureManager.addCanvas(TERRAIN_TILESET_KEY, canvas);
	}

	renderGround(map: WorldMapDefinition) {
		if (isGridWorldMap(map)) {
			this.renderTileGrid(map);
			return;
		}

		const { scene } = this;
		const tilemap = scene.make.tilemap({
			data: buildGroundTileData(map),
			tileWidth: TILE_SIZE,
			tileHeight: TILE_SIZE
		});
		const tileset = tilemap.addTilesetImage(
			TERRAIN_TILESET_KEY,
			TERRAIN_TILESET_KEY,
			TILE_SIZE,
			TILE_SIZE
		);

		if (!tileset) {
			return;
		}

		const layer = tilemap.createLayer(0, tileset, 0, 0) as TilemapLayer | null;
		layer?.setDepth?.(-10);
	}

	/** Moves the field's loops to the field clock's time. */
	animate(elapsedMs: number) {
		for (const layer of this.animatedWaterLayers) layer.timeElapsed = elapsedMs;
		for (const object of this.animatedGridObjects) {
			const { frames, loop, offset } = object.animation;
			const frame = loopFrame(loop, elapsedMs, offset);
			if (frame === object.shown) continue;
			object.shown = frame;
			for (const image of object.images) image.setFrame(frames[frame]!, false, false);
		}
	}

	private renderTileGrid(map: GridWorldMap) {
		const { scene } = this;
		const layers = resolveGridTileLayers(map);
		// The corner fills lie half a tile up and left of the other layers (see `GridTileLayers`).
		const halfTile = GRID_TILESET.tileSize / 2;
		for (const [data, depth, offset = 0] of [
			[layers.ground, -10],
			[layers.terrain, -9.5],
			[layers.corners, -9.4, -halfTile],
			[layers.edges, -9],
			...layers.canopy.map((canopy) => [canopy, GRID_CANOPY_DEPTH] as const)
		] as const) {
			// Empty cells stay null rather than a Tile each: most of the canopy layers are empty.
			const tilemap = scene.make.tilemap({
				data,
				tileWidth: GRID_TILESET.tileSize,
				tileHeight: GRID_TILESET.tileSize,
				insertNull: true
			});
			const tileset = tilemap.addTilesetImage(
				GRID_TILESET.key,
				GRID_TILESET.key,
				GRID_TILESET.tileSize,
				GRID_TILESET.tileSize
			);
			if (!tileset) continue;
			// River water cycles its frames: Phaser's tile animation swaps the frame as it draws the
			// tiles in view, on the layer's timer, which the field clock sets each step. Open water is
			// on the ground layer, the river's banks on the terrain layer and their inner corners on the
			// corner layer.
			const water = data === layers.ground || data === layers.terrain || data === layers.corners;
			if (water) tileset.tileData = waterTileAnimations();
			// The deep sea draws from its own sheet, whose ids follow the main sheet's.
			const sea =
				data === layers.ground
					? tilemap.addTilesetImage(
							GRID_SEA_TILESET.key,
							GRID_SEA_TILESET.key,
							GRID_TILESET.tileSize,
							GRID_TILESET.tileSize,
							0,
							0,
							GRID_SEA_TILESET.firstId
						)
					: null;
			const layer = tilemap.createLayer(
				0,
				sea ? [tileset, sea] : tileset,
				offset,
				offset
			) as TilemapLayer | null;
			layer?.setDepth?.(depth);
			if (water && layer) {
				layer.setTimerPaused?.(true);
				this.animatedWaterLayers.push(layer);
			}
		}

		for (const object of resolveGridObjects(map)) this.renderGridObject(object);
	}

	/**
	 * Draws a building or prop in two parts split at the top of its footprint: the
	 * part above covers actors (Grik walks behind the roof), the rest stays under them.
	 */
	private renderGridObject(object: GridObject) {
		const frame = GRID_OBJECT_SHEET.frames[object.frame]!;
		const left = object.x - object.width / 2;
		const top = object.y - object.height;
		const scale = frame.h / object.height;
		const split = Math.min(Math.max(Math.round((object.overheadY - top) * scale), 0), frame.h);
		const images: Phaser.GameObjects.Image[] = [];
		for (const [cropTop, cropHeight, depth] of [
			[0, split, GRID_CANOPY_DEPTH],
			[split, frame.h - split, GRID_OBJECT_DEPTH]
		] as const) {
			if (cropHeight <= 0) continue;
			images.push(
				this.scene.add
					.image(left, top, GRID_OBJECT_SHEET.key, object.frame)
					.setOrigin(0, 0)
					.setDisplaySize(object.width, object.height)
					.setCrop(0, cropTop, frame.w, cropHeight)
					.setDepth(depth)
			);
		}
		// Every frame of a loop is the first frame's size, so the crop holds as the frame swaps.
		if (object.animation) {
			this.animatedGridObjects.push({ images, animation: object.animation, shown: 0 });
		}
	}
}

/** Interiors and the tunnel: authored ground patches on a ruins floor inside a stone rim. */
function buildGroundTileData(map: WorldMapDefinition) {
	const baseTile = TERRAIN_TILE_INDEXES.ruinsFloorTile;
	const stoneTile = TERRAIN_TILE_INDEXES.stoneWallTile;

	return Array.from({ length: map.height }, (_, row) =>
		Array.from({ length: map.width }, (_, column) => {
			const patchTile = findGroundPatchTile(map, column, row);

			if (patchTile !== undefined) {
				return patchTile;
			}

			if (row === 0 || column === 0 || row === map.height - 1 || column === map.width - 1) {
				return stoneTile;
			}

			return baseTile;
		})
	);
}

function findGroundPatchTile(
	map: WorldMapDefinition,
	column: number,
	row: number
): number | undefined {
	const patches: MapGroundPatch[] = map.groundPatches ?? [];
	const tileCenterX = column * TILE_SIZE + TILE_SIZE / 2;
	const tileCenterY = row * TILE_SIZE + TILE_SIZE / 2;

	for (let index = patches.length - 1; index >= 0; index -= 1) {
		const patch = patches[index]!;

		if (isPointInsideMapRect(tileCenterX, tileCenterY, patch)) {
			return TERRAIN_TILE_INDEXES[patch.tile];
		}
	}

	return undefined;
}
