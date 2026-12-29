import { page } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

import '../../../app.css';
import BattleHud from '$lib/game/ui/BattleHud.svelte';
import {
	createBattleActive,
	createBattleEnemyPlate
} from '$lib/game/ui-bridge/battle-hud.fixtures';
import { HUD_COMMAND_EVENT, type HudBattleActive, type HudState } from '$lib/game/ui-bridge/events';
import { updatePreferences } from '$lib/game/i18n/store';
import { t } from '$lib/game/i18n/translate';
import { battleHudCompactBelow, battleHudCompactWidth } from '$lib/game/core/battle-presentation';

function hudStateFor(active: HudBattleActive, overrides: Partial<HudState> = {}): HudState {
	return {
		hp: 10,
		maxHp: 24,
		level: 2,
		battle: { phase: 'active', summary: null, active },
		...overrides
	} as unknown as HudState;
}

function renderHud(activeOverrides: Partial<HudBattleActive> = {}, stats: Partial<HudState> = {}) {
	const active = createBattleActive(activeOverrides);
	render(BattleHud, { props: { hudState: hudStateFor(active, stats), active } });
	return active;
}

async function withCommands(fn: (commands: unknown[]) => Promise<void> | void): Promise<void> {
	const commands: unknown[] = [];
	const handleCommand = (event: Event) => commands.push((event as CustomEvent).detail);
	window.addEventListener(HUD_COMMAND_EVENT, handleCommand);
	try {
		await fn(commands);
	} finally {
		window.removeEventListener(HUD_COMMAND_EVENT, handleCommand);
	}
}

