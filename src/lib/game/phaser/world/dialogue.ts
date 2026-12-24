import * as Phaser from 'phaser';

import type { MapAmbientNpc, MapNpc } from '$lib/game/content/maps';
import { facesSealedGate } from '$lib/game/content/maps/grid/runtime';
import { getShop } from '$lib/game/content/shops';
import { NPC_INTERACTION_RADIUS, PLAYER_COLLISION_RADIUS } from '$lib/game/core/collision';
import {
	advanceDialogue,
	buildDialogueFallback,
	chooseDialogueOption,
	type DialogueChoiceResult,
	type DialogueIntent,
	type DialogueSession
} from '$lib/game/core/dialogue';
import { selectNearbyCandidate } from '$lib/game/core/interaction';
import { getStoryProgress } from '$lib/game/core/quests';
import { getActiveLocale } from '$lib/game/i18n/store';
import { playSfx } from '$lib/game/phaser/audio';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { getNpcStoryDialogue } from '$lib/game/story/client';
import { INTERACT_COOLDOWN_MS } from './constants';
import { getNpcCollisionRadius } from './movement';
import {
	shopSpeaker,
	statusMessage,
	travelerSpeaker,
	uiText,
	type WorldSceneStatus
} from './status';

const nearbyNpcStatus = (npc: MapNpc): WorldSceneStatus =>
	statusMessage('status.npcNearby', { npcName: { npcId: npc.id, fallback: npc.name } });

/** The one-line system notes (nothing to say, no shop in reach) are not conversations. */
const isTransientFallbackSession = (session: DialogueSession): boolean =>
	session.id.startsWith('fallback:') &&
	session.npcId === null &&
	session.mode === 'system' &&
	session.choices.length === 0;

/**
 * Who the hero is near and what he is saying to them: the proximity prompt, the interact key,
 * the open dialogue session, and the shop that conversation can open. Prose comes from the
 * story client; the session's traversal is `core/dialogue`.
 */
export class NpcDialogue {
	/** The open dialogue; the world's moving parts freeze while it is up. */
	session: DialogueSession | null = null;
	nearbyShopId: string | null = null;
	openShopId: string | null = null;
	currentNearbyNpcId: string | null = null;
	currentNearbyNpcStatus: WorldSceneStatus | null = null;
	/** The open talk or description is not saved yet: no slot is written until it has been
	 *  read, so Continue never lands past lines the player has not seen. */
	saveOwed = false;

	constructor(private readonly scene: WorldScene) {}

	/** Keeps the proximity prompt and the nearby shop in step with where the hero stands. */
	updateProximity() {
		const { scene } = this;
		if (!scene.player) {
			return;
		}

		const nearbyNpc = this.findNearbyNpc();

		if (!nearbyNpc) {
			if (this.currentNearbyNpcId && this.isTrackedAmbientNpcNearby(this.currentNearbyNpcId)) {
				return;
			}

			const hadShop = this.nearbyShopId !== null;
			const hadNearbyStatus =
				this.currentNearbyNpcStatus !== null &&
				scene.hud.lastPublishedStatus === this.currentNearbyNpcStatus;
			this.currentNearbyNpcId = null;
			this.currentNearbyNpcStatus = null;
			scene.storyDialogueSeq++;
			this.nearbyShopId = null;
			this.openShopId = null;

			if (hadShop) {
				scene.hud.publish(statusMessage('status.shopOutOfReach'));
			} else if (hadNearbyStatus) {
				scene.hud.publish(null);
			}

			return;
		}

		this.nearbyShopId = nearbyNpc.shopId ?? null;

		if (this.openShopId && this.openShopId !== this.nearbyShopId) {
			this.openShopId = null;
		}

		if (this.currentNearbyNpcId === nearbyNpc.id) {
			return;
		}

		const nearbyStatus = nearbyNpcStatus(nearbyNpc);
		this.currentNearbyNpcId = nearbyNpc.id;
		this.currentNearbyNpcStatus = nearbyStatus;
		scene.hud.publish(nearbyStatus);
	}

	/** Opens `session` as the field's dialogue. */
	show(session: DialogueSession) {
		this.session = session;
	}

