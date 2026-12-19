<script lang="ts">
	import { locale, motionReduced } from '$lib/game/i18n/store';
	import { t } from '$lib/game/i18n/translate';

	interface Props {
		onDone: () => void;
	}

	let { onDone }: Props = $props();

	const FADE_MS = 600;
	const HOLD_MS = 3000;

	let phase = $state<'in' | 'out'>('in');

	// 600 ms fade-in → 3000 ms hold → 600 ms fade-out → onDone(). Reduced
	// motion (saved preference or OS) skips both fades for a 3000 ms static
	// hold; the shell's heroic-motion-reduced class also strips the CSS
	// animations as a belt-and-braces floor.
	$effect(() => {
		if ($motionReduced) {
			const timer = setTimeout(onDone, HOLD_MS);
			return () => clearTimeout(timer);
		}
		const outTimer = setTimeout(() => (phase = 'out'), FADE_MS + HOLD_MS);
		const doneTimer = setTimeout(onDone, FADE_MS + HOLD_MS + FADE_MS);
		return () => {
			clearTimeout(outTimer);
			clearTimeout(doneTimer);
		};
	});
</script>

<div
	class="chapter-title-card"
	class:chapter-title-out={phase === 'out'}
	data-testid="chapter-title-card"
	role="status"
	aria-live="polite"
>
	<div class="chapter-title-scrim" aria-hidden="true"></div>
	<div class="chapter-title-copy">
		<p class="chapter-title-kicker font-display">{t($locale, 'ui.chapterTitleKicker')}</p>
		<div class="chapter-title-rule" aria-hidden="true"></div>
		<h3 class="chapter-title-heading font-display">{t($locale, 'ui.chapterTitleHeading')}</h3>
		<p class="chapter-title-place">{t($locale, 'ui.chapterTitlePlace')}</p>
	</div>
</div>

<style>
	.chapter-title-card {
		position: absolute;
		inset: 0;
		z-index: 60;
		pointer-events: none;
		animation: chapter-title-fade-in 600ms ease-out both;
	}

	.chapter-title-out {
		animation: chapter-title-fade-out 600ms ease-in both;
	}

	@keyframes chapter-title-fade-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes chapter-title-fade-out {
		from {
			opacity: 1;
		}
		to {
			opacity: 0;
		}
	}

	.chapter-title-scrim {
		position: absolute;
		inset: 0;
		background: radial-gradient(90% 80% at 50% 50%, rgba(4, 6, 18, 0.5), rgba(4, 6, 18, 0.8));
	}

	.chapter-title-copy {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 14px;
		padding: 1rem;
		text-align: center;
	}

	.chapter-title-kicker {
		margin: 0;
		font-weight: 700;
		font-size: 17px;
		letter-spacing: 0.46em;
		text-indent: 0.46em;
		color: var(--color-gold-shade);
		text-transform: uppercase;
	}

	.chapter-title-rule {
		position: relative;
		width: 260px;
		max-width: 70vw;
		height: 1px;
		background: linear-gradient(90deg, transparent, var(--color-gold), transparent);
	}

	.chapter-title-rule::after {
		content: '';
		position: absolute;
		left: 50%;
		top: 50%;
		width: 9px;
		height: 9px;
		background: var(--color-gold);
		transform: translate(-50%, -50%) rotate(45deg);
	}

	.chapter-title-heading {
		margin: 0;
		font-weight: 700;
		font-size: 58px;
		letter-spacing: 0.06em;
		color: var(--color-gold-bright);
		text-shadow: 0 2px 22px rgba(0, 0, 0, 0.7);
	}

	.chapter-title-place {
		margin: 0;
		font-family: var(--font-body);
		font-style: italic;
		font-size: 19px;
		color: var(--color-parchment);
		opacity: 0.86;
	}
</style>
