import type { NpcFrameName } from '$lib/game/content/assets';
import type { MapNpcSource } from '$lib/game/content/maps/text';
import type {
	MapCombatBounds,
	MapDiscovery,
	MapEncounter,
	MapPickup,
	MapRect,
	StoryGated
} from '$lib/game/content/maps/types';
import { storyWindows } from '$lib/game/content/quests';
import type { MessageKey } from '$lib/game/i18n/translate';

import { anchorPoint } from './world';

/**
 * Prologue story placements on the overworld: the dream hunt, the companions met on the
 * trails, the day-one packs, the trail signs, the moonmoss, the raid's soldiers, and the
 * escape ridge. Every entry is story-gated (`core/story-gates.ts`), so the same map plays the
 * dream, the proving day, the raid, and the escape; the dream's fog-bound edges and the raid's
 * fire are terrain overlays on the chunks.
 *
 * A story fight is gated to exactly the objective that counts it: a target defeated earlier
 * would stay cleared and leave its objective unfinishable.
 */

type Pack = { encounter: MapEncounter; bounds: MapCombatBounds };

function pack(
	id: string,
	anchor: string,
	enemyId: string,
	count: number,
	gate: StoryGated,
	pocket: Partial<Pick<MapRect, 'width' | 'height'>> = {}
): Pack {
	const at = anchorPoint(anchor);
	return {
		encounter: { id, ...at, enemyId, count, ...gate },
		bounds: {
			id: `${id}-pocket`,
			...at,
			width: 576,
			height: 448,
			...pocket,
			encounterIds: [id],
			aggroRadius: 200,
			leashRadius: 360
		}
	};
}

function storyNpc(
	id: string,
	anchor: string,
	nameId: string,
	frameName: NpcFrameName,
	placement: StoryGated & Pick<MapNpcSource, 'lying'>
): MapNpcSource {
	return {
		id,
		...anchorPoint(anchor),
		nameKey: `content.maps.npcs.${nameId}.name` as MessageKey,
		dialogueId: id,
		role: 'villager',
		frameName,
		...placement
	};
}

function sign(id: string, anchor: string, gate: StoryGated): MapDiscovery {
	return {
		id,
		...anchorPoint(anchor),
		radius: 72,
		labelKey: `content.maps.discoveries.${id}.label` as MessageKey,
		sceneId: `prologue.${id}`,
		...gate
	};
}

// The roaming packs are out for the three trials and after, not on the proving morning: until
// Oren's spear Grik has nothing to fight them with.
const huntingDays: StoryGated = {
	activeDuring: storyWindows.dayOne,
	hiddenDuring: { quests: ['prologue-proving-morning'] }
};
const during = (...objectives: string[]): StoryGated => ({ activeDuring: { objectives } });

// Where Father and Drogg stand through the dream: ahead on the trail, in the clearing, and on
// the rise. They do not walk with Grik.
const dreamTrail = during('catch-up-with-father');
const dreamClearing = during('read-the-land', 'learn-the-snare', 'face-the-wolf');
const dreamRise = during('rest-on-the-rise', 'wake-drogg');

// Walking on into the fog ends the dream: no glint and no key, and wide enough that the trail
// cannot be walked around it.
const dreamEnding: MapDiscovery = {
	id: 'dream-ending',
	...anchorPoint('dream-ending'),
	radius: 128,
	labelKey: 'content.maps.discoveries.dream-ending.label',
	trigger: 'enter',
	...during('follow-the-fog')
};

const packs: Pack[] = [
	// The dream: one wolf on the trail below the stairs. Its pocket is shallow, so the fight breaks
	// out close enough for Father and Drogg, up on the rise, to be on screen when it ends.
	pack('dream-wolf', 'dream-wolf', 'forest-wolf', 1, during('face-the-wolf'), { height: 48 }),
	// Trial one: the Wildwood climb from the mouth to the cave pocket.
	pack('wildwood-wolves-mouth', 'wildwood-wolves-mouth', 'forest-wolf', 2, huntingDays),
	pack('wildwood-wolves-climb', 'wildwood-wolves-climb', 'forest-wolf', 2, huntingDays),
	pack('wildwood-wolves-crossing', 'wildwood-wolves-crossing', 'forest-wolf', 2, huntingDays),
	pack('wildwood-wolves-cave', 'wildwood-wolves-cave', 'forest-wolf', 2, huntingDays),
	pack(
		'thornback-boar',
		'wildwood-thornback-boar',
		'thornback-boar',
		1,
		during('defeat-thornback-boar')
	),
	// Trial two: toads across the Mistfen basin.
	pack('mistfen-toads-entry', 'mistfen-toads-entry', 'mist-toad', 2, huntingDays),
	pack('mistfen-toads-curve', 'mistfen-toads-curve', 'mist-toad', 2, huntingDays),
	pack('mistfen-toads-reeds', 'mistfen-toads-reeds', 'mist-toad', 2, huntingDays),
	pack('mistfen-toads-pool', 'mistfen-toads-pool', 'mist-toad', 2, huntingDays),
	pack('mistfen-toads-gate', 'mistfen-toads-gate', 'mist-toad', 2, huntingDays),
	// Trial three: wolves up the Silverpine tiers, the Boar King in his clearing.
	pack('silverpine-wolves-corridor', 'silverpine-wolves-corridor', 'forest-wolf', 3, huntingDays),
	pack('silverpine-wolves-bridge', 'silverpine-wolves-bridge', 'forest-wolf', 3, huntingDays),
	pack('silverpine-wolves-falls', 'silverpine-wolves-falls', 'forest-wolf', 3, huntingDays),
	pack('silverpine-wolves-terrace', 'silverpine-wolves-terrace', 'forest-wolf', 3, huntingDays),
	pack('boar-king', 'silverpine-boar-king', 'boar-king', 1, during('defeat-boar-king')),
	// The raid: soldiers between the house and the gate, the captain on the green.
	pack(
		'raid-soldiers-lane',
		'sundrop-raid-soldiers-lane',
		'human-soldier',
		2,
		during('repel-the-soldiers')
	),
	pack(
		'raid-soldiers-street',
		'sundrop-raid-soldiers-street',
		'human-soldier',
		2,
		during('repel-the-soldiers')
	),
	pack(
		'raid-soldiers-forge',
		'sundrop-raid-soldiers-forge',
		'human-soldier',
		2,
		during('repel-the-soldiers')
	),
	pack(
		'sun-crest-captain',
		'sundrop-sun-crest-captain',
		'sun-crest-captain',
		1,
		during('charge-the-captain')
	)
];

