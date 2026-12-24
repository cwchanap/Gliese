import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { guildHallMap } from '$lib/game/content/maps';
import type { HudCommand } from '$lib/game/ui-bridge/events';
import type { WorldSceneStatus } from './WorldScene';
import * as questRuntime from '$lib/game/core/quests';
import { overworldMap } from '$lib/game/content/maps/overworld/map';
import { anchorPoint } from '$lib/game/content/maps/overworld/world';
import { phaserState } from './test-harness/phaser-mock';
import { localeState, storyClientMock } from './test-harness/module-mocks';
import {
	setUpWorldScene,
	tearDownWorldScene,
	borakApproach,
	mottApproach,
	openGround,
	lodgeKeeperApproach,
	flushStoryDialogue
} from './test-harness/scene-harness';

// vitest hoists `vi.mock` only within the file that calls it, so every scene test file repeats
// these calls. The factories and the state they share with the tests live in ./test-harness.
vi.mock('phaser', async () => (await import('./test-harness/phaser-mock')).phaserModule());
vi.mock('$lib/game/story/client', async (importOriginal) =>
	(await import('./test-harness/module-mocks')).storyClientModule(importOriginal)
);
vi.mock('@tauri-apps/plugin-fs', async () =>
	(await import('./test-harness/module-mocks')).tauriFsModule()
);
vi.mock('$lib/game/i18n/store', async () =>
	(await import('./test-harness/module-mocks')).i18nStoreModule()
);
vi.mock('$lib/game/i18n/translate', async () =>
	(await import('./test-harness/module-mocks')).i18nTranslateModule()
);
vi.mock('$lib/game/i18n/content', async () =>
	(await import('./test-harness/module-mocks')).i18nContentModule()
);
vi.mock('$lib/game/content/backgrounds/map-background-registry', async () =>
	(await import('./test-harness/module-mocks')).mapBackgroundRegistryModule()
);

