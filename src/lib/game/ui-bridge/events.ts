import type { EquipmentSlot, StatModifiers } from '$lib/game/content/items';
import type { HudAreaMapState } from '$lib/game/core/area-map';
import type { ScreenCover } from '$lib/game/core/field-camera';
import type { RankAllyOrder, RankLessonStep } from '$lib/game/core/rank-battle/battle';
import type { RankAllyId } from '$lib/game/core/rank-battle/tuning';
import type { HudQuestState } from '$lib/game/core/quests';
import type { SnareStep } from '$lib/game/core/snare-battle/lit-step';
import type { HudShopBuyEntry, HudShopSellEntry } from '$lib/game/core/shop';

export type HudInventoryStack = {
	itemId: string;
	name: string;
	description: string;
	iconPath: string;
	quantity: number;
};

export type HudEquipmentItem = {
	itemId: string;
	name: string;
	description: string;
	iconPath: string;
	slot: EquipmentSlot;
	equipped: boolean;
	modifiers: StatModifiers;
};

export type HudKeyItem = {
	itemId: string;
	name: string;
	description: string;
	iconPath: string;
	quantity: number;
};

export type HudNearbyShop = {
	shopId: string;
	name: string;
	merchantName: string;
	/** Localized shop flavor line (mockup merchant quote); optional for older payloads. */
	description?: string;
	/** Merchant bust art path; optional for older payloads. */
	bustPath?: string;
};

export type HudOpenShop = HudNearbyShop & {
	buy: HudShopBuyEntry[];
	sell: HudShopSellEntry[];
};

export type HudDialogueChoice = {
	id: string;
	label: string;
	/** Presentation glyph family for the row's leading icon: derived from the
	 * choice intent when the runtime supplies one, otherwise the ask glyph. */
	kind?: 'trade' | 'ask' | 'leave';
};

export type HudDialogueState = {
	id: string;
	/** Stable NPC id of the session owner; presentation identity for busts only. */
	npcId: string | null;
	speaker: string;
	line: string;
	lineIndex: number;
	lineCount: number;
	mode: 'conversation' | 'choice' | 'system';
	choices: HudDialogueChoice[];
	canClose: boolean;
};

export type HudBattleSummaryDrop = {
	itemId: string;
	name: string;
	quantity: number;
};

export type HudBattleSummaryQuestReward = {
	title: string;
	rewardSummary: string;
};

export type HudBattleSummaryQuestProgress = {
	questId: string;
	title: string;
	progressLabel: string;
	previousProgress: number;
	currentProgress: number;
	target: number;
};

export type HudBattleSummary = {
	outcome: 'victory' | 'defeat';
	enemiesDefeated: number;
	xpGained: number;
	coinsGained: number;
	drops: HudBattleSummaryDrop[];
	leveledUp: boolean;
	completedQuestTitles: string[];
	questRewards: HudBattleSummaryQuestReward[];
	questProgress: HudBattleSummaryQuestProgress[];
};

/** A foe held down right now: `ratioLeft` is the part of the hold still to run (1 down to 0). */
export type HudBattleEnemyStatus = {
	kind: 'snared' | 'stunned';
	msLeft: number;
	ratioLeft: number;
};

export type HudBattleEnemyPlate = {
	unitId: string;
	enemyId: string;
	name: string;
	hp: number;
	maxHp: number;
	defeated: boolean;
	artPath: string;
	/** Bound rings on it now; they count up to `loopsToSnare`, then the snare takes hold. */
	boundRings: number;
	/** Loops it takes to snare it. */
	loopsToSnare: number;
	/** No loop holds it. */
	snareProof: boolean;
	/** Boss phase 2. */
	enraged: boolean;
	/** The rank battle's shield is up (a human soldier in his rank or running). */
	shieldUp?: boolean;
	/** A hero throw was just stopped by its shield. */
	blocked?: boolean;
	status: HudBattleEnemyStatus | null;
};

export type HudBattleHero = {
	/** What Grik is doing, the most pressing first: a hit staggers him, a cut line is gone, standing still throws. */
	stance: 'running' | 'planted' | 'staggered' | 'line-cut';
	/** Filled Focus pips: the planted throws since the last doubled one. */
	focus: number;
	/** How many Focus pips there are. */
	focusSlots: number;
};

