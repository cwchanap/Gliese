<script lang="ts">
	import { locale, preferences } from '$lib/game/i18n/store';
	import { t, type MessageKey } from '$lib/game/i18n/translate';
	import PromptGlyph from '$lib/game/ui/PromptGlyph.svelte';
	import {
		battleHudBands,
		battleHudCompactBelow,
		fleeChannelDurationMs
	} from '$lib/game/core/battle-presentation';
	import { rankTuning } from '$lib/game/core/rank-battle/tuning';
	import { snareTuning } from '$lib/game/core/snare-battle/tuning';
	import {
		requestBattleFlee,
		requestBattleSelectTarget,
		requestHeal
	} from '$lib/game/ui-bridge/store';
	import type { HudBattleActive, HudBattleHero, HudState } from '$lib/game/ui-bridge/events';

	interface Props {
		hudState: HudState;
		active: HudBattleActive;
	}

	let { hudState, active }: Props = $props();

	// The game canvas fills the window, so the window's height is the arena
	// camera's: both read the same bands and the arena fits between them.
	let innerHeight = $state(720);
	const bands = $derived(battleHudBands(innerHeight));
	const compact = $derived(innerHeight < battleHudCompactBelow);

	const lone = $derived(active.enemies.length === 1);
	const hpRatio = $derived(hudState.hp / Math.max(hudState.maxHp, 1));
	const lowHp = $derived(hpRatio <= 0.3);
	const fleeing = $derived(active.flee.status === 'channeling');
	const potionDisabled = $derived(active.heals < 1 || hudState.hp >= hudState.maxHp);
	const focusPips = $derived(
		Array.from({ length: active.hero.focusSlots }, (_, index) => index < active.hero.focus)
	);

	const stanceLabels = {
		running: 'ui.battleStanceRunning',
		planted: 'ui.battleStancePlanted',
		staggered: 'ui.battleStanceStaggered',
		'line-cut': 'ui.battleStanceLineCut'
	} as const satisfies Record<HudBattleHero['stance'], MessageKey>;

	const stanceIcons = {
		running: 'M2 12c3-6 5 2 8-3s3-4 4-5',
		planted: 'M3 13 13 3M9 3h4v4',
		staggered: 'M8 2v7M8 12.5v.5',
		'line-cut': 'M2 12c3-6 5 2 6-1M10 7c1.5-2 3-3 4-4M7 5l3 3'
	} as const satisfies Record<HudBattleHero['stance'], string>;

	const seconds = (ms: number) => (ms / 1000).toFixed(1);

	// In the rank battle Space lays a snare, so a clicked tile must not keep focus and take it.
	const releaseAfterClick = (event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
		if (active.snares && event.detail > 0) event.currentTarget.blur();
	};
</script>

<svelte:window bind:innerHeight />

<section
	class="battle-hud"
	class:compact
	style:--band-top="{bands.top}px"
	style:--band-bottom="{bands.bottom}px"
	data-testid="battle-hud"
	aria-label={t($locale, 'ui.battleHud')}
