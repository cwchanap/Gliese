import { getItem } from '$lib/game/content/items';
import { getShop } from '$lib/game/content/shops';
import { buildAreaMapState, getRegionId } from '$lib/game/core/area-map';
import {
	DEFAULT_HERO_HALF_SIZE,
	heroScreenPosition,
	isHeroInHeroCardZone,
	isInQuestBannerZone
} from '$lib/game/core/hud-occlusion';
import { buildHudQuestState, isStagingLastQuest } from '$lib/game/core/quests';
import { buildShopBuyEntries, buildShopSellEntries } from '$lib/game/core/shop';
import { getHeroBaseStats } from '$lib/game/core/stats';
import type { DialogueSession } from '$lib/game/core/dialogue';
import { getItemText, getShopText } from '$lib/game/i18n/content';
import { getActiveLocale } from '$lib/game/i18n/store';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { emitHudState, type HudState } from '$lib/game/ui-bridge/events';
import { MAX_FRAME_DELTA_MS } from './constants';
import { effectiveStats, type RunState } from './run-state';
import { resolveStatusText, statusMessage, type WorldSceneStatus } from './status';

/** Game-ms a held reward status waits once the field stays visible: the
 *  claiming toast keeps a readable window before the held line lands. */
const HELD_FIELD_STATUS_RELEASE_DELAY_MS = 2_000;
/** Game-ms "Save resumed" stays on a clear field before it clears itself. */
const RESUMED_STATUS_MS = 4_000;

/**
 * What the Svelte HUD sees: builds and publishes `HudState`, and owns the field status line
 * (the last one published, and a reward status held back while something else claims the footer).
 */
export class WorldHud {
	lastPublishedStatus: WorldSceneStatus | null = null;
	/** A named reward status held while something else claims the footer —
	 *  an open dialogue, the same beat's quest-complete toast, or a queued
	 *  story effect about to publish. {@link flushFieldStatus} releases it
	 *  once the field is visibly back; {@link tickHeldFieldStatus} releases it
	 *  after the toast's window when no claim ever arrives. */
	pendingFieldStatus: WorldSceneStatus | null = null;
	/** Remaining delay before a held status may publish while the field
	 *  stays visible; ticked only on clear story ticks. */
	private heldFieldStatusReleaseMs = 0;
	private resumedStatusMs = RESUMED_STATUS_MS;
	private heroOccluded = false;
	private questOccluded = false;
	/** What was in the interact key's reach at the last publish. */
	private publishedInReach: string | null = null;
	/** The region the HUD last named; crossing an already-revealed border must
	 *  still republish, so this compares independently of fog discovery. */
	private lastPublishedRegionId: string | null = null;

	constructor(private readonly scene: WorldScene) {}

	publish(status: WorldSceneStatus | null) {
		const { scene } = this;
		if (scene.sceneShutDown) return;
		const { run } = scene;
		const stats = effectiveStats(run);
		this.lastPublishedStatus = status;
		const map = scene.currentMap();
		const revealedCells = run.mapExploration[scene.mapId] ?? [];
		const quests = buildHudQuestState({ state: run.quests, locale: getActiveLocale() });
		// While the field still shows the end of the dream, the morning's quest stays off the tracker.
		const questHeld = isStagingLastQuest(run.quests);
		this.publishedInReach = scene.dialogue.inReachId();

		emitHudState({
			ready: true,
			mapId: scene.mapId,
			hp: run.playerProgress.hp,
			maxHp: stats.maxHp,
			level: run.playerProgress.level,
			xp: run.playerProgress.xp,
			attack: stats.attack,
			defense: stats.defense,
			heals: getConsumableCount(run),
			status: resolveStatusText(status),
			areaMap: buildAreaMapState({
				map,
				player: {
					x: scene.player?.x ?? map.spawn.x,
					y: scene.player?.y ?? map.spawn.y
				},
				revealedCells,
				quests: run.quests,
				locale: getActiveLocale(),
				seenDiscoveries: [...run.seenDiscoveryIds]
			}),
			wallet: { ...run.wallet },
			heroOccluded: this.heroOccluded,
			questOccluded: this.questOccluded,
			nearbyShop: buildNearbyShop(scene.dialogue.nearbyShopId),
			shop: buildOpenShop(run, scene.dialogue.openShopId, scene.dialogue.nearbyShopId),
			dialogue: buildHudDialogue(scene.dialogue.session),
			storyEffectPending: scene.story.effectPending,
			fieldHidden: scene.story.hidesFieldHud,
			inReach: this.publishedInReach,
			battle: {
				phase: 'none',
				summary: null,
				active: null
			},
			quests: questHeld ? { ...quests, main: null } : quests,
			inventory: buildHudInventory(run)
		});
	}