/** The snares of the rank battle playtest. */
export type HudBattleSnares = {
	carried: number;
	slots: number;
	/** How far the next spent one is from coming back, 0 to 1. */
	refill: number;
};

/** One ally card in the rank battle, in card order. */
export type HudBattleAlly = {
	allyId: RankAllyId;
	name: string;
	order: RankAllyOrder;
};

export type HudBattleNerve = {
	current: number;
	max: number;
	/** Pips a big move costs. */
	cost: number;
};

export type HudBattleLesson = {
	index: number;
	step: RankLessonStep | null;
	done: boolean;
};

export type HudBattleActive = {
	/** Living target the hero's throws prefer; `null` while no target is
	 * selected (all enemies defeated, or none spawned). */
	targetUnitId: string | null;
	enemies: HudBattleEnemyPlate[];
	hero: HudBattleHero;
	heals: number;
	flee: { status: 'idle' | 'channeling'; progress: number };
	/** The step the battle hint lights up; null outside the dream fight. */
	step: SnareStep | null;
	/** Only the rank battle sends it: the HUD then shows snare pips and that battle's hint. */
	snares?: HudBattleSnares;
	/** Only the rank battle sends these. */
	allies?: HudBattleAlly[];
	nerve?: HudBattleNerve;
	lesson?: HudBattleLesson | null;
	ordersEnabled?: boolean;
	/** False while the fight is still opening, before Grik's first step or flee. */
	started?: boolean;
};

/** Discriminated on `phase` so summary/active can never disagree with it —
 * a locked field must not show a battle HUD, and a summary must carry its
 * payload (review: phase/summary/active could disagree). */
export type HudBattleState =
	| { phase: 'none'; summary: null; active: null }
	| { phase: 'active'; summary: null; active: HudBattleActive }
	| { phase: 'summary'; summary: HudBattleSummary; active: null };

export type HudState = {
	ready: boolean;
	mapId: string;
	areaMap: HudAreaMapState;
	hp: number;
	maxHp: number;
	level: number;
	xp: number;
	attack: number;
	defense: number;
	heals: number;
	status: string;
	wallet: { coins: number };
	heroOccluded: boolean;
	/** Grik or an NPC stands behind the quest tracker. */
	questOccluded: boolean;
	nearbyShop: HudNearbyShop | null;
	shop: HudOpenShop | null;
	dialogue: HudDialogueState | null;
	/** A queued story effect would claim the screen; the shell withholds field
	 * control while it is up. Omitted by battle publishes — defaulted false. */
	storyEffectPending?: boolean;
	/** A story move covers the field or has just landed: the field HUD stays off. Omitted by
	 * battle publishes — defaulted false. */
	fieldHidden?: boolean;
	/** The NPC or discovery the interact key would reach, for the control hints. Omitted by
	 * battle publishes — defaulted null. */
	inReach?: string | null;
	battle: HudBattleState;
	quests: HudQuestState;
	inventory: {
		consumables: HudInventoryStack[];
		equipment: HudEquipmentItem[];
		keyItems: HudKeyItem[];
		equipped: Record<EquipmentSlot, string | null>;
	};
};

export type HudStatePayload = Omit<HudState, 'dialogue'> & {
	dialogue?: HudDialogueState | null;
};

/** One-shot prologue completion signal: fired once the final autosave attempt
 * settles, so the shell can show the completion card with its outcome. */
export type HudPrologueEnd = {
	/** True only when the terminal autosave write was confirmed on storage. */
	success: boolean;
	/** True when the write was deliberately skipped for a non-saving tooling run. */
	saveSkipped?: true;
};