export const prologuePlacements = {
	npcs: [
		storyNpc('dream-borak-trail', 'dream-borak-trail', 'borak', 'borakNpc', dreamTrail),
		storyNpc('dream-drogg-trail', 'dream-drogg-trail', 'drogg', 'droggNpc', dreamTrail),
		storyNpc('dream-borak-clearing', 'dream-borak-clearing', 'borak', 'borakNpc', dreamClearing),
		storyNpc('dream-drogg-clearing', 'dream-drogg-clearing', 'drogg', 'droggNpc', dreamClearing),
		storyNpc('dream-borak-rise', 'dream-borak-rise', 'borak', 'borakNpc', dreamRise),
		storyNpc('dream-drogg-rise', 'dream-drogg-rise', 'drogg', 'droggNpc', {
			...dreamRise,
			lying: true
		}),
		storyNpc(
			'drogg-door',
			'sundrop-drogg-home-door',
			'drogg',
			'droggNpc',
			during('talk-to-drogg-door')
		),
		storyNpc(
			'lirra-forest',
			'wildwood-lirra-forest',
			'lirra',
			'lirraNpc',
			during('meet-lirra-forest', 'read-boar-signs', 'defeat-thornback-boar')
		),
		storyNpc(
			'lirra-mistfen',
			'mistfen-lirra-bridge',
			'lirra',
			'lirraNpc',
			during('meet-lirra-mistfen', 'gather-moonmoss', 'rest-at-the-pond')
		),
		storyNpc(
			'drogg-north-gate',
			'sundrop-drogg-north-gate',
			'drogg',
			'droggNpc',
			during('meet-drogg-north-gate', 'track-the-boar-king')
		),
		storyNpc(
			'drogg-falls',
			'silverpine-drogg-falls',
			'drogg',
			'droggNpc',
			during('talk-to-drogg-falls', 'defeat-boar-king')
		),
		storyNpc('borak-gate', 'sundrop-borak-south-gate', 'borak', 'borakNpc', {
			activeDuring: { quests: ['prologue-raid'] }
		}),
		storyNpc(
			'drogg-well',
			'sundrop-drogg-well',
			'drogg',
			'droggNpc',
			during('find-drogg', 'charge-the-captain')
		),
		storyNpc(
			'tikka-captive',
			'sundrop-tikka-captive',
			'tikka',
			'tikkaNpc',
			during('charge-the-captain')
		),
		storyNpc(
			'lirra-captive',
			'sundrop-lirra-captive',
			'lirra',
			'lirraNpc',
			during('charge-the-captain')
		)
	],
	encounters: packs.map(({ encounter }) => encounter),
	combatBounds: packs.map(({ bounds }) => bounds),
	discoveries: [
		sign('dream-sign-wind', 'dream-sign-wind', during('read-the-land')),
		sign('dream-sign-web', 'dream-sign-web', during('read-the-land')),
		sign('dream-sign-bedding', 'dream-sign-bedding', during('read-the-land')),
		sign('dream-sign-silence', 'dream-sign-silence', during('read-the-land')),
		sign('dream-footprints', 'dream-footprints', during('find-father-and-drogg')),
		dreamEnding,
		sign('boar-sign-hoofprints', 'wildwood-boar-sign-hoofprints', during('read-boar-signs')),
		sign('boar-sign-sapling', 'wildwood-boar-sign-sapling', during('read-boar-signs')),
		sign('boar-sign-tusk-scrape', 'wildwood-boar-sign-tusk-scrape', during('read-boar-signs')),
		sign('mistfen-pond-rest', 'mistfen-pond-rest', during('rest-at-the-pond')),
		sign('boar-king-trail', 'silverpine-boar-king-trail', during('track-the-boar-king')),
		sign('ridge-overlook', 'wildwood-ridge-overlook', during('climb-to-the-ridge'))
	],
	pickups: [1, 2, 3, 4].map(
		(index): MapPickup => ({
			id: `mistfen-moonmoss-${index}`,
			...anchorPoint(`mistfen-moonmoss-${index}`),
			itemId: 'moonmoss',
			quantity: 1,
			...during('gather-moonmoss')
		})
	)
};
