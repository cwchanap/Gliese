import * as Phaser from 'phaser';

import type { MapDiscovery, MapTransition } from '$lib/game/content/maps';
import { DISCOVERY_MARKER } from '$lib/game/content/maps/markers';
import { grantItems } from '$lib/game/core/equipment';
import { loopFrame } from '$lib/game/core/field-animation';
import { buildDialogueFallback } from '$lib/game/core/dialogue';
import { isInTransitionZone } from '$lib/game/core/navigation';
import { getActiveLocale } from '$lib/game/i18n/store';
import { t } from '$lib/game/i18n/translate';
import { playSfx } from '$lib/game/phaser/audio';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { PLAYER_RADIUS } from './movement';
import { statusMessage } from './status';

const PICKUP_RADIUS = 18;
export const DISCOVERY_INTERACT_RADIUS = 64;
// World markers stay hidden until the player is within this distance, so a normal
// camera view never shows a cluster of pulsing circles — at most the one(s) nearby.
const DISCOVERY_REVEAL_RADIUS = 240;
export const PICKUP_COLLECT_RADIUS = PLAYER_RADIUS + PICKUP_RADIUS;

/** What the hero can walk into, pick up or read on the field: transitions, pickups, discoveries. */
export class FieldInteractions {
	pickupMarkers = new Map<string, Phaser.GameObjects.Image>();
	discoveryMarkers = new Map<string, Phaser.GameObjects.Image>();
	/** Transitions the hero stood in when a battle sent him back; they stay inert until he steps out. */
	private battleReturnTransitions = new Set<string>();

	constructor(private readonly scene: WorldScene) {}

	/** The hero came back from a battle standing in these transitions' zones. */
	holdBattleReturnTransitions(transitions: readonly MapTransition[]) {
		const { player } = this.scene;
		this.battleReturnTransitions = new Set(
			transitions
				.filter((transition) => isInTransitionZone(transition, player!))
				.map((transition) => transition.id)
		);
	}

	/** Restarts the scene on the other side of the transition the hero stands in; true when it did. */
	tryTransition() {
		const { scene } = this;
		const { player } = scene;
		if (!player) {
			return false;
		}

		const map = scene.currentMap();
		const hasLivingEnemies = scene.encounters.hasLivingEnemies();

		for (const transition of map.transitions) {
			if (!isInTransitionZone(transition, player)) {
				this.battleReturnTransitions.delete(transition.id);
				continue;
			}

			if (
				this.battleReturnTransitions.has(transition.id) ||
				(transition.requiresClear === true && hasLivingEnemies)
			) {
				continue;
			}

			scene.scene.restart({
				saveState: scene.saves.buildTransitionSaveState(transition),
				reason: 'transition'
			});
			return true;
		}

		return false;
	}

	tryCollectPickup() {
		const { scene } = this;
		const { player, run, story } = scene;
		if (!player) {
			return;
		}

		const map = scene.currentMap();

		for (const pickup of map.pickups ?? []) {
			if (run.collectedPickupIds.has(pickup.id)) {
				continue;
			}

			const distance = Phaser.Math.Distance.Between(player.x, player.y, pickup.x, pickup.y);

			if (distance > PICKUP_COLLECT_RADIUS) {
				continue;
			}

			const granted = grantItems({ inventory: run.inventory, equipment: run.equipment }, [
				{ itemId: pickup.itemId, quantity: pickup.quantity }
			]);
			run.inventory = granted.inventory;
			run.equipment = granted.equipment;
			run.collectedPickupIds.add(pickup.id);
			playSfx(scene, 'pickup');
			this.pickupMarkers.get(pickup.id)?.setVisible(false);
			const equippedItemId = granted.equipped.at(-1);
			const pickupEquipStatus =
				equippedItemId !== undefined
					? statusMessage('status.equippedItem', {
							itemName: { itemId: equippedItemId }
						})
					: null;
			story.applyQuestProgress(
				{
					type: 'collect-item',
					mapId: scene.mapId,
					pickupId: pickup.id,
					itemId: pickup.itemId,
					quantity: pickup.quantity
				},
				scene.dialogue.session
					? statusMessage('status.foundItem', {
							itemName: { itemId: pickup.itemId }
						})
					: (pickupEquipStatus ??
							statusMessage('status.foundItem', {
								itemName: { itemId: pickup.itemId }
							})),
				undefined,
				pickupEquipStatus
			);
			// Pickup is a durable point: persist after the collect-item quest event
			// so quest progress and rewards land in the same autosave.
			void scene.saves.writeAutosave(scene.saves.buildSaveState());
			return;
		}
	}