export type HudCommand =
	| { type: 'heal' }
	| { type: 'save-slot'; slot: 1 | 2 }
	| { type: 'pause-game' }
	| { type: 'resume-game' }
	| { type: 'use-item'; itemId: string }
	| { type: 'equip-item'; itemId: string }
	| { type: 'unequip-slot'; slot: EquipmentSlot }
	| { type: 'open-shop'; shopId: string }
	| { type: 'close-shop' }
	| { type: 'buy-shop-item'; shopId: string; stockId: string }
	| { type: 'sell-inventory-item'; itemId: string }
	| { type: 'dialogue-advance' }
	| { type: 'dialogue-close' }
	| { type: 'dialogue-choose'; choiceId: string }
	| { type: 'dialogue-layout'; covers: ScreenCover[] }
	| { type: 'battle-cycle-target'; direction: -1 | 1 }
	| { type: 'battle-select-target'; unitId: string }
	| { type: 'battle-cycle-order' }
	| { type: 'battle-call-ally'; slot: 0 | 1 }
	| { type: 'battle-flee' }
	| { type: 'dismiss-battle-summary' }
	| { type: 'chapter-title-done' };

export const HUD_STATE_EVENT = 'gliese:hud-state';
export const HUD_COMMAND_EVENT = 'gliese:hud-command';
export const HUD_PROLOGUE_END_EVENT = 'gliese:prologue-end';

/** One-shot chapter title signal: fired when a quest effect shows the chapter
 * title card, so the shell can raise the card over the frozen field. */
export const HUD_CHAPTER_TITLE_EVENT = 'gliese:chapter-title';

declare global {
	interface WindowEventMap {
		[HUD_STATE_EVENT]: CustomEvent<HudState>;
		[HUD_COMMAND_EVENT]: CustomEvent<HudCommand>;
		[HUD_PROLOGUE_END_EVENT]: CustomEvent<HudPrologueEnd>;
		[HUD_CHAPTER_TITLE_EVENT]: CustomEvent<void>;
	}
}

export function emitHudState(state: HudStatePayload) {
	const detail: HudState = {
		...state,
		dialogue: state.dialogue ?? null,
		storyEffectPending: state.storyEffectPending ?? false,
		fieldHidden: state.fieldHidden ?? false,
		inReach: state.inReach ?? null
	};
	getEventTarget()?.dispatchEvent(new CustomEvent(HUD_STATE_EVENT, { detail }));
}

export function emitHudCommand(command: HudCommand) {
	getEventTarget()?.dispatchEvent(new CustomEvent(HUD_COMMAND_EVENT, { detail: command }));
}

export function onHudState(listener: (state: HudState) => void) {
	const handleEvent = (event: WindowEventMap[typeof HUD_STATE_EVENT]) => listener(event.detail);
	const target = getEventTarget();
	target?.addEventListener(HUD_STATE_EVENT, handleEvent);
	return () => target?.removeEventListener(HUD_STATE_EVENT, handleEvent);
}

export function onHudCommand(listener: (command: HudCommand) => void) {
	const handleEvent = (event: WindowEventMap[typeof HUD_COMMAND_EVENT]) => listener(event.detail);
	const target = getEventTarget();
	target?.addEventListener(HUD_COMMAND_EVENT, handleEvent);
	return () => target?.removeEventListener(HUD_COMMAND_EVENT, handleEvent);
}

export function emitPrologueEnd(end: HudPrologueEnd) {
	getEventTarget()?.dispatchEvent(new CustomEvent(HUD_PROLOGUE_END_EVENT, { detail: end }));
}

export function onPrologueEnd(listener: (end: HudPrologueEnd) => void) {
	const handleEvent = (event: WindowEventMap[typeof HUD_PROLOGUE_END_EVENT]) =>
		listener(event.detail);
	const target = getEventTarget();
	target?.addEventListener(HUD_PROLOGUE_END_EVENT, handleEvent);
	return () => target?.removeEventListener(HUD_PROLOGUE_END_EVENT, handleEvent);
}

export function emitChapterTitle() {
	getEventTarget()?.dispatchEvent(new CustomEvent(HUD_CHAPTER_TITLE_EVENT));
}

export function onChapterTitle(listener: () => void) {
	const handleEvent = () => listener();
	const target = getEventTarget();
	target?.addEventListener(HUD_CHAPTER_TITLE_EVENT, handleEvent);
	return () => target?.removeEventListener(HUD_CHAPTER_TITLE_EVENT, handleEvent);
}

function getEventTarget() {
	return typeof window === 'undefined' ? undefined : window;
}