const textOf = (element: Element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim();

function rectsOverlap(a: DOMRect, b: DOMRect): boolean {
	return (
		a.left < b.right - 0.5 &&
		b.left < a.right - 0.5 &&
		a.top < b.bottom - 0.5 &&
		b.top < a.bottom - 0.5
	);
}

function expectHudFits(width: number, height: number, label: string) {
	const hud = document.querySelector<HTMLElement>('[data-testid="battle-hud"]')!;
	expect(hud, `${label}: hud mounted`).not.toBeNull();
	expect(
		document.documentElement.scrollWidth,
		`${label}: page content stays within ${width}px`
	).toBeLessThanOrEqual(width);

	const panels = hud.querySelectorAll<HTMLElement>(
		'[data-testid="battle-plate"], [data-testid="battle-hero-plate"], [data-testid="battle-ally-card"], [data-testid="battle-nerve"], [data-testid="battle-tile-heal"], [data-testid="battle-tile-flee"], [data-testid="battle-step-to-begin"], [data-testid="battle-lesson"]'
	);
	for (const panel of panels) {
		const rect = panel.getBoundingClientRect();
		expect(rect.left, `${label}: ${panel.dataset.testid} left`).toBeGreaterThanOrEqual(0);
		expect(rect.top, `${label}: ${panel.dataset.testid} top`).toBeGreaterThanOrEqual(0);
		expect(rect.right, `${label}: ${panel.dataset.testid} right`).toBeLessThanOrEqual(width + 0.5);
		expect(rect.bottom, `${label}: ${panel.dataset.testid} bottom`).toBeLessThanOrEqual(
			height + 0.5
		);
		expect(rect.width, `${label}: ${panel.dataset.testid} width`).toBeGreaterThan(0);
		expect(rect.height, `${label}: ${panel.dataset.testid} height`).toBeGreaterThan(0);
	}

	// Text must stay inside its card/panel, not clip against an overflow edge.
	const containedSelectors = [
		'.foe-name',
		'.foe-hp',
		'.tag-full',
		'.tag',
		'.hero-name',
		'.hero-hp',
		'.snares',
		'.ally-name',
		'.order-name',
		'.move-name',
		'.move-cost',
		'.nerve-label',
		'.nerve-pips',
		'.act-label',
		'.act-sub',
		'.lesson-step',
		'.lesson-current',
		'.step-begin',
		'.order-option-name',
		'.order-option-desc'
	];
	for (const selector of containedSelectors) {
		for (const element of hud.querySelectorAll<HTMLElement>(selector)) {
			const style = getComputedStyle(element);
			if (style.display === 'none' || style.visibility === 'hidden') continue;
			if (element.getClientRects().length === 0) continue;
			const panel = element.closest<HTMLElement>(
				'.foe, .hero, .ally, .act, .strip, .nerve, .order-menu'
			);
			if (!panel) continue;
			const rect = element.getBoundingClientRect();
			const host = panel.getBoundingClientRect();
			expect(
				rect.left,
				`${label}: ${selector} "${textOf(element)}" left in panel`
			).toBeGreaterThanOrEqual(host.left - 0.5);
			expect(
				rect.right,
				`${label}: ${selector} "${textOf(element)}" right in panel`
			).toBeLessThanOrEqual(host.right + 0.5);
			if (element.scrollWidth > 0 && element.clientWidth > 0) {
				expect(
					element.scrollWidth,
					`${label}: ${selector} "${textOf(element)}" is clipped`
				).toBeLessThanOrEqual(element.clientWidth + 1);
			}
		}
	}

	// Text inside the compact cards, plates and controls must not be clipped.
	const textSelectors = [
		'.foe-name',
		'.foe-hp',
		'.tag-full',
		'.hero-name',
		'.hero-hp',
		'.snares-label',
		'.ally-name',
		'.order-name',
		'.move-name',
		'.nerve-label',
		'.act-label',
		'.act-sub',
		'.lesson-step',
		'.lesson-current',
		'.step-begin',
		'.hint-item'
	];
	for (const selector of textSelectors) {
		for (const element of hud.querySelectorAll<HTMLElement>(selector)) {
			const style = getComputedStyle(element);
			if (style.display === 'none' || style.visibility === 'hidden') continue;
			if (element.getClientRects().length === 0) continue;
			if (element.clientWidth > 0) {
				expect(
					element.scrollWidth,
					`${label}: ${selector} "${textOf(element)}" is clipped`
				).toBeLessThanOrEqual(element.clientWidth + 1);
			}
		}
	}

	// The player must be able to read the order and move names, not just see
	// their keycaps; keys stay visible and inside their controls at every size.
	for (const selector of ['.order-name', '.move-name']) {
		for (const element of hud.querySelectorAll<HTMLElement>(selector)) {
			const style = getComputedStyle(element);
			if (style.display === 'none' || style.visibility === 'hidden') continue;
			if (element.getClientRects().length === 0) continue;
			expect(
				element.getBoundingClientRect().width,
				`${label}: ${selector} "${textOf(element)}" usable width`
			).toBeGreaterThanOrEqual(40);
		}
	}
	for (const control of hud.querySelectorAll<HTMLElement>(
		'[data-testid="battle-ally-order"], [data-testid="battle-ally-move"], [data-testid="battle-tile-heal"], [data-testid="battle-tile-flee"]'
	)) {
		if (control.getClientRects().length === 0) continue;
		const glyph = control.querySelector<HTMLElement>('.heroic-prompt-glyph');
		expect(glyph, `${label}: ${control.dataset.testid} keeps its key`).not.toBeNull();
		const style = getComputedStyle(glyph!);
		expect(style.display, `${label}: ${control.dataset.testid} key display`).not.toBe('none');
		expect(style.visibility, `${label}: ${control.dataset.testid} key visibility`).not.toBe(
			'hidden'
		);
		const glyphRect = glyph!.getBoundingClientRect();
		const controlRect = control.getBoundingClientRect();
		expect(glyphRect.width, `${label}: ${control.dataset.testid} key width`).toBeGreaterThan(0);
		expect(glyphRect.height, `${label}: ${control.dataset.testid} key height`).toBeGreaterThan(0);
		expect(glyphRect.left, `${label}: ${control.dataset.testid} key left`).toBeGreaterThanOrEqual(
			controlRect.left - 0.5
		);
		expect(glyphRect.right, `${label}: ${control.dataset.testid} key right`).toBeLessThanOrEqual(
			controlRect.right + 0.5
		);
		expect(glyphRect.top, `${label}: ${control.dataset.testid} key top`).toBeGreaterThanOrEqual(
			controlRect.top - 0.5
		);
		expect(glyphRect.bottom, `${label}: ${control.dataset.testid} key bottom`).toBeLessThanOrEqual(
			controlRect.bottom + 0.5
		);
	}
	for (const menu of hud.querySelectorAll<HTMLElement>('[data-testid="battle-order-menu"]')) {
		if (menu.getClientRects().length === 0 || getComputedStyle(menu).display === 'none') continue;
		const rect = menu.getBoundingClientRect();
		expect(rect.left, `${label}: order menu left`).toBeGreaterThanOrEqual(0);
		expect(rect.right, `${label}: order menu right`).toBeLessThanOrEqual(width + 0.5);
		expect(rect.top, `${label}: order menu top`).toBeGreaterThanOrEqual(0);
		expect(rect.bottom, `${label}: order menu bottom`).toBeLessThanOrEqual(height + 0.5);
	}

	const bottom = [...hud.querySelectorAll<HTMLElement>('.bottom > *')].filter((element) => {
		const style = getComputedStyle(element);
		return style.display !== 'none' && element.getClientRects().length > 0;
	});
	for (let index = 0; index < bottom.length; index += 1) {
		for (let other = index + 1; other < bottom.length; other += 1) {
			expect(
				rectsOverlap(
					bottom[index]!.getBoundingClientRect(),
					bottom[other]!.getBoundingClientRect()
				),
				`${label}: bottom items ${bottom[index]!.className} and ${bottom[other]!.className} overlap`
			).toBe(false);
		}
	}

	// Phone-width windows drop the portrait so Grik's health still fits.
	if (hud.classList.contains('compact') && width > 560) {
		const hero = hud.querySelector<HTMLElement>('[data-testid="battle-hero-plate"]')!;
		const portrait = hero.querySelector<HTMLElement>('img')!;
		expect(getComputedStyle(portrait).display, `${label}: compact Grik portrait`).not.toBe('none');
		const heroRect = hero.getBoundingClientRect();
		const portraitRect = portrait.getBoundingClientRect();
		expect(portraitRect.width, `${label}: compact Grik portrait width`).toBeGreaterThan(20);
		expect(portraitRect.left, `${label}: compact Grik portrait left`).toBeGreaterThanOrEqual(
			heroRect.left - 0.5
		);
		expect(portraitRect.right, `${label}: compact Grik portrait right`).toBeLessThanOrEqual(
			heroRect.right + 0.5
		);
		expect(portraitRect.top, `${label}: compact Grik portrait top`).toBeGreaterThanOrEqual(
			heroRect.top - 0.5
		);
		expect(portraitRect.bottom, `${label}: compact Grik portrait bottom`).toBeLessThanOrEqual(
			heroRect.bottom + 0.5
		);
	}
	if (hud.classList.contains('compact')) {
		for (const pin of hud.querySelectorAll<HTMLElement>('.target-pin')) {
			expect(getComputedStyle(pin).display, `${label}: compact Target pin hidden`).toBe('none');
		}
	}
}

afterEach(async () => {
	updatePreferences({ locale: 'en', promptMode: 'auto' });
	await page.viewport(1280, 720);
});

describe('BattleHud in the rank battle', () => {
	it('shows the snares carried and lets go of a clicked tile', async () => {
		renderHud({ snares: { carried: 2, slots: 3, refill: 0.5 } });

		await expect.element(page.getByTestId('battle-snares')).toHaveAccessibleName('2 of 3 snares');
		expect(document.querySelectorAll('.snare-pip')).toHaveLength(3);
		expect(document.querySelectorAll('.snare-pip.on')).toHaveLength(2);

		await page.getByTestId('battle-tile-heal').click();

		expect(document.activeElement).toBe(document.body);
	});

	it('drops the old rope-HUD pieces from the rank fight', async () => {
		renderHud({ snares: { carried: 2, slots: 3, refill: 0 } });

		await expect.element(page.getByTestId('battle-hud')).toBeVisible();
		expect(document.querySelectorAll('.ring, .stance, .pip')).toHaveLength(0);
		expect(textOf(document.querySelector('[data-testid="battle-hud"]')!)).not.toContain('Bound');
		expect(textOf(document.querySelector('[data-testid="battle-hud"]')!)).not.toContain(
			'Run to lay the line'
		);
	});

	describe('foe plates', () => {
		it('shows Shield up, Can’t be snared, Snared with drain and Enraged, plus the target pin', async () => {
			renderHud({
				targetUnitId: 'snared',
				enemies: [
					createBattleEnemyPlate({
						unitId: 'shield',
						enemyId: 'human-soldier',
						name: 'Human Soldier',
						hp: 220,
						maxHp: 220,
						shieldUp: true
					}),
					createBattleEnemyPlate({
						unitId: 'proof',
						enemyId: 'mist-toad',
						name: 'Mist Toad',
						snareProof: true
					}),
					createBattleEnemyPlate({
						unitId: 'snared',
						enemyId: 'forest-wolf',
						name: 'Forest Wolf',
						hp: 104,
						maxHp: 200,
						status: { kind: 'snared', msLeft: 3100, ratioLeft: 0.62 }
					}),
					createBattleEnemyPlate({
						unitId: 'enraged',
						enemyId: 'boar-king',
						name: 'Boar King',
						enraged: true
					})
				]
			});

			await expect.element(page.getByTestId('battle-plates')).toBeVisible();
			expect(page.getByTestId('battle-plate').elements()).toHaveLength(4);
			const plate = (unitId: string) =>
				document.querySelector<HTMLButtonElement>(
					`[data-testid="battle-plate"][data-unit-id="${unitId}"]`
				)!;

			const shield = plate('shield');
			expect(textOf(shield)).toContain('Shield up');
			expect(textOf(shield)).toContain('220');
			expect(textOf(shield)).not.toContain('220 / 220');
			expect(shield.querySelector('.tag-shield')).not.toBeNull();

			const proof = plate('proof');
			expect(textOf(proof)).toContain("Can't be snared");
			expect(proof.querySelector('.tag-proof')).not.toBeNull();

			const snared = plate('snared');
			expect(textOf(snared)).toContain('Snared 3.1 s');
			expect(snared.querySelector<HTMLElement>('.tag-snared .drain')!.style.width).toBe('62%');
			expect(snared.querySelector('.tag-snared')).not.toBeNull();

			const enraged = plate('enraged');
			expect(textOf(enraged)).toContain('Enraged');
			expect(enraged.querySelector('.tag-enraged')).not.toBeNull();

			expect(document.querySelectorAll('.target-pin')).toHaveLength(1);
			expect(snared.querySelector('.target-pin')).not.toBeNull();
			expect(snared.getAttribute('aria-pressed')).toBe('true');
			expect(shield.getAttribute('aria-pressed')).toBe('false');
			expect(shield.getAttribute('aria-label')).toBe('Human Soldier 220/220, Shield up');
			expect(proof.getAttribute('aria-label')).toBe("Mist Toad 5/8, Can't be snared");
			expect(snared.getAttribute('aria-label')).toBe('Forest Wolf 104/200, Snared 3.1 s');
			expect(enraged.getAttribute('aria-label')).toBe('Boar King 5/8, Enraged');
			await expect
				.element(page.getByRole('button', { name: 'Human Soldier 220/220, Shield up' }))
				.toBeVisible();
			await expect
				.element(page.getByRole('button', { name: 'Forest Wolf 104/200, Snared 3.1 s' }))
				.toBeVisible();
		});

		it('shows Blocked and the flash class while a soldier shield stops a throw', async () => {
			renderHud({
				enemies: [
					createBattleEnemyPlate({
						unitId: 'shield',
						enemyId: 'human-soldier',
						name: 'Human Soldier',
						shieldUp: true,
						blocked: true
					})
				]
			});

			await expect.element(page.getByTestId('battle-plate')).toBeVisible();
			const shield = page.getByTestId('battle-plate').element();
			expect(textOf(shield)).toContain('Blocked');
			expect(shield.classList.contains('foe-blocked')).toBe(true);
			expect(shield.querySelector('.tag-blocked')).not.toBeNull();
			expect(shield.getAttribute('aria-label')).toBe('Human Soldier 5/8, Shield up, Blocked');
		});

		it('localizes plate status names for screen readers in ja and zh-Hant', async () => {
			for (const locale of ['ja', 'zh-Hant'] as const) {
				updatePreferences({ locale });
				const active = createBattleActive({
					enemies: [
						createBattleEnemyPlate({
							unitId: 'shield',
							name: 'Human Soldier',
							shieldUp: true
						}),
						createBattleEnemyPlate({
							unitId: 'snared',
							name: 'Forest Wolf',
							status: { kind: 'snared', msLeft: 3100, ratioLeft: 0.62 }
						}),
						createBattleEnemyPlate({
							unitId: 'proof',
							name: 'Mist Toad',
							snareProof: true
						}),
						createBattleEnemyPlate({ unitId: 'enraged', name: 'Boar King', enraged: true })
					]
				});
				const { unmount } = render(BattleHud, {
					props: { hudState: hudStateFor(active), active }
				});
				await expect.element(page.getByTestId('battle-plates')).toBeVisible();
				const label = (unitId: string) =>
					document
						.querySelector(`[data-testid="battle-plate"][data-unit-id="${unitId}"]`)!
						.getAttribute('aria-label');
				expect(label('shield')).toBe(`Human Soldier 5/8, ${t(locale, 'ui.battleShieldUp')}`);
				expect(label('snared')).toBe(
					`Forest Wolf 5/8, ${t(locale, 'ui.battleSnared', { seconds: '3.1' })}`
				);
				expect(label('proof')).toBe(`Mist Toad 5/8, ${t(locale, 'ui.battleCantSnare')}`);
				expect(label('enraged')).toBe(`Boar King 5/8, ${t(locale, 'ui.battleEnraged')}`);
				unmount();
			}
		});

		it('keeps a defeated foe in place, dimmed and out of reach, with no status tag', async () => {
			renderHud({
				enemies: [
					createBattleEnemyPlate({ unitId: 'alive' }),
					createBattleEnemyPlate({
						unitId: 'down',
						hp: 0,
						defeated: true,
						snareProof: true
					})
				]
			});

			await expect.element(page.getByTestId('battle-plates')).toBeVisible();
			const down = document.querySelector<HTMLButtonElement>(
				'[data-testid="battle-plate"][data-unit-id="down"]'
			)!;
			expect(down.disabled).toBe(true);
			expect(getComputedStyle(down).opacity).toBe('0.4');
			expect(down.querySelector('.tag')).toBeNull();
			expect(document.querySelector('[data-unit-id="alive"]')!.classList.contains('foe-down')).toBe(
				false
			);
		});

		it('selects a plate on click and releases focus so Space stays with the battle', async () => {
			await withCommands(async (commands) => {
				renderHud({
					targetUnitId: 'encounter:unit:0',
					enemies: [
						createBattleEnemyPlate({ unitId: 'encounter:unit:0' }),
						createBattleEnemyPlate({ unitId: 'encounter:unit:1' })
					]
				});

				await page.getByTestId('battle-plate').first().click();
				const second = page.getByTestId('battle-plate').nth(1);
				await second.click();

				expect(commands).toEqual([
					{ type: 'battle-select-target', unitId: 'encounter:unit:0' },
					{ type: 'battle-select-target', unitId: 'encounter:unit:1' }
				]);
				expect(document.activeElement).toBe(document.body);
			});
		});

		it('marks a covered plate unavailable and keeps clicks from emitting target commands', async () => {
			await withCommands(async (commands) => {
				renderHud({
					targetUnitId: 'wolf',
					enemies: [
						createBattleEnemyPlate({
							unitId: 'toad',
							enemyId: 'mist-toad',
							name: 'Mist Toad',
							snareProof: true,
							open: false
						}),
						createBattleEnemyPlate({ unitId: 'wolf', enemyId: 'forest-wolf', name: 'Forest Wolf' })
					]
				});

				await expect.element(page.getByTestId('battle-plates')).toBeVisible();
				const toad = document.querySelector<HTMLButtonElement>(
					'[data-testid="battle-plate"][data-unit-id="toad"]'
				)!;
				expect(toad.disabled).toBe(true);
				expect(toad.classList.contains('foe-covered')).toBe(true);
				expect(textOf(toad)).toContain('Behind cover');
				expect(toad.getAttribute('aria-label')).toBe(
					"Mist Toad 5/8, Behind cover, Can't be snared"
				);

				toad.click();
				expect(commands).toEqual([]);
			});
		});
	});

	describe('Step to begin and the dream lesson strip', () => {
		it('shows Step to begin until the first step, then hides it', async () => {
			renderHud({ started: false });

			await expect.element(page.getByTestId('battle-step-to-begin')).toBeVisible();
			expect(textOf(page.getByTestId('battle-step-to-begin').element())).toBe('Step to begin');
			expect(page.getByTestId('battle-lesson').elements()).toHaveLength(0);

			await page.viewport(1280, 720);
		});

		it('marks completed steps with checks, the current step gold and future steps dim', async () => {
			renderHud({ lesson: { index: 2, step: 'step-aside', done: false } });

			await expect.element(page.getByTestId('battle-lesson')).toBeVisible();
			const steps = [
				...document.querySelectorAll<HTMLElement>('[data-testid="battle-lesson-step"]')
			];
			expect(steps.map((step) => step.dataset.step)).toEqual([
				'see-where-it-lands',
				'leave-a-snare',
				'step-aside',
				'strike-from-another-lane',
				'call-your-family'
			]);
			expect(steps[0]!.classList.contains('done')).toBe(true);
			expect(steps[1]!.classList.contains('done')).toBe(true);
			expect(steps[0]!.querySelector('.check')).not.toBeNull();
			expect(steps[2]!.classList.contains('current')).toBe(true);
			expect(steps[2]!.getAttribute('aria-current')).toBe('step');
			expect(steps[2]!.querySelector('.check')).toBeNull();
			expect(steps[3]!.classList.contains('done')).toBe(false);
			expect(steps[3]!.classList.contains('current')).toBe(false);
			expect(textOf(steps[2]!)).toBe('Step aside');
			expect(steps).toHaveLength(5);
			// Completed lesson labels (not only their checks) read green like the mockup.
			expect(getComputedStyle(steps[0]!).color).toBe('rgb(141, 255, 189)');
			expect(getComputedStyle(steps[1]!).color).toBe('rgb(141, 255, 189)');
			expect(getComputedStyle(steps[3]!).color).not.toBe('rgb(141, 255, 189)');
			expect(getComputedStyle(steps[3]!).opacity).toBe('0.45');
		});

		it('marks every step done once the lesson ends', async () => {
			renderHud({ lesson: { index: 5, step: null, done: true } });

			await expect.element(page.getByTestId('battle-lesson')).toBeVisible();
			const steps = [
				...document.querySelectorAll<HTMLElement>('[data-testid="battle-lesson-step"]')
			];
			expect(steps.every((step) => step.classList.contains('done'))).toBe(true);
			expect(steps.every((step) => step.classList.contains('current'))).toBe(false);
			expect(steps.every((step) => step.querySelector('.check') !== null)).toBe(true);
		});

		it('shows only the current step and its number in the compact strip', async () => {
			await page.viewport(640, 360);
			renderHud({ lesson: { index: 4, step: 'call-your-family', done: false } });

			await expect.element(page.getByTestId('battle-lesson')).toBeVisible();
			const strip = page.getByTestId('battle-lesson').element();
			expect(getComputedStyle(strip.querySelector<HTMLElement>('.lesson-steps')!).display).toBe(
				'none'
			);
			expect(
				getComputedStyle(strip.querySelector<HTMLElement>('.lesson-compact')!).display
			).not.toBe('none');
			expect(textOf(strip.querySelector('.lesson-compact')!)).toBe('5 / 5 Call your family');
			expect(strip.querySelector('.lesson-current')!.classList.contains('done')).toBe(false);
		});

		it('shows the Space keycap with Leave a snare in the compact strip', async () => {
			await page.viewport(640, 360);
			renderHud({ lesson: { index: 1, step: 'leave-a-snare', done: false } });

			await expect.element(page.getByTestId('battle-lesson')).toBeVisible();
			const strip = page.getByTestId('battle-lesson').element();
			const keycap = strip.querySelector<HTMLElement>('.lesson-current .heroic-prompt-glyph');
			expect(getComputedStyle(page.getByTestId('battle-hint').element()).display).toBe('none');
			expect(keycap).not.toBeNull();
			expect(textOf(keycap!)).toBe('Space');
			expect(keycap!.checkVisibility()).toBe(true);
			expect(textOf(strip.querySelector('.lesson-current')!)).toBe('Space Leave a snare');
		});

		it('shows Space on the full strip when the dream allies leave the hint no room', async () => {
			await page.viewport(1024, 768);
			renderHud({
				lesson: { index: 1, step: 'leave-a-snare', done: false },
				allies: [
					{ allyId: 'drogg', name: 'Drogg', order: 'held' },
					{ allyId: 'borak', name: 'Borak', order: 'held' }
				],
				ordersEnabled: false,
				nerve: { current: 3, max: 5, cost: 3 }
			});

			await expect.element(page.getByTestId('battle-lesson')).toBeVisible();
			const hintBody = page.getByTestId('battle-hint').element().querySelector('.hint-body')!;
			expect(getComputedStyle(hintBody).display).toBe('none');
			const currentStep = document.querySelector<HTMLElement>('.lesson-step.current')!;
			const keycap = currentStep.querySelector<HTMLElement>('.heroic-prompt-glyph');
			expect(keycap).not.toBeNull();
			expect(textOf(keycap!)).toBe('Space');
			expect(keycap!.checkVisibility()).toBe(true);
			expect(textOf(currentStep)).toBe('Space Leave a snare');
			expectHudFits(1024, 768, '1024x768 dream lesson');

			await page.viewport(1220, 768);
			await vi.waitFor(() => {
				expect(getComputedStyle(hintBody).display).not.toBe('none');
				expect(currentStep.querySelector('.heroic-prompt-glyph')).toBeNull();
			});
		});
	});

	describe('ally card, orders, calls and Nerve', () => {
		it('shows a single ally with its bust, order, big move and Nerve, and hides Nerve when alone', async () => {
			renderHud({
				allies: [{ allyId: 'lirra', name: 'Lirra', order: 'held' }],
				nerve: { current: 2, max: 5, cost: 3 }
			});

			await expect.element(page.getByTestId('battle-ally-card')).toBeVisible();
			expect(
				document
					.querySelector<HTMLImageElement>('[data-testid="battle-ally-card"] img')!
					.getAttribute('src')
			).toBe('/game/assets/heroic-ui/busts/lirra.png');
			expect(textOf(page.getByTestId('battle-ally-card').element())).toContain('Lirra');
			expect(textOf(page.getByTestId('battle-ally-order').element())).toContain('Held first');
			expect(textOf(page.getByTestId('battle-ally-order').element())).toContain('Z');
			expect(textOf(page.getByTestId('battle-ally-move').element())).toContain('Heal');
			expect(textOf(page.getByTestId('battle-ally-move').element())).toContain('1');
			expect(
				page.getByTestId('battle-ally-move').element().querySelectorAll('.diamond')
			).toHaveLength(3);
			await expect
				.element(page.getByTestId('battle-ally-move'))
				.toHaveAccessibleName('1 Heal Costs 3 Nerve');
			await expect.element(page.getByTestId('battle-ally-move')).toBeDisabled();

			const nerve = page.getByTestId('battle-nerve');
			await expect.element(nerve).toHaveAccessibleName('2 of 5 Nerve');
			expect(nerve.element().querySelectorAll('.nerve-pip')).toHaveLength(5);
			expect(nerve.element().querySelectorAll('.nerve-pip.on')).toHaveLength(2);
		});

		it('localizes the move cost in its accessible name', async () => {
			for (const locale of ['ja', 'zh-Hant'] as const) {
				updatePreferences({ locale });
				const active = createBattleActive({
					allies: [{ allyId: 'lirra', name: 'Lirra', order: 'held' }],
					nerve: { current: 0, max: 5, cost: 3 }
				});
				const { unmount } = render(BattleHud, {
					props: { hudState: hudStateFor(active), active }
				});
				await expect
					.element(page.getByTestId('battle-ally-move'))
					.toHaveAccessibleName(
						`1 ${t(locale, 'ui.battleMoveHeal')} ${t(locale, 'ui.battleMoveCost', { count: 3 })}`
					);
				unmount();
			}
		});

		it('hides the ally card and Nerve gauge when Grik fights alone', async () => {
			renderHud({ allies: [] });

			await expect.element(page.getByTestId('battle-hud')).toBeVisible();
			expect(page.getByTestId('battle-ally-card').elements()).toHaveLength(0);
			expect(page.getByTestId('battle-nerve').elements()).toHaveLength(0);
		});

		it('enables the call when Nerve can pay, dispatches the slot, and blurs after a click', async () => {
			await withCommands(async (commands) => {
				renderHud({
					allies: [{ allyId: 'drogg', name: 'Drogg', order: 'held' }],
					nerve: { current: 3, max: 5, cost: 3 }
				});

				const move = page.getByTestId('battle-ally-move');
				await expect.element(move).toBeEnabled();
				await move.click();

				expect(commands).toEqual([{ type: 'battle-call-ally', slot: 0 }]);
				expect(document.activeElement).toBe(document.body);
			});
		});

		it('keeps calls disabled below their Nerve cost and does nothing on click', async () => {
			await withCommands(async (commands) => {
				renderHud({
					allies: [{ allyId: 'lirra', name: 'Lirra', order: 'held' }],
					nerve: { current: 2, max: 5, cost: 3 }
				});

				const move = page.getByTestId('battle-ally-move');
				await expect.element(move).toBeDisabled();
				expect(move.element().classList.contains('move-disabled')).toBe(true);
				document.querySelector<HTMLButtonElement>('[data-testid="battle-ally-move"]')!.click();
				expect(commands).toEqual([]);
			});
		});

		it('cycles the order with Z / a click and shows the three-order menu on hover or focus', async () => {
			await withCommands(async (commands) => {
				renderHud({
					allies: [{ allyId: 'lirra', name: 'Lirra', order: 'held' }],
					nerve: { current: 0, max: 5, cost: 3 }
				});

				const order = page.getByTestId('battle-ally-order');
				const menu = page.getByTestId('battle-order-menu');
				await expect.element(order).toHaveAccessibleName('Order: Held first');
				expect(menu.element().checkVisibility()).toBe(false);

				await order.hover();
				await expect.element(menu).toBeVisible();
				const options = [...menu.element().querySelectorAll<HTMLElement>('.order-option')];
				expect(options.map((option) => option.dataset.order)).toEqual(['held', 'hero', 'back']);
				expect(options.map((option) => textOf(option))).toEqual([
					'Held first A held foe, then the back rank, then the nearest open one',
					'With Grik Whatever Grik is aiming at',
					'Back rank The back rank, even behind cover'
				]);
				expect(options[0]!.classList.contains('current')).toBe(true);
				expect(options[1]!.classList.contains('current')).toBe(false);

				await order.click();
				expect(commands).toEqual([{ type: 'battle-cycle-order' }]);
				expect(document.activeElement).toBe(document.body);
				// Hover still shows the menu after the pointer click blurred the button.
				await expect.element(menu).toBeVisible();

				order.element().focus();
				await expect.element(menu).toBeVisible();
			});
		});

		it('shows two dream allies in one card without orders, each on its own slot', async () => {
			await withCommands(async (commands) => {
				renderHud({
					allies: [
						{ allyId: 'drogg', name: 'Drogg', order: 'held' },
						{ allyId: 'borak', name: 'Borak', order: 'held' }
					],
					ordersEnabled: false,
					nerve: { current: 3, max: 5, cost: 3 }
				});

				await expect.element(page.getByTestId('battle-ally-card')).toBeVisible();
				expect(page.getByTestId('battle-ally-order').elements()).toHaveLength(0);
				const moves = [
					...document.querySelectorAll<HTMLButtonElement>('[data-testid="battle-ally-move"]')
				];
				expect(moves).toHaveLength(2);
				expect(moves.map((move) => move.dataset.allyId)).toEqual(['drogg', 'borak']);
				expect(textOf(moves[0]!)).toContain('1');
				expect(textOf(moves[0]!)).toContain('Arrow rain');
				expect(textOf(moves[1]!)).toContain('2');
				expect(textOf(moves[1]!)).toContain('Ground slam');
				await expect
					.element(page.getByTestId('battle-ally-move').first())
					.toHaveAccessibleName('1 Arrow rain Costs 3 Nerve');
				await expect
					.element(page.getByTestId('battle-ally-move').last())
					.toHaveAccessibleName('2 Ground slam Costs 3 Nerve');
				expect(document.querySelectorAll('.ally-bust-small')).toHaveLength(2);

				await page.getByTestId('battle-ally-move').first().click();
				await page.getByTestId('battle-ally-move').last().click();
				expect(commands).toEqual([
					{ type: 'battle-call-ally', slot: 0 },
					{ type: 'battle-call-ally', slot: 1 }
				]);
			});
		});

		it('drops portraits, names and pip cost in the compact ally card, keeping both keys', async () => {
			await page.viewport(640, 360);
			renderHud({
				allies: [{ allyId: 'lirra', name: 'Lirra', order: 'back' }],
				nerve: { current: 3, max: 5, cost: 3 }
			});

			await expect.element(page.getByTestId('battle-ally-card')).toBeVisible();
			const card = page.getByTestId('battle-ally-card').element();
			expect(getComputedStyle(card.querySelector('.ally-bust')!).display).toBe('none');
			expect(getComputedStyle(card.querySelector('.ally-name')!).display).toBe('none');
			expect(getComputedStyle(card.querySelector('.move-cost')!).display).toBe('none');
			expect(textOf(card)).toContain('Z');
			expect(textOf(card)).toContain('Back rank');
			expect(textOf(card)).toContain('1');
			expect(textOf(card)).toContain('Heal');
			expect(textOf(card.querySelector('.move-name')!)).toBe('Heal');
			expect(getComputedStyle(card.querySelector('.move-name')!).overflow).not.toBe('visible');
			await expect.element(page.getByTestId('battle-nerve')).toBeVisible();
		});

		it('shows the two compact dream rows with keys and labels and no cost pips', async () => {
			await page.viewport(640, 360);
			renderHud({
				allies: [
					{ allyId: 'drogg', name: 'Drogg', order: 'held' },
					{ allyId: 'borak', name: 'Borak', order: 'held' }
				],
				ordersEnabled: false,
				nerve: { current: 3, max: 5, cost: 3 }
			});

			await expect.element(page.getByTestId('battle-ally-card')).toBeVisible();
			const card = page.getByTestId('battle-ally-card').element();
			expect(getComputedStyle(card.querySelector('.ally-bust-small')!).display).toBe('none');
			expect(getComputedStyle(card.querySelector('.move-cost')!).display).toBe('none');
			const moves = [
				...card.querySelectorAll<HTMLButtonElement>('[data-testid="battle-ally-move"]')
			];
			expect(moves.map((move) => textOf(move))).toEqual([
				'1 Arrow rain Costs 3 Nerve',
				'2 Ground slam Costs 3 Nerve'
			]);
		});

		it('hides the Snares label and action subtext in the compact window', async () => {
			await page.viewport(640, 360);
			renderHud({ snares: { carried: 2, slots: 3, refill: 0 } });

			await expect.element(page.getByTestId('battle-snares')).toHaveAccessibleName('2 of 3 snares');
			expect(
				getComputedStyle(
					page.getByTestId('battle-snares').element().querySelector('.snares-label')!
				).display
			).toBe('none');
			const potion = page.getByTestId('battle-tile-heal').element();
			expect(getComputedStyle(potion.querySelector('.act-sub')!).display).toBe('none');
			expect(textOf(potion.querySelector('.act-label')!)).toBe('Potion');
			const flee = page.getByTestId('battle-tile-flee').element();
			expect(textOf(flee.querySelector('.act-label')!)).toBe('Flee');
			expect(getComputedStyle(page.getByTestId('battle-hint').element()).display).toBe('none');
			expect(
				document.querySelector('[data-testid="battle-hud"]')!.classList.contains('compact')
			).toBe(true);
		});

		it('keeps Grik’s portrait visible in the compact card for solo, one-ally and dream fights', async () => {
			await page.viewport(640, 360);
			const allySets: Partial<HudBattleActive>['allies'][] = [
				undefined,
				[{ allyId: 'lirra', name: 'Lirra', order: 'held' }],
				[
					{ allyId: 'drogg', name: 'Drogg', order: 'held' },
					{ allyId: 'borak', name: 'Borak', order: 'held' }
				]
			];
			for (const allies of allySets) {
				const active = createBattleActive(
					allies
						? {
								allies,
								ordersEnabled: allies.length === 1,
								nerve: { current: 3, max: 5, cost: 3 }
							}
						: { allies: [] }
				);
				const { unmount } = render(BattleHud, {
					props: { hudState: hudStateFor(active), active }
				});
				await expect.element(page.getByTestId('battle-hero-plate')).toBeVisible();
				await vi.waitFor(() => {
					expect(
						document.querySelector('[data-testid="battle-hud"]')!.classList.contains('compact')
					).toBe(true);
				});
				const hero = page.getByTestId('battle-hero-plate').element();
				const portrait = hero.querySelector<HTMLImageElement>('img')!;
				expect(getComputedStyle(portrait).display).not.toBe('none');
				expect(portrait.getAttribute('src')).toBe('/game/assets/heroic-ui/grik-portrait.png');
				const heroRect = hero.getBoundingClientRect();
				const portraitRect = portrait.getBoundingClientRect();
				expect(portraitRect.width).toBeGreaterThan(30);
				expect(portraitRect.left).toBeGreaterThanOrEqual(heroRect.left);
				expect(portraitRect.right).toBeLessThanOrEqual(heroRect.right);
				expect(portraitRect.top).toBeGreaterThanOrEqual(heroRect.top);
				expect(portraitRect.bottom).toBeLessThanOrEqual(heroRect.bottom);
				unmount();
			}
		});

		it('hides the compact Target pin while keeping it on the desktop plates', async () => {
			await page.viewport(1280, 720);
			const desktop = createBattleActive({
				targetUnitId: 'wolf',
				enemies: [createBattleEnemyPlate({ unitId: 'wolf' })]
			});
			const desktopRender = render(BattleHud, {
				props: { hudState: hudStateFor(desktop), active: desktop }
			});
			await expect.element(page.getByTestId('battle-plate')).toBeVisible();
			expect(document.querySelector('.target-pin')).not.toBeNull();
			expect(
				getComputedStyle(document.querySelector<HTMLElement>('.target-pin')!).display
			).not.toBe('none');
			desktopRender.unmount();

			await page.viewport(640, 360);
			const compact = createBattleActive({
				targetUnitId: 'wolf',
				enemies: [createBattleEnemyPlate({ unitId: 'wolf' })]
			});
			render(BattleHud, { props: { hudState: hudStateFor(compact), active: compact } });
			await expect.element(page.getByTestId('battle-plate')).toBeVisible();
			await vi.waitFor(() => {
				expect(
					document.querySelector('[data-testid="battle-hud"]')!.classList.contains('compact')
				).toBe(true);
			});
			expect(
				document.querySelector('[data-testid="battle-plate"]')!.getAttribute('aria-pressed')
			).toBe('true');
			expect(getComputedStyle(document.querySelector<HTMLElement>('.target-pin')!).display).toBe(
				'none'
			);
		});
	});

	describe('control hints', () => {
		it('shows the wide hint with the flank note when Grik fights alone', async () => {
			await page.viewport(1280, 720);
			renderHud({ allies: [] });

			await expect.element(page.getByText('Hit a held foe from another lane ×3')).toBeVisible();
			await expect.element(page.getByText('Step', { exact: true })).toBeVisible();
			await expect.element(page.getByText('Leave a snare')).toBeVisible();
			await expect.element(page.getByText('Stand still to throw')).toBeVisible();
			await expect.element(page.getByText('Next target')).toBeVisible();
			const hint = page.getByTestId('battle-hint').element();
			expect(getComputedStyle(hint.querySelector<HTMLElement>('.hint-flank')!).display).not.toBe(
				'none'
			);
			expect(getComputedStyle(hint.querySelector<HTMLElement>('.hint-dot-b')!).display).not.toBe(
				'none'
			);
			expect(getComputedStyle(hint.querySelector<HTMLElement>('.hint-step')!).order).toBe('0');
			expect(getComputedStyle(hint.querySelector<HTMLElement>('.hint-flank')!).order).toBe('6');
		});

		it('drops the flank note beside an ally and Nerve, folding throw onto the second line', async () => {
			await page.viewport(1280, 720);
			renderHud({
				allies: [{ allyId: 'lirra', name: 'Lirra', order: 'held' }],
				nerve: { current: 2, max: 5, cost: 3 }
			});

			await expect.element(page.getByTestId('battle-ally-card')).toBeVisible();
			await expect.element(page.getByText('Stand still to throw')).toBeVisible();
			await expect.element(page.getByText('Next target')).toBeVisible();
			await expect.element(page.getByText('Hit a held foe from another lane ×3')).not.toBeVisible();
			const hint = page.getByTestId('battle-hint').element();
			expect(getComputedStyle(hint.querySelector<HTMLElement>('.hint-flank')!).display).toBe(
				'none'
			);
			expect(getComputedStyle(hint.querySelector<HTMLElement>('.hint-dot-b')!).display).toBe(
				'none'
			);
			expect(getComputedStyle(hint.querySelector<HTMLElement>('.hint-throw')!).order).toBe('4');
			expect(getComputedStyle(hint.querySelector<HTMLElement>('.hint-break')!).order).toBe('3');
		});

		it('drops the hint in compact and when there is no room for it', async () => {
			await page.viewport(640, 360);
			const { unmount } = render(BattleHud, {
				props: { hudState: hudStateFor(createBattleActive()), active: createBattleActive() }
			});
			await expect.element(page.getByTestId('battle-hero-plate')).toBeVisible();
			expect(getComputedStyle(page.getByTestId('battle-hint').element()).display).toBe('none');
			unmount();

			await page.viewport(900, 720);
			renderHud({
				allies: [
					{ allyId: 'drogg', name: 'Drogg', order: 'held' },
					{ allyId: 'borak', name: 'Borak', order: 'held' }
				],
				ordersEnabled: false,
				nerve: { current: 3, max: 5, cost: 3 }
			});
			await expect.element(page.getByTestId('battle-hero-plate')).toBeVisible();
			await expect.element(page.getByTestId('battle-hint')).not.toBeVisible();
		});
	});

	describe('Potion and Flee', () => {
		it('shows the potion count, the flee time and the fleeing channel', async () => {
			renderHud({ heals: 3 });
			const potion = page.getByTestId('battle-tile-heal');
			await expect.element(potion).toHaveAccessibleName('Potion, 3 left');
			expect(textOf(potion.element())).toContain('3 left');
			const flee = page.getByTestId('battle-tile-flee');
			await expect.element(flee).toHaveAccessibleName('Flee');
			expect(textOf(flee.element())).toContain('Takes 2.4 s');
		});

		it.each([
			['short', 640, 360],
			['narrow', 420, 800]
		])('keeps the potion count on the small button of a %s window', async (_, width, height) => {
			await page.viewport(width, height);
			renderHud({ heals: 3 });
			const potion = page.getByTestId('battle-tile-heal');
			await expect.element(potion).toHaveAccessibleName('Potion, 3 left');
			const count = potion.element().querySelector<HTMLElement>('.act-count')!;
			expect(count.textContent).toBe('×3');
			expect(getComputedStyle(count).display).toBe('block');
			const glyph = potion.element().querySelector<HTMLElement>('.heroic-prompt-glyph')!;
			expect(count.getBoundingClientRect().right).toBeLessThanOrEqual(
				glyph.getBoundingClientRect().left
			);
		});

		it('disables Potion at full HP or with none left and shows none left', async () => {
			renderHud({ heals: 0 }, { hp: 24, maxHp: 24 });
			const potion = page.getByTestId('battle-tile-heal');
			await expect.element(potion).toBeDisabled();
			expect(textOf(potion.element())).toContain('None left');
		});

		it('shows the flee channel filling and keeps Flee as its accessible name', async () => {
			renderHud({ flee: { status: 'channeling', progress: 0.45 } });
			const flee = page.getByTestId('battle-tile-flee');
			await expect.element(flee).toBeDisabled();
			await expect.element(flee).toHaveAccessibleName('Flee');
			expect(textOf(flee.element())).toContain('Fleeing…');
			expect(textOf(flee.element())).toContain('A hit stops it');
			expect(flee.element().querySelector<HTMLElement>('.fill')!.style.width).toBe('45%');
		});

		it('dispatches heal and flee and blurs after pointer clicks', async () => {
			await withCommands(async (commands) => {
				renderHud({ heals: 2 });
				await page.getByTestId('battle-tile-heal').click();
				expect(document.activeElement).toBe(document.body);
				await page.getByTestId('battle-tile-flee').click();
				expect(commands).toEqual([{ type: 'heal' }, { type: 'battle-flee' }]);
				expect(document.activeElement).toBe(document.body);
			});
		});
	});

	describe('layout, localization and fit', () => {
		it('fits an allied fight in a narrow portrait browser window', async () => {
			await page.viewport(375, 812);
			const active = createBattleActive({
				started: true,
				lesson: null,
				snares: { carried: 2, slots: 3, refill: 0.5 },
				allies: [{ allyId: 'lirra', name: 'Lirra', order: 'back' }],
				ordersEnabled: true,
				nerve: { current: 3, max: 5, cost: 3 },
				heals: 1,
				enemies: [
					createBattleEnemyPlate({
						unitId: 'wolf',
						enemyId: 'forest-wolf',
						name: 'Forest Wolf',
						hp: 104,
						maxHp: 200
					})
				],
				targetUnitId: 'wolf'
			});
			const { unmount } = render(BattleHud, {
				props: {
					hudState: hudStateFor(active, { hp: 20, maxHp: 20 }),
					active
				}
			});

			await expect.element(page.getByTestId('battle-hero-plate')).toBeVisible();
			await document.fonts.ready;
			expectHudFits(375, 812, '375x812 allied');
			unmount();
		});

		it('fits the six mockup states without panels overlapping or leaving the band', async () => {
			for (const [width, height] of [
				[1280, 720],
				[900, 720],
				[720, 720],
				[640, 720],
				[640, 360]
			] as const) {
				await page.viewport(width, height);
				const states: Partial<HudBattleActive>[] = [
					// 1. dream wolf: lesson strip, two allies, Nerve
					{
						started: true,
						lesson: { index: 4, step: 'call-your-family', done: false },
						snares: { carried: 2, slots: 3, refill: 0.5 },
						allies: [
							{ allyId: 'drogg', name: 'Drogg', order: 'held' },
							{ allyId: 'borak', name: 'Borak', order: 'held' }
						],
						ordersEnabled: false,
						nerve: { current: 3, max: 5, cost: 3 },
						enemies: [
							createBattleEnemyPlate({
								unitId: 'wolf',
								enemyId: 'forest-wolf',
								name: 'Forest Wolf',
								hp: 62,
								maxHp: 140,
								status: { kind: 'snared', msLeft: 1400, ratioLeft: 0.68 }
							})
						],
						targetUnitId: 'wolf'
					},
					// 2. before the first step: Step to begin, Lirra, order menu
					{
						started: false,
						lesson: null,
						snares: { carried: 3, slots: 3, refill: 0 },
						allies: [{ allyId: 'lirra', name: 'Lirra', order: 'held' }],
						ordersEnabled: true,
						nerve: { current: 0, max: 5, cost: 3 },
						enemies: [
							createBattleEnemyPlate({
								unitId: 'toad-1',
								enemyId: 'mist-toad',
								name: 'Mist Toad',
								hp: 50,
								maxHp: 50,
								snareProof: true
							}),
							createBattleEnemyPlate({
								unitId: 'toad-2',
								enemyId: 'mist-toad',
								name: 'Mist Toad',
								hp: 50,
								maxHp: 50,
								snareProof: true
							}),
							createBattleEnemyPlate({
								unitId: 'wolf-2',
								enemyId: 'forest-wolf',
								name: 'Forest Wolf',
								hp: 200,
								maxHp: 200
							})
						],
						targetUnitId: 'wolf-2'
					},
					// 3. with an ally and Nerve, order back, Drogg on Arrow rain
					{
						started: true,
						lesson: null,
						snares: { carried: 2, slots: 3, refill: 0.5 },
						allies: [{ allyId: 'drogg', name: 'Drogg', order: 'back' }],
						ordersEnabled: true,
						nerve: { current: 4, max: 5, cost: 3 },
						enemies: [
							createBattleEnemyPlate({
								unitId: 'wolf-1',
								enemyId: 'forest-wolf',
								name: 'Forest Wolf',
								hp: 104,
								maxHp: 200,
								status: { kind: 'snared', msLeft: 2600, ratioLeft: 0.3 }
							}),
							createBattleEnemyPlate({
								unitId: 'wolf-2',
								enemyId: 'forest-wolf',
								name: 'Forest Wolf',
								hp: 200,
								maxHp: 200
							}),
							createBattleEnemyPlate({
								unitId: 'toad-1',
								enemyId: 'mist-toad',
								name: 'Mist Toad',
								hp: 42,
								maxHp: 50,
								snareProof: true
							})
						],
						targetUnitId: 'wolf-1'
					},
					// 4. alone in the raid: two shielded soldiers, no ally or Nerve
					{
						started: true,
						lesson: null,
						snares: { carried: 3, slots: 3, refill: 0 },
						allies: [],
						ordersEnabled: true,
						nerve: { current: 0, max: 5, cost: 3 },
						enemies: [
							createBattleEnemyPlate({
								unitId: 'soldier-1',
								enemyId: 'human-soldier',
								name: 'Human Soldier',
								hp: 220,
								maxHp: 220,
								shieldUp: true
							}),
							createBattleEnemyPlate({
								unitId: 'soldier-2',
								enemyId: 'human-soldier',
								name: 'Human Soldier',
								hp: 165,
								maxHp: 220,
								shieldUp: true
							})
						],
						targetUnitId: 'soldier-2'
					}
				];

				for (const state of states) {
					const active = createBattleActive(state);
					const { unmount } = render(BattleHud, {
						props: {
							hudState: hudStateFor(active, { hp: 20, maxHp: 20 }),
							active
						}
					});
					await expect.element(page.getByTestId('battle-hero-plate')).toBeVisible();
					await vi.waitFor(() => {
						expect(
							document.querySelector('[data-testid="battle-hud"]')!.classList.contains('compact')
						).toBe(height < battleHudCompactBelow || width < battleHudCompactWidth);
					});
					expectHudFits(width, height, `${width}x${height} state ${states.indexOf(state) + 1}`);
					unmount();
				}
			}
		});

		it('keeps the long name and HP of a lone foe inside its compact plate', async () => {
			for (const [width, height] of [
				[800, 600],
				[640, 600],
				[640, 360]
			] as const) {
				await page.viewport(width, height);
				const active = createBattleActive({
					started: true,
					allies: [],
					enemies: [
						createBattleEnemyPlate({
							unitId: 'captain',
							enemyId: 'sun-crest-captain',
							name: 'Sun-Crest Captain',
							hp: 999,
							maxHp: 999,
							snareProof: true
						})
					],
					targetUnitId: 'captain'
				});
				const { unmount } = render(BattleHud, {
					props: { hudState: hudStateFor(active, { hp: 20, maxHp: 20 }), active }
				});
				await expect.element(page.getByTestId('battle-plate')).toBeVisible();
				await document.fonts.ready;
				await vi.waitFor(() => {
					expect(
						document.querySelector('[data-testid="battle-hud"]')!.classList.contains('compact')
					).toBe(true);
				});
				expectHudFits(width, height, `${width}x${height} captain`);
				unmount();
			}
		});

		it('fits the reported intermediate desktop windows with readable labels, keys and lesson strip', async () => {
			for (const [width, height] of [
				[640, 560],
				[720, 600],
				[740, 600],
				[800, 600],
				[640, 720],
				[1024, 600]
			] as const) {
				await page.viewport(width, height);
				const states: Array<{ label: string; active: HudBattleActive }> = [
					{
						label: 'dream',
						active: createBattleActive({
							started: true,
							lesson: { index: 4, step: 'call-your-family', done: false },
							snares: { carried: 2, slots: 3, refill: 0.5 },
							allies: [
								{ allyId: 'drogg', name: 'Drogg', order: 'held' },
								{ allyId: 'borak', name: 'Borak', order: 'held' }
							],
							ordersEnabled: false,
							nerve: { current: 3, max: 5, cost: 3 },
							enemies: [
								createBattleEnemyPlate({
									unitId: 'wolf',
									enemyId: 'forest-wolf',
									name: 'Forest Wolf',
									hp: 62,
									maxHp: 140,
									status: { kind: 'snared', msLeft: 1400, ratioLeft: 0.68 }
								})
							],
							targetUnitId: 'wolf'
						})
					},
					{
						label: 'order',
						active: createBattleActive({
							started: true,
							lesson: { index: 2, step: 'step-aside', done: false },
							snares: { carried: 2, slots: 3, refill: 0.5 },
							allies: [{ allyId: 'lirra', name: 'Lirra', order: 'back' }],
							ordersEnabled: true,
							nerve: { current: 3, max: 5, cost: 3 },
							heals: 2,
							enemies: [
								createBattleEnemyPlate({
									unitId: 'soldier',
									enemyId: 'human-soldier',
									name: 'Human Soldier',
									hp: 220,
									maxHp: 220,
									shieldUp: true
								}),
								createBattleEnemyPlate({
									unitId: 'wolf',
									enemyId: 'forest-wolf',
									name: 'Forest Wolf',
									hp: 104,
									maxHp: 200,
									status: { kind: 'snared', msLeft: 2600, ratioLeft: 0.4 }
								}),
								createBattleEnemyPlate({
									unitId: 'toad',
									enemyId: 'mist-toad',
									name: 'Mist Toad',
									hp: 42,
									maxHp: 50,
									snareProof: true
								})
							],
							targetUnitId: 'wolf'
						})
					}
				];
				for (const { label, active } of states) {
					const { unmount } = render(BattleHud, {
						props: { hudState: hudStateFor(active, { hp: 20, maxHp: 20 }), active }
					});
					await expect.element(page.getByTestId('battle-hero-plate')).toBeVisible();
					await document.fonts.ready;
					if (label === 'order') {
						await page.getByTestId('battle-ally-order').hover();
						await expect.element(page.getByTestId('battle-order-menu')).toBeVisible();
					}
					await vi.waitFor(() => {
						expect(
							document.querySelector('[data-testid="battle-hud"]')!.classList.contains('compact')
						).toBe(height < battleHudCompactBelow || width < battleHudCompactWidth);
					});
					expectHudFits(width, height, `${width}x${height} ${label}`);
					const lesson = document.querySelector<HTMLElement>('[data-testid="battle-lesson"]')!;
					const lessonRect = lesson.getBoundingClientRect();
					expect(
						lessonRect.left,
						`${width}x${height} ${label}: lesson left`
					).toBeGreaterThanOrEqual(0);
					expect(lessonRect.right, `${width}x${height} ${label}: lesson right`).toBeLessThanOrEqual(
						width + 0.5
					);
					expect(lessonRect.top, `${width}x${height} ${label}: lesson top`).toBeGreaterThanOrEqual(
						0
					);
					expect(
						lessonRect.bottom,
						`${width}x${height} ${label}: lesson bottom`
					).toBeLessThanOrEqual(height + 0.5);
					unmount();
				}
			}
		});

		for (const locale of ['en', 'ja', 'zh-Hant'] as const) {
			it(`fits its localized text at mockup and intermediate windows (${locale})`, async () => {
				updatePreferences({ locale });
				for (const [width, height] of [
					[1280, 720],
					[640, 360],
					[640, 560],
					[720, 600],
					[740, 600],
					[800, 600],
					[640, 720],
					[1024, 600],
					[900, 720],
					[720, 720]
				] as const) {
					await page.viewport(width, height);
					const active = createBattleActive({
						started: true,
						lesson: { index: 2, step: 'step-aside', done: false },
						snares: { carried: 2, slots: 3, refill: 0.5 },
						allies: [
							{
								allyId: 'lirra',
								name: t(locale, 'content.maps.npcs.lirra.name'),
								order: 'back'
							}
						],
						ordersEnabled: true,
						nerve: { current: 3, max: 5, cost: 3 },
						heals: 2,
						enemies: [
							createBattleEnemyPlate({
								unitId: 'soldier',
								enemyId: 'human-soldier',
								name: t(locale, 'content.enemies.human-soldier.name' as never),
								hp: 220,
								maxHp: 220,
								shieldUp: true
							}),
							createBattleEnemyPlate({
								unitId: 'wolf',
								enemyId: 'forest-wolf',
								name: t(locale, 'content.enemies.forest-wolf.name' as never),
								hp: 104,
								maxHp: 200,
								status: { kind: 'snared', msLeft: 2600, ratioLeft: 0.4 }
							}),
							createBattleEnemyPlate({
								unitId: 'toad',
								enemyId: 'mist-toad',
								name: t(locale, 'content.enemies.mist-toad.name' as never),
								hp: 42,
								maxHp: 50,
								snareProof: true
							})
						],
						targetUnitId: 'wolf'
					});
					const { unmount } = render(BattleHud, {
						props: {
							hudState: hudStateFor(active, {
								hp: 27,
								maxHp: 38
							}),
							active
						}
					});
					await expect.element(page.getByTestId('battle-hero-plate')).toBeVisible();
					await document.fonts.ready;
					// The order menu fits at every supported width and locale.
					await page.getByTestId('battle-ally-order').hover();
					await expect.element(page.getByTestId('battle-order-menu')).toBeVisible();
					await vi.waitFor(() => {
						expect(
							document.querySelector('[data-testid="battle-hud"]')!.classList.contains('compact')
						).toBe(height < battleHudCompactBelow || width < battleHudCompactWidth);
					});
					expectHudFits(width, height, `${width}x${height} ${locale}`);
					unmount();
				}
			});
		}

		for (const locale of ['en', 'ja', 'zh-Hant'] as const) {
			it(`fits the compact solo and dream states with Grik’s portrait (${locale})`, async () => {
				updatePreferences({ locale });
				await page.viewport(640, 360);
				const wolfName = t(locale, 'content.enemies.forest-wolf.name' as never);
				const states: { label: string; active: HudBattleActive }[] = [
					{
						label: 'solo',
						active: createBattleActive({
							started: true,
							enemies: [
								createBattleEnemyPlate({
									unitId: 'wolf',
									enemyId: 'forest-wolf',
									name: wolfName,
									hp: 62,
									maxHp: 140
								})
							],
							allies: [],
							lesson: null,
							snares: { carried: 3, slots: 3, refill: 0 },
							heals: 1,
							targetUnitId: 'wolf'
						})
					},
					{
						label: 'dream',
						active: createBattleActive({
							started: true,
							lesson: { index: 4, step: 'call-your-family', done: false },
							enemies: [
								createBattleEnemyPlate({
									unitId: 'wolf',
									enemyId: 'forest-wolf',
									name: wolfName,
									hp: 62,
									maxHp: 140,
									status: { kind: 'snared', msLeft: 1400, ratioLeft: 0.68 }
								})
							],
							allies: [
								{
									allyId: 'drogg',
									name: t(locale, 'content.maps.npcs.drogg.name'),
									order: 'held'
								},
								{
									allyId: 'borak',
									name: t(locale, 'content.maps.npcs.borak.name'),
									order: 'held'
								}
							],
							ordersEnabled: false,
							nerve: { current: 3, max: 5, cost: 3 },
							snares: { carried: 2, slots: 3, refill: 0.5 },
							heals: 0,
							targetUnitId: 'wolf'
						})
					}
				];
				for (const { label, active } of states) {
					const { unmount } = render(BattleHud, {
						props: { hudState: hudStateFor(active, { hp: 20, maxHp: 20 }), active }
					});
					await expect.element(page.getByTestId('battle-hero-plate')).toBeVisible();
					await document.fonts.ready;
					await vi.waitFor(() => {
						expect(
							document.querySelector('[data-testid="battle-hud"]')!.classList.contains('compact')
						).toBe(true);
					});
					expectHudFits(640, 360, `640x360 ${locale} ${label}`);
					unmount();
				}
			});
		}
	});
});