	/** Shows the glint of the discoveries the hero is near; the rest stay hidden. */
	updateDiscoveryMarkers() {
		const { scene } = this;
		const { player } = scene;
		if (!player) {
			return;
		}

		const map = scene.currentMap();

		for (const discovery of map.discoveries ?? []) {
			const marker = this.discoveryMarkers.get(discovery.id);
			if (!marker) {
				continue;
			}

			const distance = Phaser.Math.Distance.Between(player.x, player.y, discovery.x, discovery.y);
			marker.setVisible(distance <= DISCOVERY_REVEAL_RADIUS);
		}
	}

	/** Moves the discovery glints to the field clock's time. */
	animateDiscoveries(elapsedMs: number) {
		const glint = loopFrame(DISCOVERY_MARKER.loop, elapsedMs);
		for (const marker of this.discoveryMarkers.values()) {
			// Between blooms the glint rests, drawn as nothing.
			if (glint < 0) marker.setAlpha(0);
			else marker.setAlpha(1).setFrame(DISCOVERY_MARKER.frames[glint]!, false, false);
		}
	}

	/** Reads the discovery that fires by itself once the hero walks into it; true when one did. */
	tryEnterDiscovery(): boolean {
		const { scene } = this;
		const { player, run } = scene;
		if (!player) {
			return false;
		}

		const discovery = (scene.currentMap().discoveries ?? []).find(
			(candidate) =>
				candidate.trigger === 'enter' &&
				!run.seenDiscoveryIds.has(candidate.id) &&
				Phaser.Math.Distance.Between(player.x, player.y, candidate.x, candidate.y) <=
					PLAYER_RADIUS + (candidate.radius ?? DISCOVERY_INTERACT_RADIUS)
		);
		if (!discovery) {
			return false;
		}

		this.readDiscovery(discovery);
		return true;
	}

	/** The discovery the interact key would read; the ones that fire by themselves are not it. */
	findNearbyDiscovery(): MapDiscovery | undefined {
		const { scene } = this;
		const { player } = scene;
		if (!player) {
			return undefined;
		}

		const map = scene.currentMap();

		return (map.discoveries ?? [])
			.map((discovery) => ({
				discovery,
				distance: Phaser.Math.Distance.Between(player.x, player.y, discovery.x, discovery.y)
			}))
			.filter(
				({ discovery, distance }) =>
					discovery.trigger !== 'enter' &&
					distance <= PLAYER_RADIUS + (discovery.radius ?? DISCOVERY_INTERACT_RADIUS)
			)
			.sort((left, right) => left.distance - right.distance)[0]?.discovery;
	}

	readDiscovery(discovery: MapDiscovery) {
		const { scene } = this;
		const { run } = scene;
		const locale = getActiveLocale();
		scene.storyDialogueSeq++;
		if (discovery.sceneId) {
			// The discovery's own scene queues ahead of whatever this inspection
			// unlocks, so a failed fetch takes the same hold-and-replay path as
			// any queued play-scene effect: later cues wait behind it and the
			// checkpoint still carries it for Continue to replay.
			run.quests.pendingEffects.unshift({ type: 'play-scene', sceneId: discovery.sceneId });
		} else if (discovery.descriptionKey) {
			scene.dialogue.show(
				buildDialogueFallback(t(locale, discovery.labelKey), t(locale, discovery.descriptionKey))
			);
			scene.dialogue.saveOwed = true;
		}

		run.seenDiscoveryIds.add(discovery.id);
		scene.story.applyQuestProgress(
			{ type: 'inspect', discoveryId: discovery.id },
			statusMessage('status.dialogueUpdated')
		);
		// Discovery is a durable point: persist the seen id and any quest progress. A scene it
		// queued is in the snapshot; a description still open holds the write until it closes.
		void scene.saves.writeAutosave(scene.saves.buildSaveState());
	}
}