	/** A carried status must outlive the first update(): mark an in-range NPC's proximity
	 *  prompt as already published so `updateProximity`'s "nearby" cannot overwrite it. */
	markNearbyPromptPublished() {
		const nearbyNpc = this.findNearbyNpc();
		if (nearbyNpc) {
			this.currentNearbyNpcId = nearbyNpc.id;
			this.currentNearbyNpcStatus = nearbyNpcStatus(nearbyNpc);
		}
	}

	/** What the interact key would reach from here: an NPC, else a discovery. */
	inReachId(): string | null {
		return (
			this.findNearbyNpc()?.dialogueId ?? this.scene.interactions.findNearbyDiscovery()?.id ?? null
		);
	}

	/** The interact key: reads a discovery, or talks to the NPC in reach. */
	handleInteractInput(interactPressed: boolean) {
		if (!interactPressed) {
			return;
		}

		const { interactions } = this.scene;
		const nearbyNpc = this.findNearbyNpc();

		if (this.session) {
			if (!nearbyNpc || !isTransientFallbackSession(this.session)) {
				return;
			}
		}

		if (!nearbyNpc) {
			const discovery = interactions.findNearbyDiscovery();
			if (discovery) {
				interactions.readDiscovery(discovery);
				return;
			}
		}

		this.interactWithNearbyNpc(nearbyNpc);
	}

	advance() {
		const { session } = this;
		if (!session) {
			return;
		}

		if (session.lineIndex + 1 >= session.lineCount && session.choices.length === 0) {
			this.end();
			return;
		}

		this.session = advanceDialogue(session);
		playSfx(this.scene, 'ui-select');
		this.scene.hud.publish(statusMessage('status.dialogueUpdated'));
	}

	choose(choiceId: string) {
		if (!this.session) {
			this.session = buildDialogueFallback(
				travelerSpeaker(),
				uiText('content.dialogue.system.noDialogueOpen')
			);
			this.scene.hud.publish(statusMessage('status.noDialogueOpen'));
			return;
		}

		const result = chooseDialogueOption({
			session: this.session,
			choiceId,
			fallbackLine: uiText('content.dialogue.system.optionNotAvailable')
		});
		this.applyChoiceResult(result);
	}

	/** Ends the open dialogue and flushes any held reward status exactly
	 *  once, so it lands where the player can see it — after the dialogue is
	 *  gone and FieldHud is mounted again. */
	end() {
		// Only a real conversation supersedes an in-flight dialogue request:
		// dismissing a transient fallback line while an NPC request is still
		// loading must not cancel that conversation.
		if (this.session && !isTransientFallbackSession(this.session)) {
			this.scene.storyDialogueSeq++;
		}
		this.session = null;
		this.scene.interactCooldownMs = INTERACT_COOLDOWN_MS;
		this.settle();
		this.scene.hud.flushFieldStatus(null);
	}

	/** Opens the shop the hero stands at; also the dialogue's `openShop` intent. */
	openShop(shopId: string): boolean {
		const { scene } = this;
		if (this.nearbyShopId !== shopId || !getShop(shopId)) {
			this.session = buildDialogueFallback(
				shopSpeaker(),
				uiText('content.dialogue.system.shopOutOfReach')
			);
			this.settle();
			scene.hud.publish(statusMessage('status.noShopNearby'));
			return false;
		}

		scene.storyDialogueSeq++;
		this.openShopId = shopId;
		this.session = null;
		this.settle();
		// A shop intent supersedes the session without a field-visible close:
		// a held reward status stays held and flushes when the shop closes.
		scene.hud.publish(statusMessage('status.shopOpened'));
		return true;
	}

	closeShop() {
		this.openShopId = null;
		this.scene.hud.flushFieldStatus(statusMessage('status.shopClosed'));
	}

	/** The dialogue on screen is over, however it ended: writes the autosave it owed. */
	private settle() {
		const sceneRead = this.scene.story.finishStoryScene();
		if (!sceneRead && !this.saveOwed) return;
		this.saveOwed = false;
		void this.scene.saves.writeAutosave(this.scene.saves.buildSaveState());
	}

	private findNearbyNpc(): MapNpc | undefined {
		return this.findNearbyCandidate(this.scene.currentMap().npcs);
	}

	private applyChoiceResult(result: DialogueChoiceResult) {
		this.session = result.session;

		if (result.intent) {
			this.applyIntent(result.intent);
			return;
		}

		this.scene.hud.publish(statusMessage('status.dialogueUpdated'));
	}

