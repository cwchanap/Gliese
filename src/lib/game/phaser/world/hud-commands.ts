import { getItem, type EquipmentSlot } from '$lib/game/content/items';
import { getShop } from '$lib/game/content/shops';
import { equipItem, unequipSlot } from '$lib/game/core/equipment';
import { consumeStackItem } from '$lib/game/core/inventory';
import {
	buyShopItem,
	sellInventoryItem,
	type ShopBuyFailureReason,
	type ShopSellFailureReason
} from '$lib/game/core/shop';
import { clampHpToMax } from '$lib/game/core/stats';
import { playSfx } from '$lib/game/phaser/audio';
import type { WorldScene } from '$lib/game/phaser/scenes/WorldScene';
import { serializeSaveState } from '$lib/game/save/save-state';
import type { HudCommand } from '$lib/game/ui-bridge/events';
import { effectiveStats } from './run-state';
import { statusMessage, type WorldSceneStatus } from './status';

// HUD commands that can never change the save payload — battle-scoped ones
// return before mutating, pause/resume and shop open/close only touch
// runtime flags, save-slot writes its own slot, and the dialogue commands
// write their own autosave when a conversation ends. Anything not listed
// keeps the before/after compare so a new command can't silently skip the
// durable-mutation autosave.
const NON_MUTATING_HUD_COMMANDS: ReadonlySet<HudCommand['type']> = new Set([
	'dismiss-battle-summary',
	'battle-cycle-target',
	'battle-select-target',
	'battle-cycle-order',
	'battle-call-ally',
	'battle-flee',
	'pause-game',
	'resume-game',
	'save-slot',
	'open-shop',
	'close-shop',
	'dialogue-advance',
	'dialogue-choose',
	'dialogue-close',
	'dialogue-layout',
	'chapter-title-done'
]);

export function handleHudCommand(scene: WorldScene, command: HudCommand) {
	// Commands that can't touch the save payload skip the before/after
	// serialization entirely — they were paying two serializeSaveState
	// calls per keypress for nothing.
	if (NON_MUTATING_HUD_COMMANDS.has(command.type)) {
		applyHudCommand(scene, command);
		return;
	}
	// Durable-mutation autosave: compare the serialized state before/after the
	// command and persist slot 0 only when the command changed something.
	const before = serializeSaveState(scene.saves.buildSaveState());
	applyHudCommand(scene, command);
	const after = scene.saves.buildSaveState();

	if (serializeSaveState(after) !== before) {
		void scene.saves.writeAutosave(after);
	}
}

function applyHudCommand(scene: WorldScene, command: HudCommand) {
	const { dialogue, hud } = scene;
	switch (command.type) {
		case 'dismiss-battle-summary':
		case 'battle-cycle-target':
		case 'battle-select-target':
		case 'battle-cycle-order':
		case 'battle-call-ally':
		case 'battle-flee':
			// Battle-scoped commands are handled by the battle scene.
			return;
		case 'pause-game':
			scene.simulationPaused = true;
			// Opening an overlay takes over the footer: drop transient field
			// copy (a non-mutating publish) so stale text like "Recovered HP"
			// or "Saved" cannot leak into Save/System, while keeping an
			// active story-scene hold notice visible.
			if (scene.story.storySceneHold) {
				publishStoryHoldNotice(scene);
			} else {
				hud.publish(null);
			}
			return;
		case 'resume-game':
			scene.simulationPaused = false;
			if (scene.story.storySceneHold) {
				publishStoryHoldNotice(scene);
			} else if (
				dialogue.currentNearbyNpcId &&
				dialogue.currentNearbyNpcStatus &&
				hud.lastPublishedStatus === null
			) {
				hud.publish(dialogue.currentNearbyNpcStatus);
			}
			return;
		case 'heal':
			consumeHeal(scene);
			return;
		case 'save-slot':
			scene.saves.writeManualSlot(command.slot);
			return;
		case 'use-item':
			useItem(scene, command.itemId);
			return;
		case 'equip-item':
			equipInventoryItem(scene, command.itemId);
			return;
		case 'unequip-slot':
			unequipInventorySlot(scene, command.slot);
			return;
		case 'open-shop':
			dialogue.openShop(command.shopId);
			return;
		case 'close-shop':
			dialogue.closeShop();
			return;
		case 'buy-shop-item':
			buyOpenShopItem(scene, command.shopId, command.stockId);
			return;
		case 'sell-inventory-item':
			sellOpenShopItem(scene, command.itemId);
			return;
		case 'dialogue-advance':
			dialogue.advance();
			return;
		case 'dialogue-close':
			if (dialogue.session && !dialogue.session.canClose) {
				return;
			}
			dialogue.end();
			return;
		case 'dialogue-choose':
			dialogue.choose(command.choiceId);
			return;
		case 'dialogue-layout':
			scene.fieldCamera.setDialogueCovers(command.covers);
			return;
		case 'chapter-title-done':
			scene.story.finishChapterTitle();
			return;
	}
}

