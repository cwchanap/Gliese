import { describe, expect, it } from 'vitest';

import { isNpcPackFrameName } from '$lib/game/content/assets';
import { maps } from '$lib/game/content/maps';
import {
	buildMapNavigationObstacles,
	resolveMapNavigationGrid
} from '$lib/game/content/maps/navigation';
import { dreamStart } from '$lib/game/content/player';
import { dreamRiseWake, mainQuestIds, quests } from '$lib/game/content/quests';
import {
	NPC_INTERACTION_RADIUS,
	NPC_PACK_COLLISION_RADIUS,
	PLAYER_COLLISION_RADIUS,
	STARTER_NPC_COLLISION_RADIUS
} from '$lib/game/core/collision';
import { isPositionWalkable } from '$lib/game/core/navigation';
import { getStoryProgress } from '$lib/game/core/quests';
import { questStateAt } from '$lib/game/core/quests.fixtures';
import { applyStoryGates, storyGateSignature } from '$lib/game/core/story-gates';

import { overworldMap } from './map';
import { caveArrival, overworldDoorArrival, overworldPlaces } from './places';
import { prologuePlacements } from './prologue';
import { anchorPoint } from './world';

type Point = { x: number; y: number };

const STEP_PX = 16;
// Mirrors the field: the transition trigger (`MAP_TRANSITION_TRIGGER_RADIUS`, `core/collision.ts`),
// the pickup radius and the default discovery radius (`phaser/world/interactions.ts`).
const TRANSITION_TRIGGER_PX = PLAYER_COLLISION_RADIUS + 18;
const PICKUP_RADIUS = 18;
const DISCOVERY_RADIUS = 64;

const reachedByGates = new Map<string, Uint8Array>();

/**
 * Every spot the player can stand on at this point of the story, flood-filled through the
 * runtime collision from `from`, or else from where the player is: the dream's trail, Grik's
 * door, or the tunnel mouth once he has escaped through it. A `wall` circle counts as blocked.
 * Cached per set of live story gates, start, and wall.
 */
function reachableAt(objectiveId: string, from?: Point, wall?: Point & { radius: number }) {
	const progress = getStoryProgress(questStateAt(objectiveId));
	const map = applyStoryGates(overworldMap, progress);
	const grid = resolveMapNavigationGrid(map);
	const cols = Math.floor(grid.widthPx / STEP_PX);
	const rows = Math.floor(grid.heightPx / STEP_PX);
	const centre = (cell: number) => cell * STEP_PX + STEP_PX / 2;
	const home =
		progress.questId === 'prologue-escape'
			? caveArrival
			: progress.questId === 'prologue-dream-hunt'
				? dreamStart
				: map.spawn;
	const start = from ?? home;

	const gateKey = `${storyGateSignature(overworldMap, progress)}@${start.x},${start.y}:${wall?.x},${wall?.y}`;
	let reached = reachedByGates.get(gateKey);
	if (!reached) {
		const obstacles = buildMapNavigationObstacles(map, { includeInteractableNpcs: true });
		const standable = (col: number, row: number) =>
			(!wall || Math.hypot(centre(col) - wall.x, centre(row) - wall.y) > wall.radius) &&
			isPositionWalkable(
				grid,
				obstacles,
				{ x: centre(col), y: centre(row) },
				PLAYER_COLLISION_RADIUS
			);
		reached = new Uint8Array(cols * rows);
		const queue = [Math.floor(start.y / STEP_PX) * cols + Math.floor(start.x / STEP_PX)];
		reached[queue[0]!] = 1;
		while (queue.length > 0) {
			const index = queue.pop()!;
			const col = index % cols;
			const row = (index - col) / cols;
			for (const [nextCol, nextRow] of [
				[col + 1, row],
				[col - 1, row],
				[col, row + 1],
				[col, row - 1]
			] as const) {
				if (nextCol < 0 || nextRow < 0 || nextCol >= cols || nextRow >= rows) continue;
				const next = nextRow * cols + nextCol;
				if (reached[next] || !standable(nextCol, nextRow)) continue;
				reached[next] = 1;
				queue.push(next);
			}
		}
		reachedByGates.set(gateKey, reached);
	}
	const flood = reached;

	return {
		map,
		/** The tile box around every standing spot reached. */
		extent() {
			const tiles = [...flood.keys()]
				.filter((index) => flood[index])
				.map((index) => ({
					col: Math.floor(centre(index % cols) / 32),
					row: Math.floor(centre(Math.floor(index / cols)) / 32)
				}));
			return {
				left: Math.min(...tiles.map((tile) => tile.col)),
				right: Math.max(...tiles.map((tile) => tile.col)),
				top: Math.min(...tiles.map((tile) => tile.row)),
				bottom: Math.max(...tiles.map((tile) => tile.row))
			};
		},
		/** Whether a reachable standing spot lies within `limit` of the point. */
		withinReach(point: Point, limit: number): boolean {
			const span = Math.ceil(limit / STEP_PX);
			const pointCol = Math.floor(point.x / STEP_PX);
			const pointRow = Math.floor(point.y / STEP_PX);
			for (
				let row = Math.max(0, pointRow - span);
				row <= Math.min(rows - 1, pointRow + span);
				row++
			) {
				for (
					let col = Math.max(0, pointCol - span);
					col <= Math.min(cols - 1, pointCol + span);
					col++
				) {
					if (
						flood[row * cols + col] &&
						Math.hypot(centre(col) - point.x, centre(row) - point.y) <= limit
					) {
						return true;
					}
				}
			}
			return false;
		}
	};
}