describe('WorldScene', () => {
	beforeEach(setUpWorldScene);
	afterEach(tearDownWorldScene);

	/** Fires the preferences-store listeners WorldScene subscribed to, the
	 *  same path a System-screen locale switch takes at runtime. */
	function switchLocale(locale: 'en' | 'ja' | 'zh-Hant') {
		localeState.activeLocale = locale;
		for (const listener of [...localeState.preferenceListeners]) listener({});
	}

	it('stops world movement while the gameplay menu is open', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};

		scene.create({ mapId: overworldMap.id });
		Object.assign(phaserState.playerMarker, openGround);
		phaserState.cursorKeys.right.isDown = true;
		sceneState.handleHudCommand({ type: 'pause-game' });

		scene.update(0, 1000);

		expect(phaserState.playerMarker.x).toBe(openGround.x);
		expect(phaserState.playerMarker.y).toBe(openGround.y);

		sceneState.handleHudCommand({ type: 'resume-game' });
		scene.update(1000, 1000);

		expect(phaserState.playerMarker.x).toBe(openGround.x + 60);
	});

	it('uses a field potion command to heal and publish the updated inventory', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};

		scene.create({
			saveState: {
				...createMorningSaveState(),
				player: {
					...createMorningSaveState().player,
					hp: 10
				},
				inventory: {
					stacks: [{ itemId: 'field-potion', quantity: 1 }],
					equipment: ['training-sword']
				},
				equipment: { ...createMorningSaveState().equipment, weapon: 'training-sword' }
			}
		});
		sceneState.handleHudCommand({ type: 'use-item', itemId: 'field-potion' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				hp: 18,
				heals: 0,
				status: 'Recovered HP',
				inventory: expect.objectContaining({
					consumables: [],
					equipment: expect.arrayContaining([
						expect.objectContaining({ itemId: 'training-sword', equipped: true })
					])
				})
			})
		);
	});

	it('publishes item icon paths in HUD inventory entries', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createMorningSaveState(),
				inventory: {
					stacks: [
						{ itemId: 'field-potion', quantity: 1 },
						{ itemId: 'meadow-token', quantity: 1 }
					],
					equipment: ['training-sword']
				}
			}
		});

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				inventory: expect.objectContaining({
					consumables: expect.arrayContaining([
						expect.objectContaining({
							itemId: 'field-potion',
							iconPath: '/game/assets/items/field-potion.png'
						})
					]),
					equipment: expect.arrayContaining([
						expect.objectContaining({
							itemId: 'training-sword',
							iconPath: '/game/assets/items/training-sword.png'
						})
					]),
					keyItems: expect.arrayContaining([
						expect.objectContaining({
							itemId: 'meadow-token',
							iconPath: '/game/assets/items/meadow-token.png'
						})
					])
				})
			})
		);
	});

	it('clears "Save resumed" after a few seconds of clear field', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitted = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		scene.create({ saveState: createMorningSaveState() });
		const status = () => emitted.mock.calls.at(-1)![0].status;

		for (let frame = 0; frame < 15; frame += 1) scene.update(frame * 250, 250);
		expect(status()).toBe('Save resumed');

		scene.update(3750, 250);
		expect(status()).toBe('');
	});

	it('leaves a line that replaced "Save resumed" alone', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitted = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = createMorningSaveState();
		scene.create({
			saveState: {
				...save,
				mapId: 'guild-hall',
				player: { ...save.player, ...lodgeKeeperApproach }
			}
		});

		for (let frame = 0; frame < 20; frame += 1) scene.update(frame * 250, 250);

		expect(emitted.mock.calls.at(-1)![0].status).toBe('Lodge Keeper nearby');
	});

	it('publishes nearby NPC status once while the hero remains in proximity', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = createMorningSaveState();

		scene.create({
			saveState: {
				...save,
				mapId: 'guild-hall',
				player: { ...save.player, ...lodgeKeeperApproach }
			}
		});
		emitHudStateSpy.mockClear();

		scene.update(0, 16);
		scene.update(16, 16);

		expect(emitHudStateSpy).toHaveBeenCalledOnce();
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				mapId: 'guild-hall',
				status: 'Lodge Keeper nearby',
				dialogue: null
			})
		);
	});

	it('republishes when the hero crosses back into an already revealed region', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const exploration = await import('$lib/game/core/map-exploration');
		const revealSpy = vi.spyOn(exploration, 'revealMapArea');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as { player: { x: number; y: number } };
		const door = anchorPoint('sundrop-grik-home-door');
		const lirraForest = anchorPoint('wildwood-lirra-forest');

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'overworld',
				player: { ...createMorningSaveState().player, ...door },
				quests: questStateAt('talk-to-mott')
			}
		});
		emitHudStateSpy.mockClear();
		revealSpy.mockClear();

		// Standing still republishes nothing: fog and region are unchanged.
		scene.update(0, 16);
		expect(emitHudStateSpy).not.toHaveBeenCalled();

		// First entry into the Wildwood reveals new fog and republishes.
		sceneState.player.x = lirraForest.x;
		sceneState.player.y = lirraForest.y;
		scene.update(16, 16);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				areaMap: expect.objectContaining({ name: 'The Wildwood' })
			})
		);
		emitHudStateSpy.mockClear();
		revealSpy.mockClear();

		// Crossing back to the spawn region: the fog there was already revealed
		// on arrival, so only the region change may drive the publish.
		sceneState.player.x = door.x;
		sceneState.player.y = door.y;
		scene.update(32, 16);
		expect(revealSpy.mock.results.at(-1)?.value.changed).toBe(false);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				areaMap: expect.objectContaining({ name: 'Sundrop' })
			})
		);
	});

	it('retranslates a published status through en → ja → zh-Hant switches', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};

		scene.create({
			saveState: {
				...createMorningSaveState(),
				player: { ...createMorningSaveState().player, hp: 10 },
				inventory: { stacks: [{ itemId: 'field-potion', quantity: 1 }], equipment: [] }
			}
		});
		emitHudStateSpy.mockClear();

		sceneState.handleHudCommand({ type: 'heal' });
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Recovered HP' })
		);

		switchLocale('ja');
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'HPを回復した' })
		);

		switchLocale('zh-Hant');
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: '生命值回復' })
		);
	});

	it('carries the status descriptor through a story-gate restart into the new locale', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			story: {
				storyRefreshPending: boolean;
				storyGateKey: string;
			};
		};

		scene.create({
			saveState: {
				...createMorningSaveState(),
				player: { ...createMorningSaveState().player, hp: 10 },
				inventory: { stacks: [{ itemId: 'field-potion', quantity: 1 }], equipment: [] }
			}
		});
		emitHudStateSpy.mockClear();

		sceneState.handleHudCommand({ type: 'heal' });

		// The story moved on while the field status was live: the restart must
		// carry the MessageKey descriptor, not a string frozen in one locale.
		sceneState.story.storyRefreshPending = true;
		sceneState.story.storyGateKey = 'stale';
		scene.update(0, 16);

		expect(scene.scene.restart).toHaveBeenCalledWith(
			expect.objectContaining({
				reason: 'story',
				status: { key: 'status.recoveredHp', params: {} }
			})
		);

		// A restart re-runs create(): the carried descriptor resolves in the
		// locale active at arrival, so the field copy retranslates.
		const restartPayload = vi.mocked(scene.scene.restart).mock.calls.at(-1)?.[0] as
			| Parameters<InstanceType<typeof WorldScene>['create']>[0]
			| undefined;
		expect(restartPayload).toBeDefined();
		switchLocale('ja');
		const recreated = new WorldScene();
		recreated.create(restartPayload);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'HPを回復した' })
		);

		// And a third locale after another restart: the same carried descriptor
		// retranslates through the whole supported chain, not just one hop.
		switchLocale('zh-Hant');
		const zhRecreated = new WorldScene();
		zhRecreated.create(restartPayload);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: '生命值回復' })
		);
	});

	it('retranslates the NPC name in a published status through en → ja → zh-Hant switches', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		emitHudStateSpy.mockClear();

		Object.assign(phaserState.playerMarker, borakApproach);
		scene.update(0, 16);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Borak nearby' })
		);

		// The switch retranslates the name, not just the surrounding template.
		switchLocale('ja');
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'JP Borakが近くにいる' })
		);

		switchLocale('zh-Hant');
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: '波拉克 在附近' })
		);
	});

	it('retranslates item and quest-name params across locales and carries them through a restart', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		// An item-name status resolves the item in the publication locale.
		scene.create({ mapId: 'ruins-threshold' });
		Object.assign(phaserState.playerMarker, { x: 2_048, y: 4_800 });
		scene.update(0, 16);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Found Sunleaf Salve' })
		);

		switchLocale('ja');
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'JP Sunleaf Salveを見つけた' })
		);

		switchLocale('zh-Hant');
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: '發現 日葉藥膏' })
		);

		// A quest-completion status carries the quest title as content identity.
		switchLocale('en');
		const questScene = new WorldScene();
		const questSceneState = questScene as unknown as {
			story: {
				applyQuestProgress: (
					event: { type: 'talk-to-npc'; npcId: string },
					fallback: null
				) => boolean;
				storyRefreshPending: boolean;
				storyGateKey: string;
			};
		};

		questScene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'guild-hall',
				quests: questStateAt('report-first-trial')
			}
		});
		emitHudStateSpy.mockClear();

		questSceneState.story.applyQuestProgress({ type: 'talk-to-npc', npcId: 'borak' }, null);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Quest complete: First Trial: Tracks' })
		);

		// The story-gate restart carries the identity, not a frozen string…
		questSceneState.story.storyRefreshPending = true;
		questSceneState.story.storyGateKey = 'stale';
		questScene.update(0, 16);

		const restartPayload = vi.mocked(questScene.scene.restart).mock.calls.at(-1)?.[0] as
			| Parameters<InstanceType<typeof WorldScene>['create']>[0]
			| undefined;
		expect(restartPayload).toBeDefined();
		expect(restartPayload?.status).toEqual({
			key: 'status.questComplete',
			params: {
				questTitle: { questId: 'prologue-trial-tracks', fallback: 'First Trial: Tracks' }
			}
		});

		// …and the recreated scene resolves the title in the active locale.
		switchLocale('ja');
		const jaScene = new WorldScene();
		jaScene.create(restartPayload);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: '依頼達成: JP First Trial: Tracks' })
		);

		switchLocale('zh-Hant');
		const zhScene = new WorldScene();
		zhScene.create(restartPayload);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: '任務完成：第一試：足跡' })
		);
	});

	it('keeps a cleared field status cleared across a story-gate restart', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { buildDialogueFallback } = await import('$lib/game/core/dialogue');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: ReturnType<typeof buildDialogueFallback> | null;
			};
			story: {
				storyRefreshPending: boolean;
				storyGateKey: string;
			};
		};

		scene.create({ saveState: createMorningSaveState() });
		emitHudStateSpy.mockClear();

		// Closing a conversation clears the field copy: a null descriptor.
		sceneState.dialogue.session = buildDialogueFallback('Traveler', 'Hello');
		sceneState.handleHudCommand({ type: 'dialogue-close' });
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: '', dialogue: null })
		);

		// The story moves on right after: the restart forwards the cleared status…
		sceneState.story.storyRefreshPending = true;
		sceneState.story.storyGateKey = 'stale';
		scene.update(0, 16);

		expect(scene.scene.restart).toHaveBeenCalledWith(
			expect.objectContaining({ reason: 'story', status: null })
		);

		// …and re-running create() must keep the footer clear, not publish "New run".
		const restartPayload = vi.mocked(scene.scene.restart).mock.calls.at(-1)?.[0] as
			| Parameters<InstanceType<typeof WorldScene>['create']>[0]
			| undefined;
		expect(restartPayload).toBeDefined();
		const recreated = new WorldScene();
		recreated.create(restartPayload);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(expect.objectContaining({ status: '' }));
	});

	it('clears the transient field status when the gameplay menu pauses the world', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};

		scene.create({
			saveState: {
				...createMorningSaveState(),
				player: { ...createMorningSaveState().player, hp: 10 },
				inventory: { stacks: [{ itemId: 'field-potion', quantity: 1 }], equipment: [] }
			}
		});
		emitHudStateSpy.mockClear();

		sceneState.handleHudCommand({ type: 'heal' });
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Recovered HP' })
		);

		// Opening an overlay takes over the footer: the pause publish drops the
		// field copy so 'Recovered HP' cannot leak into Save's status line.
		sceneState.handleHudCommand({ type: 'pause-game' });
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(expect.objectContaining({ status: '' }));
	});

	it('restores the nearby NPC prompt on resume-game and keeps storySceneFailed across pause/resume', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			story: {
				storySceneHold: boolean;
			};
		};

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, borakApproach);
		scene.update(0, 16);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Borak nearby' })
		);

		sceneState.handleHudCommand({ type: 'pause-game' });
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(expect.objectContaining({ status: '' }));

		sceneState.handleHudCommand({ type: 'resume-game' });
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Borak nearby' })
		);

		// When a story scene hold is active, pause-game must not silence the notice.
		sceneState.story.storySceneHold = true;
		sceneState.handleHudCommand({ type: 'pause-game' });
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Story could not load' })
		);
		sceneState.handleHudCommand({ type: 'resume-game' });
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Story could not load' })
		);
	});

	it('clears the field status instead of publishing a Dialogue closed toast', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { buildDialogueFallback } = await import('$lib/game/core/dialogue');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: ReturnType<typeof buildDialogueFallback> | null;
			};
		};

		scene.create({ saveState: createMorningSaveState() });
		emitHudStateSpy.mockClear();

		sceneState.dialogue.session = buildDialogueFallback('Traveler', 'Hello');
		sceneState.handleHudCommand({ type: 'dialogue-close' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: '', dialogue: null })
		);
	});

	it('equips Mott’s gifted amulet and names it only after the reward dialogue closes', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: { canClose: boolean } | null;
			};
		};

		const save = createMorningSaveState();
		scene.create({
			saveState: {
				...save,
				mapId: 'hero-house',
				player: { ...save.player, facing: 'up' },
				quests: questStateAt('talk-to-mott')
			}
		});
		Object.assign(phaserState.playerMarker, mottApproach);
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		// The amulet is granted the moment the talk counts, but FieldHud is
		// unmounted behind the dialogue, so its named status must not publish.
		expect(sceneState.dialogue.session?.canClose).toBe(false);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				dialogue: expect.objectContaining({ npcId: 'mott-hearth', speaker: 'Old Mott' }),
				inventory: expect.objectContaining({
					equipped: expect.objectContaining({ accessory: 'ancestral-amulet' })
				})
			})
		);
		expect(emitHudStateSpy).not.toHaveBeenCalledWith(
			expect.objectContaining({ status: expect.stringContaining('Ancestral Amulet') })
		);

		// The protected talk ends only through terminal advance: the named
		// status lands once, with the field visible again.
		for (let advance = 0; advance < 64 && sceneState.dialogue.session; advance += 1) {
			sceneState.handleHudCommand({ type: 'dialogue-advance' });
		}

		expect(sceneState.dialogue.session).toBeNull();
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Equipped Ancestral Amulet', dialogue: null })
		);
	});

	it('equips Oren’s practice spear and names it after the linear reward dialogue', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: { canClose: boolean } | null;
			};
		};
		const save = createMorningSaveState();

		scene.create({
			saveState: {
				...save,
				mapId: 'blacksmith-interior',
				player: { ...save.player, x: 448, y: 480, facing: 'up' },
				quests: questStateAt('collect-practice-spear')
			}
		});
		Object.assign(phaserState.playerMarker, { x: 448, y: 480 });
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(sceneState.dialogue.session?.canClose).toBe(false);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				dialogue: expect.objectContaining({ npcId: 'oren', speaker: 'Oren' }),
				inventory: expect.objectContaining({
					equipped: expect.objectContaining({ weapon: 'practice-spear' })
				})
			})
		);
		expect(emitHudStateSpy).not.toHaveBeenCalledWith(
			expect.objectContaining({ status: expect.stringContaining('Practice Spear') })
		);

		for (let advance = 0; advance < 10 && sceneState.dialogue.session; advance += 1) {
			sceneState.handleHudCommand({ type: 'dialogue-advance' });
		}

		expect(sceneState.dialogue.session).toBeNull();
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Equipped Practice Spear', dialogue: null })
		);
	});

	it('flushes a held equip status once on an explicit dialogue close', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { buildDialogueFallback } = await import('$lib/game/core/dialogue');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: ReturnType<typeof buildDialogueFallback> | null;
			};
			hud: {
				pendingFieldStatus: WorldSceneStatus | null;
			};
		};

		scene.create({ saveState: createMorningSaveState() });
		emitHudStateSpy.mockClear();

		sceneState.dialogue.session = buildDialogueFallback('Old Mott', 'Wear it well.');
		sceneState.hud.pendingFieldStatus = {
			key: 'status.equippedItem',
			params: { itemName: { itemId: 'iron-cap' } }
		};
		sceneState.handleHudCommand({ type: 'dialogue-close' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Equipped Iron Cap', dialogue: null })
		);

		// The status flushes exactly once: the next close publishes nothing held.
		sceneState.dialogue.session = buildDialogueFallback('Old Mott', 'Go now.');
		sceneState.handleHudCommand({ type: 'dialogue-close' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: '', dialogue: null })
		);
	});

	it('flushes a held equip status when a dialogue choice closes the session', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: unknown;
			};
			hud: {
				pendingFieldStatus: WorldSceneStatus | null;
			};
		};

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, lodgeKeeperApproach);
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				dialogue: expect.objectContaining({
					speaker: 'Lodge Keeper',
					choices: expect.arrayContaining([expect.objectContaining({ id: 'close' })])
				})
			})
		);

		sceneState.hud.pendingFieldStatus = {
			key: 'status.equippedItem',
			params: { itemName: { itemId: 'iron-cap' } }
		};
		sceneState.handleHudCommand({ type: 'dialogue-choose', choiceId: 'close' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Equipped Iron Cap', dialogue: null })
		);
	});

	it('equips a gear pickup and names it immediately in the field status', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			saves: {
				buildSaveState: () => {
					flags: { collectedPickups: string[] };
				};
			};
		};

		scene.create({ mapId: 'ruins-threshold' });
		const marker = phaserState.imageMarkers.find(
			(imageMarker) => imageMarker.x === 1_728 && imageMarker.y === 2_112
		)!;
		Object.assign(phaserState.playerMarker, { x: 1_728, y: 2_112 });

		scene.update(0, 16);

		expect(sceneState.saves.buildSaveState().flags.collectedPickups).toContain(
			'ruins-threshold-cap'
		);
		expect(marker.setVisible).toHaveBeenCalledWith(false);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'Equipped Iron Cap',
				inventory: expect.objectContaining({
					equipped: expect.objectContaining({ head: 'iron-cap' })
				})
			})
		);
	});

	it('holds a gear pickup equip notice collected during dialogue for the close flush', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { buildDialogueFallback } = await import('$lib/game/core/dialogue');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: ReturnType<typeof buildDialogueFallback> | null;
			};
			saves: {
				buildSaveState: () => {
					flags: { collectedPickups: string[] };
				};
			};
		};

		// Proximity collection stays live while a dialogue freezes movement:
		// an interact press on the same frame the hero enters the pickup
		// radius collects it with the session already open.
		scene.create({ mapId: 'ruins-threshold' });
		Object.assign(phaserState.playerMarker, { x: 1_728, y: 2_112 });
		sceneState.dialogue.session = buildDialogueFallback('Old Mott', 'Easy now.');

		scene.update(0, 16);

		expect(sceneState.saves.buildSaveState().flags.collectedPickups).toContain(
			'ruins-threshold-cap'
		);
		expect(emitHudStateSpy).not.toHaveBeenCalledWith(
			expect.objectContaining({ status: 'Equipped Iron Cap' })
		);

		sceneState.handleHudCommand({ type: 'dialogue-close' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Equipped Iron Cap', dialogue: null })
		);
	});

	it('carries the flushed equip status through a story-gate restart', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: { canClose: boolean } | null;
			};
			story: {
				storyRefreshPending: boolean;
				storyGateKey: string;
			};
		};

		const save = createMorningSaveState();
		scene.create({
			saveState: {
				...save,
				mapId: 'hero-house',
				player: { ...save.player, facing: 'up' },
				quests: questStateAt('talk-to-mott')
			}
		});
		Object.assign(phaserState.playerMarker, mottApproach);
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();
		for (let advance = 0; advance < 64 && sceneState.dialogue.session; advance += 1) {
			sceneState.handleHudCommand({ type: 'dialogue-advance' });
		}
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Equipped Ancestral Amulet' })
		);

		// A story-gate refresh right after the reward lands must not erase the
		// just-published status: the restart carries the same descriptor.
		sceneState.story.storyGateKey = 'stale';
		scene.update(32, 16);

		expect(scene.scene.restart).toHaveBeenCalledWith(
			expect.objectContaining({
				reason: 'story',
				status: {
					key: 'status.equippedItem',
					params: { itemName: { itemId: 'ancestral-amulet' } }
				}
			})
		);

		const restartPayload = vi.mocked(scene.scene.restart).mock.calls.at(-1)?.[0] as
			| Parameters<InstanceType<typeof WorldScene>['create']>[0]
			| undefined;
		expect(restartPayload).toBeDefined();
		const recreated = new WorldScene();
		recreated.create(restartPayload);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Equipped Ancestral Amulet', dialogue: null })
		);

		// The hero still stands beside Mott: the first update's proximity
		// refresh must not overwrite the carried status with 'Old Mott nearby'.
		recreated.update(48, 16);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Equipped Ancestral Amulet' })
		);
	});

	it('releases a held equip notice once the field stays visible past the quest toast', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			story: {
				applyQuestProgress: (
					event: {
						type: 'collect-item';
						mapId: string;
						pickupId: string;
						itemId: string;
						quantity: number;
					},
					fallback: null
				) => boolean;
				update: (delta: number) => boolean;
			};
			hud: {
				pendingFieldStatus: WorldSceneStatus | null;
			};
			run: {
				quests: questRuntime.QuestState;
			};
		};

		scene.create({ saveState: createMorningSaveState() });
		emitHudStateSpy.mockClear();
		// The completed objective queues no beat and its progress leaves the
		// gate signature unchanged: nothing will close or restart the field
		// for the held line to ride.
		sceneState.run.quests.pendingEffects.length = 0;

		// One event whose result completes the quest AND grants equippable
		// gear: the quest toast claims the footer, so the equip notice holds
		// rather than being erased unseen.
		vi.spyOn(questRuntime, 'applyQuestEvent').mockReturnValueOnce({
			state: sceneState.run.quests,
			rewards: [
				{
					questId: 'prologue-proving-morning',
					title: 'Proving Morning',
					reward: { items: [{ itemId: 'iron-cap', quantity: 1 }] }
				},
				{ questId: 'prologue-proving-morning', title: 'Proving Morning', reward: {} }
			],
			completedQuestIds: ['prologue-proving-morning'],
			progressUpdates: []
		});
		sceneState.story.applyQuestProgress(
			{
				type: 'collect-item',
				mapId: 'overworld',
				pickupId: 'mistfen-moonmoss-4',
				itemId: 'moonmoss',
				quantity: 1
			},
			null
		);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: expect.stringContaining('Quest complete') })
		);
		expect(sceneState.hud.pendingFieldStatus).toEqual({
			key: 'status.equippedItem',
			params: { itemName: { itemId: 'iron-cap' } }
		});

		// The claiming toast keeps its window: clear ticks release nothing
		// early — the line is still held on the last tick inside the window.
		for (let tick = 0; tick < 7; tick += 1) {
			sceneState.story.update(250);
		}
		expect(emitHudStateSpy).not.toHaveBeenCalledWith(
			expect.objectContaining({ status: 'Equipped Iron Cap' })
		);
		expect(sceneState.hud.pendingFieldStatus).not.toBeNull();

		// The story settle itself releases the held line exactly as the toast
		// window elapses — no dialogue close or gate restart required.
		sceneState.story.update(250);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Equipped Iron Cap' })
		);
		expect(sceneState.hud.pendingFieldStatus).toBeNull();
		expect(scene.scene.restart).not.toHaveBeenCalled();
	});

	it('keeps a held equip notice while a dialogue claims the field, releasing on close', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { buildDialogueFallback } = await import('$lib/game/core/dialogue');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			story: {
				applyQuestProgress: (
					event: {
						type: 'collect-item';
						mapId: string;
						pickupId: string;
						itemId: string;
						quantity: number;
					},
					fallback: null
				) => boolean;
				update: (delta: number) => boolean;
			};
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: ReturnType<typeof buildDialogueFallback> | null;
			};
			hud: {
				pendingFieldStatus: WorldSceneStatus | null;
			};
			run: {
				quests: questRuntime.QuestState;
			};
		};

		scene.create({ saveState: createMorningSaveState() });
		emitHudStateSpy.mockClear();
		sceneState.run.quests.pendingEffects.length = 0;

		vi.spyOn(questRuntime, 'applyQuestEvent').mockReturnValueOnce({
			state: sceneState.run.quests,
			rewards: [
				{
					questId: 'prologue-proving-morning',
					title: 'Proving Morning',
					reward: { items: [{ itemId: 'iron-cap', quantity: 1 }] }
				},
				{ questId: 'prologue-proving-morning', title: 'Proving Morning', reward: {} }
			],
			completedQuestIds: ['prologue-proving-morning'],
			progressUpdates: []
		});
		sceneState.story.applyQuestProgress(
			{
				type: 'collect-item',
				mapId: 'overworld',
				pickupId: 'mistfen-moonmoss-4',
				itemId: 'moonmoss',
				quantity: 1
			},
			null
		);

		// A dialogue opens inside the toast window: the window freezes while
		// the field is claimed — releasing here would publish into an
		// unmounted HUD and lose the line — and the close still owns the flush.
		sceneState.dialogue.session = buildDialogueFallback('Guide', 'On you go.');
		for (let tick = 0; tick < 12; tick += 1) {
			sceneState.story.update(250);
		}
		expect(emitHudStateSpy).not.toHaveBeenCalledWith(
			expect.objectContaining({ status: 'Equipped Iron Cap' })
		);
		expect(sceneState.hud.pendingFieldStatus).not.toBeNull();

		sceneState.handleHudCommand({ type: 'dialogue-close' });
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Equipped Iron Cap', dialogue: null })
		);
	});

	it('keeps the story-load failure ahead of a held equip notice while the scene stays held', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { buildDialogueFallback } = await import('$lib/game/core/dialogue');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: ReturnType<typeof buildDialogueFallback> | null;
			};
			story: {
				update: (delta: number) => boolean;
				storySceneHold: boolean;
			};
			hud: {
				pendingFieldStatus: WorldSceneStatus | null;
				heldFieldStatusReleaseMs: number;
				lastPublishedStatus: WorldSceneStatus | null;
			};
			run: {
				quests: questRuntime.QuestState;
			};
		};

		scene.create({ saveState: createMorningSaveState() });
		emitHudStateSpy.mockClear();

		// A queued scene failed to load: the requeued cue holds the queue, the
		// failure notice owns the field status, and an equip line waits held
		// with its release window armed.
		sceneState.story.storySceneHold = true;
		sceneState.run.quests.pendingEffects.push({
			type: 'play-scene',
			sceneId: 'prologue.chapter-one'
		});
		sceneState.hud.lastPublishedStatus = { key: 'status.storySceneFailed', params: {} };
		sceneState.hud.pendingFieldStatus = {
			key: 'status.equippedItem',
			params: { itemName: { itemId: 'iron-cap' } }
		};
		sceneState.hud.heldFieldStatusReleaseMs = 2_000;

		// Clear ticks run well past the toast window: the held line must not
		// release over the failure notice while the scene stays held.
		for (let tick = 0; tick < 12; tick += 1) {
			sceneState.story.update(250);
		}
		expect(emitHudStateSpy).not.toHaveBeenCalledWith(
			expect.objectContaining({ status: 'Equipped Iron Cap' })
		);
		expect(sceneState.hud.pendingFieldStatus).not.toBeNull();
		expect(sceneState.hud.lastPublishedStatus).toEqual({
			key: 'status.storySceneFailed',
			params: {}
		});

		// A dialogue claiming then releasing the field republishes the failure
		// notice rather than flushing the held line over it.
		sceneState.dialogue.session = buildDialogueFallback('Guide', 'On you go.');
		sceneState.handleHudCommand({ type: 'dialogue-close' });
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Story could not load', dialogue: null })
		);
		expect(sceneState.hud.pendingFieldStatus).not.toBeNull();
	});

	it('keeps a held equip notice until the queued play-scene ends, not its dialogue close', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { buildDialogueFallback } = await import('$lib/game/core/dialogue');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: ReturnType<typeof buildDialogueFallback> | null;
			};
			hud: {
				pendingFieldStatus: WorldSceneStatus | null;
			};
			run: {
				quests: questRuntime.QuestState;
			};
		};

		scene.create({ saveState: createMorningSaveState() });
		emitHudStateSpy.mockClear();

		sceneState.run.quests.pendingEffects.push({
			type: 'play-scene',
			sceneId: 'prologue.chapter-one'
		});
		sceneState.dialogue.session = buildDialogueFallback('Old Mott', 'Wear it well.');
		sceneState.hud.pendingFieldStatus = {
			key: 'status.equippedItem',
			params: { itemName: { itemId: 'iron-cap' } }
		};
		sceneState.handleHudCommand({ type: 'dialogue-close' });

		// The notice must not surface yet: the queued scene would overwrite it
		// on the next frame before the player ever saw it.
		expect(emitHudStateSpy).not.toHaveBeenCalledWith(
			expect.objectContaining({ status: 'Equipped Iron Cap' })
		);
		expect(sceneState.hud.pendingFieldStatus).not.toBeNull();

		scene.update(0, 16);
		await flushStoryDialogue();
		expect(sceneState.dialogue.session).not.toBeNull();

		for (let advance = 0; advance < 10 && sceneState.dialogue.session; advance += 1) {
			sceneState.handleHudCommand({ type: 'dialogue-advance' });
		}
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Equipped Iron Cap', dialogue: null })
		);
	});

	it('does not cancel an in-flight NPC dialogue when a transient fallback closes', async () => {
		const { createDialogueSession } = await import('$lib/game/core/dialogue');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: { npcId: string | null } | null;
			};
		};

		scene.create({ mapId: 'hero-house' });
		Object.assign(phaserState.playerMarker, mottApproach);

		let resolveRequest: (session: unknown) => void = () => {};
		storyClientMock.getNpcStoryDialogue.mockImplementationOnce(
			() => new Promise((resolve) => (resolveRequest = resolve))
		);
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);

		// While the request is still loading, a stray choose/advance with no
		// open session creates and dismisses a transient fallback line — that
		// must not cancel the real conversation behind it.
		sceneState.handleHudCommand({ type: 'dialogue-choose', choiceId: 'ghost' });
		expect(sceneState.dialogue.session).not.toBeNull();
		sceneState.handleHudCommand({ type: 'dialogue-advance' });
		expect(sceneState.dialogue.session).toBeNull();

		resolveRequest(
			createDialogueSession({
				id: 'mott-deferred',
				npcId: 'mott-hearth',
				lines: [{ speaker: 'Old Mott', text: 'Late, but here.' }]
			})
		);
		await flushStoryDialogue();
		expect(sceneState.dialogue.session?.npcId).toBe('mott-hearth');
	});

	it('holds the equip notice through a dialogue that ends by opening a shop', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createDialogueSession } = await import('$lib/game/core/dialogue');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: unknown;
				nearbyShopId: string | null;
				openShopId: string | null;
			};
			hud: {
				pendingFieldStatus: WorldSceneStatus | null;
			};
		};

		const save = createMorningSaveState();
		scene.create({
			saveState: { ...save, mapId: 'item-shop', player: { ...save.player, x: 416, y: 320 } }
		});
		emitHudStateSpy.mockClear();

		sceneState.dialogue.nearbyShopId = 'miras-item-shop';
		sceneState.dialogue.session = createDialogueSession({
			id: 'mira-greeting',
			npcId: 'mira',
			lines: [{ speaker: 'Mira', text: 'Welcome in.' }],
			choices: [
				{
					id: 'shop',
					label: 'Shop',
					intent: { type: 'openShop', shopId: 'miras-item-shop' }
				}
			]
		});
		sceneState.hud.pendingFieldStatus = {
			key: 'status.equippedItem',
			params: { itemName: { itemId: 'iron-cap' } }
		};

		sceneState.handleHudCommand({ type: 'dialogue-choose', choiceId: 'shop' });
		expect(sceneState.dialogue.openShopId).toBe('miras-item-shop');
		expect(sceneState.hud.pendingFieldStatus).not.toBeNull();

		sceneState.handleHudCommand({ type: 'close-shop' });
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Equipped Iron Cap', shop: null })
		);
	});

	it('leaves the field status clear when a dialogue reward grants only consumables', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: { canClose: boolean } | null;
			};
		};
		const save = createMorningSaveState();

		scene.create({
			saveState: {
				...save,
				mapId: 'item-shop',
				player: { ...save.player, x: 416, y: 320, facing: 'up' },
				quests: questStateAt('collect-herb-pouch')
			}
		});
		Object.assign(phaserState.playerMarker, { x: 416, y: 320 });
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(sceneState.dialogue.session?.canClose).toBe(false);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				dialogue: expect.objectContaining({ npcId: 'mira', speaker: 'Mira' }),
				inventory: expect.objectContaining({
					consumables: expect.arrayContaining([
						expect.objectContaining({ itemId: 'field-potion', quantity: 3 })
					])
				})
			})
		);

		for (let advance = 0; advance < 10 && sceneState.dialogue.session; advance += 1) {
			sceneState.handleHudCommand({ type: 'dialogue-advance' });
		}

		expect(sceneState.dialogue.session).toBeNull();
		expect(emitHudStateSpy).not.toHaveBeenCalledWith(
			expect.objectContaining({ status: expect.stringContaining('Equipped') })
		);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: '', dialogue: null })
		);
	});

	it('publishes the initial HUD state with English runtime text by default', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'overworld' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: '',
				quests: expect.objectContaining({
					main: expect.objectContaining({
						title: 'The Proving Morning',
						objective: 'Put on your hunting gear.',
						progress: expect.objectContaining({ label: 'Hunting gear on' })
					})
				})
			})
		);
	});

	it('publishes localized/fallback shop, inventory, dialogue, and buy text for Japanese', async () => {
		localeState.activeLocale = 'ja';
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const localizedContent = await import('$lib/game/i18n/content');
		const events = await import('$lib/game/ui-bridge/events');
		const storyClient = await import('$lib/game/story/client');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};
		const save = createMorningSaveState();

		scene.create({
			saveState: {
				...save,
				mapId: 'item-shop',
				player: { ...save.player, x: 416, y: 320 },
				inventory: {
					stacks: [{ itemId: 'field-potion', quantity: 2 }],
					equipment: []
				}
			}
		});
		Object.assign(phaserState.playerMarker, { x: 416, y: 320 });
		emitHudStateSpy.mockClear();

		scene.update(0, 16);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'JP Miraが近くにいる',
				nearbyShop: {
					shopId: 'miras-item-shop',
					name: 'JP Mira Shop',
					merchantName: 'JP Mira',
					description: 'JP reliable field supplies.',
					bustPath: '/game/assets/heroic-ui/busts/shopkeeper.png'
				}
			})
		);
		expect(localizedContent.getNpcText).toHaveBeenCalledWith('ja', 'mira');
		expect(localizedContent.getShopText).toHaveBeenCalledWith('ja', 'miras-item-shop');

		sceneState.handleHudCommand({ type: 'open-shop', shopId: 'miras-item-shop' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: '店を開いた',
				inventory: expect.objectContaining({
					consumables: expect.arrayContaining([
						expect.objectContaining({
							itemId: 'field-potion',
							name: 'Field Potion',
							description: 'Restores 8 HP.'
						})
					])
				}),
				shop: expect.objectContaining({
					shopId: 'miras-item-shop',
					name: 'JP Mira Shop',
					merchantName: 'JP Mira',
					buy: expect.arrayContaining([
						expect.objectContaining({
							itemId: 'field-potion',
							name: 'Field Potion',
							description: 'Restores 8 HP.'
						}),
						expect.objectContaining({
							itemId: 'sunleaf-salve',
							name: 'JP Sunleaf Salve',
							description: 'JP salve description.'
						})
					]),
					sell: expect.arrayContaining([
						expect.objectContaining({
							itemId: 'field-potion',
							name: 'Field Potion',
							description: 'Restores 8 HP.'
						})
					])
				})
			})
		);
		expect(localizedContent.getItemText).toHaveBeenCalledWith('ja', 'sunleaf-salve');

		sceneState.handleHudCommand({
			type: 'buy-shop-item',
			shopId: 'miras-item-shop',
			stockId: 'field-potion'
		});

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Field Potionを購入した' })
		);

		emitHudStateSpy.mockClear();
		phaserState.interactKeys.space.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'JP Miraが近くにいる',
				dialogue: expect.objectContaining({
					speaker: 'ミラ',
					line: '薬草に、軟膏に、ポーション。どれも新鮮だよ。何にする？',
					choices: expect.arrayContaining([expect.objectContaining({ id: 'shop' })])
				})
			})
		);
		expect(storyClient.getNpcStoryDialogue).toHaveBeenCalledWith(
			expect.objectContaining({
				npcId: 'mira',
				mapId: 'item-shop',
				locale: 'ja'
			})
		);
	});

	it('publishes localized/fallback quest and Guild dialogue text for Japanese', async () => {
		localeState.activeLocale = 'ja';
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const localizedContent = await import('$lib/game/i18n/content');
		const events = await import('$lib/game/ui-bridge/events');
		const storyClient = await import('$lib/game/story/client');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = createMorningSaveState();

		scene.create({
			saveState: {
				...save,
				mapId: 'guild-hall',
				player: { ...save.player, ...borakApproach },
				quests: questStateAt('talk-to-mott')
			}
		});
		Object.assign(phaserState.playerMarker, borakApproach);
		emitHudStateSpy.mockClear();

		scene.update(0, 16);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'JP Borakが近くにいる',
				quests: expect.objectContaining({
					main: expect.objectContaining({
						title: 'JP The Proving Morning',
						description:
							"JP Today is Grik's proving hunt. Gather his gear and report to the Hunters' Lodge.",
						objective: 'JP Talk to Old Mott by the hearth.',
						progress: expect.objectContaining({ label: 'JP Spoke with Old Mott' })
					})
				})
			})
		);
		expect(localizedContent.getNpcText).toHaveBeenCalledWith('ja', 'borak');
		expect(localizedContent.getQuestText).toHaveBeenCalledWith('ja', 'prologue-proving-morning');
		expect(localizedContent.getQuestObjectiveText).toHaveBeenCalledWith(
			'ja',
			'prologue-proving-morning',
			'talk-to-mott'
		);

		emitHudStateSpy.mockClear();
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'JP Borakが近くにいる',
				dialogue: expect.objectContaining({
					speaker: 'ボラク',
					line: 'まだだ。手ぶらで集会所に入る狩人はいない。'
				})
			})
		);
		expect(storyClient.getNpcStoryDialogue).toHaveBeenCalledWith(
			expect.objectContaining({
				npcId: 'borak',
				mapId: 'guild-hall',
				locale: 'ja'
			})
		);
	});

	it('publishes localized/fallback Traveler speaker for Japanese fallback dialogue', async () => {
		localeState.activeLocale = 'ja';
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as { facing: string };
		const member = guildHallMap.ambientNpcs?.find(({ id }) => id === 'guild-hall-member-west');
		expect(member).toBeDefined();
		if (!member) return;

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, { x: member.x, y: member.y + 48 });
		sceneState.facing = 'up';
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: '話すことはないようだ',
				dialogue: expect.objectContaining({
					speaker: 'JP Traveler',
					line: '話すことはないようだ。'
				})
			})
		);
	});

	it('opens a nearby shop and publishes buy and sell views', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const save = createMorningSaveState();

		scene.create({
			saveState: {
				...save,
				mapId: 'item-shop',
				player: { ...save.player, x: 416, y: 320 },
				inventory: { stacks: [{ itemId: 'field-potion', quantity: 1 }], equipment: [] }
			}
		});
		Object.assign(phaserState.playerMarker, { x: 416, y: 320 });
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		sceneState.handleHudCommand({ type: 'open-shop', shopId: 'miras-item-shop' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'Shop opened',
				shop: expect.objectContaining({
					shopId: 'miras-item-shop',
					buy: expect.arrayContaining([
						expect.objectContaining({ stockId: 'field-potion', price: 10 })
					]),
					sell: expect.arrayContaining([
						expect.objectContaining({ itemId: 'field-potion', price: 5 })
					])
				})
			})
		);
	});

	it('buys shop items, updates wallet, and persists finite stock', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			saves: {
				buildSaveState: () => ReturnType<typeof createMorningSaveState>;
			};
		};
		const save = createMorningSaveState();

		scene.create({
			saveState: {
				...save,
				mapId: 'guild-hall',
				player: { ...save.player, ...lodgeKeeperApproach },
				wallet: { coins: 40 }
			}
		});
		Object.assign(phaserState.playerMarker, lodgeKeeperApproach);
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		sceneState.handleHudCommand({ type: 'open-shop', shopId: 'guild-quartermaster' });
		sceneState.handleHudCommand({
			type: 'buy-shop-item',
			shopId: 'guild-quartermaster',
			stockId: 'iron-cap'
		});

		const saveState = sceneState.saves.buildSaveState();
		expect(saveState.wallet.coins).toBe(5);
		expect(saveState.inventory.equipment).toContain('iron-cap');
		expect(saveState.shops.stock['guild-quartermaster']?.['iron-cap']).toBe(0);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'Bought Iron Cap',
				wallet: { coins: 5 },
				inventory: expect.objectContaining({
					equipment: expect.arrayContaining([
						expect.objectContaining({ itemId: 'iron-cap', equipped: false })
					])
				}),
				shop: expect.objectContaining({
					sell: expect.arrayContaining([
						expect.objectContaining({ itemId: 'iron-cap', quantity: 1, price: 17 })
					])
				})
			})
		);
	});

	it('sells unequipped items through the active shop', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			saves: {
				buildSaveState: () => ReturnType<typeof createMorningSaveState>;
			};
		};
		const save = createMorningSaveState();

		scene.create({
			saveState: {
				...save,
				mapId: 'item-shop',
				player: { ...save.player, x: 416, y: 320 },
				inventory: {
					stacks: [{ itemId: 'field-potion', quantity: 2 }],
					equipment: ['training-sword', 'iron-cap']
				},
				equipment: { ...save.equipment, weapon: 'training-sword' },
				wallet: { coins: 0 }
			}
		});
		Object.assign(phaserState.playerMarker, { x: 416, y: 320 });
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		sceneState.handleHudCommand({ type: 'open-shop', shopId: 'miras-item-shop' });
		sceneState.handleHudCommand({ type: 'sell-inventory-item', itemId: 'iron-cap' });

		const saveState = sceneState.saves.buildSaveState();
		expect(saveState.wallet.coins).toBe(17);
		expect(saveState.inventory.equipment).toEqual(['training-sword']);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Sold Iron Cap' })
		);
	});

	it('applies coins when a returned battle victory defeats one enemy', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			saves: {
				buildSaveState: () => ReturnType<typeof createMorningSaveState>;
			};
		};
		const save = createMorningSaveState();

		scene.create({
			saveState: { ...save, wallet: { coins: 0 } },
			reason: 'battle-result',
			battleResult: {
				outcome: 'victory',
				sourceMapId: 'overworld',
				sourceEncounterId: 'wildwood-wolves-mouth',
				sourceEnemyId: 'forest-wolf',
				finalHeroHp: 20,
				inventory: save.inventory,
				defeatedUnits: [
					{
						unitId: 'wildwood-wolves-mouth:unit:0',
						unitIndex: 0,
						enemyId: 'forest-wolf',
						xpReward: 4,
						coinReward: 4,
						drops: []
					}
				]
			}
		});

		expect(sceneState.saves.buildSaveState().wallet.coins).toBe(4);
	});

	it('collects a nearby pickup, updates inventory and flags, hides the marker, and publishes status', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			saves: {
				buildSaveState: () => {
					inventory: { stacks: Array<{ itemId: string; quantity: number }> };
					flags: { collectedPickups: string[] };
				};
			};
			run: {
				collectedPickupIds: Set<string>;
			};
		};

		scene.create({ mapId: 'ruins-threshold' });
		const marker = phaserState.imageMarkers.find(
			(imageMarker) => imageMarker.x === 2_048 && imageMarker.y === 4_800
		)!;
		Object.assign(phaserState.playerMarker, { x: 2_048, y: 4_800 });

		scene.update(0, 16);

		const saveState = sceneState.saves.buildSaveState();
		expect(saveState.inventory.stacks).toContainEqual({ itemId: 'sunleaf-salve', quantity: 2 });
		expect(saveState.flags.collectedPickups).toContain('ruins-threshold-salve');
		expect(sceneState.run.collectedPickupIds.has('ruins-threshold-salve')).toBe(true);
		expect(marker.setVisible).toHaveBeenCalledWith(false);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Found Sunleaf Salve' })
		);
	});

	it('preserves loaded wallet and finite shop stock when building saves', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			saves: {
				buildSaveState: () => {
					wallet: { coins: number };
					shops: { stock: Record<string, Record<string, number>> };
				};
			};
		};

		scene.create({
			saveState: {
				...createMorningSaveState(),
				wallet: { coins: 12 },
				shops: {
					stock: {
						'guild-quartermaster': {
							'iron-cap': 0,
							'grip-wraps': 1,
							'traveler-vest': 0
						}
					}
				}
			}
		});

		expect(sceneState.saves.buildSaveState()).toMatchObject({
			wallet: { coins: 12 },
			shops: {
				stock: {
					'guild-quartermaster': {
						'iron-cap': 0,
						'grip-wraps': 1,
						'traveler-vest': 0
					}
				}
			}
		});
	});

	it('equips owned equipment and publishes effective combat stats', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};

		scene.create({
			saveState: {
				...createMorningSaveState(),
				inventory: {
					stacks: [],
					equipment: ['ruin-blade', 'stone-mail']
				},
				equipment: {
					weapon: null,
					head: null,
					body: null,
					hands: null,
					accessory: null
				}
			}
		});
		sceneState.handleHudCommand({ type: 'equip-item', itemId: 'ruin-blade' });
		sceneState.handleHudCommand({ type: 'equip-item', itemId: 'stone-mail' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'Equipped Stone Mail',
				attack: 5,
				defense: 1,
				maxHp: 26,
				inventory: expect.objectContaining({
					equipped: expect.objectContaining({
						weapon: 'ruin-blade',
						body: 'stone-mail'
					})
				})
			})
		);
	});

	it('unequips a max HP item and clamps current HP to the lower max', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};

		scene.create({
			saveState: {
				...createMorningSaveState(),
				player: {
					...createMorningSaveState().player,
					hp: 26
				},
				inventory: {
					stacks: [],
					equipment: ['stone-mail']
				},
				equipment: {
					weapon: null,
					head: null,
					body: 'stone-mail',
					hands: null,
					accessory: null
				}
			}
		});
		sceneState.handleHudCommand({ type: 'unequip-slot', slot: 'body' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				hp: 20,
				maxHp: 20,
				defense: 0,
				inventory: expect.objectContaining({
					equipped: expect.objectContaining({ body: null })
				})
			})
		);
	});
});
