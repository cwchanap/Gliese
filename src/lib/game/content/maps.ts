import type { DefinitionRegistry } from '$lib/game/core/types';
import { rankPacks } from '$lib/game/content/rank-battle';
import { overworldMap } from '$lib/game/content/maps/overworld/map';
import { caveArrival, overworldDoorArrival } from '$lib/game/content/maps/overworld/places';
import { toMapRect, type NamedLayoutRect } from '$lib/game/content/maps/layouts/layout-rects';
import { VILLAGE_INTERIOR_LAYOUTS } from '$lib/game/content/maps/layouts/village-interiors-v2';
import { addEnglishMapText } from '$lib/game/content/maps/text';
import { VILLAGE_INTERIOR_NAVIGATION_OWNED_SOURCES } from '$lib/game/content/backgrounds/village-interior-package';
import { GENERATED_NAVIGATION_GRIDS } from '$lib/game/content/generated/navigation-grids.generated';

export type {
	MapDiscovery,
	MapTransition,
	MapTransitionMarker,
	MapEncounter,
	MapPickup,
	MapNpcRole,
	MapNpc,
	MapRect,
	MapBackgroundPlane,
	MapGroundTile,
	MapGroundPatch,
	MapBlockerKind,
	MapBlocker,
	MapCombatBounds,
	MapInteriorPropDepth,
	MapInteriorProp,
	MapAmbientNpcRole,
	MapAmbientNpc,
	WorldMapDefinition
} from '$lib/game/content/maps/types';

import type { StoryGated, WorldMapDefinition } from '$lib/game/content/maps/types';
import { storyWindows } from '$lib/game/content/quests';

export { overworldMap };

/** Every outdoor area is the overworld; a new run leaves Grik's house onto it. */
export const openingMapId = overworldMap.id;

function interiorWallBlockers(walls: readonly NamedLayoutRect[]) {
	return walls.map((wall) => ({ ...toMapRect(wall.id, wall), kind: 'ruin-wall' as const }));
}

const guildHallLayout = VILLAGE_INTERIOR_LAYOUTS['guild-hall'];

const guildHallGroundPatches = [
	{
		...toMapRect('guild-hall-full-floor', guildHallLayout.fullFloor),
		tile: 'cobblestoneTile' as const
	},
	{
		...toMapRect('guild-hall-room-records', guildHallLayout.rooms.recordsHall),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('guild-hall-room-common', guildHallLayout.rooms.commonHall),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('guild-hall-room-master-office', guildHallLayout.rooms.guildMasterOffice),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('guild-hall-room-training', guildHallLayout.rooms.trainingHall),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('guild-hall-room-quartermaster', guildHallLayout.rooms.quartermasterRoom),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('guild-hall-corridor-spine', guildHallLayout.corridors.mainSpine),
		tile: 'pathTile' as const
	},
	{
		...toMapRect('guild-hall-corridor-lobby', guildHallLayout.corridors.entranceLobby),
		tile: 'pathTile' as const
	}
];