/** Keeps the story-scene failure notice on the footer unless it already is. */
function publishStoryHoldNotice(scene: WorldScene) {
	const last = scene.hud.lastPublishedStatus;
	if (!last || !('key' in last) || last.key !== 'status.storySceneFailed') {
		scene.hud.publish(statusMessage('status.storySceneFailed'));
	}
}

function consumeHeal(scene: WorldScene) {
	const healingItem = scene.run.inventory.stacks.find((stack) => {
		const item = getItem(stack.itemId);

		return item?.type === 'consumable' && item.effect.type === 'heal';
	});

	if (!healingItem) {
		scene.hud.publish(statusMessage('status.noHealCharges'));
		return;
	}

	useItem(scene, healingItem.itemId);
}

function useItem(scene: WorldScene, itemId: string) {
	const { run, hud } = scene;
	const item = getItem(itemId);

	if (item?.type !== 'consumable' || item.effect.type !== 'heal') {
		hud.publish(statusMessage('status.itemCannotBeUsed'));
		return;
	}

	const maxHp = effectiveStats(run).maxHp;

	if (run.playerProgress.hp >= maxHp) {
		hud.publish(statusMessage('status.hpAlreadyFull'));
		return;
	}

	const result = consumeStackItem(run.inventory, itemId);

	if (!result.consumed) {
		hud.publish(statusMessage('status.itemCannotBeUsed'));
		return;
	}

	run.inventory = result.inventory;
	run.playerProgress = {
		...run.playerProgress,
		hp: Math.min(maxHp, run.playerProgress.hp + item.effect.amount)
	};
	playSfx(scene, 'heal');
	hud.publish(statusMessage('status.recoveredHp'));
}

function equipInventoryItem(scene: WorldScene, itemId: string) {
	const { run, hud } = scene;
	const result = equipItem(run.equipment, run.inventory.equipment, itemId);

	if (!result.equipped) {
		hud.publish(statusMessage('status.itemCannotBeEquipped'));
		return;
	}

	run.equipment = result.equipment;
	run.playerProgress = {
		...run.playerProgress,
		hp: clampHpToMax(run.playerProgress.hp, effectiveStats(run))
	};
	hud.publish(statusMessage('status.equippedItem', { itemName: { itemId } }));
}

function unequipInventorySlot(scene: WorldScene, slot: EquipmentSlot) {
	const { run } = scene;
	run.equipment = unequipSlot(run.equipment, slot);
	run.playerProgress = {
		...run.playerProgress,
		hp: clampHpToMax(run.playerProgress.hp, effectiveStats(run))
	};
	scene.hud.publish(statusMessage('status.unequippedItem'));
}

function buyOpenShopItem(scene: WorldScene, shopId: string, stockId: string) {
	const { run, dialogue, hud } = scene;
	if (dialogue.openShopId !== shopId || dialogue.nearbyShopId !== shopId) {
		hud.publish(statusMessage('status.noShopNearby'));
		return;
	}

	const result = buyShopItem({
		shopId,
		stockId,
		wallet: run.wallet,
		inventory: run.inventory,
		stockState: run.shopStock
	});

	if (!result.purchased) {
		hud.publish(formatBuyFailure(result.reason));
		return;
	}

	const itemId = getShop(shopId)?.stock.find((entry) => entry.id === stockId)?.itemId;
	run.wallet = result.wallet;
	run.inventory = result.inventory;
	run.shopStock = result.stockState;
	playSfx(scene, 'coins');
	hud.publish(statusMessage('status.boughtItem', { itemName: { itemId: itemId ?? '' } }));
}

function sellOpenShopItem(scene: WorldScene, itemId: string) {
	const { run, dialogue, hud } = scene;
	if (!dialogue.openShopId || dialogue.nearbyShopId !== dialogue.openShopId) {
		hud.publish(statusMessage('status.noShopNearby'));
		return;
	}

	const result = sellInventoryItem({
		itemId,
		wallet: run.wallet,
		inventory: run.inventory,
		equipment: run.equipment
	});

	if (!result.sold) {
		hud.publish(formatSellFailure(result.reason));
		return;
	}

	run.wallet = result.wallet;
	run.inventory = result.inventory;
	playSfx(scene, 'coins');
	hud.publish(statusMessage('status.soldItem', { itemName: { itemId } }));
}

function formatBuyFailure(reason: ShopBuyFailureReason): WorldSceneStatus {
	if (reason === 'not-enough-coins') return statusMessage('status.notEnoughCoins');
	if (reason === 'out-of-stock') return statusMessage('status.itemOutOfStock');

	return statusMessage('status.itemCannotBeBought');
}

function formatSellFailure(reason: ShopSellFailureReason): WorldSceneStatus {
	if (reason === 'equipped-item') return statusMessage('status.equippedItemCannotBeSold');
	if (reason === 'item-not-owned') return statusMessage('status.itemNotOwned');

	return statusMessage('status.itemCannotBeSold');
}