describe('overworld placements', () => {
	it('keeps placement ids unique within each kind', () => {
		for (const field of [
			'transitions',
			'npcs',
			'ambientNpcs',
			'encounters',
			'combatBounds',
			'pickups',
			'discoveries'
		] as const) {
			const ids = (overworldMap[field] ?? []).map((entry) => entry.id);
			expect(new Set(ids).size, field).toBe(ids.length);
		}
	});

	it('gives every story pack its own pocket', () => {
		expect(overworldMap.combatBounds?.map((bounds) => bounds.encounterIds)).toEqual(
			overworldMap.encounters?.map((encounter) => [encounter.id])
		);
	});

	it('enters each interior at its spawn and steps back out just past the door', () => {
		const navigation = resolveMapNavigationGrid(overworldMap);
		const obstacles = buildMapNavigationObstacles(overworldMap, { includeInteractableNpcs: false });
		const doors = overworldMap.transitions.filter((transition) => !transition.marker);
		expect(doors).toHaveLength(8);
		for (const door of doors) {
			const interior = maps[door.toMapId]!;
			expect(door.arrival, door.id).toEqual({ ...interior.spawn, facing: 'up' });

			const exit = interior.transitions.find((transition) => transition.toMapId === 'overworld');
			const back = overworldDoorArrival(door.toMapId as Parameters<typeof overworldDoorArrival>[0]);
			expect(exit?.arrival, door.id).toEqual(back);
			expect(Math.hypot(back.x - door.x, back.y - door.y), door.id).toBeGreaterThan(
				TRANSITION_TRIGGER_PX
			);
			expect(
				isPositionWalkable(
					navigation,
					obstacles,
					back,
					PLAYER_COLLISION_RADIUS,
					'resting-position'
				),
				door.id
			).toBe(true);
		}
	});

	it('reaches every cache from Grik’s door on the proving day, side trails included', () => {
		const provingDay = quests['prologue-proving-morning'].objectives[0]!.id;
		const { withinReach } = reachableAt(provingDay);
		const unreachable = overworldPlaces.pickups
			.filter((cache) => !withinReach(cache, PLAYER_COLLISION_RADIUS + PICKUP_RADIUS))
			.map((cache) => cache.id);
		expect(unreachable).toEqual([]);
	});

	it('opens the tunnel mouth only on the escape, next to where Grik comes out', () => {
		const cave = overworldMap.transitions.find(
			(transition) => transition.toMapId === 'ruins-threshold'
		)!;
		expect(cave.activeDuring).toEqual({ quests: ['prologue-escape'] });
		expect(Math.hypot(caveArrival.x - cave.x, caveArrival.y - cave.y)).toBeGreaterThan(
			TRANSITION_TRIGGER_PX
		);
		expect(Math.hypot(caveArrival.x - cave.x, caveArrival.y - cave.y)).toBeLessThanOrEqual(256);
		expect(maps['ruins-threshold']!.transitions[0]).toMatchObject({
			toMapId: 'overworld',
			arrival: caveArrival
		});
	});
});