const guildHallBlockers = [
	{
		...toMapRect(guildHallLayout.walls[0]!.id, guildHallLayout.walls[0]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[1]!.id, guildHallLayout.walls[1]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[2]!.id, guildHallLayout.walls[2]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[3]!.id, guildHallLayout.walls[3]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[4]!.id, guildHallLayout.walls[4]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[5]!.id, guildHallLayout.walls[5]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[6]!.id, guildHallLayout.walls[6]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[7]!.id, guildHallLayout.walls[7]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[8]!.id, guildHallLayout.walls[8]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[9]!.id, guildHallLayout.walls[9]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[10]!.id, guildHallLayout.walls[10]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[11]!.id, guildHallLayout.walls[11]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[12]!.id, guildHallLayout.walls[12]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[13]!.id, guildHallLayout.walls[13]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[14]!.id, guildHallLayout.walls[14]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[15]!.id, guildHallLayout.walls[15]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[16]!.id, guildHallLayout.walls[16]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[17]!.id, guildHallLayout.walls[17]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[18]!.id, guildHallLayout.walls[18]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[19]!.id, guildHallLayout.walls[19]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[20]!.id, guildHallLayout.walls[20]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(guildHallLayout.walls[21]!.id, guildHallLayout.walls[21]!),
		kind: 'ruin-wall' as const
	}
];

const heroHouseLayout = VILLAGE_INTERIOR_LAYOUTS['hero-house'];

const heroHouseGroundPatches = [
	{
		...toMapRect('hero-house-full-floor', heroHouseLayout.fullFloor),
		tile: 'cobblestoneTile' as const
	},
	{
		...toMapRect('hero-house-room-bedroom', heroHouseLayout.rooms.bedroom),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('hero-house-room-study', heroHouseLayout.rooms.study),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('hero-house-room-living-kitchen', heroHouseLayout.rooms.livingKitchen),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('hero-house-corridor-hall', heroHouseLayout.corridors.hall),
		tile: 'pathTile' as const
	}
];

const heroHouseBlockers = [
	{
		...toMapRect(heroHouseLayout.walls[0]!.id, heroHouseLayout.walls[0]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(heroHouseLayout.walls[1]!.id, heroHouseLayout.walls[1]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(heroHouseLayout.walls[2]!.id, heroHouseLayout.walls[2]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(heroHouseLayout.walls[3]!.id, heroHouseLayout.walls[3]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(heroHouseLayout.walls[4]!.id, heroHouseLayout.walls[4]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(heroHouseLayout.walls[5]!.id, heroHouseLayout.walls[5]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(heroHouseLayout.walls[6]!.id, heroHouseLayout.walls[6]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(heroHouseLayout.walls[7]!.id, heroHouseLayout.walls[7]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(heroHouseLayout.walls[8]!.id, heroHouseLayout.walls[8]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(heroHouseLayout.walls[9]!.id, heroHouseLayout.walls[9]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(heroHouseLayout.walls[10]!.id, heroHouseLayout.walls[10]!),
		kind: 'ruin-wall' as const
	}
];

const itemShopLayout = VILLAGE_INTERIOR_LAYOUTS['item-shop'];

const itemShopGroundPatches = [
	{
		...toMapRect('item-shop-full-floor', itemShopLayout.fullFloor),
		tile: 'cobblestoneTile' as const
	},
	{
		...toMapRect('item-shop-room-stockroom', itemShopLayout.rooms.stockroom),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('item-shop-room-office', itemShopLayout.rooms.office),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('item-shop-room-sales-floor', itemShopLayout.rooms.salesFloor),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('item-shop-corridor-service-corridor', itemShopLayout.corridors.serviceCorridor),
		tile: 'pathTile' as const
	},
	{
		...toMapRect('item-shop-corridor-entrance-aisle', itemShopLayout.corridors.entranceAisle),
		tile: 'pathTile' as const
	}
];

const itemShopBlockers = [
	{
		...toMapRect(itemShopLayout.walls[0]!.id, itemShopLayout.walls[0]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(itemShopLayout.walls[1]!.id, itemShopLayout.walls[1]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(itemShopLayout.walls[2]!.id, itemShopLayout.walls[2]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(itemShopLayout.walls[3]!.id, itemShopLayout.walls[3]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(itemShopLayout.walls[4]!.id, itemShopLayout.walls[4]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(itemShopLayout.walls[5]!.id, itemShopLayout.walls[5]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(itemShopLayout.walls[6]!.id, itemShopLayout.walls[6]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(itemShopLayout.walls[7]!.id, itemShopLayout.walls[7]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(itemShopLayout.walls[8]!.id, itemShopLayout.walls[8]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(itemShopLayout.walls[9]!.id, itemShopLayout.walls[9]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(itemShopLayout.walls[10]!.id, itemShopLayout.walls[10]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(itemShopLayout.walls[11]!.id, itemShopLayout.walls[11]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(itemShopLayout.walls[12]!.id, itemShopLayout.walls[12]!),
		kind: 'ruin-wall' as const
	}
];

const blacksmithLayout = VILLAGE_INTERIOR_LAYOUTS['blacksmith-interior'];

const blacksmithGroundPatches = [
	{
		...toMapRect('blacksmith-full-floor', blacksmithLayout.fullFloor),
		tile: 'cobblestoneTile' as const
	},
	{
		...toMapRect('blacksmith-room-forge-floor', blacksmithLayout.rooms.forgeFloor),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('blacksmith-room-armory-display', blacksmithLayout.rooms.armoryDisplay),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('blacksmith-room-showroom', blacksmithLayout.rooms.showroom),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('blacksmith-corridor-service-spine', blacksmithLayout.corridors.serviceSpine),
		tile: 'pathTile' as const
	},
	{
		...toMapRect('blacksmith-corridor-entrance-aisle', blacksmithLayout.corridors.entranceAisle),
		tile: 'pathTile' as const
	}
];

const blacksmithBlockers = interiorWallBlockers(blacksmithLayout.walls);

const shrineOfAuroraLayout = VILLAGE_INTERIOR_LAYOUTS['shrine-of-aurora-interior'];

const shrineOfAuroraGroundPatches = [
	{
		...toMapRect('shrine-of-aurora-full-floor', shrineOfAuroraLayout.fullFloor),
		tile: 'cobblestoneTile' as const
	},
	{
		...toMapRect('shrine-of-aurora-room-inner-sanctum', shrineOfAuroraLayout.rooms.innerSanctum),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect(
			'shrine-of-aurora-room-west-preparation',
			shrineOfAuroraLayout.rooms.westPreparation
		),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('shrine-of-aurora-room-east-archive', shrineOfAuroraLayout.rooms.eastArchive),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('shrine-of-aurora-corridor-nave', shrineOfAuroraLayout.corridors.nave),
		tile: 'pathTile' as const
	},
	{
		...toMapRect(
			'shrine-of-aurora-corridor-entrance-hall',
			shrineOfAuroraLayout.corridors.entranceHall
		),
		tile: 'pathTile' as const
	}
];

const shrineOfAuroraBlockers = interiorWallBlockers(shrineOfAuroraLayout.walls);

const villagerHouse1Layout = VILLAGE_INTERIOR_LAYOUTS['villager-house-1'];

const villagerHouse1GroundPatches = [
	{
		...toMapRect('villager-house-1-full-floor', villagerHouse1Layout.fullFloor),
		tile: 'cobblestoneTile' as const
	},
	{
		...toMapRect('villager-house-1-room-bedroom', villagerHouse1Layout.rooms.bedroom),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('villager-house-1-room-storage', villagerHouse1Layout.rooms.storage),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('villager-house-1-room-living-kitchen', villagerHouse1Layout.rooms.livingKitchen),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('villager-house-1-corridor-hall', villagerHouse1Layout.corridors.hall),
		tile: 'pathTile' as const
	}
];

const villagerHouse1Blockers = [
	{
		...toMapRect(villagerHouse1Layout.walls[0]!.id, villagerHouse1Layout.walls[0]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse1Layout.walls[1]!.id, villagerHouse1Layout.walls[1]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse1Layout.walls[2]!.id, villagerHouse1Layout.walls[2]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse1Layout.walls[3]!.id, villagerHouse1Layout.walls[3]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse1Layout.walls[4]!.id, villagerHouse1Layout.walls[4]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse1Layout.walls[5]!.id, villagerHouse1Layout.walls[5]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse1Layout.walls[6]!.id, villagerHouse1Layout.walls[6]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse1Layout.walls[7]!.id, villagerHouse1Layout.walls[7]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse1Layout.walls[8]!.id, villagerHouse1Layout.walls[8]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse1Layout.walls[9]!.id, villagerHouse1Layout.walls[9]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse1Layout.walls[10]!.id, villagerHouse1Layout.walls[10]!),
		kind: 'ruin-wall' as const
	}
];

const villagerHouse2Layout = VILLAGE_INTERIOR_LAYOUTS['villager-house-2'];

const villagerHouse2GroundPatches = [
	{
		...toMapRect('villager-house-2-full-floor', villagerHouse2Layout.fullFloor),
		tile: 'cobblestoneTile' as const
	},
	{
		...toMapRect('villager-house-2-room-workshop', villagerHouse2Layout.rooms.workshop),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('villager-house-2-room-bedroom', villagerHouse2Layout.rooms.bedroom),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('villager-house-2-room-living-area', villagerHouse2Layout.rooms.livingArea),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('villager-house-2-corridor-hall', villagerHouse2Layout.corridors.hall),
		tile: 'pathTile' as const
	}
];

const villagerHouse2Blockers = [
	{
		...toMapRect(villagerHouse2Layout.walls[0]!.id, villagerHouse2Layout.walls[0]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse2Layout.walls[1]!.id, villagerHouse2Layout.walls[1]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse2Layout.walls[2]!.id, villagerHouse2Layout.walls[2]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse2Layout.walls[3]!.id, villagerHouse2Layout.walls[3]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse2Layout.walls[4]!.id, villagerHouse2Layout.walls[4]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse2Layout.walls[5]!.id, villagerHouse2Layout.walls[5]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse2Layout.walls[6]!.id, villagerHouse2Layout.walls[6]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse2Layout.walls[7]!.id, villagerHouse2Layout.walls[7]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse2Layout.walls[8]!.id, villagerHouse2Layout.walls[8]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse2Layout.walls[9]!.id, villagerHouse2Layout.walls[9]!),
		kind: 'ruin-wall' as const
	},
	{
		...toMapRect(villagerHouse2Layout.walls[10]!.id, villagerHouse2Layout.walls[10]!),
		kind: 'ruin-wall' as const
	}
];

const villagerHouse3Layout = VILLAGE_INTERIOR_LAYOUTS['villager-house-3'];

const villagerHouse3GroundPatches = [
	{
		...toMapRect('villager-house-3-full-floor', villagerHouse3Layout.fullFloor),
		tile: 'cobblestoneTile' as const
	},
	{
		...toMapRect('villager-house-3-room-archive-study', villagerHouse3Layout.rooms.archiveStudy),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect(
			'villager-house-3-room-bedroom-storage',
			villagerHouse3Layout.rooms.bedroomStorage
		),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('villager-house-3-room-sitting-room', villagerHouse3Layout.rooms.sittingRoom),
		tile: 'plazaStoneTile' as const
	},
	{
		...toMapRect('villager-house-3-corridor-hall', villagerHouse3Layout.corridors.hall),
		tile: 'pathTile' as const
	}
];

const villagerHouse3Blockers = interiorWallBlockers(villagerHouse3Layout.walls);

const dayOne: StoryGated = { activeDuring: storyWindows.dayOne };

/** Where the family stands in the living room; the table sits at x 224-336, y 400-464. */
const prologueHomeSpots = {
	mott: { x: 128, y: 352 },
	tikka: { x: 152, y: 432 },
	borak: { x: 408, y: 400 },
	drogg: { x: 280, y: 496 }
} as const;

export const heroHouseMap: WorldMapDefinition = addEnglishMapText({
	id: 'hero-house',
	width: heroHouseLayout.widthTiles,
	height: heroHouseLayout.heightTiles,
	spawnDirection: 'up',
	spawn: { ...heroHouseLayout.spawn },
	navigationGrid: GENERATED_NAVIGATION_GRIDS['hero-house-navigation'],
	navigationGridOwnedSources: VILLAGE_INTERIOR_NAVIGATION_OWNED_SOURCES,
	groundPatches: heroHouseGroundPatches,
	blockers: heroHouseBlockers,
	transitions: [
		{
			id: 'hero-house-to-overworld',
			...heroHouseLayout.exit,
			triggerRect: heroHouseLayout.doors.exterior,
			toMapId: openingMapId,
			arrival: overworldDoorArrival('hero-house')
		}
	],
	interiorProps: [
		{
			...toMapRect('hero-house-bed', heroHouseLayout.propZones.bed),
			frameName: 'bed',
			collision: toMapRect('hero-house-bed-collision', heroHouseLayout.propCollisions.bed)
		},
		{
			...toMapRect('hero-house-study-storage', heroHouseLayout.propZones.studyStorage),
			frameName: 'bookshelf',
			collision: toMapRect(
				'hero-house-study-storage-collision',
				heroHouseLayout.propCollisions.studyStorage
			)
		},
		{
			...toMapRect('hero-house-living-table', heroHouseLayout.propZones.livingTable),
			frameName: 'table',
			collision: toMapRect(
				'hero-house-living-table-collision',
				heroHouseLayout.propCollisions.livingTable
			)
		},
		{
			...toMapRect('hero-house-kitchen-storage', heroHouseLayout.propZones.kitchenStorage),
			frameName: 'crateStack',
			collision: toMapRect(
				'hero-house-kitchen-storage-collision',
				heroHouseLayout.propCollisions.kitchenStorage
			)
		}
	],
	npcs: [
		{
			id: 'mott-hearth',
			...prologueHomeSpots.mott,
			nameKey: 'content.maps.npcs.mott.name',
			dialogueId: 'mott-hearth',
			role: 'home',
			frameName: 'mottNpc',
			activeDuring: { ...storyWindows.dayOne, objectives: ['heed-mott'] }
		},
		{
			id: 'tikka-home',
			...prologueHomeSpots.tikka,
			nameKey: 'content.maps.npcs.tikka.name',
			dialogueId: 'tikka-home',
			role: 'home',
			frameName: 'tikkaNpc',
			...dayOne
		},
		{
			id: 'borak-home',
			...prologueHomeSpots.borak,
			nameKey: 'content.maps.npcs.borak.name',
			dialogueId: 'borak-home',
			role: 'home',
			frameName: 'borakNpc',
			activeDuring: storyWindows.evening
		},
		{
			id: 'drogg-home',
			...prologueHomeSpots.drogg,
			nameKey: 'content.maps.npcs.drogg.name',
			dialogueId: 'drogg-home',
			role: 'home',
			frameName: 'droggNpc',
			activeDuring: storyWindows.evening
		}
	],
	discoveries: [
		{
			id: 'grik-bed',
			x: 160,
			y: 160,
			radius: 96,
			labelKey: 'content.maps.discoveries.grik-bed.label',
			activeDuring: { objectives: ['go-to-sleep'] }
		},
		{
			id: 'home-gear-hooks',
			x: 176,
			y: 300,
			radius: 64,
			labelKey: 'content.maps.discoveries.home-gear-hooks.label',
			sceneId: 'prologue.home-gear-hooks',
			activeDuring: { objectives: ['put-on-hunting-gear'] }
		},
		{
			id: 'home-father-desk',
			x: 544,
			y: 208,
			radius: 72,
			labelKey: 'content.maps.discoveries.home-father-desk.label',
			sceneId: 'prologue.home-father-desk',
			activeDuring: { objectives: ['read-father-desk'] }
		},
		{
			id: 'home-breakfast-table',
			x: 280,
			y: 432,
			radius: 72,
			labelKey: 'content.maps.discoveries.home-breakfast-table.label',
			sceneId: 'prologue.home-breakfast-table',
			activeDuring: { objectives: ['eat-breakfast'] }
		}
	]
});

export const guildHallMap: WorldMapDefinition = addEnglishMapText({
	id: 'guild-hall',
	width: guildHallLayout.widthTiles,
	height: guildHallLayout.heightTiles,
	spawnDirection: 'up',
	spawn: { ...guildHallLayout.spawn },
	navigationGrid: GENERATED_NAVIGATION_GRIDS['guild-hall-navigation'],
	navigationGridOwnedSources: VILLAGE_INTERIOR_NAVIGATION_OWNED_SOURCES,
	groundPatches: guildHallGroundPatches,
	blockers: guildHallBlockers,
	transitions: [
		{
			id: 'guild-hall-to-overworld',
			...guildHallLayout.exit,
			triggerRect: guildHallLayout.doors.exterior,
			toMapId: openingMapId,
			arrival: overworldDoorArrival('guild-hall')
		}
	],
	npcs: [
		{
			id: 'borak',
			...guildHallLayout.npcApproaches.guildMaster.npc,
			nameKey: 'content.maps.npcs.borak.name',
			dialogueId: 'borak',
			role: 'guild',
			frameName: 'borakNpc',
			...dayOne,
			hiddenDuring: storyWindows.evening
		},
		{
			id: 'lodge-keeper',
			...guildHallLayout.npcApproaches.quartermaster.npc,
			nameKey: 'content.maps.npcs.lodge-keeper.name',
			dialogueId: 'lodge-keeper',
			role: 'shopkeeper',
			frameName: 'quartermasterNpc',
			shopId: 'guild-quartermaster',
			...dayOne
		},
		{
			id: 'drogg-lodge',
			x: 672,
			y: 368,
			nameKey: 'content.maps.npcs.drogg.name',
			dialogueId: 'drogg-lodge',
			role: 'home',
			frameName: 'droggNpc',
			activeDuring: {
				quests: ['prologue-proving-morning', 'prologue-trial-tracks', 'prologue-trial-mistfen']
			},
			hiddenDuring: {
				objectives: [
					'put-on-hunting-gear',
					'read-father-desk',
					'eat-breakfast',
					'talk-to-mott',
					'talk-to-drogg-door'
				]
			}
		}
	],
	interiorProps: [
		{
			...toMapRect('guild-hall-records-shelves', guildHallLayout.propZones.recordsShelves),
			frameName: 'bookshelf',
			collision: toMapRect(
				'guild-hall-records-shelves-collision',
				guildHallLayout.propCollisions.recordsShelves
			)
		},
		{
			...toMapRect('guild-hall-notice-board', guildHallLayout.propZones.questBoardRecordsDesk),
			frameName: 'noticeBoard',
			collision: toMapRect(
				'guild-hall-notice-board-collision',
				guildHallLayout.propCollisions.questBoardRecordsDesk
			)
		},
		{
			...toMapRect('guild-hall-common-table', guildHallLayout.propZones.commonTableSeating),
			frameName: 'table',
			depth: 'furniture',
			collision: toMapRect(
				'guild-hall-common-table-collision',
				guildHallLayout.propCollisions.commonTableSeating
			)
		},
		{
			...toMapRect('guild-hall-master-desk', guildHallLayout.propZones.guildMasterStation),
			frameName: 'shopCounter',
			collision: {
				...toMapRect(
					'guild-hall-master-desk-collision',
					guildHallLayout.propCollisions.guildMasterDesk
				)
			}
		},
		{
			...toMapRect('guild-hall-training-equipment', guildHallLayout.propZones.trainingEquipment),
			frameName: 'weaponRack',
			collision: toMapRect(
				'guild-hall-training-equipment-collision',
				guildHallLayout.propCollisions.trainingEquipment
			)
		},
		{
			...toMapRect(
				'guild-hall-quartermaster-counter',
				guildHallLayout.propZones.quartermasterStation
			),
			frameName: 'shopCounter',
			collision: {
				...toMapRect(
					'guild-hall-quartermaster-counter-collision',
					guildHallLayout.propCollisions.quartermasterCounter
				)
			}
		},
		{
			...toMapRect('guild-hall-lobby-benches', guildHallLayout.propZones.lobbyNoticeBenches),
			frameName: 'bench'
		}
	],
	ambientNpcs: [
		{
			id: 'guild-hall-member-west',
			...guildHallLayout.ambientActivity['guild-hall-member-west'],
			frameName: 'quartermasterNpc',
			role: 'guild-member'
		},
		{
			id: 'guild-hall-member-east',
			...guildHallLayout.ambientActivity['guild-hall-member-east'],
			frameName: 'miraItemShopNpc',
			role: 'guild-member'
		}
	]
});

export const itemShopMap: WorldMapDefinition = addEnglishMapText({
	id: 'item-shop',
	width: itemShopLayout.widthTiles,
	height: itemShopLayout.heightTiles,
	spawnDirection: 'up',
	spawn: { ...itemShopLayout.spawn },
	navigationGrid: GENERATED_NAVIGATION_GRIDS['item-shop-navigation'],
	navigationGridOwnedSources: VILLAGE_INTERIOR_NAVIGATION_OWNED_SOURCES,
	groundPatches: itemShopGroundPatches,
	blockers: itemShopBlockers,
	transitions: [
		{
			id: 'item-shop-to-overworld',
			...itemShopLayout.exit,
			triggerRect: itemShopLayout.doors.exterior,
			toMapId: openingMapId,
			arrival: overworldDoorArrival('item-shop')
		}
	],
	npcs: [
		{
			id: 'mira',
			...itemShopLayout.npcApproaches.mira.npc,
			nameKey: 'content.maps.npcs.mira.name',
			dialogueId: 'mira',
			role: 'shopkeeper',
			frameName: 'miraItemShopNpc',
			shopId: 'miras-item-shop',
			...dayOne
		},
		{
			id: 'lirra-herb-hut',
			x: 544,
			y: 448,
			nameKey: 'content.maps.npcs.lirra.name',
			dialogueId: 'lirra-herb-hut',
			role: 'home',
			frameName: 'lirraNpc',
			activeDuring: { objectives: ['walk-lirra-home'] }
		}
	],
	interiorProps: [
		{
			...toMapRect('item-shop-counter', itemShopLayout.propZones.counter),
			frameName: 'shopCounter',
			collision: {
				...toMapRect('item-shop-counter-collision', itemShopLayout.propCollisions.miraCounter)
			}
		},
		{
			...toMapRect('item-shop-west-display', itemShopLayout.propZones.westDisplay),
			frameName: 'displayShelf',
			collision: toMapRect(
				'item-shop-west-display-collision',
				itemShopLayout.propCollisions.westDisplay
			)
		},
		{
			...toMapRect('item-shop-east-display', itemShopLayout.propZones.eastDisplay),
			frameName: 'displayShelf',
			collision: toMapRect(
				'item-shop-east-display-collision',
				itemShopLayout.propCollisions.eastDisplay
			)
		},
		{
			...toMapRect('item-shop-stock-shelves', itemShopLayout.propZones.stockShelves),
			frameName: 'bookshelf',
			collision: toMapRect(
				'item-shop-stock-shelves-collision',
				itemShopLayout.propCollisions.stockShelves
			)
		},
		{
			...toMapRect('item-shop-office-desk', itemShopLayout.propZones.officeDesk),
			frameName: 'table',
			collision: toMapRect(
				'item-shop-office-desk-collision',
				itemShopLayout.propCollisions.officeDesk
			)
		}
	],
	ambientNpcs: [
		{
			id: 'item-shop-customer',
			...itemShopLayout.ambientActivity['item-shop-customer'],
			frameName: 'guildMasterNpc',
			role: 'shopper'
		}
	]
});

export const blacksmithInteriorMap: WorldMapDefinition = addEnglishMapText({
	id: 'blacksmith-interior',
	width: blacksmithLayout.widthTiles,
	height: blacksmithLayout.heightTiles,
	spawnDirection: 'up',
	spawn: { ...blacksmithLayout.spawn },
	navigationGrid: GENERATED_NAVIGATION_GRIDS['blacksmith-interior-navigation'],
	navigationGridOwnedSources: VILLAGE_INTERIOR_NAVIGATION_OWNED_SOURCES,
	groundPatches: blacksmithGroundPatches,
	blockers: blacksmithBlockers,
	transitions: [
		{
			id: 'blacksmith-to-overworld',
			...blacksmithLayout.exit,
			triggerRect: blacksmithLayout.doors.exterior,
			toMapId: openingMapId,
			arrival: overworldDoorArrival('blacksmith-interior')
		}
	],
	npcs: [
		{
			id: 'oren',
			...blacksmithLayout.npcApproaches.oren.npc,
			nameKey: 'content.maps.npcs.oren.name',
			dialogueId: 'oren',
			role: 'shopkeeper',
			shopId: 'sundrop-forge',
			frameName: 'woodcutterNpc',
			...dayOne
		}
	],
	interiorProps: [
		{
			...toMapRect('blacksmith-forge', blacksmithLayout.propZones.forge),
			frameName: 'hearthLamp',
			collision: toMapRect('blacksmith-forge-collision', blacksmithLayout.propCollisions.forge)
		},
		{
			...toMapRect('blacksmith-anvil', blacksmithLayout.propZones.anvil),
			frameName: 'table',
			collision: toMapRect('blacksmith-anvil-collision', blacksmithLayout.propCollisions.anvil)
		},
		{
			...toMapRect('blacksmith-service-counter', blacksmithLayout.propZones.serviceCounter),
			frameName: 'shopCounter',
			collision: toMapRect(
				'blacksmith-service-counter-collision',
				blacksmithLayout.propCollisions.serviceCounter
			)
		},
		{
			...toMapRect('blacksmith-weapon-racks', blacksmithLayout.propZones.weaponRacks),
			frameName: 'weaponRack',
			collision: toMapRect(
				'blacksmith-weapon-racks-collision',
				blacksmithLayout.propCollisions.weaponRacks
			)
		},
		{
			...toMapRect('blacksmith-coal-storage', blacksmithLayout.propZones.coalStorage),
			frameName: 'crateStack',
			collision: toMapRect(
				'blacksmith-coal-storage-collision',
				blacksmithLayout.propCollisions.coalStorage
			)
		},
		{
			...toMapRect('blacksmith-showroom-display', blacksmithLayout.propZones.showroomDisplay),
			frameName: 'displayShelf',
			collision: toMapRect(
				'blacksmith-showroom-display-collision',
				blacksmithLayout.propCollisions.showroomDisplay
			)
		}
	]
});

export const villagerHouse1Map: WorldMapDefinition = addEnglishMapText({
	id: 'villager-house-1',
	width: villagerHouse1Layout.widthTiles,
	height: villagerHouse1Layout.heightTiles,
	spawnDirection: 'up',
	spawn: { ...villagerHouse1Layout.spawn },
	navigationGrid: GENERATED_NAVIGATION_GRIDS['villager-house-1-navigation'],
	navigationGridOwnedSources: VILLAGE_INTERIOR_NAVIGATION_OWNED_SOURCES,
	groundPatches: villagerHouse1GroundPatches,
	blockers: villagerHouse1Blockers,
	transitions: [
		{
			id: 'villager-house-1-to-overworld',
			...villagerHouse1Layout.exit,
			triggerRect: villagerHouse1Layout.doors.exterior,
			toMapId: openingMapId,
			arrival: overworldDoorArrival('villager-house-1')
		}
	],
	interiorProps: [
		{
			...toMapRect('villager-house-1-bed', villagerHouse1Layout.propZones.bed),
			frameName: 'bed',
			collision: toMapRect(
				'villager-house-1-bed-collision',
				villagerHouse1Layout.propCollisions.bed
			)
		},
		{
			...toMapRect('villager-house-1-family-table', villagerHouse1Layout.propZones.familyTable),
			frameName: 'table',
			collision: toMapRect(
				'villager-house-1-family-table-collision',
				villagerHouse1Layout.propCollisions.familyTable
			)
		},
		{
			...toMapRect('villager-house-1-kitchen', villagerHouse1Layout.propZones.kitchen),
			frameName: 'crateStack',
			collision: toMapRect(
				'villager-house-1-kitchen-collision',
				villagerHouse1Layout.propCollisions.kitchen
			)
		},
		{
			...toMapRect('villager-house-1-storage', villagerHouse1Layout.propZones.storage),
			frameName: 'bookshelf',
			collision: toMapRect(
				'villager-house-1-storage-collision',
				villagerHouse1Layout.propCollisions.storage
			)
		}
	],
	npcs: [
		{
			id: 'villager-lynn',
			...villagerHouse1Layout.npcApproaches.lynn.npc,
			nameKey: 'content.maps.npcs.villager-lynn.name',
			dialogueId: 'villager-lynn',
			role: 'villager',
			...dayOne,
			frameName: 'miraItemShopNpc'
		}
	],
	ambientNpcs: [
		{
			id: 'villager-house-1-family',
			...villagerHouse1Layout.ambientActivity['villager-house-1-family'],
			frameName: 'miraItemShopNpc',
			role: 'family'
		}
	]
});

export const villagerHouse2Map: WorldMapDefinition = addEnglishMapText({
	id: 'villager-house-2',
	width: villagerHouse2Layout.widthTiles,
	height: villagerHouse2Layout.heightTiles,
	spawnDirection: 'up',
	spawn: { ...villagerHouse2Layout.spawn },
	navigationGrid: GENERATED_NAVIGATION_GRIDS['villager-house-2-navigation'],
	navigationGridOwnedSources: VILLAGE_INTERIOR_NAVIGATION_OWNED_SOURCES,
	groundPatches: villagerHouse2GroundPatches,
	blockers: villagerHouse2Blockers,
	transitions: [
		{
			id: 'villager-house-2-to-overworld',
			...villagerHouse2Layout.exit,
			triggerRect: villagerHouse2Layout.doors.exterior,
			toMapId: openingMapId,
			arrival: overworldDoorArrival('villager-house-2')
		}
	],
	interiorProps: [
		{
			...toMapRect('villager-house-2-workbench', villagerHouse2Layout.propZones.workbench),
			frameName: 'table',
			collision: {
				...toMapRect(
					'villager-house-2-workbench-collision',
					villagerHouse2Layout.propCollisions.tomaWorkbench
				)
			}
		},
		{
			...toMapRect(
				'villager-house-2-workshop-storage',
				villagerHouse2Layout.propZones.workshopStorage
			),
			frameName: 'crateStack',
			collision: toMapRect(
				'villager-house-2-workshop-storage-collision',
				villagerHouse2Layout.propCollisions.workshopStorage
			)
		},
		{
			...toMapRect('villager-house-2-bedroom', villagerHouse2Layout.propZones.bedroom),
			frameName: 'bed',
			collision: toMapRect(
				'villager-house-2-bedroom-collision',
				villagerHouse2Layout.propCollisions.bedroom
			)
		},
		{
			...toMapRect('villager-house-2-living-table', villagerHouse2Layout.propZones.livingTable),
			frameName: 'table',
			collision: toMapRect(
				'villager-house-2-living-table-collision',
				villagerHouse2Layout.propCollisions.livingTable
			)
		}
	],
	npcs: [
		{
			id: 'villager-toma',
			...villagerHouse2Layout.npcApproaches.toma.npc,
			nameKey: 'content.maps.npcs.villager-toma.name',
			dialogueId: 'villager-toma',
			role: 'villager',
			...dayOne,
			frameName: 'quartermasterNpc'
		}
	],
	ambientNpcs: [
		{
			id: 'villager-house-2-neighbor',
			...villagerHouse2Layout.ambientActivity!['villager-house-2-neighbor'],
			frameName: 'guildMasterNpc',
			role: 'neighbor'
		}
	]
});

export const villagerHouse3Map: WorldMapDefinition = addEnglishMapText({
	id: 'villager-house-3',
	width: villagerHouse3Layout.widthTiles,
	height: villagerHouse3Layout.heightTiles,
	spawnDirection: 'up',
	spawn: { ...villagerHouse3Layout.spawn },
	navigationGrid: GENERATED_NAVIGATION_GRIDS['villager-house-3-navigation'],
	navigationGridOwnedSources: VILLAGE_INTERIOR_NAVIGATION_OWNED_SOURCES,
	groundPatches: villagerHouse3GroundPatches,
	blockers: villagerHouse3Blockers,
	transitions: [
		{
			id: 'villager-house-3-to-overworld',
			...villagerHouse3Layout.exit,
			triggerRect: villagerHouse3Layout.doors.exterior,
			toMapId: openingMapId,
			arrival: overworldDoorArrival('villager-house-3')
		}
	],
	interiorProps: [
		{
			...toMapRect(
				'villager-house-3-west-archive-shelves',
				villagerHouse3Layout.propZones.westArchiveShelves
			),
			frameName: 'bookshelf',
			collision: {
				...toMapRect(
					'villager-house-3-west-archive-shelves-collision',
					villagerHouse3Layout.propCollisions.ioWestArchiveShelves
				)
			}
		},
		{
			...toMapRect('villager-house-3-reading-table', villagerHouse3Layout.propZones.readingTable),
			frameName: 'table',
			collision: toMapRect(
				'villager-house-3-reading-table-collision',
				villagerHouse3Layout.propCollisions.readingTable
			)
		},
		{
			...toMapRect('villager-house-3-bedroom', villagerHouse3Layout.propZones.bedroom),
			frameName: 'bed',
			collision: toMapRect(
				'villager-house-3-bedroom-collision',
				villagerHouse3Layout.propCollisions.bedroom
			)
		},
		{
			...toMapRect('villager-house-3-travel-storage', villagerHouse3Layout.propZones.travelStorage),
			frameName: 'crateStack',
			collision: toMapRect(
				'villager-house-3-travel-storage-collision',
				villagerHouse3Layout.propCollisions.travelStorage
			)
		},
		{
			...toMapRect('villager-house-3-sitting', villagerHouse3Layout.propZones.sitting),
			frameName: 'rug',
			collision: toMapRect(
				'villager-house-3-sitting-collision',
				villagerHouse3Layout.propCollisions.sitting
			)
		}
	],
	npcs: [
		{
			id: 'villager-io',
			...villagerHouse3Layout.npcApproaches.io.npc,
			nameKey: 'content.maps.npcs.villager-io.name',
			dialogueId: 'villager-io',
			role: 'villager',
			...dayOne,
			frameName: 'guildMasterNpc'
		}
	],
	ambientNpcs: [
		{
			id: 'villager-house-3-neighbor',
			...villagerHouse3Layout.ambientActivity!['villager-house-3-neighbor'],
			frameName: 'quartermasterNpc',
			role: 'neighbor'
		}
	]
});

export const shrineOfAuroraInteriorMap: WorldMapDefinition = addEnglishMapText({
	id: 'shrine-of-aurora-interior',
	width: shrineOfAuroraLayout.widthTiles,
	height: shrineOfAuroraLayout.heightTiles,
	spawnDirection: 'up',
	spawn: { ...shrineOfAuroraLayout.spawn },
	navigationGrid: GENERATED_NAVIGATION_GRIDS['shrine-of-aurora-interior-navigation'],
	navigationGridOwnedSources: VILLAGE_INTERIOR_NAVIGATION_OWNED_SOURCES,
	groundPatches: shrineOfAuroraGroundPatches,
	blockers: shrineOfAuroraBlockers,
	transitions: [
		{
			id: 'shrine-of-aurora-to-overworld',
			...shrineOfAuroraLayout.exit,
			triggerRect: shrineOfAuroraLayout.doors.exterior,
			toMapId: openingMapId,
			arrival: overworldDoorArrival('shrine-of-aurora-interior')
		}
	],
	interiorProps: [
		{
			...toMapRect('shrine-of-aurora-altar', shrineOfAuroraLayout.propZones.altar),
			frameName: 'table',
			collision: toMapRect(
				'shrine-of-aurora-altar-collision',
				shrineOfAuroraLayout.propCollisions.altar
			)
		},
		{
			...toMapRect('shrine-of-aurora-luminous-focal', shrineOfAuroraLayout.propZones.luminousFocal),
			frameName: 'hearthLamp'
		},
		{
			...toMapRect('shrine-of-aurora-west-benches', shrineOfAuroraLayout.propZones.westBenches),
			frameName: 'bench',
			collision: toMapRect(
				'shrine-of-aurora-west-benches-collision',
				shrineOfAuroraLayout.propCollisions.westBenches
			)
		},
		{
			...toMapRect('shrine-of-aurora-east-benches', shrineOfAuroraLayout.propZones.eastBenches),
			frameName: 'bench',
			collision: toMapRect(
				'shrine-of-aurora-east-benches-collision',
				shrineOfAuroraLayout.propCollisions.eastBenches
			)
		},
		{
			...toMapRect('shrine-of-aurora-preparation', shrineOfAuroraLayout.propZones.preparation),
			frameName: 'crateStack',
			collision: toMapRect(
				'shrine-of-aurora-preparation-collision',
				shrineOfAuroraLayout.propCollisions.preparation
			)
		},
		{
			...toMapRect('shrine-of-aurora-archive', shrineOfAuroraLayout.propZones.archive),
			frameName: 'bookshelf',
			collision: toMapRect(
				'shrine-of-aurora-archive-collision',
				shrineOfAuroraLayout.propCollisions.archive
			)
		},
		{
			...toMapRect('shrine-of-aurora-entrance-lamps', shrineOfAuroraLayout.propZones.entranceLamps),
			frameName: 'hearthLamp'
		}
	],
	npcs: [
		{
			id: 'mott-shrine',
			// Beside the aisle, clear of the processional routes.
			x: 576,
			y: 336,
			nameKey: 'content.maps.npcs.mott.name',
			dialogueId: 'mott-shrine',
			role: 'home',
			frameName: 'mottNpc',
			activeDuring: { quests: ['prologue-escape'] }
		}
	]
});

export const ruinsThresholdMap: WorldMapDefinition = {
	id: 'ruins-threshold',
	width: 200,
	height: 200,
	spawnDirection: 'right',
	spawn: { x: 512, y: 3_200 },
	transitions: [
		{
			id: 'threshold-to-overworld',
			x: 256,
			y: 3_200,
			toMapId: openingMapId,
			requiresClear: true,
			marker: 'stair',
			arrival: caveArrival
		},
		{
			id: 'threshold-to-core',
			x: 5_888,
			y: 3_200,
			toMapId: 'ruins-core',
			requiresClear: true,
			marker: 'stair',
			arrival: { x: 512, y: 3_200, facing: 'right' }
		}
	],
	groundPatches: [
		{
			id: 'threshold-main-loop-west',
			x: 1_600,
			y: 3_200,
			width: 2_176,
			height: 192,
			tile: 'ruinsFloorTile'
		},
		{
			id: 'threshold-main-loop-east',
			x: 4_224,
			y: 3_200,
			width: 2_560,
			height: 192,
			tile: 'ruinsFloorTile'
		},
		{
			id: 'threshold-north-branch',
			x: 2_240,
			y: 2_048,
			width: 192,
			height: 1_920,
			tile: 'ruinsFloorTile'
		},
		{
			id: 'threshold-south-branch',
			x: 3_584,
			y: 4_352,
			width: 192,
			height: 1_920,
			tile: 'ruinsFloorTile'
		},
		{
			id: 'threshold-north-room',
			x: 1_728,
			y: 2_048,
			width: 832,
			height: 640,
			tile: 'ruinsFloorTile'
		},
		{
			id: 'threshold-south-room',
			x: 3_584,
			y: 4_608,
			width: 960,
			height: 672,
			tile: 'ruinsFloorTile'
		},
		{
			id: 'threshold-east-room',
			x: 4_864,
			y: 3_008,
			width: 832,
			height: 640,
			tile: 'ruinsFloorTile'
		}
	],
	blockers: [
		{
			id: 'threshold-north-wall',
			x: 3_200,
			y: 1_184,
			width: 5_120,
			height: 128,
			kind: 'ruin-wall'
		},
		{
			id: 'threshold-south-wall',
			x: 3_200,
			y: 5_216,
			width: 5_120,
			height: 128,
			kind: 'ruin-wall'
		},
		{
			id: 'threshold-west-wall-north',
			x: 768,
			y: 2_080,
			width: 128,
			height: 1_600,
			kind: 'ruin-wall'
		},
		{
			id: 'threshold-west-wall-south',
			x: 768,
			y: 4_320,
			width: 128,
			height: 1_600,
			kind: 'ruin-wall'
		},
		{
			id: 'threshold-east-wall-north',
			x: 5_632,
			y: 2_080,
			width: 128,
			height: 1_600,
			kind: 'ruin-wall'
		},
		{
			id: 'threshold-east-wall-south',
			x: 5_632,
			y: 4_320,
			width: 128,
			height: 1_600,
			kind: 'ruin-wall'
		},
		{
			id: 'threshold-loop-divider-north',
			x: 3_040,
			y: 2_368,
			width: 128,
			height: 1_536,
			kind: 'ruin-wall'
		},
		{
			id: 'threshold-loop-divider-south',
			x: 2_912,
			y: 4_032,
			width: 128,
			height: 1_280,
			kind: 'ruin-wall'
		},
		{
			id: 'threshold-future-gate-north',
			x: 2_240,
			y: 2_816,
			width: 256,
			height: 96,
			kind: 'future-gate',
			label: 'Future north switch gate'
		},
		{
			id: 'threshold-future-gate-east',
			x: 4_864,
			y: 2_816,
			width: 320,
			height: 96,
			kind: 'future-gate',
			label: 'Future east gate'
		}
	],
	pickups: [
		{ id: 'ruins-threshold-cap', x: 1_728, y: 2_112, itemId: 'iron-cap', quantity: 1 },
		{ id: 'ruins-threshold-rune', x: 3_584, y: 4_384, itemId: 'threshold-rune', quantity: 1 },
		{ id: 'ruins-threshold-salve', x: 2_048, y: 4_800, itemId: 'sunleaf-salve', quantity: 2 }
	],
	encounters: [
		{ id: 'threshold-crawlers', x: 3_200, y: 3_200, foes: rankPacks['threshold-crawlers'] }
	],
	discoveries: [
		{
			id: 'threshold-relief',
			x: 1_600,
			y: 3_040,
			labelKey: 'content.maps.discoveries.threshold-relief.label',
			descriptionKey: 'content.maps.discoveries.threshold-relief.description'
		}
	]
};

export const ruinsCoreMap: WorldMapDefinition = {
	id: 'ruins-core',
	width: 200,
	height: 200,
	spawnDirection: 'right',
	spawn: { x: 512, y: 3_200 },
	transitions: [
		{
			id: 'core-to-threshold',
			x: 256,
			y: 3_200,
			toMapId: 'ruins-threshold',
			requiresClear: true,
			marker: 'stair',
			arrival: { x: 5_504, y: 3_200, facing: 'left' }
		}
	],
	groundPatches: [
		{
			id: 'core-main-approach',
			x: 2_368,
			y: 3_200,
			width: 3_648,
			height: 192,
			tile: 'ruinsFloorTile'
		},
		{
			id: 'core-north-side-room',
			x: 2_240,
			y: 2_048,
			width: 896,
			height: 704,
			tile: 'ruinsFloorTile'
		},
		{
			id: 'core-south-side-room',
			x: 3_584,
			y: 4_544,
			width: 1_024,
			height: 704,
			tile: 'ruinsFloorTile'
		},
		{
			id: 'core-boss-chamber',
			x: 4_992,
			y: 3_200,
			width: 1_024,
			height: 960,
			tile: 'ruinsFloorTile'
		},
		{
			id: 'core-north-connector',
			x: 2_240,
			y: 2_624,
			width: 192,
			height: 1_280,
			tile: 'ruinsFloorTile'
		},
		{
			id: 'core-south-connector',
			x: 3_584,
			y: 3_872,
			width: 192,
			height: 1_344,
			tile: 'ruinsFloorTile'
		}
	],
	blockers: [
		{
			id: 'core-north-wall',
			x: 3_200,
			y: 1_184,
			width: 5_120,
			height: 128,
			kind: 'ruin-wall'
		},
		{
			id: 'core-south-wall',
			x: 3_200,
			y: 5_216,
			width: 5_120,
			height: 128,
			kind: 'ruin-wall'
		},
		{
			id: 'core-west-wall-north',
			x: 768,
			y: 2_080,
			width: 128,
			height: 1_600,
			kind: 'ruin-wall'
		},
		{
			id: 'core-west-wall-south',
			x: 768,
			y: 4_320,
			width: 128,
			height: 1_600,
			kind: 'ruin-wall'
		},
		{
			id: 'core-east-wall',
			x: 5_760,
			y: 3_200,
			width: 128,
			height: 3_840,
			kind: 'ruin-wall'
		},
		{
			id: 'core-boss-approach-north',
			x: 4_352,
			y: 2_432,
			width: 128,
			height: 896,
			kind: 'ruin-wall'
		},
		{
			id: 'core-boss-approach-south',
			x: 4_352,
			y: 3_968,
			width: 128,
			height: 896,
			kind: 'ruin-wall'
		},
		{
			id: 'core-future-gate-boss',
			x: 4_608,
			y: 2_816,
			width: 96,
			height: 256,
			kind: 'future-gate',
			label: 'Future boss gate'
		},
		{
			id: 'core-future-gate-south',
			x: 3_584,
			y: 3_936,
			width: 256,
			height: 96,
			kind: 'future-gate',
			label: 'Future south chamber gate'
		}
	],
	pickups: [
		{ id: 'ruins-core-mail', x: 2_240, y: 2_048, itemId: 'stone-mail', quantity: 1 },
		{ id: 'ruins-core-draught', x: 3_584, y: 4_544, itemId: 'ruin-draught', quantity: 1 }
	],
	encounters: [{ id: 'core-crawlers', x: 2_880, y: 3_200, foes: rankPacks['core-crawlers'] }],
	discoveries: [
		{
			id: 'core-relief',
			x: 4_992,
			y: 2_880,
			labelKey: 'content.maps.discoveries.core-relief.label',
			descriptionKey: 'content.maps.discoveries.core-relief.description'
		}
	]
};

export const maps: DefinitionRegistry<WorldMapDefinition> = {
	[overworldMap.id]: overworldMap,
	[heroHouseMap.id]: heroHouseMap,
	[guildHallMap.id]: guildHallMap,
	[itemShopMap.id]: itemShopMap,
	[blacksmithInteriorMap.id]: blacksmithInteriorMap,
	[villagerHouse1Map.id]: villagerHouse1Map,
	[villagerHouse2Map.id]: villagerHouse2Map,
	[villagerHouse3Map.id]: villagerHouse3Map,
	[shrineOfAuroraInteriorMap.id]: shrineOfAuroraInteriorMap,
	[ruinsThresholdMap.id]: ruinsThresholdMap,
	[ruinsCoreMap.id]: ruinsCoreMap
};

/** The registered map with this id. Inherited object keys such as "constructor" are not maps. */
export function findMap(id: string | null | undefined): WorldMapDefinition | undefined {
	return id && Object.hasOwn(maps, id) ? maps[id] : undefined;
}

// Sundrop's everyday crowd is gone once the raid begins; only story NPCs remain.
for (const map of Object.values(maps)) {
	for (const npc of map.ambientNpcs ?? []) npc.hiddenDuring ??= storyWindows.afterRaid;
}
