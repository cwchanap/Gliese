<script lang="ts">
	import { locale, preferences } from '$lib/game/i18n/store';
	import { t, type MessageKey } from '$lib/game/i18n/translate';
	import PromptGlyph from '$lib/game/ui/PromptGlyph.svelte';
	import {
		battleHudBands,
		battleHudCompactBelow,
		battleHudCompactWidth,
		fleeChannelDurationMs
	} from '$lib/game/core/battle-presentation';
	import {
		rankAllyOrders,
		rankLessonSteps,
		type RankAllyOrder,
		type RankLessonStep
	} from '$lib/game/core/rank-battle/battle';
	import { rankTuning, type RankAllyId } from '$lib/game/core/rank-battle/tuning';
	import {
		requestBattleCallAlly,
		requestBattleCycleOrder,
		requestBattleFlee,
		requestBattleSelectTarget,
		requestHeal
	} from '$lib/game/ui-bridge/store';
	import type {
		HudBattleActive,
		HudBattleAlly,
		HudBattleEnemyPlate,
		HudState
	} from '$lib/game/ui-bridge/events';

	interface Props {
		hudState: HudState;
		active: HudBattleActive;
	}

	let { hudState, active }: Props = $props();

	// The game canvas fills the window, so the window's height is the arena
	// camera's: both read the same bands and the arena fits between them.
	let innerWidth = $state(1280);
	let innerHeight = $state(720);
	const bands = $derived(battleHudBands(innerHeight));
	const compact = $derived(
		innerWidth < battleHudCompactWidth || innerHeight < battleHudCompactBelow
	);
	// The dream bottom row leaves the hint under its 240px container cutoff below
	// 1220px: gutters, cards, Nerve, actions and gaps take the first 980px.
	const fullStripHidesHint = $derived(!compact && innerWidth < 1220);

	const hpRatio = $derived(hudState.hp / Math.max(hudState.maxHp, 1));
	const lowHp = $derived(hpRatio <= 0.3);
	const snares = $derived(active.snares);
	const allies = $derived(active.allies);
	const nerve = $derived(active.nerve);
	const cost = $derived(nerve.cost);
	const canPay = $derived(nerve.current >= cost);
	const ordersEnabled = $derived(active.ordersEnabled);
	const started = $derived(active.started);
	const lesson = $derived(active.lesson);
	const showStepToBegin = $derived(!started);
	const showLesson = $derived(started && lesson !== null);
	const showNerve = $derived(allies.length > 0);
	const fleeing = $derived(active.flee.status === 'channeling');
	const potionsLeft = $derived(
		active.heals > 0
			? t($locale, 'ui.battlePotionsLeft', { count: active.heals })
			: t($locale, 'ui.battleNoPotions')
	);
	const potionDisabled = $derived(active.heals < 1 || hudState.hp >= hudState.maxHp);

	const allyMoveKeys = {
		drogg: 'ui.battleMoveArrowRain',
		borak: 'ui.battleMoveGroundSlam',
		lirra: 'ui.battleMoveHeal'
	} as const satisfies Record<RankAllyId, MessageKey>;

	const orderKeys = {
		held: 'ui.battleOrderHeldFirst',
		hero: 'ui.battleOrderWithGrik',
		back: 'ui.battleOrderBackRank'
	} as const satisfies Record<RankAllyOrder, MessageKey>;

	const orderDescriptionKeys = {
		held: 'ui.battleOrderHeldFirstDesc',
		hero: 'ui.battleOrderWithGrikDesc',
		back: 'ui.battleOrderBackRankDesc'
	} as const satisfies Record<RankAllyOrder, MessageKey>;

	const lessonLabels = {
		'see-where-it-lands': 'ui.battleLessonSeeWhereItLands',
		'leave-a-snare': 'ui.battleLessonLeaveASnare',
		'step-aside': 'ui.battleLessonStepAside',
		'strike-from-another-lane': 'ui.battleLessonStrikeFromAnotherLane',
		'call-your-family': 'ui.battleLessonCallYourFamily'
	} as const satisfies Record<RankLessonStep, MessageKey>;

	const lessonItems = $derived(
		rankLessonSteps.map((step, index) => ({
			step,
			label: lessonLabels[step],
			done: lesson !== null && (lesson.done || index < lesson.index),
			current: lesson !== null && !lesson.done && index === lesson.index
		}))
	);

	const currentLessonLabel = $derived.by(() => {
		if (!lesson) return null;
		const index = Math.min(Math.max(lesson.index, 0), rankLessonSteps.length - 1);
		return lessonLabels[rankLessonSteps[index]!];
	});

	const lessonPosition = $derived(
		lesson
			? lesson.done
				? rankLessonSteps.length
				: Math.min(lesson.index + 1, rankLessonSteps.length)
			: 0
	);

	const seconds = (ms: number) => (ms / 1000).toFixed(1);

	/** Fight-critical plate state for the button's accessible name (en/ja/zh-Hant). */
	function plateStatusLabels(enemy: HudBattleEnemyPlate): string[] {
		if (enemy.defeated) return [];
		const labels: string[] = [];
		if (!enemy.open) labels.push(t($locale, 'ui.battleCovered'));
		if (enemy.shieldUp) labels.push(t($locale, 'ui.battleShieldUp'));
		if (enemy.blocked) labels.push(t($locale, 'ui.battleBlocked'));
		if (enemy.enraged) labels.push(t($locale, 'ui.battleEnraged'));
		if (enemy.status) {
			labels.push(
				t($locale, 'ui.battleSnared', {
					seconds: seconds(enemy.status.msLeft)
				})
			);
		}
		if (enemy.snareProof) labels.push(t($locale, 'ui.battleCantSnare'));
		return labels;
	}

	function enemyAccessibleName(enemy: HudBattleEnemyPlate): string {
		const statuses = plateStatusLabels(enemy);
		return `${enemy.name} ${enemy.hp}/${enemy.maxHp}${statuses.length > 0 ? `, ${statuses.join(', ')}` : ''}`;
	}

	const allyBustPath = (allyId: RankAllyId) => `/game/assets/heroic-ui/busts/${allyId}.png`;

	// A pointer click must not leave a battle control focused and take Space from the field's
	// snare key; keyboard activation keeps focus so Enter/Space can still repeat actions.
	const releaseAfterClick = (event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
		if (event.detail > 0) event.currentTarget.blur();
	};
