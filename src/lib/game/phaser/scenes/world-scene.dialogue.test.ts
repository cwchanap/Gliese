import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { guildHallMap, maps, itemShopMap, villagerHouse1Map } from '$lib/game/content/maps';
import {
	NPC_INTERACTION_RADIUS,
	NPC_PACK_COLLISION_RADIUS,
	PLAYER_COLLISION_RADIUS
} from '$lib/game/core/collision';
import type { HudCommand } from '$lib/game/ui-bridge/events';
import { VILLAGE_INTERIOR_LAYOUTS } from '$lib/game/content/maps/layouts/village-interiors-v2';
import { phaserState } from './test-harness/phaser-mock';
import { localeState } from './test-harness/module-mocks';
import {
	setUpWorldScene,
	tearDownWorldScene,
	borakApproach,
	mottApproach,
	openGround,
	lodgeKeeperApproach,
	flushStoryDialogue,
	registerSceneSupportTestMap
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

	it('allows nearby NPC status to publish again after leaving and re-entering proximity', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'item-shop' });

		Object.assign(phaserState.playerMarker, { x: 416, y: 360 });
		scene.update(0, 16);
		emitHudStateSpy.mockClear();
		Object.assign(phaserState.playerMarker, { x: 520, y: 480 });
		scene.update(16, 16);
		Object.assign(phaserState.playerMarker, { x: 416, y: 360 });
		scene.update(32, 16);

		expect(emitHudStateSpy).toHaveBeenCalledTimes(3);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'Mira nearby',
				dialogue: null
			})
		);
	});

	it('starts Borak dialogue instead of status-only NPC text', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const storyClient = await import('$lib/game/story/client');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, borakApproach);
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				dialogue: expect.objectContaining({
					npcId: 'borak',
					speaker: 'Borak',
					line: 'Not yet. A hunter does not walk into the lodge with empty hands.'
				})
			})
		);
		expect(storyClient.getNpcStoryDialogue).toHaveBeenCalledWith(
			expect.objectContaining({
				npcId: 'borak',
				mapId: 'guild-hall',
				locale: 'en'
			})
		);
	});

	it('protects a quest-advancing NPC talk from being closed', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'guild-hall',
				quests: questStateAt('report-to-borak')
			}
		});
		Object.assign(phaserState.playerMarker, borakApproach);
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				dialogue: expect.objectContaining({ npcId: 'borak', canClose: false })
			})
		);
	});

	it('ignores the interact key for a moment after a talk ends', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: { session: unknown };
		};
		scene.create({ mapId: 'item-shop' });
		Object.assign(phaserState.playerMarker, { x: 416, y: 320 });
		const press = async () => {
			phaserState.interactKeys.e.justDown = true;
			scene.update(0, 16);
			await flushStoryDialogue();
		};
		await press();
		expect(sceneState.dialogue.session).not.toBeNull();
		sceneState.handleHudCommand({ type: 'dialogue-close' });

		// The press that closed it, or a quick one after it, must not open it again.
		await press();
		expect(sceneState.dialogue.session).toBeNull();

		scene.update(0, 300);
		await press();
		expect(sceneState.dialogue.session).not.toBeNull();
	});

	it('leaves an ambient NPC conversation closeable', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		// Mira's standing greeting: no current objective counts talking to her.
		scene.create({ mapId: 'item-shop' });
		Object.assign(phaserState.playerMarker, { x: 416, y: 320 });
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				dialogue: expect.objectContaining({ npcId: 'mira', canClose: true })
			})
		);
	});

	it('protects a queued story scene from being closed', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createMorningSaveState(),
				mapId: 'overworld',
				quests: {
					...questStateAt('report-boar-king'),
					pendingEffects: [{ type: 'play-scene', sceneId: 'prologue.chapter-one' }]
				}
			}
		});
		emitHudStateSpy.mockClear();
		scene.update(0, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				dialogue: expect.objectContaining({ mode: 'system', canClose: false })
			})
		);

		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			dialogue: {
				session: unknown;
			};
		};
		sceneState.handleHudCommand({ type: 'dialogue-close' });
		expect(sceneState.dialogue.session).not.toBeNull();
	});

	it('falls back to noDialogueAvailable when story dialogue rejects', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const storyClient = await import('$lib/game/story/client');
		vi.mocked(storyClient.getNpcStoryDialogue).mockRejectedValueOnce(
			new Error('unknown story npc: missing-npc')
		);
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, borakApproach);
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				dialogue: expect.objectContaining({
					npcId: null,
					speaker: 'Traveler',
					line: 'No dialogue is available.',
					canClose: true
				})
			})
		);
	});

	it('discards story dialogue response when the player moves away before it resolves', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		let resolveDialogue: ((session: any) => void) | undefined;
		const storyClient = await import('$lib/game/story/client');
		vi.mocked(storyClient.getNpcStoryDialogue).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveDialogue = resolve;
				})
		);
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, borakApproach);
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);

		// Move player away before dialogue resolves
		Object.assign(phaserState.playerMarker, { x: 64, y: 64 });
		scene.update(32, 16);

		// Resolve with a valid-looking session — the stale guard should discard it
		resolveDialogue!({
			id: 'npc:borak:stale',
			npcId: null,
			speaker: 'Borak',
			lines: ['Stale response'],
			line: 'Stale response',
			lineIndex: 0,
			lineCount: 1,
			mode: 'conversation' as const,
			choices: [],
			completionIntent: null,
			canClose: true
		});
		await flushStoryDialogue();

		expect(emitHudStateSpy).not.toHaveBeenLastCalledWith(
			expect.objectContaining({
				dialogue: expect.objectContaining({ line: 'Stale response' })
			})
		);
	});

	it('discards story dialogue response when shop opens while request is in flight', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		let resolveDialogue: ((session: any) => void) | undefined;
		const storyClient = await import('$lib/game/story/client');
		vi.mocked(storyClient.getNpcStoryDialogue).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveDialogue = resolve;
				})
		);
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};

		scene.create({ mapId: 'item-shop' });
		Object.assign(phaserState.playerMarker, { x: 416, y: 320 });
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);

		// Open the shop before the story dialogue resolves
		sceneState.handleHudCommand({ type: 'open-shop', shopId: 'miras-item-shop' });
		emitHudStateSpy.mockClear();

		// Resolve with a valid-looking session — the stale guard should discard it
		resolveDialogue!({
			id: 'npc:mira:stale',
			npcId: null,
			speaker: 'Mira',
			lines: ['Stale response'],
			line: 'Stale response',
			lineIndex: 0,
			lineCount: 1,
			mode: 'conversation' as const,
			choices: [],
			completionIntent: null,
			canClose: true
		});
		await flushStoryDialogue();

		// The shop state should not have been overwritten by the stale dialogue
		expect(emitHudStateSpy).not.toHaveBeenLastCalledWith(
			expect.objectContaining({
				dialogue: expect.objectContaining({ line: 'Stale response' })
			})
		);
	});

	it('starts Borak dialogue after a silent empty-ground press', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(0, 16);

		expect(emitHudStateSpy).not.toHaveBeenCalled();

		Object.assign(phaserState.playerMarker, borakApproach);
		scene.update(16, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(32, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenCalledOnce();
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'Borak nearby',
				dialogue: expect.objectContaining({
					speaker: 'Borak',
					line: 'Not yet. A hunter does not walk into the lodge with empty hands.'
				})
			})
		);
	});

	it('freezes hero movement for the whole dialogue session', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			player: { x: number; y: number };
			facing: string;
		};

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, borakApproach);
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		// WASD reaches Phaser as raw window keydowns the DOM handler cannot
		// swallow — it must not walk the hero mid-conversation.
		Object.assign(phaserState.wasdKeys.left, { isDown: true });
		const xBefore = sceneState.player.x;
		const yBefore = sceneState.player.y;
		scene.update(32, 16);
		scene.update(48, 16);
		expect(sceneState.player.x).toBe(xBefore);
		expect(sceneState.player.y).toBe(yBefore);

		// Closing the dialogue resumes movement (facing flips even against a
		// wall, so it observes the unfreeze without depending on collision).
		sceneState.handleHudCommand({ type: 'dialogue-close' });
		Object.assign(phaserState.wasdKeys.left, { isDown: false });
		Object.assign(phaserState.wasdKeys.right, { isDown: true });
		scene.update(64, 16);
		expect(sceneState.facing).toBe('right');
		expect(sceneState.player.x).toBeGreaterThan(xBefore);
	});

	it('closes terminal dialogue when advance is pressed at the final line', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			facing: string;
		};
		const member = guildHallMap.ambientNpcs?.find(({ id }) => id === 'guild-hall-member-west');
		expect(member).toBeDefined();
		if (!member) return;

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, { x: member.x, y: member.y + 48 });
		sceneState.facing = 'up';
		emitHudStateSpy.mockClear();
		phaserState.interactKeys.e.justDown = true;
		scene.update(0, 16);
		await flushStoryDialogue();
		emitHudStateSpy.mockClear();

		sceneState.handleHudCommand({ type: 'dialogue-advance' });

		// Closing the terminal line clears the field status — no 'Dialogue
		// closed' toast.
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: '',
				dialogue: null
			})
		);
	});

	it('records talk objective progress as soon as the dialogue opens', async () => {
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			saves: {
				buildSaveState: () => {
					quests: {
						entries: Record<string, { currentObjectiveId: string }>;
						completedObjectives: Record<string, string[]>;
					};
				};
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

		expect(
			sceneState.saves.buildSaveState().quests.entries['prologue-proving-morning']
		).toMatchObject({
			currentObjectiveId: 'talk-to-drogg-door'
		});
		expect(
			sceneState.saves.buildSaveState().quests.completedObjectives['prologue-proving-morning']
		).toContain('talk-to-mott');
	});

	it('does not count a talk objective from a dialogue that resolves after walking away', async () => {
		const storyClient = await import('$lib/game/story/client');
		const actualClient =
			await vi.importActual<typeof import('$lib/game/story/client')>('$lib/game/story/client');
		const fixture = await import('$lib/game/story/browser-fixture');
		let release: (() => void) | undefined;
		vi.mocked(storyClient.getNpcStoryDialogue).mockImplementationOnce(async (request) => {
			await new Promise<void>((resolve) => {
				release = resolve;
			});
			return actualClient.getNpcStoryDialogueWithRuntime(request, { mode: 'browser', fixture });
		});
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			saves: {
				buildSaveState: () => {
					quests: {
						entries: Record<string, { currentObjectiveId: string }>;
						completedObjectives: Record<string, string[]>;
					};
				};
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

		Object.assign(phaserState.playerMarker, { x: 600, y: 160 });
		scene.update(32, 16);
		release!();
		await flushStoryDialogue();
		await flushStoryDialogue();

		expect(
			sceneState.saves.buildSaveState().quests.entries['prologue-proving-morning']
		).toMatchObject({
			currentObjectiveId: 'talk-to-mott'
		});
		expect(
			sceneState.saves.buildSaveState().quests.completedObjectives['prologue-proving-morning'] ?? []
		).not.toContain('talk-to-mott');
	});

	it('opens shops through dialogue choices', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, lodgeKeeperApproach);
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();
		emitHudStateSpy.mockClear();

		const sceneState = scene as unknown as { handleHudCommand: (command: HudCommand) => void };
		sceneState.handleHudCommand({ type: 'dialogue-choose', choiceId: 'shop' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				shop: expect.objectContaining({ shopId: 'guild-quartermaster' })
			})
		);
	});

	it('reporting to Borak finishes the proving morning and starts the first trial', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			saves: {
				buildSaveState: () => ReturnType<typeof createMorningSaveState>;
			};
		};
		const save = createMorningSaveState();

		scene.create({
			saveState: {
				...save,
				mapId: 'guild-hall',
				player: { ...save.player, ...borakApproach },
				quests: questStateAt('report-to-borak')
			}
		});
		Object.assign(phaserState.playerMarker, borakApproach);
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		const built = sceneState.saves.buildSaveState();
		expect(built.quests.entries['prologue-proving-morning']?.status).toBe('completed');
		expect(built.quests.entries['prologue-trial-tracks']).toMatchObject({
			status: 'active',
			currentObjectiveId: 'meet-lirra-forest'
		});
		expect(built.wallet.coins).toBe(save.wallet.coins + 10);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				dialogue: expect.objectContaining({ npcId: 'borak', speaker: 'Borak' }),
				quests: expect.objectContaining({
					main: expect.objectContaining({ questId: 'prologue-trial-tracks' }),
					completed: [
						expect.objectContaining({ questId: 'prologue-dream-hunt' }),
						expect.objectContaining({ questId: 'prologue-proving-morning' })
					]
				})
			})
		);
	});

	it('starts nearby guild shopkeeper dialogue when an interact key is pressed', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, lodgeKeeperApproach);
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenCalledOnce();
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'Lodge Keeper nearby',
				dialogue: expect.objectContaining({
					speaker: 'Lodge Keeper',
					choices: expect.arrayContaining([expect.objectContaining({ id: 'shop' })])
				})
			})
		);
	});

	it('starts villager flavor dialogue when an interact key is pressed', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const storyClient = await import('$lib/game/story/client');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const lynnApproach = VILLAGE_INTERIOR_LAYOUTS['villager-house-1'].npcApproaches.lynn.approach;

		scene.create({ mapId: villagerHouse1Map.id });
		Object.assign(phaserState.playerMarker, lynnApproach);
		scene.update(0, 16);
		emitHudStateSpy.mockClear();
		Object.assign(phaserState.interactKeys.e, { justDown: true });
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(storyClient.getNpcStoryDialogue).toHaveBeenCalledWith(
			expect.objectContaining({
				npcId: 'villager-lynn',
				mapId: 'villager-house-1',
				locale: 'en'
			})
		);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'Lynn nearby',
				dialogue: expect.objectContaining({
					speaker: 'Lynn',
					line: "The proving hunt is today, isn't it? Good luck, Grik. Bring back something with more meat than bone."
				})
			})
		);
	});

	it('shows shop out-of-reach feedback from stale out-of-range shopkeeper dialogue', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};

		scene.create({ mapId: 'item-shop' });
		Object.assign(phaserState.playerMarker, { x: 416, y: 320 });
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		Object.assign(phaserState.playerMarker, { x: 64, y: 64 });
		scene.update(32, 16);
		emitHudStateSpy.mockClear();

		sceneState.handleHudCommand({ type: 'dialogue-choose', choiceId: 'shop' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'No shop nearby',
				nearbyShop: null,
				shop: null,
				dialogue: expect.objectContaining({
					speaker: 'Shop',
					line: 'Shop out of reach.'
				})
			})
		);
	});

	it('starts nearby shopkeeper dialogue when an interact key is pressed', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'item-shop' });
		Object.assign(phaserState.playerMarker, { x: 416, y: 320 });
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.space.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'Mira nearby',
				dialogue: expect.objectContaining({
					speaker: 'Mira',
					choices: expect.arrayContaining([expect.objectContaining({ id: 'shop' })])
				})
			})
		);
	});

	it('walks up to the forge counter, advances Oren’s first-quest objective, and opens the Sundrop Forge shop', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createMorningSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			saves: {
				buildSaveState: () => ReturnType<typeof createMorningSaveState>;
			};
			dialogue: {
				session: { speaker: string; npcId: string | null } | null;
			};
		};
		const oren = { x: 448, y: 416 };
		// 12px player radius + 36px interaction radius + Oren's 17px npc-pack body.
		const interactionReach =
			PLAYER_COLLISION_RADIUS + NPC_INTERACTION_RADIUS + NPC_PACK_COLLISION_RADIUS;
		// The spec requires the reachable stop to leave at least this much reach spare.
		const minimumInteractionMargin = 12;
		const save = createMorningSaveState();

		scene.create({
			saveState: {
				...save,
				mapId: 'blacksmith-interior',
				player: { ...save.player, x: 448, y: 576, facing: 'up' },
				quests: questStateAt('collect-practice-spear')
			}
		});
		expect(scene.add.image).toHaveBeenCalledWith(oren.x, oren.y, 'npc-pack', 'woodcutterNpc');
		expect({ x: phaserState.playerMarker.x, y: phaserState.playerMarker.y }).toEqual({
			x: 448,
			y: 576
		});

		// Out-of-range control: the normal spawn is 160px from Oren, so "Oren nearby"
		// must stay off unless the interaction reach is globally relaxed.
		expect(Math.abs(576 - oren.y)).toBeGreaterThan(interactionReach);
		scene.update(0, 16);
		expect(emitHudStateSpy).not.toHaveBeenCalledWith(
			expect.objectContaining({ status: 'Oren nearby' })
		);
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();
		expect(sceneState.dialogue.session).toBeNull();

		// Hold north from the normal spawn. Each 17ms frame moves 4.08px; the old 18px
		// counter stopped Grik at ~482.16 (66.16px from Oren), outside the 65px reach.
		const frameDeltaMs = 17;
		const movementStepPx = (240 * frameDeltaMs) / 1000;
		const northSteps: number[] = [];
		phaserState.cursorKeys.up.isDown = true;
		let elapsed = 0;
		let previousY = phaserState.playerMarker.y;
		for (let frame = 0; frame < 64; frame += 1) {
			elapsed += frameDeltaMs;
			scene.update(elapsed, frameDeltaMs);
			const y = phaserState.playerMarker.y;
			if (y === previousY) break;
			northSteps.push(previousY - y);
			previousY = y;
		}
		phaserState.cursorKeys.up.isDown = false;

		expect(northSteps.length).toBeGreaterThan(20);
		// Every step is a full frame except the last, which is clamped at the counter edge.
		expect(northSteps.every((step) => step <= movementStepPx + 1e-6)).toBe(true);

		const counter = VILLAGE_INTERIOR_LAYOUTS['blacksmith-interior'].propCollisions.serviceCounter;
		const counterBottom = counter.y + counter.height;
		const stopped = { x: phaserState.playerMarker.x, y: phaserState.playerMarker.y };
		const stoppedDistance = Math.hypot(stopped.x - oren.x, stopped.y - oren.y);

		// Stopped square in front of the counter (the old 18px core stopped at 482.16,
		// one grid cell lower), within reach with margin to spare.
		expect(stopped.x).toBe(oren.x);
		expect(interactionReach - stoppedDistance).toBeGreaterThanOrEqual(minimumInteractionMargin);
		// The body edge may clip at most 5px into the painted counter.
		expect(stopped.y).toBeGreaterThanOrEqual(counterBottom + PLAYER_COLLISION_RADIUS - 5);
		expect(stopped.y).toBeLessThanOrEqual(counterBottom + 24);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Oren nearby' })
		);

		phaserState.interactKeys.e.justDown = true;
		scene.update(elapsed + 16, 16);
		await flushStoryDialogue();

		// The customer-side walk-up reaches Oren, and talking records the first quest's
		// Oren objective, handing the next objective to Mira.
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'Oren nearby',
				dialogue: expect.objectContaining({
					speaker: 'Oren',
					line: "Borak's boy! Your father paid for this a week ago and made me swear not to tell you."
				})
			})
		);
		const questsAfterWalkUp = sceneState.saves.buildSaveState().quests;
		expect(questsAfterWalkUp.entries['prologue-proving-morning']).toMatchObject({
			currentObjectiveId: 'collect-herb-pouch'
		});
		expect(questsAfterWalkUp.completedObjectives['prologue-proving-morning']).toContain(
			'collect-practice-spear'
		);

		// With the objective done, advancing through Oren's 5 protected lines ends
		// the story talk, and the same counter position gets the everyday shop branch.
		for (let line = 0; line < 5; line += 1) {
			sceneState.handleHudCommand({ type: 'dialogue-advance' });
		}
		// The interact key is dead for a moment after a talk ends.
		scene.update(elapsed + 332, 300);
		phaserState.interactKeys.e.justDown = true;
		scene.update(elapsed + 348, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'Oren nearby',
				dialogue: expect.objectContaining({
					speaker: 'Oren',
					line: "Steel for those who can pay, advice for those who can't. Today, the advice is free.",
					choices: expect.arrayContaining([expect.objectContaining({ id: 'shop', label: 'Shop' })])
				})
			})
		);

		sceneState.handleHudCommand({ type: 'dialogue-choose', choiceId: 'shop' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				shop: expect.objectContaining({ shopId: 'sundrop-forge' })
			})
		);
	});

	it('consumes multiple interact key edges in the same frame as one interaction', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, lodgeKeeperApproach);
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		phaserState.interactKeys.space.justDown = true;
		phaserState.interactKeys.enter.justDown = true;
		scene.update(16, 16);
		scene.update(32, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenCalledOnce();
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'Lodge Keeper nearby',
				dialogue: expect.objectContaining({
					speaker: 'Lodge Keeper',
					choices: expect.arrayContaining([expect.objectContaining({ id: 'shop' })])
				})
			})
		);
	});

	it('stays silent when Enter is pressed away from NPCs', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.enter.justDown = true;
		scene.update(16, 16);

		expect(emitHudStateSpy).not.toHaveBeenCalled();
	});

	it.each(['storyEffectRunning', 'heroDefeated'] as const)(
		'drains interact presses while %s is active so they do not fire on resume',
		async (blocker) => {
			const events = await import('$lib/game/ui-bridge/events');
			const storyClient = await import('$lib/game/story/client');
			const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
			const { WorldScene } = await import('./WorldScene');
			const scene = new WorldScene();
			const sceneState = scene as unknown as {
				story: {
					storyEffectRunning: boolean;
				};
				heroDefeated: boolean;
				dialogue: {
					session: unknown;
				};
			};

			scene.create({ mapId: 'guild-hall' });
			Object.assign(phaserState.playerMarker, lodgeKeeperApproach);
			scene.update(0, 16);
			emitHudStateSpy.mockClear();

			// `storyEffectRunning` lives on the story module, `heroDefeated` on the scene itself.
			const setBlocker = (active: boolean) => {
				if (blocker === 'storyEffectRunning') sceneState.story.storyEffectRunning = active;
				else sceneState.heroDefeated = active;
			};

			setBlocker(true);
			phaserState.interactKeys.e.justDown = true;
			scene.update(16, 16);

			setBlocker(false);
			scene.update(32, 16);
			await flushStoryDialogue();

			expect(storyClient.getNpcStoryDialogue).not.toHaveBeenCalled();
			expect(emitHudStateSpy).not.toHaveBeenCalled();
			expect(sceneState.dialogue.session).toBeNull();
		}
	);

	it('targets the faced NPC and its dialogue when two NPCs share the range', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const storyClient = await import('$lib/game/story/client');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as { facing: string };

		scene.create({ mapId: 'hero-house' });
		Object.assign(phaserState.playerMarker, { x: 160, y: 400 });
		scene.update(0, 16);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Old Mott nearby' })
		);

		sceneState.facing = 'down';
		scene.update(16, 16);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Tikka nearby' })
		);

		emitHudStateSpy.mockClear();
		phaserState.interactKeys.e.justDown = true;
		scene.update(32, 16);
		await flushStoryDialogue();

		expect(storyClient.getNpcStoryDialogue).toHaveBeenCalledWith(
			expect.objectContaining({ npcId: 'tikka-home', mapId: 'hero-house', locale: 'en' })
		);
	});

	it('selects the input-faced NPC and refreshes the hint in the same frame E lands', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const storyClient = await import('$lib/game/story/client');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'hero-house' });
		Object.assign(phaserState.playerMarker, { x: 160, y: 400 });
		scene.update(0, 16);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Old Mott nearby' })
		);

		phaserState.wasdKeys.down.isDown = true;
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenCalledWith(
			expect.objectContaining({ status: 'Tikka nearby' })
		);
		expect(storyClient.getNpcStoryDialogue).toHaveBeenCalledWith(
			expect.objectContaining({ npcId: 'tikka-home', mapId: 'hero-house', locale: 'en' })
		);
	});

	it('clears a stale nearby status once when the hero leaves NPC range', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, borakApproach);
		scene.update(0, 16);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Borak nearby' })
		);

		emitHudStateSpy.mockClear();
		Object.assign(phaserState.playerMarker, { ...guildHallMap.spawn });
		scene.update(16, 16);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(expect.objectContaining({ status: '' }));

		emitHudStateSpy.mockClear();
		scene.update(32, 16);

		expect(emitHudStateSpy).not.toHaveBeenCalled();
	});

	it('keeps E truthful after the hero leaves NPC range instead of opening stale dialogue', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const storyClient = await import('$lib/game/story/client');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, borakApproach);
		scene.update(0, 16);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'Borak nearby' })
		);

		Object.assign(phaserState.playerMarker, { ...guildHallMap.spawn });
		scene.update(16, 16);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(expect.objectContaining({ status: '' }));

		emitHudStateSpy.mockClear();
		phaserState.interactKeys.e.justDown = true;
		scene.update(32, 16);
		await flushStoryDialogue();

		expect(storyClient.getNpcStoryDialogue).not.toHaveBeenCalled();
		expect(emitHudStateSpy).not.toHaveBeenCalled();
	});

	it('never offers a story-gated NPC as nearby, even on a repeat press', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const storyClient = await import('$lib/game/story/client');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as { dialogue: { session: unknown } };

		scene.create({ mapId: 'hero-house' });
		Object.assign(phaserState.playerMarker, { x: 408, y: 448 });
		scene.update(0, 16);

		expect(emitHudStateSpy).not.toHaveBeenCalledWith(
			expect.objectContaining({ status: 'Borak nearby' })
		);

		emitHudStateSpy.mockClear();
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(storyClient.getNpcStoryDialogue).not.toHaveBeenCalled();
		expect(emitHudStateSpy).not.toHaveBeenCalled();
		expect(sceneState.dialogue.session).toBeNull();

		emitHudStateSpy.mockClear();
		phaserState.interactKeys.e.justDown = true;
		scene.update(32, 16);
		await flushStoryDialogue();

		expect(storyClient.getNpcStoryDialogue).not.toHaveBeenCalled();
		expect(emitHudStateSpy).not.toHaveBeenCalled();
	});

	it('keeps a meaningful non-proximity status when the hero leaves NPC range', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
			hud: {
				lastPublishedStatus: unknown;
			};
		};

		scene.create({ mapId: 'guild-hall' });
		Object.assign(phaserState.playerMarker, borakApproach);
		scene.update(0, 16);
		sceneState.handleHudCommand({ type: 'heal' });

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'No heal charges left' })
		);

		emitHudStateSpy.mockClear();
		Object.assign(phaserState.playerMarker, { ...guildHallMap.spawn });
		scene.update(16, 16);

		// Only what is in reach changes; the status stays as it was.
		expect(emitHudStateSpy).toHaveBeenCalledTimes(1);
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: 'No heal charges left', inReach: null })
		);
		// The retained descriptor still identifies the non-proximity status.
		expect(sceneState.hud.lastPublishedStatus).toEqual({ key: 'status.noHealCharges', params: {} });
	});

	it('stays silent facing away, then shows the busy fallback beside an ambient villager', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const storyClient = await import('$lib/game/story/client');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as { facing: string };
		const customer = itemShopMap.ambientNpcs?.find(({ id }) => id === 'item-shop-customer');
		expect(customer).toBeDefined();
		if (!customer) return;

		scene.create({ mapId: 'item-shop' });
		Object.assign(phaserState.playerMarker, { x: customer.x, y: customer.y + 48 });
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		// Facing away from the ambient NPC requires facing, so pressing E stays silent
		sceneState.facing = 'down';
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).not.toHaveBeenCalled();

		// Facing the ambient NPC triggers their busy dialogue
		emitHudStateSpy.mockClear();
		sceneState.facing = 'up';
		phaserState.interactKeys.e.justDown = true;
		scene.update(32, 16);
		await flushStoryDialogue();

		expect(storyClient.getNpcStoryDialogue).not.toHaveBeenCalled();
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'They have nothing to say',
				dialogue: expect.objectContaining({
					speaker: 'Traveler',
					line: 'They have nothing to say.'
				})
			})
		);

		// Subsequent update while remaining in outer reach (distance 48 > 40, within 40 + npcRadius) preserves status
		emitHudStateSpy.mockClear();
		scene.update(40, 16);
		expect(emitHudStateSpy).not.toHaveBeenCalled();

		// Leaving the ambient NPC's reach clears the status
		emitHudStateSpy.mockClear();
		Object.assign(phaserState.playerMarker, { x: 50, y: 50 });
		scene.update(48, 16);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: ''
			})
		);
	});

	it('stays silent when E is pressed on genuinely empty ground', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, openGround);
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).not.toHaveBeenCalled();
	});

	it('keeps the ambient busy line when E faces an ambient NPC', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as { facing: string };
		const customer = itemShopMap.ambientNpcs?.find(({ id }) => id === 'item-shop-customer');
		expect(customer).toBeDefined();
		if (!customer) return;

		scene.create({ mapId: 'item-shop' });
		Object.assign(phaserState.playerMarker, { x: customer.x, y: customer.y + 48 });
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		sceneState.facing = 'up';
		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'They have nothing to say',
				dialogue: expect.objectContaining({
					speaker: 'Traveler',
					line: 'They have nothing to say.'
				})
			})
		);
	});

	const southGateHero = { x: 5_392, y: 8_688 };

	it('reports the way barred — and no dialogue — when E faces a sealed gate', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as { facing: string };

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, southGateHero);
		sceneState.facing = 'down';
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		const publish = emitHudStateSpy.mock.calls.at(-1)?.[0] as
			| { dialogue?: { speaker?: string } | null; status?: string }
			| undefined;
		expect(publish?.dialogue ?? null).toBeNull();
		expect(publish?.status).toMatch(/barred/i);
	});

	const silverpineGateHero = { x: 6_064, y: 1_840 };

	it('reports the way barred when E faces Silverpine’s sealed rows', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as { facing: string };

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, silverpineGateHero);
		sceneState.facing = 'up';
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		const publish = emitHudStateSpy.mock.calls.at(-1)?.[0] as
			| { dialogue?: { speaker?: string } | null; status?: string }
			| undefined;
		expect(publish?.dialogue ?? null).toBeNull();
		expect(publish?.status).toMatch(/barred/i);
	});

	it('stays silent when E faces an ordinary rock blocker beside the gate', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as { facing: string };

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, silverpineGateHero);
		sceneState.facing = 'left';
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).not.toHaveBeenCalled();
	});

	it('stays silent when E faces an ordinary palisade blocker', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as { facing: string };

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, { x: 187 * 32 + 16, y: 215 * 32 + 16 });
		sceneState.facing = 'down';
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).not.toHaveBeenCalled();
	});

	it('drops an E edge pressed while paused instead of firing it after resume', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			facing: string;
			handleHudCommand: (command: HudCommand) => void;
		};
		const customer = itemShopMap.ambientNpcs?.find(({ id }) => id === 'item-shop-customer');
		expect(customer).toBeDefined();
		if (!customer) return;

		scene.create({ mapId: 'item-shop' });
		Object.assign(phaserState.playerMarker, { x: customer.x, y: customer.y + 48 });
		sceneState.facing = 'up';
		scene.update(0, 16);

		sceneState.handleHudCommand({ type: 'pause-game' });
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);

		sceneState.handleHudCommand({ type: 'resume-game' });
		scene.update(32, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).not.toHaveBeenCalled();

		emitHudStateSpy.mockClear();
		phaserState.interactKeys.e.justDown = true;
		scene.update(48, 16);
		await flushStoryDialogue();

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				status: 'They have nothing to say',
				dialogue: expect.objectContaining({
					speaker: 'Traveler',
					line: 'They have nothing to say.'
				})
			})
		);
	});

	it('localizes the ambient busy fallback for Japanese', async () => {
		localeState.activeLocale = 'ja';
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const customer = itemShopMap.ambientNpcs?.find(({ id }) => id === 'item-shop-customer');
		expect(customer).toBeDefined();
		if (!customer) return;

		scene.create({ mapId: 'item-shop' });
		Object.assign(phaserState.playerMarker, { x: customer.x, y: customer.y + 48 });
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

	it('reads the nearest discovery when overlapping markers share the range', async () => {
		registerSceneSupportTestMap();
		maps['scene-support-test']!.discoveries = [
			{
				id: 'overlap-near-discovery',
				x: 120,
				y: 96,
				labelKey: 'content.maps.discoveries.wildwood-cave-danger.label',
				descriptionKey: 'content.maps.discoveries.wildwood-cave-danger.description'
			},
			{
				id: 'overlap-far-discovery',
				x: 96,
				y: 170,
				labelKey: 'content.maps.discoveries.witchwood-poison-warning.label',
				descriptionKey: 'content.maps.discoveries.witchwood-poison-warning.description'
			}
		];
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as { facing: string };

		scene.create({ mapId: 'scene-support-test' });
		Object.assign(phaserState.playerMarker, { x: 96, y: 96 });
		sceneState.facing = 'down';
		scene.update(0, 16);
		emitHudStateSpy.mockClear();

		phaserState.interactKeys.e.justDown = true;
		scene.update(16, 16);

		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({
				dialogue: expect.objectContaining({
					speaker: 'Cave Warning',
					line: 'Claw-scarred bark. Something denned in the Whispering Cave does not sleep.'
				})
			})
		);
	});

	it.each([
		{
			mapId: 'item-shop',
			x: 416,
			y: 320,
			nearbyShop: {
				shopId: 'miras-item-shop',
				name: "Mira's Herb Hut",
				merchantName: 'Mira',
				description: 'Herbs and remedies for the hunt.',
				bustPath: '/game/assets/heroic-ui/busts/shopkeeper.png'
			}
		},
		{
			mapId: 'guild-hall',
			...lodgeKeeperApproach,
			nearbyShop: {
				shopId: 'guild-quartermaster',
				name: 'Lodge Stores',
				merchantName: 'Lodge Keeper',
				description: "Hunting gear from the lodge's stores.",
				bustPath: '/game/assets/heroic-ui/busts/quartermaster.png'
			}
		}
	])(
		'publishes nearby shop metadata for $nearbyShop.shopId',
		async ({ mapId, x, y, nearbyShop }) => {
			const events = await import('$lib/game/ui-bridge/events');
			const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
			const { WorldScene } = await import('./WorldScene');
			const scene = new WorldScene();

			scene.create({ mapId });
			emitHudStateSpy.mockClear();
			Object.assign(phaserState.playerMarker, { x, y });

			scene.update(0, 16);

			expect(emitHudStateSpy).toHaveBeenLastCalledWith(
				expect.objectContaining({
					nearbyShop
				})
			);
		}
	);
});
