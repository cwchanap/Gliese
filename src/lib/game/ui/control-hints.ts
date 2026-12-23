import type { MessageKey } from '$lib/game/i18n/translate';

export type ControlHintId = 'move' | 'talk' | 'examine' | 'menu';

export interface ControlHintSpec {
	id: ControlHintId;
	objectiveId: string;
	/** Shown only while one of these NPCs or discoveries is in the interact key's reach. */
	near?: readonly string[];
	/** Shown only until the objective counts its first target. */
	firstOnly?: true;
	keys: string;
	pad: string;
	labelKey: MessageKey;
}

/** Declarative field-control hints, keyed to the main-quest objective that
 *  should teach them. The first one that applies shows. The field reads no gamepad
 *  beyond Start, so the other hints name the keys for pad prompts too. */
export const CONTROL_HINTS: readonly ControlHintSpec[] = [
	{
		id: 'move',
		objectiveId: 'catch-up-with-father',
		keys: 'WASD',
		pad: 'WASD',
		labelKey: 'ui.hints.move'
	},
	{
		id: 'talk',
		objectiveId: 'catch-up-with-father',
		near: ['dream-borak-trail', 'dream-drogg-trail'],
		keys: 'E',
		pad: 'E',
		labelKey: 'ui.hints.talk'
	},
	{
		id: 'examine',
		objectiveId: 'read-the-land',
		near: ['dream-sign-wind', 'dream-sign-web', 'dream-sign-bedding', 'dream-sign-silence'],
		firstOnly: true,
		keys: 'E',
		pad: 'E',
		labelKey: 'ui.hints.examine'
	},
	{
		id: 'menu',
		objectiveId: 'put-on-hunting-gear',
		keys: 'Esc',
		pad: 'Start',
		labelKey: 'ui.hints.menu'
	}
];

export function getControlHint({
	objectiveId,
	progress,
	inReach,
	dismissed
}: {
	objectiveId: string;
	/** How many targets the objective has counted. */
	progress: number;
	inReach: string | null;
	dismissed: ReadonlySet<ControlHintId>;
}): ControlHintSpec | null {
	return (
		CONTROL_HINTS.find(
			(hint) =>
				hint.objectiveId === objectiveId &&
				!dismissed.has(hint.id) &&
				(!hint.near || (inReach !== null && hint.near.includes(inReach))) &&
				!(hint.firstOnly && progress > 0)
		) ?? null
	);
}