>
	<!-- Foes: the top band -->
	<div class="foes" data-testid="battle-plates">
		{#each active.enemies as enemy (enemy.unitId)}
			{@const target = enemy.unitId === active.targetUnitId}
			{@const ringsLeft = enemy.loopsToSnare - enemy.boundRings}
			{@const showRings =
				!enemy.defeated &&
				enemy.loopsToSnare > 1 &&
				!enemy.snareProof &&
				enemy.status?.kind !== 'snared'}
			<button
				type="button"
				class="foe panel"
				class:foe-wide={lone}
				class:foe-target={target}
				class:foe-down={enemy.defeated}
				disabled={enemy.defeated}
				data-testid="battle-plate"
				data-unit-id={enemy.unitId}
				aria-pressed={target}
				aria-label={`${enemy.name} ${enemy.hp}/${enemy.maxHp}`}
				onclick={(event) => {
					requestBattleSelectTarget(enemy.unitId);
					// A pointer click must not leave a focus ring on a plate the pin may leave.
					if (event.detail > 0) event.currentTarget.blur();
				}}
			>
				<img class="foe-art" src={enemy.artPath} alt="" aria-hidden="true" />
				<span class="foe-body">
					<span class="foe-top">
						<span class="foe-name">{enemy.name}</span>
						<span class="foe-hp">{lone ? `${enemy.hp} / ${enemy.maxHp}` : enemy.hp}</span>
					</span>
					<span class="bar"
						><i style:width="{(enemy.hp / Math.max(enemy.maxHp, 1)) * 100}%"></i></span
					>
					<span class="foe-meta">
						{#if showRings}
							<span class="rings">
								<b>{t($locale, 'ui.battleBound')}</b>
								{#each { length: enemy.loopsToSnare }, ring (ring)}
									<span class="ring" class:on={ring < enemy.boundRings}></span>
								{/each}
							</span>
							{#if lone}
								<span class="loops-left">
									{ringsLeft === 1
										? t($locale, 'ui.battleOneMoreLoop')
										: t($locale, 'ui.battleMoreLoops', { count: ringsLeft })}
								</span>
							{/if}
						{/if}
						{#if enemy.defeated}
							<!-- nothing to say about a foe that is down -->
						{:else if enemy.status}
							<span class="tag tag-{enemy.status.kind}">
								<i class="drain" style:width="{enemy.status.ratioLeft * 100}%"></i>
								<span class="tag-full">
									{t(
										$locale,
										enemy.status.kind === 'snared' ? 'ui.battleSnared' : 'ui.battleStunned',
										{ seconds: seconds(enemy.status.msLeft) }
									)}
								</span>
								<span class="tag-time">{seconds(enemy.status.msLeft)}</span>
							</span>
						{:else if enemy.enraged}
							<span class="tag tag-enraged"><span>{t($locale, 'ui.battleEnraged')}</span></span>
						{:else if enemy.snareProof}
							<span class="tag tag-proof"><span>{t($locale, 'ui.battleCantSnare')}</span></span>
						{/if}
					</span>
				</span>
				{#if target}
					<span class="target-pin" aria-hidden="true">{t($locale, 'ui.battleTarget')}</span>
				{/if}
			</button>
		{/each}
	</div>

	<!-- Grik, the controls hint and the two actions: the bottom band -->
	<div class="bottom">
		<div
			class="hero panel"
			role="group"
			aria-label={`${t($locale, 'ui.heroName')} ${hudState.hp}/${hudState.maxHp}`}
			data-testid="battle-hero-plate"
		>
			<img src="/game/assets/heroic-ui/grik-portrait.png" alt="" aria-hidden="true" />
			<span class="hero-body">
				<span class="hero-top">
					<span class="hero-name">{t($locale, 'ui.heroName')}</span>
					<span class="hero-hp">{hudState.hp}<i>{` / ${hudState.maxHp}`}</i></span>
				</span>
				<span class="bar" class:low={lowHp}><i style:width="{hpRatio * 100}%"></i></span>
				{#if active.snares}
					{@const { carried, slots, refill } = active.snares}
					<span
						class="stance stance-snares"
						role="img"
						aria-label={t($locale, 'ui.battleSnaresCarried', { count: carried, slots })}
						data-testid="battle-snares"
					>
						<span class="stance-label">{t($locale, 'ui.battleSnares')}</span>
						<span class="pips">
							{#each { length: slots }, pip (pip)}
								<span
									class="snare-pip"
									class:on={pip < carried}
									style:--refill="{pip === carried ? refill * 100 : 0}%"
								></span>
							{/each}
						</span>
					</span>
				{:else}
					<span
						class="stance"
						class:stance-run={active.hero.stance === 'running'}
						class:stance-plant={active.hero.stance === 'planted'}
						class:stance-hurt={active.hero.stance === 'staggered' ||
							active.hero.stance === 'line-cut'}
					>
						<svg viewBox="0 0 16 16" aria-hidden="true"
							><path d={stanceIcons[active.hero.stance]} /></svg
						>
						<span class="stance-label">{t($locale, stanceLabels[active.hero.stance])}</span>
						{#if active.hero.stance === 'planted'}
							<span class="pips" class:pips-full={active.hero.focus === active.hero.focusSlots}>
								{#each focusPips as filled, pip (pip)}
									<span class="pip" class:on={filled}></span>
								{/each}
							</span>
						{/if}
					</span>
				{/if}
			</span>
		</div>

		<div class="hint">
			{#if active.snares}
				<div class="hint-body">
					<div class="hint-row">
						{#each ['W', 'A', 'S', 'D'] as key (key)}
							<kbd class="heroic-prompt-glyph" data-tone="enter">{key}</kbd>
						{/each}
						<span>{t($locale, 'ui.battleHintStep')}</span>
						<span class="dot">·</span>
						<kbd class="heroic-prompt-glyph" data-tone="enter">Space</kbd>
						<span>{t($locale, 'ui.battleHintLeaveSnare')}</span>
						<span class="dot">·</span>
						<span>{t($locale, 'ui.battleHintThrow')}</span>
					</div>
					<div class="hint-row">
						{t($locale, 'ui.battleHintFlank', { multiplier: rankTuning.flankMultiplier })}
						<span class="dot">·</span>
						<PromptGlyph mode={$preferences.promptMode} keys="E" pad="&#9664; &#9654;" />
						{t($locale, 'ui.battleHintNextTarget')}
					</div>
				</div>
			{:else}
				<div class="hint-body">
					<div class="hint-row">
						{#each ['W', 'A', 'S', 'D'] as key (key)}
							<kbd class="heroic-prompt-glyph" data-tone="enter">{key}</kbd>
						{/each}
						<span class:lit={active.step === 'run'}>{t($locale, 'ui.battleHintRun')}</span>
						<span class="dot">·</span>
						<span class:lit={active.step === 'snare'}>{t($locale, 'ui.battleHintSnare')}</span>
						<span class="dot">·</span>
						<span class:lit={active.step === 'throw'}>{t($locale, 'ui.battleHintThrow')}</span>
					</div>
					<div class="hint-row">
						{t($locale, 'ui.battleHintBackHit', {
							multiplier: snareTuning.hero.backHitMultiplier
						})}
						<span class="dot">·</span>
						<PromptGlyph mode={$preferences.promptMode} keys="E" pad="&#9664; &#9654;" />
						{t($locale, 'ui.battleHintNextTarget')}
					</div>
				</div>
			{/if}
		</div>

		<div class="actions" data-testid="battle-tiles">
			<button
				type="button"
				class="act act-potion panel"
				disabled={potionDisabled}
				aria-label={t($locale, 'ui.battlePotion')}
				data-testid="battle-tile-heal"
				onclick={(event) => {
					requestHeal();
					releaseAfterClick(event);
				}}
			>
				<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"
					><path d="M6 2.6h4M6.8 2.6v3L4.4 9.4a3.9 3.9 0 1 0 7.2 0L9.2 5.6v-3" /></svg
				>
				<span class="act-label">{t($locale, 'ui.battlePotion')}</span>
				<span class="act-sub">
					{active.heals > 0
						? t($locale, 'ui.battlePotionsLeft', { count: active.heals })
						: t($locale, 'ui.battleNoPotions')}
				</span>
				<PromptGlyph mode={$preferences.promptMode} keys="Q" pad="A" tone="a" />
			</button>
			<button
				type="button"
				class="act panel"
				disabled={fleeing}
				aria-label={t($locale, 'ui.battleFlee')}
				data-testid="battle-tile-flee"
				onclick={(event) => {
					requestBattleFlee();
					releaseAfterClick(event);
				}}
			>
				<svg class="icon" viewBox="0 0 16 16" aria-hidden="true"
					><path d="M4.5 14V2.5h7.4L9.6 5.4l2.3 2.9H4.5" /></svg
				>
				<span class="act-label">
					{fleeing ? t($locale, 'ui.battleFleeing') : t($locale, 'ui.battleFlee')}
				</span>
				<span class="act-sub">
					{fleeing
						? t($locale, 'ui.battleFleeStopsOnHit')
						: t($locale, 'ui.battleFleeTakes', { seconds: seconds(fleeChannelDurationMs) })}
				</span>
				<PromptGlyph mode={$preferences.promptMode} keys="Esc" pad="B" tone="b" />
				{#if fleeing}
					<i class="fill" style:width="{active.flee.progress * 100}%"></i>
				{/if}
			</button>
		</div>
	</div>
</section>

<style>
	.battle-hud {
		position: absolute;
		inset: 0;
		z-index: 20;
		pointer-events: none;
		color: var(--color-parchment);
		font-family: var(--font-display);
		font-weight: 700;
		line-height: 1.15;
	}

	.panel {
		border: 1px solid var(--color-frame);
		border-radius: 14px;
		background: linear-gradient(
			180deg,
			color-mix(in srgb, var(--color-panel) 94%, transparent),
			color-mix(in srgb, var(--color-panel-deep) 96%, transparent)
		);
		box-shadow:
			0 14px 34px rgba(0, 0, 0, 0.5),
			inset 0 1px 0 rgba(255, 246, 224, 0.08);
	}

	button {
		margin: 0;
		font: inherit;
		color: var(--color-parchment);
		text-align: left;
	}

	button:focus-visible {
		outline: 2px solid var(--color-gold);
		outline-offset: 2px;
	}

	.bar {
		display: block;
		height: 8px;
		overflow: hidden;
		border-radius: 999px;
		background: rgba(7, 5, 18, 0.75);
		box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.06);
	}

	.bar i {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: linear-gradient(90deg, #ff5d8f, #ffa36b);
		/* The HUD publishes every 200 ms: a linear glide between publishes. */
		transition: width 220ms linear;
	}

	/* ---- Foes: the top band ------------------------------------------------ */
	.foes {
		position: absolute;
		inset: 0 12px auto;
		height: var(--band-top);
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 12px;
	}

	.foe {
		position: relative;
		display: flex;
		align-items: center;
		gap: 12px;
		flex: 0 1 252px;
		min-width: 0;
		height: 76px;
		padding: 10px 14px 10px 10px;
		container-type: inline-size;
		pointer-events: auto;
		cursor: pointer;
	}

	.foe-wide {
		flex-basis: 580px;
		padding-block: 8px;
	}

	.foe-target {
		border-color: rgba(255, 138, 168, 0.85);
		box-shadow:
			0 14px 34px rgba(0, 0, 0, 0.5),
			0 0 20px rgba(249, 115, 155, 0.3);
	}

	/* A foe that is down keeps its place, so nothing shifts. */
	.foe-down {
		cursor: default;
		opacity: 0.4;
		filter: grayscale(0.8);
	}

	.foe-art {
		flex: none;
		width: 52px;
		height: 52px;
		border: 2px solid rgba(249, 115, 155, 0.75);
		border-radius: 999px;
		object-fit: cover;
		background: var(--color-ink);
	}

	.foe-wide .foe-art {
		width: 56px;
		height: 56px;
	}

	.foe-body {
		flex: 1;
		min-width: 0;
		display: grid;
		grid-template-rows: auto auto 18px;
		gap: 6px;
	}

	.foe-top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 8px;
	}

	.foe-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 15px;
		font-weight: 900;
	}

	.foe-wide .foe-name {
		font-size: 17px;
	}

	.foe-hp {
		flex: none;
		color: var(--color-muted);
		font-size: 12px;
		font-weight: 900;
		font-variant-numeric: tabular-nums;
	}

	.foe-wide .bar {
		height: 10px;
	}

	.foe-meta {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
		height: 18px;
		color: var(--color-muted);
		font-size: 11px;
		font-weight: 900;
		letter-spacing: 0.06em;
		white-space: nowrap;
	}

	/* The sentence gives way to the status tag when the plate is short of room. */
	.loops-left {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.rings {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 5px;
	}

	.rings b {
		margin-right: 2px;
		color: var(--color-gold);
		font-size: 10px;
		font-weight: 900;
		letter-spacing: 0.1em;
		text-transform: uppercase;
	}

	.ring {
		width: 13px;
		height: 13px;
		border: 2px solid rgba(255, 209, 102, 0.85);
		border-radius: 999px;
	}

	.ring.on {
		background: radial-gradient(circle, #ffd166 0 45%, transparent 50%);
		box-shadow: 0 0 8px rgba(255, 209, 102, 0.55);
	}

	.tag {
		position: relative;
		display: inline-flex;
		flex: none;
		align-items: center;
		height: 18px;
		padding: 0 8px;
		overflow: hidden;
		border: 1px solid currentColor;
		border-radius: 999px;
		font-size: 10.5px;
		font-weight: 900;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.tag > span {
		position: relative;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.tag-time {
		display: none;
	}

	/* The part of the hold still to run: it drains as the time does. */
	.tag .drain {
		position: absolute;
		inset: 0 auto 0 0;
		background: currentColor;
		opacity: 0.22;
		transition: width 220ms linear;
	}

	.tag-snared {
		color: var(--color-sapphire);
	}

	.tag-stunned {
		color: var(--color-violet);
	}

	.tag-enraged {
		color: #ff6b6b;
	}

	.tag-proof {
		color: var(--color-muted);
	}

	.target-pin {
		position: absolute;
		right: 12px;
		bottom: -8px;
		padding: 1px 8px;
		border-radius: 999px;
		background: linear-gradient(180deg, #f9739b, #e4487f);
		box-shadow: 0 0 10px rgba(249, 115, 155, 0.5);
		color: #fff;
		font-size: 9.5px;
		font-weight: 900;
		letter-spacing: 0.16em;
		text-transform: uppercase;
	}

	/*
	 * A plate too narrow for its portrait gives the room to the name and cuts
	 * what does not fit inside the plate. (Wider plates let a long name run into
	 * the plate's right padding rather than cut it.)
	 */
	@container (max-width: 120px) {
		.foe-art {
			display: none;
		}

		.foe-body {
			grid-template-columns: minmax(0, 1fr);
		}

		.tag {
			flex: 0 1 auto;
			min-width: 0;
		}

		/* Centred, so the pin stays over its own plate. */
		.foe .target-pin,
		.compact .foe .target-pin {
			right: 50%;
			transform: translateX(50%);
			letter-spacing: 0.08em;
		}
	}

	/*
	 * Too narrow for the word: the tag keeps the seconds left behind a mark of
	 * its kind, a ring for Snared and a star for Stunned, so colour is not the
	 * only difference.
	 */
	@container (max-width: 100px) {
		.tag {
			padding: 0 5px;
			letter-spacing: 0;
		}

		.tag-full {
			display: none;
		}

		.tag-time {
			display: inline-flex;
			align-items: center;
			gap: 3px;
		}

		.tag-time::before {
			content: '';
			flex: none;
			width: 8px;
			height: 8px;
		}

		.tag-snared .tag-time::before {
			box-sizing: border-box;
			border: 1.5px solid currentColor;
			border-radius: 999px;
		}

		.tag-stunned .tag-time::before {
			background: currentColor;
			clip-path: polygon(50% 0, 62% 38%, 100% 50%, 62% 62%, 50% 100%, 38% 62%, 0 50%, 38% 38%);
		}
	}

	/* ---- Bottom band: Grik, the hint, the actions -------------------------- */
	.bottom {
		position: absolute;
		inset: auto 24px 0;
		height: var(--band-bottom);
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.hero {
		display: flex;
		flex: 0 1 344px;
		align-items: center;
		gap: 14px;
		min-width: 0;
		container-type: inline-size;
		height: 84px;
		padding: 10px 16px 10px 10px;
		border-color: color-mix(in srgb, var(--color-gold) 70%, transparent);
		background: linear-gradient(
			135deg,
			rgba(34, 74, 164, 0.92),
			rgba(12, 26, 74, 0.95) 55%,
			rgba(46, 28, 96, 0.92)
		);
	}

	.hero img {
		flex: none;
		width: 62px;
		height: 62px;
		border: 2px solid color-mix(in srgb, var(--color-emerald) 70%, transparent);
		border-radius: 999px;
		object-fit: cover;
		background: var(--color-ink);
	}

	/* A Grik plate too narrow for its portrait gives the room to the HP bar. */
	@container (max-width: 150px) {
		.hero img {
			display: none;
		}
	}

	.hero-body {
		flex: 1;
		min-width: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 6px;
	}

	.hero-top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 6px;
	}

	.hero-name {
		font-size: 18px;
		font-weight: 900;
	}

	.hero-hp {
		font-size: 14px;
		font-weight: 900;
		font-variant-numeric: tabular-nums;
	}

	.hero-hp i {
		color: var(--color-muted);
		font-size: 11px;
		font-style: normal;
	}

	.hero .bar {
		height: 10px;
	}

	.hero .bar i {
		background: linear-gradient(90deg, #4fe0a0, var(--color-emerald));
	}

	.hero .bar.low i {
		background: linear-gradient(90deg, #ff5d5d, var(--color-rose));
	}

	.stance {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		min-width: 0;
		font-size: 11.5px;
		font-weight: 900;
		letter-spacing: 0.06em;
	}

	.stance svg {
		flex: none;
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.stance-label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.stance-run {
		color: var(--color-gold);
	}

	.stance-plant {
		color: var(--color-sapphire);
	}

	.stance-hurt {
		color: #ff8a8a;
	}

	/* Focus: every 4th planted throw doubles. A full set glows. */
	.pips {
		display: inline-flex;
		flex: none;
		gap: 4px;
		margin-left: 2px;
	}

	.pip {
		width: 9px;
		height: 9px;
		border: 1.5px solid #ffc83d;
		border-radius: 999px;
	}

	.pip.on {
		background: #ffc83d;
	}

	.pips-full .pip {
		box-shadow: 0 0 8px rgba(255, 200, 61, 0.7);
	}

	/* The rank battle's snares: the next spent one fills as it comes back. */
	.stance-snares {
		color: var(--color-gold);
	}

	.snare-pip {
		width: 12px;
		height: 12px;
		border: 2px solid var(--color-gold);
		border-radius: 999px;
		background: conic-gradient(
			color-mix(in srgb, var(--color-gold) 55%, transparent) var(--refill),
			transparent 0
		);
	}

	.snare-pip.on {
		background: var(--color-gold);
		box-shadow: 0 0 8px rgba(255, 209, 102, 0.55);
	}

	/* ---- Hint ------------------------------------------------------------- */
	.hint {
		flex: 1 1 0;
		min-width: 0;
		overflow: hidden;
		container-type: inline-size;
		/* Room for a lit step's outline inside the clip; it takes none from the layout. */
		margin: -6px;
		padding: 6px;
	}

	.hint-body {
		display: grid;
		justify-items: center;
		gap: 8px;
		color: rgba(238, 242, 255, 0.86);
		font-size: 12px;
		text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85);
	}

	.hint-row {
		display: flex;
		align-items: center;
		gap: 7px;
		white-space: nowrap;
	}

	.hint-row .dot {
		color: var(--color-gold);
		opacity: 0.8;
	}

	/* The step the dream fight is teaching. An outline, so lighting it moves nothing. */
	.hint-row .lit {
		outline: 1.5px solid var(--color-gold);
		outline-offset: 3px;
		border-radius: 6px;
	}

	/* The hint goes when the room between Grik and the actions is too small for it. */
	@container (max-width: 470px) {
		.hint-body {
			display: none;
		}
	}

	/* ---- Actions ----------------------------------------------------------- */
	.actions {
		display: flex;
		flex: none;
		gap: 12px;
		margin-left: auto;
	}

	.act {
		position: relative;
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		column-gap: 10px;
		width: 150px;
		height: 84px;
		padding: 12px 14px;
		overflow: hidden;
		pointer-events: auto;
		cursor: pointer;
	}

	.act:disabled {
		cursor: default;
	}

	.act .icon {
		grid-row: span 2;
		width: 26px;
		height: 26px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.act-label {
		align-self: end;
		font-size: 15px;
		font-weight: 900;
	}

	.act-sub {
		align-self: start;
		color: var(--color-muted);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}

	.act :global(.heroic-prompt-glyph) {
		position: absolute;
		top: 8px;
		right: 8px;
		transform: scale(0.8);
		transform-origin: top right;
	}

	.act-potion {
		border-color: rgba(255, 255, 255, 0.9);
		background: linear-gradient(180deg, var(--color-gold-bright), var(--color-gold-shade));
		box-shadow: 0 0 22px rgba(255, 206, 110, 0.4);
		color: #3a2c07;
	}

	.act-potion .act-sub {
		color: #6b5320;
	}

	/* Mute by desaturating, so the cream keeps its hue. */
	.act-potion:disabled {
		cursor: not-allowed;
		filter: saturate(0.4) brightness(0.72);
	}

	.fill {
		position: absolute;
		inset: auto 0 0;
		height: 5px;
		background: linear-gradient(90deg, var(--color-gold-shade), var(--color-gold));
		transition: width 220ms linear;
	}

	/* ---- Short windows: smaller bands, smaller plates, no hint --------------- */
	.compact .foes {
		gap: 8px;
	}

	.compact .foe {
		flex-basis: 190px;
		gap: 8px;
		height: 52px;
		padding: 6px 10px 6px 6px;
		border-radius: 11px;
	}

	.compact .foe-wide {
		flex-basis: 440px;
		padding-block: 6px;
	}

	.compact .foe-art,
	.compact .foe-wide .foe-art {
		width: 36px;
		height: 36px;
	}

	.compact .foe-body {
		grid-template-rows: auto auto 14px;
		gap: 3px;
	}

	.compact .foe-name,
	.compact .foe-wide .foe-name {
		font-size: 12.5px;
	}

	.compact .foe-hp {
		font-size: 10.5px;
	}

	.compact .bar,
	.compact .foe-wide .bar {
		height: 6px;
	}

	.compact .foe-meta {
		gap: 6px;
		height: 14px;
		font-size: 9.5px;
	}

	.compact .rings {
		gap: 3px;
	}

	.compact .rings b {
		font-size: 8.5px;
	}

	.compact .ring {
		width: 10px;
		height: 10px;
		border-width: 1.5px;
	}

	.compact .tag {
		height: 14px;
		padding: 0 6px;
		font-size: 9px;
	}

	.compact .target-pin {
		right: 8px;
		bottom: -6px;
		padding: 0 6px;
		font-size: 8px;
	}

	.compact .hero {
		flex-basis: 250px;
		gap: 10px;
		height: 60px;
		padding: 7px 10px 7px 7px;
		border-radius: 11px;
	}

	.compact .hero img {
		width: 44px;
		height: 44px;
	}

	.compact .hero-body {
		gap: 4px;
	}

	.compact .hero-name {
		font-size: 14px;
	}

	.compact .hero-hp {
		font-size: 12px;
	}

	.compact .hero .bar {
		height: 7px;
	}

	.compact .stance {
		gap: 5px;
		font-size: 10px;
	}

	.compact .stance svg {
		width: 12px;
		height: 12px;
	}

	.compact .pip {
		width: 7px;
		height: 7px;
	}

	.compact .snare-pip {
		width: 10px;
		height: 10px;
		border-width: 1.5px;
	}

	.compact .hint {
		display: none;
	}

	.compact .actions {
		gap: 8px;
	}

	.compact .act {
		width: 118px;
		height: 60px;
		padding: 8px 10px;
		column-gap: 7px;
		border-radius: 11px;
	}

	.compact .act .icon {
		width: 20px;
		height: 20px;
	}

	.compact .act-label {
		font-size: 13px;
	}

	.compact .act-sub {
		font-size: 9.5px;
	}

	.compact .act :global(.heroic-prompt-glyph) {
		top: 5px;
		right: 5px;
		transform: scale(0.65);
	}

	.compact .fill {
		height: 4px;
	}

	/*
	 * Narrow windows: Grik takes what the two actions leave (the hint goes, so it
	 * holds no room), and the actions drop their sub-labels.
	 */
	@media (max-width: 560px) {
		.bottom {
			inset-inline: 12px;
		}

		.hero {
			flex: 1 1 0;
			gap: 8px;
			padding: 8px;
		}

		.hint {
			display: none;
		}

		.hero img,
		.compact .hero img {
			width: 40px;
			height: 40px;
		}

		.hero-top {
			white-space: nowrap;
		}

		.hero-hp i {
			display: none;
		}

		.act,
		.compact .act {
			width: 84px;
			padding: 10px;
			grid-template-columns: 1fr;
			justify-items: center;
		}

		.act-label,
		.compact .act-label {
			align-self: center;
		}

		.act .icon,
		.act-sub,
		.act :global(.heroic-prompt-glyph) {
			display: none;
		}
	}
</style>
