<script lang="ts">
	import { locale, motionReduced, preferences } from '$lib/game/i18n/store';
	import { t } from '$lib/game/i18n/translate';
	import PromptGlyph from '$lib/game/ui/PromptGlyph.svelte';
	import type { ControlHintId, ControlHintSpec } from '$lib/game/ui/control-hints';

	interface Props {
		hint: ControlHintSpec;
		completed: boolean;
		onDismiss: (id: ControlHintId) => void;
	}

	let { hint, completed, onDismiss }: Props = $props();

	const AUTO_DISMISS_MS = 8000;
	const DONE_FADE_MS = 600;

	// True across the last 600 ms of the 8 s window so the timeout path fades
	// out instead of vanishing; the objective-change path still unmounts
	// immediately, and reduced motion keeps the old abrupt dismissal.
	let expiring = $state(false);

	// The shell mounts the pill only while field control is clear, so these
	// timers never burn behind the opening scene; unmounting (dialogue,
	// battle, objective change) clears the pending one.
	$effect(() => {
		expiring = false;
		const hintId = hint.id;
		if (completed) {
			const doneTimer = setTimeout(() => onDismiss(hintId), DONE_FADE_MS);
			return () => clearTimeout(doneTimer);
		}
		if ($motionReduced) {
			const autoTimer = setTimeout(() => onDismiss(hintId), AUTO_DISMISS_MS);
			return () => clearTimeout(autoTimer);
		}
		const fadeTimer = setTimeout(() => (expiring = true), AUTO_DISMISS_MS - DONE_FADE_MS);
		const autoTimer = setTimeout(() => onDismiss(hintId), AUTO_DISMISS_MS);
		return () => {
			clearTimeout(fadeTimer);
			clearTimeout(autoTimer);
		};
	});
</script>

<div
	class="control-hint-pill"
	class:hint-expiring={expiring}
	class:hint-done={completed}
	data-testid="control-hint-pill"
>
	<PromptGlyph mode={$preferences.promptMode} keys={hint.keys} pad={hint.pad} />
	<span>{t($locale, hint.labelKey)}</span>
</div>

<style>
	.control-hint-pill {
		position: absolute;
		left: 50%;
		transform: translateX(-50%);
		bottom: 2.125rem;
		z-index: 20;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 18px;
		border-radius: 999px;
		border: 1px solid var(--color-frame-strong);
		background: linear-gradient(90deg, rgba(12, 26, 74, 0.9), rgba(42, 22, 86, 0.88));
		box-shadow:
			0 10px 30px rgba(0, 0, 0, 0.5),
			inset 0 1px 0 rgba(255, 246, 224, 0.08);
		font-family: var(--font-display);
		font-weight: 500;
		font-size: 15px;
		color: var(--color-parchment);
		white-space: nowrap;
		pointer-events: none;
		transition: opacity 600ms ease-out;
	}

	.hint-expiring {
		opacity: 0;
	}

	.hint-done {
		opacity: 0.42;
	}

	.hint-done::after {
		content: ' \2713';
		color: var(--color-gold);
	}

	@media (max-width: 832px) {
		/* Clear .heroic-field-status, which anchors bottom-left on narrow viewports. */
		.control-hint-pill {
			bottom: 4.25rem;
		}
	}
</style>