	/** Republishes when the interact key's reach has changed, so a control hint can follow it. */
	refreshInReach() {
		if (this.scene.dialogue.inReachId() !== this.publishedInReach) {
			this.publish(this.lastPublishedStatus);
		}
	}

	/** Holds a named reward status for a later close, so neither a dialogue nor the
	 *  completed quest's own toast erases it unseen. */
	holdFieldStatus(status: WorldSceneStatus) {
		this.pendingFieldStatus = status;
		this.heldFieldStatusReleaseMs = HELD_FIELD_STATUS_RELEASE_DELAY_MS;
	}

	/** Runs down the held status's window on a clear tick, then lands it. */
	tickHeldFieldStatus(delta: number) {
		this.heldFieldStatusReleaseMs -= Math.min(Math.max(delta, 0), MAX_FRAME_DELTA_MS);
		if (this.heldFieldStatusReleaseMs <= 0) {
			this.flushFieldStatus(null);
		}
	}

	/** Runs down the "Save resumed" line on a clear tick; nothing else would ever replace it
	 *  for a player who stands still. */
	tickResumedStatus(delta: number) {
		const status = this.lastPublishedStatus;
		if (!status || !('key' in status) || status.key !== 'status.saveResumed') return;
		this.resumedStatusMs -= Math.min(Math.max(delta, 0), MAX_FRAME_DELTA_MS);
		if (this.resumedStatusMs <= 0) this.publish(null);
	}

	/** Publishes the held reward status once the field is visible, or keeps
	 *  it held while a queued/running story effect would overwrite it on the
	 *  next frame — the effect's own session close flushes it then. A held
	 *  scene load never releases it: the failure notice stays the field
	 *  status, so the flush republishes it instead of the held line. */
	flushFieldStatus(fallback: WorldSceneStatus | null) {
		const { story } = this.scene;
		if (story.storySceneHold) {
			this.publish(statusMessage('status.storySceneFailed'));
			return;
		}
		if (this.pendingFieldStatus !== null && story.effectPending) {
			this.publish(fallback);
			return;
		}
		const pending = this.pendingFieldStatus;
		this.pendingFieldStatus = null;
		this.publish(pending ?? fallback);
	}

	/**
	 * Fades the HUD cards that stand over someone: the hero card over Grik, the quest tracker over
	 * Grik or one of the map's NPCs. Republishes only when a flag changes.
	 */
	updateOcclusion(publish = true) {
		const camera = this.scene.cameras?.main;
		const { player } = this.scene;
		if (!camera || !player) {
			return;
		}
		// Sprites scale with the field zoom; the HUD cards stay screen-sized.
		const half = DEFAULT_HERO_HALF_SIZE * camera.zoomX;
		const hero = heroScreenPosition(camera, player);
		const heroOccluded = isHeroInHeroCardZone(hero.x, hero.y, camera.width, camera.height, half);
		const { npcs = [], ambientNpcs = [] } = this.scene.currentMap();
		const questOccluded = [player, ...npcs, ...ambientNpcs].some((actor) => {
			const screen = heroScreenPosition(camera, actor);
			return isInQuestBannerZone(screen.x, screen.y, camera.width, camera.height, half);
		});
		if (heroOccluded === this.heroOccluded && questOccluded === this.questOccluded) {
			return;
		}
		this.heroOccluded = heroOccluded;
		this.questOccluded = questOccluded;
		if (publish) {
			this.publish(this.lastPublishedStatus);
		}
	}

