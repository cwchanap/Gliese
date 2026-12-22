import { getItem } from '$lib/game/content/items';
import { isQuestId } from '$lib/game/content/quests';
import { getItemText, getNpcText, getQuestText } from '$lib/game/i18n/content';
import { getActiveLocale } from '$lib/game/i18n/store';
import { t, type MessageKey } from '$lib/game/i18n/translate';
import type { WorldSceneData } from '$lib/game/phaser/scenes/WorldScene';

/** A param value may name game content by id, resolved in the publication locale
 * instead of freezing one locale's string. */
export type WorldSceneStatusName = {
	npcId?: string;
	itemId?: string;
	questId?: string;
	/** Freeform fallback when the content catalog lacks the id. */
	fallback?: string;
};

/** Transient field-status payload: a MessageKey + params retained so a
 * locale switch (or a story-gate restart's re-create) retranslates it at
 * publish time; `text` is the freeform fallback for statuses without a
 * message key. `null` clears the field copy. */
export type WorldSceneStatus =
	| {
			key: MessageKey;
			params?: Record<string, string | number | WorldSceneStatusName>;
	  }
	| { text: string };

type StatusParams = Record<string, string | number | WorldSceneStatusName>;

/** A UI string in the active locale, for lines shown right away (dialogue copy). */
export function uiText(key: MessageKey, params: Record<string, string | number> = {}) {
	return t(getActiveLocale(), key, params);
}

/** Retains the message identity so the active locale resolves it at
 *  publish time (see `WorldHud.publish`). */
export function statusMessage(key: MessageKey, params: StatusParams = {}): WorldSceneStatus {
	return { key, params };
}

/** The footer copy a status publishes in the active locale; no status is no copy. */
export function resolveStatusText(status: WorldSceneStatus | null): string {
	if (status === null) return '';
	if (!('key' in status)) return status.text;
	return t(getActiveLocale(), status.key, resolveStatusParams(status.params));
}

/** Resolves content-name params in the publication locale, so a locale
 * switch retranslates the name and not just the surrounding template. */
function resolveStatusParams(params: StatusParams | undefined): Record<string, string | number> {
	if (!params) return {};
	const resolved: Record<string, string | number> = {};
	for (const [name, value] of Object.entries(params)) {
		resolved[name] = typeof value === 'object' ? resolveStatusName(value) : value;
	}
	return resolved;
}

/** Resolves one content-name param in the active locale. */
function resolveStatusName(value: WorldSceneStatusName): string {
	if (value.npcId !== undefined) {
		return getNpcText(getActiveLocale(), value.npcId)?.name ?? value.fallback ?? value.npcId;
	}
	if (value.itemId !== undefined) return getItemName(value.itemId, value.fallback);
	if (value.questId !== undefined) return getQuestTitle(value.questId, value.fallback);
	return value.fallback ?? '';
}

function getItemName(itemId: string | undefined, fallback = 'item') {
	if (!itemId) return fallback;
	return getItemText(getActiveLocale(), itemId)?.name ?? getItem(itemId)?.name ?? fallback;
}

function getQuestTitle(questId: string | undefined, fallback = 'Quest') {
	if (!questId || !isQuestId(questId)) return fallback;
	return getQuestText(getActiveLocale(), questId)?.title ?? fallback;
}

export function travelerSpeaker() {
	return uiText('content.dialogue.speakers.traveler');
}

export function shopSpeaker() {
	return uiText('content.dialogue.actions.shop');
}

/** The footer line a scene shows on arrival, by why it was (re)created. */
export function initialStatus(
	reason: NonNullable<WorldSceneData['reason']>,
	fledBounded: boolean,
	fledPackZone: 'awaiting-entry' | 'inside' | 'exited'
): WorldSceneStatus | null {
	if (reason === 'battle-result') {
		if (fledBounded) {
			return statusMessage(
				fledPackZone === 'inside' ? 'status.fledLeaveAndReturn' : 'status.fledEnterLeaveAndReturn'
			);
		}
		return statusMessage('status.battleReturned');
	}
	if (reason === 'resume') return statusMessage('status.saveResumed');
	if (reason === 'transition' || reason === 'story-move')
		return statusMessage('status.enteredArea');
	// A new run opens on the dream's trail with nothing to report.
	return null;
}
