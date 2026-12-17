import type { MessageKey } from '$lib/game/i18n/translate';

export type ControlHintId = 'menu';

export interface ControlHintSpec {
	id: ControlHintId;
	objectiveId: string;
	keys: string;
	pad: string;
	labelKey: MessageKey;
}

/** Declarative field-control hints, keyed to the main-quest objective that
 *  should teach them. HPA-1084 adds move/talk/examine entries here. */
export const CONTROL_HINTS: readonly ControlHintSpec[] = [
	{
		id: 'menu',
		objectiveId: 'put-on-hunting-gear',
		keys: 'Esc',
		pad: 'Start',
		labelKey: 'ui.hints.menu'
	}
];

export function getControlHintForObjective(objectiveId: string): ControlHintSpec | null {
	return CONTROL_HINTS.find((hint) => hint.objectiveId === objectiveId) ?? null;
}