	/** Remembers the hero's region; true when he has crossed into another one since the last call. */
	refreshPublishedRegion(): boolean {
		const { scene } = this;
		const regionId = getRegionId(
			scene.mapId,
			scene.player ? { x: scene.player.x, y: scene.player.y } : scene.currentMap().spawn
		);
		if (regionId === this.lastPublishedRegionId) return false;
		this.lastPublishedRegionId = regionId;
		return true;
	}
}

function buildHudDialogue(session: DialogueSession | null): HudState['dialogue'] {
	if (!session) {
		return null;
	}

	return {
		id: session.id,
		npcId: session.npcId,
		speaker: session.speaker,
		line: session.line,
		lineIndex: session.lineIndex,
		lineCount: session.lineCount,
		mode: session.mode,
		choices: session.choices.map((choice) => ({
			id: choice.id,
			label: choice.label,
			kind:
				choice.intent.type === 'openShop'
					? 'trade'
					: choice.intent.type === 'close'
						? 'leave'
						: 'ask'
		})),
		canClose: session.canClose
	};
}

function buildNearbyShop(nearbyShopId: string | null): HudState['nearbyShop'] {
	if (!nearbyShopId) {
		return null;
	}

	const shop = getShop(nearbyShopId);

	if (!shop) {
		return null;
	}
	const shopText = getShopText(getActiveLocale(), shop.id);

	return {
		shopId: shop.id,
		name: shopText?.name ?? shop.name,
		merchantName: shopText?.merchantName ?? shop.merchantName,
		description: shopText?.description ?? shop.description,
		bustPath: shop.bustPath
	};
}

function buildOpenShop(
	run: RunState,
	openShopId: string | null,
	nearbyShopId: string | null
): HudState['shop'] {
	if (!openShopId || openShopId !== nearbyShopId) {
		return null;
	}

	const shop = getShop(openShopId);

	if (!shop) {
		return null;
	}
	const locale = getActiveLocale();
	const shopText = getShopText(locale, shop.id);

	return {
		shopId: shop.id,
		name: shopText?.name ?? shop.name,
		merchantName: shopText?.merchantName ?? shop.merchantName,
		description: shopText?.description ?? shop.description,
		bustPath: shop.bustPath,
		buy: buildShopBuyEntries(shop.id, run.shopStock, locale, {
			base: getHeroBaseStats(run.playerProgress),
			equipment: run.equipment,
			inventory: run.inventory
		}),
		sell: buildShopSellEntries({ inventory: run.inventory, equipment: run.equipment, locale })
	};
}

function buildHudInventory(run: RunState): HudState['inventory'] {
	return {
		consumables: run.inventory.stacks.flatMap((stack) => {
			const item = getItem(stack.itemId);
			const itemText = item ? getItemText(getActiveLocale(), item.id) : null;

			return item?.type === 'consumable'
				? [
						{
							itemId: item.id,
							name: itemText?.name ?? item.name,
							description: itemText?.description ?? item.description,
							iconPath: item.iconPath,
							quantity: stack.quantity
						}
					]
				: [];
		}),
		equipment: run.inventory.equipment.flatMap((itemId) => {
			const item = getItem(itemId);
			const itemText = item ? getItemText(getActiveLocale(), item.id) : null;

			return item?.type === 'equipment'
				? [
						{
							itemId: item.id,
							name: itemText?.name ?? item.name,
							description: itemText?.description ?? item.description,
							iconPath: item.iconPath,
							slot: item.slot,
							equipped: run.equipment[item.slot] === item.id,
							modifiers: { ...item.modifiers }
						}
					]
				: [];
		}),
		keyItems: run.inventory.stacks.flatMap((stack) => {
			const item = getItem(stack.itemId);
			const itemText = item ? getItemText(getActiveLocale(), item.id) : null;

			return item?.type === 'key'
				? [
						{
							itemId: item.id,
							name: itemText?.name ?? item.name,
							description: itemText?.description ?? item.description,
							iconPath: item.iconPath,
							quantity: stack.quantity
						}
					]
				: [];
		}),
		equipped: { ...run.equipment }
	};
}

function getConsumableCount(run: RunState) {
	return run.inventory.stacks.reduce((total, stack) => {
		const item = getItem(stack.itemId);

		return item?.type === 'consumable' ? total + stack.quantity : total;
	}, 0);
}