</script>

<svelte:window bind:innerHeight bind:innerWidth />

{#snippet moveButton(ally: HudBattleAlly, slot: 0 | 1)}
	<button
		type="button"
		class="move"
		class:move-disabled={!canPay}
		disabled={!canPay}
		data-testid="battle-ally-move"
		data-ally-id={ally.allyId}
		onclick={(event) => {
			requestBattleCallAlly(slot);
			releaseAfterClick(event);
		}}
	>
		<PromptGlyph
			mode={$preferences.promptMode}
			keys={String(slot + 1)}
			pad={String(slot + 1)}
			tone="enter"
		/>
		<span class="move-name">{t($locale, allyMoveKeys[ally.allyId])}</span>
		<span class="move-cost" aria-hidden="true">
			{#each { length: cost }, pip (pip)}
				<i class="diamond"></i>
			{/each}
		</span>
		<span class="sr-only">{t($locale, 'ui.battleMoveCost', { count: cost })}</span>
	</button>
{/snippet}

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
			<button
				type="button"
				class="foe panel"
				class:foe-target={target}
				class:foe-down={enemy.defeated}
				class:foe-blocked={!enemy.defeated && enemy.blocked}
				class:foe-covered={!enemy.defeated && !enemy.open}
				disabled={enemy.defeated || !enemy.open}
				data-testid="battle-plate"
				data-unit-id={enemy.unitId}
				data-windup={!enemy.defeated && enemy.windup ? 'true' : undefined}
				aria-pressed={target}
				aria-label={enemyAccessibleName(enemy)}
				onclick={(event) => {
					requestBattleSelectTarget(enemy.unitId);
					if (event.detail > 0) event.currentTarget.blur();
				}}
			>
				<img class="foe-art" src={enemy.artPath} alt="" aria-hidden="true" />
				<span class="foe-body">
					<span class="foe-top">
						<span class="foe-name">{enemy.name}</span>
						<span class="foe-hp">{enemy.hp}</span>
					</span>
					<span class="bar"
						><i style:width="{Math.min(1, enemy.hp / Math.max(enemy.maxHp, 1)) * 100}%"></i></span
					>
					<span class="foe-meta">
						{#if !enemy.defeated}
							{#if !enemy.open}
								<span class="tag tag-covered"><span>{t($locale, 'ui.battleCovered')}</span></span>
							{:else if enemy.status}
								<span class="tag tag-snared" data-testid="battle-plate-status">
									<i class="drain" style:width="{enemy.status.ratioLeft * 100}%"></i>
									<span class="tag-full">
										{t($locale, 'ui.battleSnared', { seconds: seconds(enemy.status.msLeft) })}
									</span>
									<span class="tag-time">{seconds(enemy.status.msLeft)}</span>
								</span>
							{:else if enemy.enraged}
								<span class="tag tag-enraged"><span>{t($locale, 'ui.battleEnraged')}</span></span>
							{:else if enemy.blocked}
								<span class="tag tag-blocked"><span>{t($locale, 'ui.battleBlocked')}</span></span>
							{:else if enemy.shieldUp}
								<span class="tag tag-shield"><span>{t($locale, 'ui.battleShieldUp')}</span></span>
							{:else if enemy.snareProof}
								<span class="tag tag-proof"><span>{t($locale, 'ui.battleCantSnare')}</span></span>
							{/if}
						{/if}
					</span>
				</span>
				{#if target}
					<span class="target-pin" aria-hidden="true">{t($locale, 'ui.battleTarget')}</span>
				{/if}
			</button>
		{/each}
	</div>

	<!-- Step to begin / the dream's five-step lesson strip -->
	{#if showStepToBegin}
		<div class="strip" data-testid="battle-step-to-begin">
			<span class="step-begin panel">{t($locale, 'ui.battleStepToBegin')}</span>
		</div>
	{:else if showLesson && lesson}
		<div
			class="strip lesson-strip panel"
			data-testid="battle-lesson"
			role="group"
			aria-label={t($locale, 'ui.battleLesson')}
		>
			<span class="lesson-steps">
				{#each lessonItems as item (item.step)}
					<span
						class="lesson-step"
						class:done={item.done}
						class:current={item.current}
						data-step={item.step}
						data-testid="battle-lesson-step"
						aria-current={item.current ? 'step' : undefined}
					>
						{#if item.done}<span class="check" aria-hidden="true">✓</span>{/if}
						{#if item.current && item.step === 'leave-a-snare' && fullStripHidesHint}
							<kbd class="heroic-prompt-glyph lesson-snare-key" data-tone="enter">Space</kbd>
						{/if}
						<span class="lesson-label">{t($locale, item.label)}</span>
					</span>
				{/each}
			</span>
			<span class="lesson-compact">
				<span class="lesson-count">{lessonPosition} / {rankLessonSteps.length}</span>
				<span class="lesson-current" class:done={lesson.done}>
					{#if lesson.done}<span class="check" aria-hidden="true">✓</span>{/if}
					{#if !lesson.done && lesson.step === 'leave-a-snare'}
						<kbd class="heroic-prompt-glyph lesson-snare-key" data-tone="enter">Space</kbd>
					{/if}
					<span class="lesson-current-label"
						>{currentLessonLabel ? t($locale, currentLessonLabel) : ''}</span
					>
				</span>
			</span>
		</div>
	{/if}

	<!-- Grik, the ally card, Nerve, the controls hint and the two actions: the bottom band -->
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
				<span
					class="snares"
					role="img"
					aria-label={t($locale, 'ui.battleSnaresCarried', {
						count: snares.carried,
						slots: snares.slots
					})}
					data-testid="battle-snares"
				>
					<span class="snares-label">{t($locale, 'ui.battleSnares')}</span>
					<span class="pips">
						{#each { length: snares.slots }, pip (pip)}
							<span
								class="snare-pip"
								class:on={pip < snares.carried}
								style:--refill="{pip === snares.carried ? snares.refill * 100 : 0}%"
							></span>
						{/each}
					</span>
				</span>
			</span>
		</div>

		{#if allies.length > 0}
			{@const twoAllies = allies.length > 1}
			<div
				class="ally panel"
				class:ally-dream={twoAllies}
				data-testid="battle-ally-card"
				role="group"
				aria-label={`${t($locale, 'ui.battleAllies')}: ${allies.map((ally) => ally.name).join(', ')}`}
			>
				{#if twoAllies}
					<div class="ally-rows">
						{#each allies as ally, index (ally.allyId)}
							<div class="ally-row">
								<img
									class="ally-bust ally-bust-small"
									src={allyBustPath(ally.allyId)}
									alt=""
									aria-hidden="true"
								/>
								{@render moveButton(ally, index === 0 ? 0 : 1)}
							</div>
						{/each}
					</div>
				{:else}
					{@const ally = allies[0]!}
					<img class="ally-bust" src={allyBustPath(ally.allyId)} alt="" aria-hidden="true" />
					<div class="ally-body">
						<span class="ally-name">{ally.name}</span>
						{#if ordersEnabled}
							<div class="order-wrap">
								<button
									type="button"
									class="order-button"
									data-testid="battle-ally-order"
									aria-label={`${t($locale, 'ui.battleOrder')}: ${t($locale, orderKeys[ally.order])}`}
									onclick={(event) => {
										requestBattleCycleOrder();
										releaseAfterClick(event);
									}}
								>
									<PromptGlyph mode={$preferences.promptMode} keys="Z" pad="Z" tone="enter" />
									<span class="order-name">{t($locale, orderKeys[ally.order])}</span>
								</button>
								<div
									class="order-menu panel"
									role="list"
									aria-label={t($locale, 'ui.battleOrder')}
									data-testid="battle-order-menu"
								>
									{#each rankAllyOrders as order (order)}
										<div
											class="order-option"
											class:current={order === ally.order}
											role="listitem"
											data-order={order}
										>
											<span class="order-option-name">{t($locale, orderKeys[order])}</span>
											<span class="order-option-desc">
												{t($locale, orderDescriptionKeys[order])}
											</span>
										</div>
									{/each}
								</div>
							</div>
						{/if}
						{@render moveButton(ally, 0)}
					</div>
				{/if}
			</div>
		{/if}

		{#if showNerve}
			<div
				class="nerve"
				role="img"
				aria-label={t($locale, 'ui.battleNerveState', {
					current: nerve.current,
					max: nerve.max
				})}
				data-testid="battle-nerve"
			>
				<span class="nerve-label" aria-hidden="true">{t($locale, 'ui.battleNerve')}</span>
				<span class="nerve-pips" aria-hidden="true">
					{#each { length: nerve.max }, index (index)}
						<span class="nerve-pip" class:on={index < nerve.current}></span>
					{/each}
				</span>
			</div>
		{/if}

		<div class="hint" data-testid="battle-hint">
			<div class="hint-body">
				<span class="hint-item hint-step">
					{#each ['W', 'A', 'S', 'D'] as key (key)}
						<kbd class="heroic-prompt-glyph" data-tone="enter">{key}</kbd>
					{/each}
					<span>{t($locale, 'ui.battleHintStep')}</span>
				</span>
				<span class="dot hint-dot-a" aria-hidden="true">·</span>
				<span class="hint-item hint-leave">
					<kbd class="heroic-prompt-glyph" data-tone="enter">Space</kbd>
					<span>{t($locale, 'ui.battleHintLeaveSnare')}</span>
				</span>
				<span class="dot hint-dot-b" aria-hidden="true">·</span>
				<span class="hint-item hint-throw">{t($locale, 'ui.battleHintThrow')}</span>
				<span class="hint-break" aria-hidden="true"></span>
				<span class="hint-item hint-flank">
					{t($locale, 'ui.battleHintFlank', { multiplier: rankTuning.flankMultiplier })}
				</span>
				<span class="dot hint-dot-c" aria-hidden="true">·</span>
				<span class="hint-item hint-next">
					<PromptGlyph mode={$preferences.promptMode} keys="E" pad="&#9664; &#9654;" />
					<span>{t($locale, 'ui.battleHintNextTarget')}</span>
				</span>
			</div>
		</div>

		<div class="actions" data-testid="battle-tiles">
			<button
				type="button"
				class="act act-potion panel"
				disabled={potionDisabled}
				aria-label="{t($locale, 'ui.battlePotion')}, {potionsLeft}"
				data-testid="battle-tile-heal"
				onclick={(event) => {
					requestHeal();
					releaseAfterClick(event);
				}}
			>
				<span class="act-label">{t($locale, 'ui.battlePotion')}</span>
				<span class="act-sub">{potionsLeft}</span>
				<span class="act-count">×{active.heals}</span>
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
		gap: 10px;
		flex: 0 1 252px;
		min-width: 0;
		height: 76px;
		padding: 9px 12px 9px 9px;
		container-type: inline-size;
		pointer-events: auto;
		cursor: pointer;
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

	.foe-blocked {
		border-color: var(--color-sapphire);
		box-shadow:
			0 0 0 2px rgba(154, 210, 255, 0.45),
			0 0 22px rgba(154, 210, 255, 0.55);
	}

	.foe-covered {
		cursor: not-allowed;
		opacity: 0.68;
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

	.foe-body {
		flex: 1;
		min-width: 0;
		display: grid;
		grid-template-rows: auto auto 18px;
		gap: 5px;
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

	.foe-hp {
		flex: none;
		color: var(--color-parchment);
		opacity: 0.85;
		font-size: 12px;
		font-weight: 900;
		font-variant-numeric: tabular-nums;
	}

	.foe-meta {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
		height: 18px;
		color: var(--color-muted);
		font-size: 10.5px;
		font-weight: 900;
		letter-spacing: 0.06em;
		white-space: nowrap;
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
		font-size: 9.5px;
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

	.tag-enraged {
		color: #ff8a8e;
	}

	.tag-shield {
		color: var(--color-gold);
	}

	.tag-blocked {
		color: #c9e4ff;
		background: color-mix(in srgb, var(--color-sapphire) 20%, transparent);
	}

	.tag-proof {
		color: var(--color-muted);
	}

	.tag-covered {
		color: var(--color-parchment);
		background: color-mix(in srgb, var(--color-ink) 45%, transparent);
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

	/* Three plates in a 640px window: a smaller portrait leaves the name whole. */
	@container (max-width: 180px) {
		.foe-art {
			width: 34px;
			height: 34px;
		}
	}

	/*
	 * A plate too narrow for its portrait gives the room to the name and cuts
	 * what does not fit inside the plate.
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
		.foe .target-pin {
			right: 50%;
			transform: translateX(50%);
			letter-spacing: 0.08em;
		}
	}

	/*
	 * Too narrow for the word: the tag keeps the seconds left behind a ring, so
	 * colour is not the only difference.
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
	}

	/* ---- Step to begin / lesson strip -------------------------------------- */
	.strip {
		position: absolute;
		top: calc(var(--band-top) + 8px);
		left: 50%;
		z-index: 1;
		max-width: calc(100% - 24px);
		transform: translateX(-50%);
		pointer-events: none;
	}

	.step-begin {
		display: inline-block;
		padding: 9px 22px;
		border-radius: 999px;
		font-size: 14px;
		font-weight: 800;
		white-space: nowrap;
	}

	.lesson-strip {
		display: flex;
		align-items: center;
		padding: 5px 8px;
		border-radius: 999px;
	}

	.lesson-steps {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.lesson-step {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 4px 9px;
		border-radius: 999px;
		color: #dbe5ff;
		font-size: 12.5px;
		font-weight: 800;
		white-space: nowrap;
	}

	.lesson-step .check {
		color: var(--color-emerald);
		font-weight: 900;
	}

	.lesson-step.done {
		color: var(--color-emerald);
	}

	.lesson-step:not(.done):not(.current) {
		opacity: 0.45;
	}

	.lesson-step.current {
		background: linear-gradient(180deg, var(--color-gold-bright), var(--color-gold-shade));
		color: #3a2c07;
		font-weight: 900;
		box-shadow: 0 0 14px rgba(255, 209, 102, 0.35);
	}

	.lesson-compact {
		display: none;
	}

	.lesson-snare-key {
		min-width: 22px;
		height: 18px;
		padding: 0 4px;
		border-radius: 4px;
		font-size: 8.5px;
		line-height: 1;
	}

	/* ---- Bottom band: Grik, the ally card, Nerve, hint, actions ------------ */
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
		flex: 0 1 296px;
		align-items: center;
		gap: 12px;
		min-width: 0;
		container-type: inline-size;
		height: 84px;
		padding: 10px 14px 10px 10px;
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
	@container (max-width: 120px) {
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
		font-size: 17px;
		font-weight: 900;
	}

	.hero-hp {
		font-size: 13px;
		font-weight: 900;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.hero-hp i {
		color: var(--color-muted);
		font-size: 11px;
		font-style: normal;
	}

	.hero .bar {
		height: 9px;
	}

	.hero .bar i {
		background: linear-gradient(90deg, #4fe0a0, var(--color-emerald));
	}

	.hero .bar.low i {
		background: linear-gradient(90deg, #ff5d5d, var(--color-rose));
	}

	.snares {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		color: var(--color-gold);
		font-size: 11px;
		font-weight: 900;
		letter-spacing: 0.04em;
	}

	.snares-label {
		white-space: nowrap;
	}

	.pips {
		display: inline-flex;
		flex: none;
		gap: 5px;
	}

	.snare-pip {
		width: 11px;
		height: 11px;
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

	/* ---- Ally card ---------------------------------------------------------- */
	.ally {
		position: relative;
		display: flex;
		flex: 0 1 238px;
		align-items: center;
		gap: 8px;
		min-width: 0;
		height: 84px;
		padding: 8px 10px;
		border-color: color-mix(in srgb, var(--color-frame-strong) 80%, transparent);
		background: linear-gradient(180deg, rgba(24, 50, 122, 0.92), rgba(10, 22, 66, 0.96));
	}

	.ally-dream {
		padding: 8px 10px;
	}

	.ally-bust {
		flex: none;
		width: 46px;
		height: 46px;
		border: 1px solid color-mix(in srgb, var(--color-gold) 65%, transparent);
		border-radius: 999px;
		object-fit: cover;
		object-position: 50% 22%;
		background: var(--color-ink);
	}

	.ally-bust-small {
		width: 26px;
		height: 26px;
	}

	.ally-body {
		flex: 1;
		min-width: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 2px;
	}

	.ally-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		padding-left: 3px;
		font-size: 13px;
		font-weight: 900;
	}

	/* Shared row look for the order control and the big move. */
	.order-wrap {
		min-width: 0;
	}

	.order-button,
	.move {
		display: flex;
		align-items: center;
		gap: 6px;
		width: 100%;
		min-width: 0;
		height: 23px;
		padding: 0 7px 0 3px;
		border: 1px solid color-mix(in srgb, var(--color-frame-strong) 72%, transparent);
		border-radius: 8px;
		background: color-mix(in srgb, var(--color-panel-deep) 55%, transparent);
		font-size: 11.5px;
		font-weight: 800;
		pointer-events: auto;
		cursor: pointer;
	}

	.order-button:hover,
	.order-button:focus-visible {
		border-color: color-mix(in srgb, var(--color-gold) 70%, transparent);
	}

	.move {
		border-color: color-mix(in srgb, var(--color-gold) 75%, transparent);
		background: linear-gradient(180deg, rgba(255, 224, 138, 0.13), rgba(60, 42, 18, 0.22));
	}

	.move:disabled,
	.move-disabled {
		border-color: color-mix(in srgb, var(--color-frame-strong) 45%, transparent);
		background: color-mix(in srgb, var(--color-panel-deep) 50%, transparent);
		color: color-mix(in srgb, var(--color-parchment) 48%, transparent);
		cursor: default;
	}

	.order-name,
	.move-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.ally :global(.heroic-prompt-glyph) {
		flex: none;
		min-width: 20px;
		height: 20px;
		padding: 0 4px;
		border-radius: 5px;
		font-size: 10.5px;
		line-height: 1;
	}

	.move-cost {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 4px;
		color: var(--color-gold);
	}

	.move:disabled .move-cost,
	.move-disabled .move-cost {
		color: color-mix(in srgb, var(--color-muted) 75%, transparent);
	}

	.diamond {
		display: block;
		width: 7px;
		height: 7px;
		border-radius: 1.5px;
		background: currentColor;
		transform: rotate(45deg);
	}

	/* The three shared orders: shown above the card while the order control has focus or hover. */
	.order-menu {
		display: none;
		position: absolute;
		left: 0;
		right: 0;
		bottom: calc(100% + 8px);
		z-index: 2;
		padding: 8px;
		gap: 2px;
		pointer-events: auto;
	}

	.order-wrap:hover .order-menu,
	.order-wrap:focus-within .order-menu {
		display: grid;
	}

	.order-option {
		display: grid;
		gap: 3px;
		padding: 8px 10px;
		border: 1px solid transparent;
		border-radius: 10px;
	}

	.order-option + .order-option {
		border-top-color: color-mix(in srgb, var(--color-frame) 60%, transparent);
		border-radius: 0;
	}

	.order-option.current {
		border: 1px solid color-mix(in srgb, var(--color-gold) 85%, transparent);
		border-radius: 10px;
		background: linear-gradient(135deg, rgba(255, 224, 138, 0.16), rgba(36, 60, 130, 0.35));
	}

	.order-option-name {
		font-size: 12.5px;
		font-weight: 900;
	}

	.order-option-desc {
		color: var(--color-muted);
		font-size: 10px;
		font-weight: 600;
		line-height: 1.25;
	}

	/* Two allies fill one card with their two move rows. */
	.ally-rows {
		flex: 1;
		min-width: 0;
		display: grid;
		gap: 4px;
	}

	.ally-row {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.ally-dream .move {
		height: 30px;
	}

	/* ---- Nerve -------------------------------------------------------------- */
	.nerve {
		flex: none;
		width: 130px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 5px;
	}

	.nerve-label {
		color: var(--color-gold);
		font-size: 10px;
		font-weight: 900;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85);
	}

	.nerve-pips {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		padding: 0 5px;
	}

	.nerve-pip {
		display: block;
		width: 9px;
		height: 9px;
		border: 2px solid var(--color-gold);
		border-radius: 2px;
		transform: rotate(45deg);
	}

	.nerve-pip.on {
		background: var(--color-gold);
		box-shadow: 0 0 9px rgba(255, 209, 102, 0.65);
	}

	/* ---- Hint --------------------------------------------------------------- */
	.hint {
		flex: 1 1 0;
		min-width: 0;
		container-type: inline-size;
	}

	.hint-body {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		column-gap: 7px;
		max-width: 100%;
		color: rgba(238, 242, 255, 0.92);
		font-size: 12px;
		text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85);
	}

	@container (max-width: 239px) {
		.hint-body {
			display: none;
		}
	}

	.hint-item,
	.hint-body .dot {
		margin-block: 4px;
	}

	.hint-item {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		white-space: nowrap;
	}

	.hint-body .dot {
		color: var(--color-gold);
		opacity: 0.8;
	}

	.hint :global(.heroic-prompt-glyph) {
		min-width: 18px;
		height: 21px;
		padding: 0 5px;
		border-radius: 5px;
		font-size: 10.5px;
		line-height: 1;
	}

	/* Narrow: row 1 Step · Leave a snare; row 2 Stand still to throw · Next target. */
	.hint-step {
		order: 0;
	}

	.hint-dot-a {
		order: 1;
	}

	.hint-leave {
		order: 2;
	}

	.hint-body .hint-dot-b,
	.hint-body .hint-flank {
		display: none;
	}

	.hint-break {
		flex-basis: 100%;
		height: 0;
		order: 3;
	}

	.hint-throw {
		order: 4;
	}

	.hint-dot-c {
		order: 5;
	}

	.hint-next {
		order: 6;
	}

	/* Wide: row 1 Step · Leave a snare · Stand still to throw; row 2 flank · Next target. */
	@container (min-width: 430px) {
		.hint-body .hint-dot-b {
			display: inline;
		}

		.hint-dot-b {
			order: 3;
		}

		.hint-break {
			order: 5;
		}

		.hint-body .hint-flank {
			display: inline-flex;
			order: 6;
		}

		.hint-dot-c {
			order: 7;
		}

		.hint-next {
			order: 8;
		}
	}

	/* ---- Actions ----------------------------------------------------------- */
	.actions {
		display: flex;
		flex: none;
		gap: 10px;
		margin-left: auto;
	}

	.act {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: center;
		gap: 2px;
		width: 105px;
		height: 84px;
		padding: 12px 10px;
		overflow: hidden;
		pointer-events: auto;
		cursor: pointer;
	}

	.act:disabled {
		cursor: default;
	}

	.act :global(.heroic-prompt-glyph) {
		position: absolute;
		top: 8px;
		right: 8px;
		min-width: 22px;
		height: 22px;
		padding: 0 5px;
		border-radius: 6px;
		font-size: 10.5px;
		line-height: 1;
		transform: none;
	}

	.act-label {
		font-size: 14px;
		font-weight: 900;
	}

	.act-sub {
		color: var(--color-muted);
		font-size: 10.5px;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	/* Small buttons hide the line of small print, and show the count in the corner instead. */
	.act-count {
		position: absolute;
		top: 4px;
		left: 6px;
		display: none;
		font-size: 11px;
		font-variant-numeric: tabular-nums;
		font-weight: 900;
		line-height: 16px;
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

	.act-potion:disabled {
		cursor: not-allowed;
	}

	.fill {
		position: absolute;
		inset: auto 0 0;
		height: 5px;
		background: linear-gradient(90deg, var(--color-gold-shade), var(--color-gold));
		transition: width 220ms linear;
	}

	/* ---- Short windows: compact bands, cards and strip ---------------------- */
	.compact .foes {
		inset-inline: 8px;
		gap: 6px;
	}

	.compact .foe {
		flex-basis: 150px;
		gap: 7px;
		height: 48px;
		padding: 5px 8px 5px 5px;
		border-radius: 11px;
	}

	/* A lone foe has the band to itself: room for a long name and its HP. */
	.compact .foe:only-child {
		flex-basis: 252px;
	}

	.compact .foe-art {
		width: 32px;
		height: 32px;
		border-width: 1.5px;
	}

	.compact .foe-body {
		grid-template-rows: auto auto 14px;
		gap: 3px;
	}

	.compact .foe-name {
		font-size: 11.5px;
	}

	.compact .foe-hp {
		font-size: 9.5px;
	}

	.compact .foe .bar {
		height: 5px;
	}

	.compact .foe-meta {
		gap: 5px;
		height: 14px;
		font-size: 8px;
	}

	.compact .tag {
		height: 13px;
		padding: 0 5px;
		font-size: 8px;
		letter-spacing: 0.05em;
	}

	.compact .target-pin {
		display: none;
	}

	.compact .strip {
		top: calc(var(--band-top) + 4px);
	}

	.compact .step-begin {
		padding: 6px 16px;
		font-size: 11px;
	}

	.compact .lesson-strip {
		padding: 3px 5px;
	}

	.compact .lesson-steps {
		display: none;
	}

	.compact .lesson-compact {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 0 4px;
		white-space: nowrap;
	}

	.compact .lesson-count {
		font-size: 11px;
		font-weight: 900;
		font-variant-numeric: tabular-nums;
	}

	.compact .lesson-current {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 4px 10px;
		border-radius: 999px;
		background: linear-gradient(180deg, var(--color-gold-bright), var(--color-gold-shade));
		color: #3a2c07;
		font-size: 11px;
		font-weight: 900;
		box-shadow: 0 0 12px rgba(255, 209, 102, 0.35);
	}

	.compact .lesson-current .check {
		color: #1f5b33;
	}

	.compact .bottom {
		inset-inline: 8px;
		gap: 6px;
	}

	.compact .hero {
		flex-basis: 150px;
		height: 56px;
		gap: 6px;
		padding: 6px 8px 6px 6px;
		border-radius: 11px;
	}

	.compact .hero img {
		width: 34px;
		height: 34px;
	}

	.compact .hero-body {
		gap: 3px;
	}

	.compact .hero-name {
		font-size: 12.5px;
	}

	.compact .hero-hp {
		font-size: 10.5px;
	}

	.compact .hero-hp i {
		font-size: 9px;
	}

	.compact .hero .bar {
		height: 6px;
	}

	.compact .snares {
		gap: 4px;
	}

	.compact .snares-label {
		display: none;
	}

	.compact .pips {
		gap: 4px;
	}

	.compact .snare-pip {
		width: 9px;
		height: 9px;
		border-width: 1.5px;
	}

	.compact .ally {
		flex-basis: 130px;
		height: 56px;
		padding: 4px;
		border-radius: 11px;
	}

	.compact .ally-bust,
	.compact .ally-bust-small,
	.compact .ally-name {
		display: none;
	}

	.compact .ally-body {
		gap: 3px;
	}

	.compact .ally-rows {
		gap: 3px;
	}

	.compact .ally-row {
		gap: 0;
	}

	.compact .order-button,
	.compact .move,
	.compact .ally-dream .move {
		height: 22px;
		gap: 5px;
		padding: 0 5px 0 3px;
		border-radius: 7px;
		font-size: 10.5px;
	}

	.compact .ally :global(.heroic-prompt-glyph) {
		min-width: 17px;
		height: 17px;
		padding: 0 3px;
		border-radius: 4px;
		font-size: 9px;
	}

	.compact .move-cost {
		display: none;
	}

	.compact .nerve {
		width: 72px;
		gap: 3px;
	}

	.compact .nerve-label {
		font-size: 9px;
		letter-spacing: 0.12em;
	}

	.compact .nerve-pips {
		gap: 6px;
		padding: 0 2px;
	}

	.compact .nerve-pip {
		width: 8px;
		height: 8px;
		border-width: 2px;
	}

	.compact .hint {
		display: none;
	}

	.compact .actions {
		gap: 6px;
	}

	.compact .act {
		align-items: center;
		justify-content: flex-end;
		width: 56px;
		height: 56px;
		padding: 6px 2px;
		border-radius: 11px;
	}

	.compact .act-label {
		font-size: 10px;
		white-space: nowrap;
	}

	.compact .act-sub {
		display: none;
	}

	.compact .act-count {
		display: block;
	}

	.compact .act :global(.heroic-prompt-glyph) {
		top: 4px;
		right: 4px;
		min-width: 16px;
		height: 16px;
		padding: 0 3px;
		border-radius: 4px;
		font-size: 8px;
	}

	.compact .fill {
		height: 4px;
	}

	/* Narrow portrait windows: Grik takes what the two action cards leave. */
	@media (max-width: 560px) {
		.bottom {
			inset-inline: 8px;
			gap: 4px;
		}

		.hint {
			display: none;
		}

		.hero {
			flex: 1 1 0;
			height: 56px;
			gap: 6px;
			padding: 6px 8px 6px 6px;
		}

		.hero img {
			width: 38px;
			height: 38px;
		}

		.hero-body {
			gap: 3px;
		}

		.hero-name {
			font-size: 12.5px;
		}

		.hero-hp {
			font-size: 10.5px;
			white-space: nowrap;
		}

		.hero .bar {
			height: 6px;
		}

		.snares-label {
			display: none;
		}

		.compact .bottom .hero {
			flex-basis: 0;
		}

		.compact .bottom .ally {
			flex-basis: 96px;
		}

		.compact .bottom .nerve {
			width: 52px;
			gap: 2px;
		}

		.compact .bottom .nerve-pips {
			gap: 1px;
			padding: 0;
		}

		.compact .bottom .nerve-pip {
			width: 7px;
			height: 7px;
		}

		.actions {
			gap: 4px;
		}

		.compact .bottom .act {
			align-items: center;
			justify-content: flex-end;
			width: 48px;
			height: 56px;
			padding: 6px 2px;
		}

		.act-label {
			font-size: 10px;
			white-space: nowrap;
		}

		.act-sub {
			display: none;
		}

		.act-count {
			display: block;
		}

		.act :global(.heroic-prompt-glyph) {
			top: 4px;
			right: 4px;
			min-width: 16px;
			height: 16px;
			padding: 0 3px;
			border-radius: 4px;
			font-size: 8px;
		}
	}
</style>