describe('prologue placements', () => {
	const objectiveIds = mainQuestIds.flatMap((questId) =>
		quests[questId].objectives.map((objective) => objective.id)
	);
	const ids = (entries: readonly { id: string }[]) => new Set(entries.map((entry) => entry.id));
	const prologueIds = {
		npcs: ids(prologuePlacements.npcs),
		encounters: ids(prologuePlacements.encounters),
		discoveries: ids(prologuePlacements.discoveries),
		pickups: ids(prologuePlacements.pickups)
	};

	function unreachablePlacements(objectiveId: string, from?: Point): string[] {
		const { map, withinReach } = reachableAt(objectiveId, from);
		const unreachable: string[] = [];
		const check = (kind: string, entry: Point & { id: string }, limit: number) => {
			if (!withinReach(entry, limit))
				unreachable.push(`${kind} ${entry.id} (${entry.x}, ${entry.y})`);
		};

		for (const npc of map.npcs ?? []) {
			if (!prologueIds.npcs.has(npc.id)) continue;
			const npcRadius = isNpcPackFrameName(npc.frameName)
				? NPC_PACK_COLLISION_RADIUS
				: STARTER_NPC_COLLISION_RADIUS;
			check('npc', npc, PLAYER_COLLISION_RADIUS + NPC_INTERACTION_RADIUS + npcRadius);
		}
		for (const discovery of map.discoveries ?? []) {
			if (!prologueIds.discoveries.has(discovery.id)) continue;
			check(
				'discovery',
				discovery,
				PLAYER_COLLISION_RADIUS + (discovery.radius ?? DISCOVERY_RADIUS)
			);
		}
		for (const pickup of map.pickups ?? []) {
			if (!prologueIds.pickups.has(pickup.id)) continue;
			check('pickup', pickup, PLAYER_COLLISION_RADIUS + PICKUP_RADIUS);
		}
		// A pack stands on ground the player can walk onto.
		for (const encounter of map.encounters ?? []) {
			if (!prologueIds.encounters.has(encounter.id)) continue;
			check('encounter', encounter, STEP_PX);
		}
		return unreachable;
	}

	it.each(objectiveIds)(
		'keeps every live prologue placement within reach at %s',
		(objectiveId) => {
			expect(unreachablePlacements(objectiveId)).toEqual([]);
		},
		30_000
	);

	const trialQuests = [
		'prologue-trial-tracks',
		'prologue-trial-mistfen',
		'prologue-trial-boar-king',
		'prologue-hunters-name'
	] as const;
	const encountersAt = (objectiveId: string) =>
		(
			applyStoryGates(overworldMap, getStoryProgress(questStateAt(objectiveId))).encounters ?? []
		).map((encounter) => encounter.id);
	const roamingPacks = prologuePlacements.encounters
		.filter(({ id, foes }) => {
			const lead = foes[0]?.enemyId;
			return (lead === 'forest-wolf' || lead === 'mist-toad') && id !== 'dream-wolf';
		})
		.map(({ id }) => id);

	// Grik leaves home with no spear: nothing on the overworld may pick a fight with him yet.
	it.each(quests['prologue-proving-morning'].objectives.map((objective) => objective.id))(
		'has no beast out on the proving morning at %s',
		(objectiveId) => {
			expect(encountersAt(objectiveId)).toEqual([]);
		}
	);

	it.each(trialQuests.flatMap((questId) => quests[questId].objectives.map(({ id }) => id)))(
		'has every wolf and toad pack out at %s',
		(objectiveId) => {
			expect(encountersAt(objectiveId)).toEqual(expect.arrayContaining(roamingPacks));
		}
	);

	// A lost raid fight wakes Grik in the shrine (core/battle.ts): its door must lead back to
	// the soldiers, Borak and the captain through the burning village.
	it.each(quests['prologue-raid'].objectives.map((objective) => objective.id))(
		'walks from the shrine door back to every live prologue placement at %s',
		(objectiveId) => {
			const shrineDoor = overworldDoorArrival('shrine-of-aurora-interior');
			expect(unreachablePlacements(objectiveId, shrineDoor)).toEqual([]);
		},
		30_000
	);
});