	private applyIntent(intent: DialogueIntent) {
		switch (intent.type) {
			case 'openShop':
				this.openShop(intent.shopId);
				return;
			case 'close':
				this.end();
				return;
		}
	}

	private interactWithNearbyNpc(nearbyNpc: MapNpc | undefined) {
		const { scene } = this;
		if (this.session && !isTransientFallbackSession(this.session)) {
			return;
		}

		if (!nearbyNpc) {
			const ambientNpc = this.findNearbyCandidate(scene.currentMap().ambientNpcs, true);
			if (!ambientNpc) {
				const map = scene.currentMap();
				if (scene.player && facesSealedGate(map, scene.player.x, scene.player.y, scene.facing)) {
					scene.hud.publish(statusMessage('status.wayBarred'));
				}
				return;
			}
			this.session = buildDialogueFallback(
				travelerSpeaker(),
				uiText('content.dialogue.system.nothingToSay')
			);
			const publishedStatus = statusMessage('status.nothingToSay');
			this.currentNearbyNpcId = ambientNpc.id;
			this.currentNearbyNpcStatus = publishedStatus;
			scene.hud.publish(publishedStatus);
			return;
		}

		this.currentNearbyNpcId = nearbyNpc.id;
		this.currentNearbyNpcStatus = nearbyNpcStatus(nearbyNpc);
		this.nearbyShopId = nearbyNpc.shopId ?? null;
		void this.startStoryDialogue(nearbyNpc);
	}

	private async startStoryDialogue(nearbyNpc: MapNpc) {
		const { scene } = this;
		const requestSeq = ++scene.storyDialogueSeq;

		try {
			const session = await getNpcStoryDialogue({
				npcId: nearbyNpc.dialogueId,
				mapId: scene.mapId,
				locale: getActiveLocale(),
				progress: getStoryProgress(scene.run.quests)
			});

			if (scene.storyDialogueSeq !== requestSeq) {
				return;
			}

			this.session = session;
			// The talk is saved when it ends: until then Continue lands before it.
			this.saveOwed = true;
			// Talking is what a talk objective counts, so the line the player reads
			// is the one written for the objective it completes. A talk that
			// advances the quest is a story beat: it cannot be closed or skipped.
			scene.story.applyQuestProgress(
				{ type: 'talk-to-npc', npcId: nearbyNpc.dialogueId },
				nearbyNpcStatus(nearbyNpc),
				(advanced) => {
					if (advanced && this.session === session) {
						session.canClose = false;
					}
				}
			);
		} catch (error) {
			console.error(
				'[story] story dialogue failed for npc=%s map=%s locale=%s:',
				nearbyNpc.dialogueId,
				scene.mapId,
				getActiveLocale(),
				error
			);

			if (scene.storyDialogueSeq !== requestSeq) {
				return;
			}

			this.session = buildDialogueFallback(
				travelerSpeaker(),
				uiText('content.dialogue.system.noDialogueAvailable')
			);
			scene.hud.publish(statusMessage('status.dialogueUpdated'));
		}
	}

	private isTrackedAmbientNpcNearby(ambientNpcId: string): boolean {
		const { player } = this.scene;
		if (!player) {
			return false;
		}
		const ambientNpc = this.scene.currentMap().ambientNpcs?.find((npc) => npc.id === ambientNpcId);
		if (!ambientNpc) {
			return false;
		}
		const distance = Phaser.Math.Distance.Between(player.x, player.y, ambientNpc.x, ambientNpc.y);
		return (
			distance <=
			PLAYER_COLLISION_RADIUS + NPC_INTERACTION_RADIUS + getNpcCollisionRadius(ambientNpc)
		);
	}

	private findNearbyCandidate<TNpc extends MapNpc | MapAmbientNpc>(
		npcs: readonly TNpc[] | undefined,
		requireFacing = false
	): TNpc | undefined {
		const { player, facing } = this.scene;
		if (!player || !npcs || npcs.length === 0) {
			return undefined;
		}

		return selectNearbyCandidate({
			origin: { x: player.x, y: player.y },
			facing,
			reach: PLAYER_COLLISION_RADIUS + NPC_INTERACTION_RADIUS,
			requireFacing,
			candidates: npcs.map((npc) => ({
				npc,
				id: npc.id,
				x: npc.x,
				y: npc.y,
				radius: getNpcCollisionRadius(npc)
			}))
		})?.npc;
	}
}