describe('the dream hunt', () => {
	const objectiveIds = quests['prologue-dream-hunt'].objectives.map((objective) => objective.id);
	/** Every overworld entry a quest or a walk could turn up, by kind. */
	const liveIds = (objectiveId: string) => {
		const map = applyStoryGates(overworldMap, getStoryProgress(questStateAt(objectiveId)));
		return {
			npcs: (map.npcs ?? []).map((entry) => entry.id),
			ambientNpcs: (map.ambientNpcs ?? []).map((entry) => entry.id),
			encounters: (map.encounters ?? []).map((entry) => entry.id),
			pickups: (map.pickups ?? []).map((entry) => entry.id),
			discoveries: (map.discoveries ?? []).map((entry) => entry.id)
		};
	};

	it('starts Grik, and wakes him beside Drogg, on their anchors', () => {
		expect(dreamStart).toMatchObject(anchorPoint('dream-start'));
		expect(dreamRiseWake).toMatchObject(anchorPoint('dream-rise-wake'));
	});

	it.each(objectiveIds)(
		'keeps Grik on the hunting trail at %s',
		(objectiveId) => {
			const { left, right, top, bottom } = reachableAt(objectiveId).extent();

			// East of the river bridge, short of the far side of the rise and the south fork.
			expect(left).toBeGreaterThanOrEqual(183);
			expect(right).toBeLessThanOrEqual(229);
			expect(top).toBeGreaterThanOrEqual(164);
			expect(bottom).toBeLessThanOrEqual(222);
		},
		30_000
	);

	it.each(objectiveIds)('has nothing but the dream on the map at %s', (objectiveId) => {
		const others = Object.values(liveIds(objectiveId))
			.flat()
			.filter((id) => !id.startsWith('dream-'));

		expect(others).toEqual([]);
	});

	it('brings the neighbours, caches and packs back for the first trial', () => {
		const live = liveIds('meet-lirra-forest');

		expect(live.ambientNpcs.length).toBeGreaterThan(0);
		expect(live.pickups).toEqual(
			expect.arrayContaining(overworldPlaces.pickups.map((pickup) => pickup.id))
		);
		expect(live.encounters).toContain('wildwood-wolves-mouth');
		expect(
			Object.values(live)
				.flat()
				.filter((id) => id.startsWith('dream-'))
		).toEqual([]);
	});

	it('cannot walk around the end of the dream', () => {
		const ending = overworldMap.discoveries!.find((entry) => entry.id === 'dream-ending')!;
		const open = reachableAt('follow-the-fog').extent();
		const walled = reachableAt('follow-the-fog', undefined, {
			...ending,
			radius: ending.radius! + PLAYER_COLLISION_RADIUS
		}).extent();

		// The trail goes on a little past it, only through it.
		expect(open.top).toBeLessThan(Math.floor(ending.y / 32) - 4);
		expect(walled.top).toBeGreaterThan(Math.floor(ending.y / 32));
	}, 30_000);
});
