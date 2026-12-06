import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { HudCommand } from '$lib/game/ui-bridge/events';
import { overworldMap } from '$lib/game/content/maps/overworld/map';
import { overworldDoorArrival } from '$lib/game/content/maps/overworld/places';
import { anchorPoint } from '$lib/game/content/maps/overworld/world';
import { phaserState } from './test-harness/phaser-mock';
import {
	setUpWorldScene,
	tearDownWorldScene,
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

// The first Wildwood wolf pack stands on the east trail; open path runs west of it to the bridge.
const wolvesMouth = anchorPoint('wildwood-wolves-mouth');
// Just east of the pack, inside its engagement range.
const wolvesMouthApproach = { x: wolvesMouth.x + 32, y: wolvesMouth.y };
const boarKingHome = anchorPoint('silverpine-boar-king');
// The Boar King's pocket with the Silverpine wolves above it already cleared.
const boarKingFlags = {
	clearedEncounters: ['silverpine-wolves-falls', 'silverpine-wolves-terrace'],
	clearedEncounterUnitCounts: {},
	collectedPickups: [],
	resolvedEncounterDrops: {}
};

/** The start data of a battle: the encounter's fields sit under `payload`. */
function battlePayload(fields: Record<string, unknown>) {
	return expect.objectContaining({ payload: expect.objectContaining(fields) });
}

describe('WorldScene', () => {
	beforeEach(setUpWorldScene);
	afterEach(tearDownWorldScene);

	it('starts SnareBattleScene when the hero engages an uncleared field encounter', async () => {
		const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = createNewSaveState();

		try {
			scene.create({
				saveState: {
					...save,
					mapId: 'overworld',
					player: { ...save.player, hp: 12, facing: 'down' },
					inventory: {
						stacks: save.inventory.stacks,
						equipment: ['ruin-blade', 'stone-mail']
					},
					equipment: {
						...save.equipment,
						weapon: 'ruin-blade',
						body: 'stone-mail'
					}
				}
			});
			Object.assign(phaserState.playerMarker, wolvesMouthApproach);

			scene.update(0, 16);

			expect(scene.scene.start).toHaveBeenCalledWith(
				SnareBattleScene.key,
				battlePayload({
					saveState: expect.objectContaining({
						mapId: 'overworld',
						player: expect.objectContaining({ ...wolvesMouthApproach, facing: 'down' }),
						flags: expect.objectContaining({ clearedEncounters: [] })
					}),
					sourceMapId: 'overworld',
					sourceEncounterId: 'wildwood-wolves-mouth',
					sourceEnemyId: 'forest-wolf',
					enemyCount: 2,
					hero: { hp: 12, maxHp: 26, attack: 5, defense: 1 }
				})
			);
		} finally {
			randomSpy.mockRestore();
		}
	});

	it('returns Grik to his own position and facing when a battle starts', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = createNewSaveState();

		scene.create({
			saveState: {
				...save,
				mapId: 'overworld',
				player: { ...save.player, facing: 'left' }
			}
		});
		Object.assign(phaserState.playerMarker, wolvesMouthApproach);

		scene.update(0, 16);

		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({
				saveState: expect.objectContaining({
					mapId: 'overworld',
					player: expect.objectContaining({ ...wolvesMouthApproach, facing: 'left' })
				})
			})
		);
	});

	it('does not start SnareBattleScene for cleared or already defeated encounters', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const save = createNewSaveState();
		const clearedScene = new WorldScene();
		clearedScene.create({
			saveState: {
				...save,
				mapId: 'overworld',
				flags: {
					...save.flags,
					clearedEncounters: ['wildwood-wolves-mouth']
				}
			}
		});
		Object.assign(phaserState.playerMarker, wolvesMouthApproach);

		clearedScene.update(0, 16);

		expect(clearedScene.scene.start).not.toHaveBeenCalled();

		phaserState.reset();
		const defeatedScene = new WorldScene();
		const defeatedState = defeatedScene as unknown as {
			encounters: {
				enemies: Array<{ defeated: boolean; hp: number }>;
			};
		};
		defeatedScene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, wolvesMouthApproach);
		Object.assign(defeatedState.encounters.enemies[0]!, { defeated: true, hp: 0 });

		defeatedScene.update(0, 16);

		expect(defeatedScene.scene.start).not.toHaveBeenCalled();
	});

	it('applies a returned battle victory before rendering the source encounter', async () => {
		const storage = await import('$lib/game/save/storage');
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const storedSaves: string[] = [];
		const memoryStorage = {
			getItem: vi.fn(() => null),
			removeItem: vi.fn(),
			setItem: vi.fn((_key: string, value: string) => {
				storedSaves.push(value);
			})
		};
		// The new contract: Grik returns to where he stood when the fight
		// started (just east of the pack), not an enemy-home offset.
		const saveState = {
			...createNewSaveState(),
			mapId: 'overworld',
			player: { ...createNewSaveState().player, ...wolvesMouthApproach, facing: 'down' as const },
			wallet: { coins: 0 }
		};
		const scene = new WorldScene();

		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({
				saveState,
				reason: 'battle-result',
				battleResult: {
					outcome: 'victory',
					sourceMapId: 'overworld',
					sourceEncounterId: 'wildwood-wolves-mouth',
					sourceEnemyId: 'forest-wolf',
					finalHeroHp: 16,
					inventory: saveState.inventory,
					defeatedUnits: [
						{
							unitId: 'wildwood-wolves-mouth:unit:0',
							unitIndex: 0,
							enemyId: 'forest-wolf',
							xpReward: 4,
							coinReward: 4,
							drops: []
						},
						{
							unitId: 'wildwood-wolves-mouth:unit:1',
							unitIndex: 1,
							enemyId: 'forest-wolf',
							xpReward: 4,
							coinReward: 4,
							drops: []
						}
					]
				}
			});
			// Battle-result autosave lands after the first render (Phaser RENDER event, thumbnail timing).
			scene.events.emit('render');

			const builtSave = (
				scene as unknown as {
					saves: { buildSaveState: () => ReturnType<typeof createNewSaveState> };
				}
			).saves.buildSaveState();
			expect(builtSave.flags.clearedEncounters).toEqual(['wildwood-wolves-mouth']);
			expect(builtSave.player).toMatchObject({
				x: wolvesMouthApproach.x,
				y: wolvesMouthApproach.y,
				facing: 'down',
				hp: 20
			});
			expect(builtSave.player.xp).toBe(8);
			expect(builtSave.wallet.coins).toBe(8);
			expect(phaserState.enemyMarker.setVisible).toHaveBeenCalledWith(false);
			const envelope = JSON.parse(storedSaves.at(-1)!) as {
				version: number;
				slots: Array<{ kind: string; state: Record<string, unknown> } | null>;
			};
			expect(envelope.slots[0]?.kind).toBe('autosave');
			expect(envelope.slots[0]?.state).toMatchObject({
				flags: expect.objectContaining({ clearedEncounters: ['wildwood-wolves-mouth'] }),
				player: expect.objectContaining({
					x: wolvesMouthApproach.x,
					y: wolvesMouthApproach.y,
					hp: 20
				}),
				mapExploration: expect.objectContaining({
					overworld: expect.arrayContaining(['52,53'])
				}),
				wallet: { coins: 8 }
			});
			expect(memoryStorage.setItem).toHaveBeenCalledTimes(1);
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	it('waits for the player to leave and re-enter a cleared transition after battle', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const save = {
			...createNewSaveState(),
			mapId: 'ruins-threshold',
			player: { ...createNewSaveState().player, x: 256, y: 3_200, facing: 'right' as const }
		};
		const scene = new WorldScene();

		scene.create({
			saveState: save,
			reason: 'battle-result',
			battleResult: {
				outcome: 'victory',
				sourceMapId: 'ruins-threshold',
				sourceEncounterId: 'threshold-crawlers',
				sourceEnemyId: 'tunnel-crawler',
				finalHeroHp: 12,
				inventory: save.inventory,
				defeatedUnits: []
			}
		});
		scene.update(0, 16);
		expect(scene.scene.restart).not.toHaveBeenCalled();

		Object.assign(phaserState.playerMarker, { x: 356, y: 3_200 });
		scene.update(16, 16);
		expect(scene.scene.restart).not.toHaveBeenCalled();

		Object.assign(phaserState.playerMarker, { x: 256, y: 3_200 });
		scene.update(32, 16);
		expect(scene.scene.restart).toHaveBeenCalledWith({
			reason: 'transition',
			saveState: expect.objectContaining({ mapId: 'overworld' })
		});
	});

	it.each([
		{
			description: 'inside authored rect, outside circle',
			start: { x: 408, y: 688 }
		},
		{
			description: 'inside circle, outside authored rect',
			start: { x: 448, y: 665 }
		}
	])(
		'holds a wide doorway after battle until the player leaves the whole union zone ($description)',
		async ({ start }) => {
			const { createNewSaveState } = await import('$lib/game/save/save-state');
			const { WorldScene } = await import('./WorldScene');
			const { blacksmithInteriorMap } = await import('$lib/game/content/maps');

			const encounter = {
				id: 'forge-skirmish',
				x: 448,
				y: 448,
				enemyId: 'tunnel-crawler'
			};
			const previousEncounters = blacksmithInteriorMap.encounters;
			blacksmithInteriorMap.encounters = [encounter];

			try {
				const save = {
					...createNewSaveState(),
					mapId: 'blacksmith-interior',
					player: { ...createNewSaveState().player, ...start }
				};
				const scene = new WorldScene();

				scene.create({
					saveState: save,
					reason: 'battle-result',
					battleResult: {
						outcome: 'victory',
						sourceMapId: 'blacksmith-interior',
						sourceEncounterId: encounter.id,
						sourceEnemyId: encounter.enemyId,
						finalHeroHp: 12,
						inventory: save.inventory,
						defeatedUnits: []
					}
				});
				scene.update(0, 16);
				// Still inside the union zone: re-entering the doorway stays suppressed.
				expect(scene.scene.restart).not.toHaveBeenCalled();

				// Moving to the other part of the union zone before leaving must keep suppression active.
				const alternateInZone = start.x === 408 ? { x: 448, y: 665 } : { x: 408, y: 688 };
				Object.assign(phaserState.playerMarker, alternateInZone);
				scene.update(16, 16);
				expect(scene.scene.restart).not.toHaveBeenCalled();

				// Step clear of both the rect and the circle — the suppression clears without firing.
				Object.assign(phaserState.playerMarker, { x: 448, y: 640 });
				scene.update(32, 16);
				expect(scene.scene.restart).not.toHaveBeenCalled();

				// Re-entering now fires the same wide-exit arrival as a plain exit.
				Object.assign(phaserState.playerMarker, { x: 408, y: 688 });
				scene.update(48, 16);
				expect(scene.scene.restart).toHaveBeenCalledWith({
					reason: 'transition',
					saveState: expect.objectContaining({
						mapId: 'overworld',
						player: expect.objectContaining(overworldDoorArrival('blacksmith-interior'))
					})
				});
			} finally {
				blacksmithInteriorMap.encounters = previousEncounters;
			}
		}
	);

	it('ignores battle summary dismissal commands when no battle is active', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};

		scene.create({ mapId: 'overworld' });
		emitHudStateSpy.mockClear();

		sceneState.handleHudCommand({ type: 'dismiss-battle-summary' });

		expect(scene.scene.restart).not.toHaveBeenCalled();
		expect(emitHudStateSpy).not.toHaveBeenCalled();
	});

	it('applies a returned battle defeat at the Shrine spawn without clearing the encounter', async () => {
		const storage = await import('$lib/game/save/storage');
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const storedSaves: string[] = [];
		const memoryStorage = {
			getItem: vi.fn(() => null),
			removeItem: vi.fn(),
			setItem: vi.fn((_key: string, value: string) => {
				storedSaves.push(value);
			})
		};
		const saveState = {
			...createNewSaveState(),
			mapId: 'ruins-threshold',
			wallet: { coins: 9 },
			player: {
				...createNewSaveState().player,
				x: 512,
				y: 3_200,
				facing: 'right' as const,
				hp: 6
			}
		};
		const scene = new WorldScene();

		storage.setSaveStorage(memoryStorage);
		try {
			scene.create({
				saveState,
				reason: 'battle-result',
				battleResult: {
					outcome: 'defeat',
					sourceMapId: 'ruins-threshold',
					sourceEncounterId: 'threshold-slime-west',
					sourceEnemyId: 'forest-wolf',
					finalHeroHp: 0,
					inventory: saveState.inventory,
					defeatedUnits: []
				}
			});
			// Battle-result autosave lands after the first render (Phaser RENDER event, thumbnail timing).
			scene.events.emit('render');

			const builtSave = (
				scene as unknown as {
					saves: { buildSaveState: () => ReturnType<typeof createNewSaveState> };
				}
			).saves.buildSaveState();
			expect(builtSave.mapId).toBe('shrine-of-aurora-interior');
			// Full effective HP for a fresh level-1, unequipped hero.
			expect(builtSave.player).toMatchObject({ hp: 20, x: 512, y: 784, facing: 'up' });
			expect(builtSave.wallet.coins).toBe(9);
			expect(builtSave.flags.clearedEncounters).toEqual([]);
			const envelope = JSON.parse(storedSaves.at(-1)!) as {
				version: number;
				slots: Array<{ kind: string; state: Record<string, unknown> } | null>;
			};
			expect(envelope.slots[0]?.kind).toBe('autosave');
			expect(envelope.slots[0]?.state).toMatchObject({
				mapId: 'shrine-of-aurora-interior',
				flags: expect.objectContaining({ clearedEncounters: [] }),
				player: expect.objectContaining({ hp: 20, x: 512, y: 784, facing: 'up' }),
				wallet: { coins: 9 }
			});
		} finally {
			storage.setSaveStorage(undefined);
		}
	});

	it('starts battle instead of resolving a lethal world contact hit', async () => {
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			run: {
				playerProgress: { level: number; xp: number; hp: number; attack: number };
			};
		};

		scene.create({ mapId: 'ruins-core' });
		sceneState.run.playerProgress = { level: 1, xp: 0, hp: 1, attack: 3 };
		Object.assign(phaserState.playerMarker, { x: 2_912, y: 3_200 });
		phaserState.cursorKeys.right.isDown = true;

		scene.update(500, 16);

		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({
				sourceMapId: 'ruins-core',
				sourceEncounterId: 'core-crawlers',
				sourceEnemyId: 'tunnel-crawler'
			})
		);
		expect(phaserState.playerMarker.play).not.toHaveBeenCalledWith('hero-dead', false);
		expect(sceneState.run.playerProgress.hp).toBe(1);
	});

	it('resumes a zero HP save as dead and keeps movement stopped', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({
			saveState: {
				...createNewSaveState(),
				player: {
					...createNewSaveState().player,
					hp: 0
				}
			}
		});
		const xAfterCreate = phaserState.playerMarker.x;
		phaserState.cursorKeys.right.isDown = true;

		scene.update(1_000, 1_000);

		expect(phaserState.playerMarker.play).toHaveBeenCalledWith('hero-dead', false);
		expect(phaserState.playerMarker.x).toBe(xAfterCreate);
	});

	it('does not draw a square placeholder for the hero attack', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, wolvesMouthApproach);

		scene.update(0, 16);

		expect(scene.add.rectangle).not.toHaveBeenCalledWith(
			expect.any(Number),
			expect.any(Number),
			18,
			18,
			0xfff0a8,
			0.82
		);
	});

	it('does not play world hit impact when battle starts from a field encounter', async () => {
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, wolvesMouthApproach);
		phaserState.enemyMarker.setTint.mockClear();
		phaserState.enemyMarker.clearTint.mockClear();

		scene.update(0, 16);

		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({ sourceEncounterId: 'wildwood-wolves-mouth' })
		);
		expect(scene.add.arc).not.toHaveBeenCalled();
		expect(phaserState.enemyMarker.setTint).not.toHaveBeenCalledWith(0xfff0a8);
		expect(phaserState.enemyMarker.clearTint).not.toHaveBeenCalled();
	});

	it('starts battle instead of applying melee XP in WorldScene', async () => {
		const progression = await import('$lib/game/core/progression');
		const applyExperienceGainSpy = vi.spyOn(progression, 'applyExperienceGain');
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ hp: number; x: number }>;
			};
			run: {
				playerProgress: { level: number; xp: number };
			};
		};

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, wolvesMouthApproach);
		sceneState.encounters.enemies[0]!.hp = 3;

		scene.update(0, 16);

		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({ sourceEncounterId: 'wildwood-wolves-mouth' })
		);
		expect(applyExperienceGainSpy).not.toHaveBeenCalled();
		expect(sceneState.encounters.enemies[0]!.hp).toBe(3);
		expect(sceneState.run.playerProgress).toMatchObject({ level: 1, xp: 0 });
		expect(phaserState.enemyMarker.play).not.toHaveBeenCalledWith('forestWolf-dead', false);
	});

	it('plays enemy walk while chasing and starts battle at contact', async () => {
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ x: number; y: number; attackCooldownUntil: number }>;
			};
		};

		scene.create({ mapId: 'ruins-core' });
		phaserState.enemyMarker.play.mockClear();
		Object.assign(phaserState.playerMarker, { x: 2_800, y: 3_200 });

		scene.update(0, 1000);

		expect(phaserState.enemyMarker.play).toHaveBeenCalledWith('tunnelCrawler-walk', true);

		phaserState.enemyMarker.play.mockClear();
		Object.assign(phaserState.playerMarker, {
			x: sceneState.encounters.enemies[0]!.x,
			y: sceneState.encounters.enemies[0]!.y
		});
		sceneState.encounters.enemies[0]!.attackCooldownUntil = 0;
		scene.update(500, 16);

		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({
				sourceEncounterId: 'core-crawlers',
				sourceEnemyId: 'tunnel-crawler'
			})
		);
		expect(phaserState.enemyMarker.play).not.toHaveBeenCalledWith('tunnelCrawler-attack', false);
	});

	it('starts battle before enemy contact hit impact is resolved', async () => {
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ attackCooldownUntil: number }>;
			};
		};

		scene.create({ mapId: 'ruins-core' });
		Object.assign(phaserState.playerMarker, { x: 2_880, y: 3_200 });
		sceneState.encounters.enemies[0]!.attackCooldownUntil = 0;
		phaserState.playerMarker.setTint.mockClear();
		phaserState.playerMarker.clearTint.mockClear();

		scene.update(500, 16);

		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({ sourceEncounterId: 'core-crawlers' })
		);
		expect(phaserState.playerMarker.setTint).not.toHaveBeenCalledWith(0xfff0a8);
		expect(phaserState.playerMarker.clearTint).not.toHaveBeenCalled();
	});

	it('starts battle when an enemy moves into encounter range during behavior update', async () => {
		registerSceneSupportTestMap();
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			run: {
				playerProgress: { hp: number };
			};
		};

		scene.create({ mapId: 'scene-support-test' });
		Object.assign(phaserState.playerMarker, { x: 240, y: 320 });

		scene.update(500, 10_000);

		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({
				sourceMapId: 'scene-support-test',
				sourceEncounterId: 'scene-support-slime',
				sourceEnemyId: 'forest-wolf'
			})
		);
		expect(sceneState.run.playerProgress.hp).toBe(20);
		expect(phaserState.enemyMarker.play).not.toHaveBeenCalledWith('forestWolf-attack', false);
	});

	it('moves enemies toward a readable melee distance before battle engagement', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ x: number; y: number }>;
			};
			run: {
				playerProgress: { hp: number };
			};
		};

		scene.create({ mapId: 'ruins-core' });
		Object.assign(phaserState.playerMarker, { x: 2_688, y: 3_200 });

		scene.update(0, 10_000);

		expect(sceneState.encounters.enemies[0]!.x).toBeLessThan(2_880);
		expect(sceneState.encounters.enemies[0]!.x).toBeGreaterThan(2_768);
		expect(sceneState.encounters.enemies[0]!.y).toBe(3_200);
		expect(sceneState.run.playerProgress.hp).toBe(20);
		expect(scene.scene.start).not.toHaveBeenCalled();
	});

	it('hides encounter art and health bars after a returned battle victory', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = { ...createNewSaveState(), mapId: 'overworld' };

		scene.create({
			saveState: save,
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

		expect(phaserState.enemyMarker.setVisible).toHaveBeenCalledWith(false);
		expect(phaserState.enemyHealthBarBg.setVisible).toHaveBeenCalledWith(false);
		expect(phaserState.enemyHealthBarFill.setVisible).toHaveBeenCalledWith(false);
	});

	it('applies returned battle drops and saves resolved drops', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			saves: {
				buildSaveState: () => {
					inventory: { stacks: Array<{ itemId: string; quantity: number }> };
					flags: {
						resolvedEncounterDrops: Record<string, Array<{ itemId: string; quantity: number }>>;
					};
				};
			};
		};
		const save = createNewSaveState();

		scene.create({
			saveState: save,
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
						drops: [{ itemId: 'field-potion', quantity: 1 }]
					}
				]
			}
		});

		expect(sceneState.saves.buildSaveState()).toMatchObject({
			inventory: { stacks: [{ itemId: 'field-potion', quantity: 1 }] },
			flags: {
				resolvedEncounterDrops: {
					'wildwood-wolves-mouth': [{ itemId: 'field-potion', quantity: 1 }]
				}
			}
		});
	});

	it('uses returned battle drops without rerolling loaded encounter drops', async () => {
		const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			saves: {
				buildSaveState: () => {
					inventory: { stacks: Array<{ itemId: string; quantity: number }> };
					flags: {
						resolvedEncounterDrops: Record<string, Array<{ itemId: string; quantity: number }>>;
					};
				};
			};
		};

		try {
			const save = createNewSaveState();
			scene.create({
				saveState: {
					...save,
					mapId: 'overworld',
					flags: {
						clearedEncounters: [],
						clearedEncounterUnitCounts: {},
						collectedPickups: [],
						resolvedEncounterDrops: {
							'wildwood-wolves-mouth': [{ itemId: 'greater-field-potion', quantity: 1 }]
						}
					},
					inventory: {
						stacks: [],
						equipment: ['training-sword']
					}
				},
				reason: 'battle-result',
				battleResult: {
					outcome: 'victory',
					sourceMapId: 'overworld',
					sourceEncounterId: 'wildwood-wolves-mouth',
					sourceEnemyId: 'forest-wolf',
					finalHeroHp: 20,
					inventory: { stacks: [], equipment: ['training-sword'] },
					defeatedUnits: [
						{
							unitId: 'wildwood-wolves-mouth:unit:0',
							unitIndex: 0,
							enemyId: 'forest-wolf',
							xpReward: 4,
							coinReward: 4,
							drops: [{ itemId: 'field-potion', quantity: 1 }]
						}
					]
				}
			});

			expect(randomSpy).not.toHaveBeenCalled();
			expect(sceneState.saves.buildSaveState()).toMatchObject({
				inventory: { stacks: [{ itemId: 'field-potion', quantity: 1 }] },
				flags: {
					resolvedEncounterDrops: {
						'wildwood-wolves-mouth': [{ itemId: 'field-potion', quantity: 1 }]
					}
				}
			});
		} finally {
			randomSpy.mockRestore();
		}
	});

	it('starts battle in range without manual input and leaves world enemy HP unchanged', async () => {
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ hp: number }>;
			};
		};

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, wolvesMouthApproach);

		scene.update(0, 16);

		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({ sourceEncounterId: 'wildwood-wolves-mouth' })
		);
		expect(sceneState.encounters.enemies[0]!.hp).toBe(10);
	});

	it('does not start battle before the engagement cooldown elapses', async () => {
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			encounters: {
				playerAttackCooldownUntil: number;
			};
		};

		scene.create({ mapId: 'overworld' });
		Object.assign(phaserState.playerMarker, wolvesMouthApproach);
		sceneState.encounters.playerAttackCooldownUntil = 500;

		scene.update(0, 16);
		scene.update(200, 16);
		scene.update(400, 16);

		expect(scene.scene.start).not.toHaveBeenCalled();

		scene.update(500, 16);

		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({ sourceEncounterId: 'wildwood-wolves-mouth' })
		);
	});

	it('applies returned battle XP after level 2 without throwing', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			saves: {
				buildSaveState: () => ReturnType<typeof createNewSaveState>;
			};
		};
		const save = createNewSaveState();

		expect(() =>
			scene.create({
				saveState: {
					...save,
					player: { ...save.player, level: 2, xp: 5, hp: 24, attack: 4 }
				},
				reason: 'battle-result',
				battleResult: {
					outcome: 'victory',
					sourceMapId: 'overworld',
					sourceEncounterId: 'wildwood-wolves-mouth',
					sourceEnemyId: 'forest-wolf',
					finalHeroHp: 24,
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
			})
		).not.toThrow();
		expect(sceneState.saves.buildSaveState().player).toMatchObject({
			level: 2,
			xp: 9,
			hp: 24,
			attack: 4
		});
	});

	it('a returned Boar King victory completes the third trial and moves Grik home', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			saves: {
				buildSaveState: () => ReturnType<typeof createNewSaveState>;
			};
		};
		const save = createNewSaveState();
		const play = vi.fn();
		Object.assign(scene, {
			sound: { play, add: vi.fn(() => ({ play: vi.fn(), destroy: vi.fn() })) },
			cache: { audio: { exists: (key: string) => key === 'quest-complete' } }
		});

		scene.create({
			saveState: {
				...save,
				mapId: 'overworld',
				quests: questStateAt('defeat-boar-king')
			},
			reason: 'battle-result',
			battleResult: {
				outcome: 'victory',
				sourceMapId: 'overworld',
				sourceEncounterId: 'boar-king',
				sourceEnemyId: 'boar-king',
				finalHeroHp: 20,
				inventory: save.inventory,
				defeatedUnits: [
					{
						unitId: 'boar-king:unit:0',
						unitIndex: 0,
						enemyId: 'boar-king',
						xpReward: 20,
						coinReward: 30,
						drops: []
					}
				]
			}
		});

		const built = sceneState.saves.buildSaveState();
		expect(play).toHaveBeenCalledWith('quest-complete', expect.anything());
		expect(built.quests.entries['prologue-trial-boar-king']?.status).toBe('completed');
		expect(built.quests.entries['prologue-hunters-name']).toMatchObject({
			status: 'active',
			currentObjectiveId: 'report-boar-king'
		});
		// Enemy XP plus the trial's reward, granted once.
		expect(built.player.xp).toBe(30);
		expect(built.wallet.coins).toBe(save.wallet.coins + 30);
		// The felled scene and the walk home to the lodge are queued, in order.
		expect(built.quests.pendingEffects).toEqual([
			{ type: 'play-scene', sceneId: 'prologue.boar-king-felled' },
			{ type: 'move-player', mapId: 'guild-hall', x: 800, y: 200, facing: 'up' }
		]);
	});

	it('plays the quest-complete cue for a scripted captain loss that completes the raid', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			saves: {
				buildSaveState: () => ReturnType<typeof createNewSaveState>;
			};
		};
		const save = createNewSaveState();
		const play = vi.fn();
		Object.assign(scene, {
			sound: { play, add: vi.fn(() => ({ play: vi.fn(), destroy: vi.fn() })) },
			cache: { audio: { exists: (key: string) => key === 'quest-complete' } }
		});

		scene.create({
			saveState: {
				...save,
				mapId: 'overworld',
				quests: questStateAt('charge-the-captain')
			},
			reason: 'battle-result',
			battleResult: {
				outcome: 'defeat',
				sourceMapId: 'overworld',
				sourceEncounterId: 'sun-crest-captain',
				sourceEnemyId: 'sun-crest-captain',
				finalHeroHp: 0,
				inventory: save.inventory,
				defeatedUnits: []
			}
		});

		// The scripted loss reports no summary, but it completed the raid: the
		// reward cue must sound exactly like a summarized completion.
		expect(play).toHaveBeenCalledWith('quest-complete', expect.anything());
		const built = sceneState.saves.buildSaveState();
		expect(built.quests.entries['prologue-raid']?.status).toBe('completed');
	});

	it('keeps Wildwood wolves inside their forest combat pockets while chasing', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ id: string; x: number; y: number; movementMode: string }>;
			};
		};

		scene.create({ mapId: overworldMap.id });
		Object.assign(phaserState.playerMarker, { x: wolvesMouth.x - 116, y: wolvesMouth.y });

		scene.update(0, 1_000);

		const boundsByEncounterId = new Map(
			(overworldMap.combatBounds ?? []).flatMap((bounds) =>
				bounds.encounterIds.map((encounterId) => [encounterId, bounds])
			)
		);
		for (const enemy of sceneState.encounters.enemies) {
			const combatBounds = boundsByEncounterId.get(enemy.id)!;
			expect(enemy.x).toBeGreaterThanOrEqual(combatBounds.x - combatBounds.width / 2);
			expect(enemy.x).toBeLessThanOrEqual(combatBounds.x + combatBounds.width / 2);
			expect(enemy.y).toBeGreaterThanOrEqual(combatBounds.y - combatBounds.height / 2);
			expect(enemy.y).toBeLessThanOrEqual(combatBounds.y + combatBounds.height / 2);
		}
		expect(sceneState.encounters.enemies[0]!.movementMode).toBe('chase');
	});

	it('keeps an engaged Wildwood wolf chasing inside the forest pocket leash beyond aggro range', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ x: number; y: number; movementMode: string }>;
			};
		};

		scene.create({ mapId: 'overworld' });
		Object.assign(sceneState.encounters.enemies[0]!, {
			x: wolvesMouth.x + 60,
			y: wolvesMouth.y,
			movementMode: 'chase'
		});
		Object.assign(phaserState.playerMarker, { x: wolvesMouth.x - 260, y: wolvesMouth.y });
		const startX = sceneState.encounters.enemies[0]!.x;

		scene.update(0, 1_000);

		expect(sceneState.encounters.enemies[0]!.movementMode).toBe('chase');
		expect(sceneState.encounters.enemies[0]!.x).toBeLessThan(startX);
	});

	it('returns Wildwood wolves home after the hero leaves the forest combat pocket', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{
					x: number;
					y: number;
					homeX: number;
					homeY: number;
					movementMode: string;
				}>;
			};
		};

		scene.create({ mapId: overworldMap.id });
		Object.assign(phaserState.playerMarker, { x: wolvesMouth.x - 116, y: wolvesMouth.y });
		scene.update(0, 1_000);

		const chasedX = sceneState.encounters.enemies[0]!.x;
		Object.assign(phaserState.playerMarker, { x: wolvesMouth.x - 600, y: wolvesMouth.y });
		scene.update(1_000, 1_000);

		expect(sceneState.encounters.enemies[0]!.movementMode).toBe('return');
		expect(sceneState.encounters.enemies[0]!.x).toBeGreaterThan(chasedX);
		expect(sceneState.encounters.enemies[0]!.x).toBeLessThanOrEqual(
			sceneState.encounters.enemies[0]!.homeX
		);
		expect(sceneState.encounters.enemies[0]!.y).toBe(sceneState.encounters.enemies[0]!.homeY);
	});

	it('prevents returning Wildwood wolves from attacking after the hero leaves the forest pocket', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ x: number; y: number; movementMode: string }>;
			};
			run: {
				playerProgress: { hp: number };
			};
		};

		scene.create({ mapId: 'overworld' });
		Object.assign(sceneState.encounters.enemies[0]!, {
			x: wolvesMouth.x - 560,
			y: wolvesMouth.y,
			movementMode: 'chase'
		});
		Object.assign(phaserState.playerMarker, { x: wolvesMouth.x - 700, y: wolvesMouth.y });
		const hpBeforeReturn = sceneState.run.playerProgress.hp;

		scene.update(1_000, 16);

		expect(sceneState.encounters.enemies[0]!.movementMode).toBe('return');
		expect(sceneState.run.playerProgress.hp).toBe(hpBeforeReturn);
	});

	it('keeps tunnel crawlers on the direct chase behavior', async () => {
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ x: number; movementMode: string }>;
			};
		};

		scene.create({ mapId: 'ruins-threshold' });
		Object.assign(phaserState.playerMarker, { x: 512, y: 3_200 });

		scene.update(0, 1_000);

		expect(sceneState.encounters.enemies[0]!.x).toBeLessThan(3_200);
		expect(sceneState.encounters.enemies[0]!.movementMode).toBe('chase');
	});

	it('bosses chase before battle', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ id: string; x: number }>;
			};
			run: {
				playerProgress: { hp: number };
			};
		};

		scene.create({
			saveState: {
				...createNewSaveState(),
				mapId: 'overworld',
				flags: boarKingFlags,
				quests: questStateAt('defeat-boar-king')
			}
		});
		Object.assign(phaserState.playerMarker, { x: boarKingHome.x - 192, y: boarKingHome.y });

		scene.update(0, 1000);

		const boarKing = sceneState.encounters.enemies.find(({ id }) => id === 'boar-king')!;
		expect(boarKing.x).toBeLessThan(boarKingHome.x);
		expect(sceneState.run.playerProgress.hp).toBe(20);
		expect(scene.scene.start).not.toHaveBeenCalled();
	});

	it('starts SnareBattleScene instead of damaging the boss with one opening engagement', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ id: string; hp: number; defeated: boolean }>;
			};
		};

		scene.create({
			saveState: {
				...createNewSaveState(),
				mapId: 'overworld',
				flags: boarKingFlags,
				quests: questStateAt('defeat-boar-king')
			}
		});
		Object.assign(phaserState.playerMarker, boarKingHome);

		scene.update(0, 16);

		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({
				sourceMapId: 'overworld',
				sourceEncounterId: 'boar-king',
				sourceEnemyId: 'boar-king',
				enemyCount: 1
			})
		);
		expect(sceneState.encounters.enemies.find(({ id }) => id === 'boar-king')).toMatchObject({
			hp: 80,
			defeated: false
		});
	});

	it('keeps a fled bounded pack disengaged until the player leaves its acquisition zone', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = {
			...createNewSaveState(),
			mapId: 'overworld',
			player: {
				...createNewSaveState().player,
				x: boarKingHome.x,
				y: boarKingHome.y + 60,
				facing: 'down' as const
			},
			flags: boarKingFlags,
			quests: questStateAt('defeat-boar-king')
		};

		scene.create({
			saveState: save,
			reason: 'battle-result',
			battleResult: {
				outcome: 'fled',
				sourceMapId: 'overworld',
				sourceEncounterId: 'boar-king',
				sourceEnemyId: 'boar-king',
				finalHeroHp: 12,
				inventory: save.inventory,
				defeatedUnits: []
			},
			recentlyFled: { encounterId: 'boar-king' }
		});
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: expect.stringMatching(/leave.+return/i) })
		);
		Object.assign(phaserState.playerMarker, { x: boarKingHome.x, y: boarKingHome.y + 60 });
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ id: string; x: number; y: number; movementMode: string }>;
				recentlyFled: { encounterId: string } | null;
			};
		};

		// Grik stays put, in battle range and inside the pocket: five seconds on,
		// the Boar King neither restarts the fight nor closes the distance.
		for (let time = 250; time <= 5_000; time += 250) {
			scene.update(time, 250);
		}
		expect(scene.scene.start).not.toHaveBeenCalledWith(SnareBattleScene.key, expect.anything());
		const boarKing = sceneState.encounters.enemies.find(({ id }) => id === 'boar-king')!;
		expect(boarKing.x).toBe(boarKingHome.x);
		expect(boarKing.y).toBe(boarKingHome.y);
		expect(boarKing.movementMode).toBe('idle');

		// Walking out of the acquisition zone (beyond the 360px leash) and back
		// after grace lifts the disengagement: the fight re-engages normally.
		Object.assign(phaserState.playerMarker, { x: boarKingHome.x + 480, y: boarKingHome.y });
		scene.update(5_050, 16);
		expect(scene.scene.start).not.toHaveBeenCalledWith(SnareBattleScene.key, expect.anything());

		Object.assign(phaserState.playerMarker, { x: boarKingHome.x, y: boarKingHome.y + 60 });
		scene.update(5_100, 16);
		expect(sceneState.encounters.recentlyFled).toBeNull();
		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({ sourceEncounterId: 'boar-king' })
		);

		// A plain map/scene reset clears the transient flee state: the same
		// standing player position re-engages immediately on the next create.
		scene.create({ saveState: { ...save }, reason: 'resume' });
		Object.assign(phaserState.playerMarker, { x: boarKingHome.x, y: boarKingHome.y + 60 });
		scene.update(0, 16);
		expect(scene.scene.start).toHaveBeenCalledTimes(2);
	});

	it('does not count an outside return as leaving the boar king’s acquisition zone', async () => {
		const events = await import('$lib/game/ui-bridge/events');
		const emitHudStateSpy = vi.spyOn(events, 'emitHudState');
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = {
			...createNewSaveState(),
			mapId: 'overworld',
			flags: boarKingFlags,
			quests: questStateAt('defeat-boar-king')
		};
		const outside = { x: boarKingHome.x - 256, y: boarKingHome.y };

		scene.create({
			saveState: { ...save, player: { ...save.player, ...outside, facing: 'right' } },
			reason: 'battle-result',
			battleResult: {
				outcome: 'fled',
				sourceMapId: 'overworld',
				sourceEncounterId: 'boar-king',
				sourceEnemyId: 'boar-king',
				finalHeroHp: 12,
				inventory: save.inventory,
				defeatedUnits: []
			},
			recentlyFled: { encounterId: 'boar-king' }
		});
		expect(emitHudStateSpy).toHaveBeenLastCalledWith(
			expect.objectContaining({ status: expect.stringMatching(/approach.+leave.+return/i) })
		);
		for (let time = 250; time <= 5_000; time += 250) {
			scene.update(time, 250);
		}
		phaserState.cursorKeys.right.isDown = true;
		for (let time = 5_250; time <= 7_250; time += 250) {
			scene.update(time, 250);
			expect(scene.scene.start).not.toHaveBeenCalledWith(SnareBattleScene.key, expect.anything());
		}
		expect(phaserState.playerMarker.x).toBeGreaterThan(boarKingHome.x + 200);

		phaserState.cursorKeys.right.isDown = false;
		phaserState.cursorKeys.left.isDown = true;
		for (let time = 7_500; time <= 9_500; time += 250) {
			scene.update(time, 250);
		}
		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({ sourceEncounterId: 'boar-king' })
		);
	});

	it('leaves other packs engaging and updating while the fled pack is protected', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { questStateAt } = await import('$lib/game/core/quests.fixtures');
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = {
			...createNewSaveState(),
			mapId: 'overworld',
			// The terrace pack above the clearing stays alive; only the falls pack
			// is cleared, so a second bounded pack shares the clearing's edge.
			flags: { ...boarKingFlags, clearedEncounters: ['silverpine-wolves-falls'] },
			quests: questStateAt('defeat-boar-king')
		};

		scene.create({
			saveState: {
				...save,
				player: { ...save.player, x: boarKingHome.x, y: boarKingHome.y - 20, facing: 'up' }
			},
			reason: 'battle-result',
			battleResult: {
				outcome: 'fled',
				sourceMapId: 'overworld',
				sourceEncounterId: 'boar-king',
				sourceEnemyId: 'boar-king',
				finalHeroHp: 12,
				inventory: save.inventory,
				defeatedUnits: []
			},
			recentlyFled: { encounterId: 'boar-king' }
		});
		// Inside both pockets: 20px from the protected Boar King, ~150px from a
		// wolf pulled toward the clearing (it spawns at its own anchor).
		Object.assign(phaserState.playerMarker, { x: boarKingHome.x, y: boarKingHome.y - 20 });
		for (let time = 250; time <= 4_000; time += 250) {
			scene.update(time, 250);
		}
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{
					id: string;
					x: number;
					y: number;
					movementMode: string;
					marker: { x: number; y: number };
				}>;
			};
		};
		const wolf = sceneState.encounters.enemies.find(
			({ id }) => id === 'silverpine-wolves-terrace'
		)!;
		wolf.x = boarKingHome.x - 112;
		wolf.y = boarKingHome.y - 120;
		wolf.marker.x = wolf.x;
		wolf.marker.y = wolf.y;

		// Past grace the protected pack idles while the unprotected wolf still
		// chases: one protected closest target must not skip other enemy updates.
		scene.update(5_000, 250);
		const boarKing = sceneState.encounters.enemies.find(({ id }) => id === 'boar-king')!;
		expect(boarKing.x).toBe(boarKingHome.x);
		expect(boarKing.y).toBe(boarKingHome.y);
		expect(wolf.y).toBeGreaterThan(boarKingHome.y - 120);
		expect(scene.scene.start).not.toHaveBeenCalledWith(SnareBattleScene.key, expect.anything());

		// The wolf closes in and starts its own battle; the fled pack stays out.
		for (let time = 5_250; time <= 6_000; time += 250) {
			scene.update(time, 250);
		}
		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({ sourceEncounterId: 'silverpine-wolves-terrace' })
		);
		expect(scene.scene.start).not.toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({ sourceEncounterId: 'boar-king' })
		);
	});

	it('shields an unbounded ruins pack for the grace window only', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = { ...createNewSaveState(), mapId: 'ruins-core' };

		scene.create({
			saveState: save,
			reason: 'battle-result',
			battleResult: {
				outcome: 'fled',
				sourceMapId: 'ruins-core',
				sourceEncounterId: 'core-crawlers',
				sourceEnemyId: 'tunnel-crawler',
				finalHeroHp: 12,
				inventory: save.inventory,
				defeatedUnits: []
			},
			recentlyFled: { encounterId: 'core-crawlers' }
		});
		// 100px south of the crawlers: outside battle range (62px), inside the
		// ruins' unrestricted chase.
		Object.assign(phaserState.playerMarker, { x: 2_880, y: 3_300 });
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ id: string; y: number; movementMode: string }>;
				recentlyFled: { encounterId: string } | null;
			};
		};

		// During grace the crawler neither chases nor attacks, even though the
		// unbounded canEnemyAttackPlayer policy is otherwise always true.
		for (let time = 250; time <= 3_750; time += 250) {
			scene.update(time, 250);
		}
		scene.update(3_999, 249);
		const crawler = sceneState.encounters.enemies.find(({ id }) => id === 'core-crawlers')!;
		expect(crawler.y).toBe(3_200);
		expect(crawler.movementMode).toBe('idle');
		expect(scene.scene.start).not.toHaveBeenCalledWith(SnareBattleScene.key, expect.anything());

		// Grace only: afterwards the crawler follows its existing unrestricted
		// chase policy and re-engages.
		scene.update(4_000, 1);
		expect(sceneState.encounters.recentlyFled).toBeNull();
		for (let time = 4_250; time <= 4_750; time += 250) {
			scene.update(time, 250);
		}
		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({ sourceEncounterId: 'core-crawlers' })
		);
	});

	it('never lets an in-range unbounded crawler attack during the flee grace', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = { ...createNewSaveState(), mapId: 'ruins-core' };

		scene.create({
			saveState: save,
			reason: 'battle-result',
			battleResult: {
				outcome: 'fled',
				sourceMapId: 'ruins-core',
				sourceEncounterId: 'core-crawlers',
				sourceEnemyId: 'tunnel-crawler',
				finalHeroHp: 12,
				inventory: save.inventory,
				defeatedUnits: []
			},
			recentlyFled: { encounterId: 'core-crawlers' }
		});
		const sceneState = scene as unknown as {
			encounters: {
				enemies: Array<{ id: string; x: number; y: number }>;
				canEnemyAttackPlayer: (enemy: { id: string; x: number; y: number }) => boolean;
			};
		};
		const crawler = sceneState.encounters.enemies.find(({ id }) => id === 'core-crawlers')!;
		// Inside the 62px attack range: the unbounded attack policy is otherwise
		// always true, so only the fled-pack guard can hold the hit back. The
		// scene-level chase test above can never reach this branch because a
		// protected enemy has no movement target.
		Object.assign(phaserState.playerMarker, { x: crawler.x, y: crawler.y + 40 });

		expect(sceneState.encounters.canEnemyAttackPlayer(crawler)).toBe(false);
		scene.update(3_999, 16);
		expect(scene.scene.start).not.toHaveBeenCalledWith(SnareBattleScene.key, expect.anything());
	});

	it('preserves the flee grace while the world is paused', async () => {
		const { createNewSaveState } = await import('$lib/game/save/save-state');
		const { SnareBattleScene } = await import('./SnareBattleScene');
		const { WorldScene } = await import('./WorldScene');
		const scene = new WorldScene();
		const save = {
			...createNewSaveState(),
			mapId: 'ruins-core',
			player: { ...createNewSaveState().player, x: 2_880, y: 3_240, facing: 'up' as const }
		};
		const sceneState = scene as unknown as {
			handleHudCommand: (command: HudCommand) => void;
		};

		scene.create({
			saveState: save,
			reason: 'battle-result',
			battleResult: {
				outcome: 'fled',
				sourceMapId: 'ruins-core',
				sourceEncounterId: 'core-crawlers',
				sourceEnemyId: 'tunnel-crawler',
				finalHeroHp: 12,
				inventory: save.inventory,
				defeatedUnits: []
			},
			recentlyFled: { encounterId: 'core-crawlers' }
		});
		scene.update(0, 16);
		sceneState.handleHudCommand({ type: 'pause-game' });
		scene.update(5_000, 16);
		sceneState.handleHudCommand({ type: 'resume-game' });
		scene.update(5_016, 16);
		expect(scene.scene.start).not.toHaveBeenCalledWith(SnareBattleScene.key, expect.anything());

		for (let time = 5_266; time <= 9_266; time += 250) {
			scene.update(time, 250);
		}
		expect(scene.scene.start).toHaveBeenCalledWith(
			SnareBattleScene.key,
			battlePayload({ sourceEncounterId: 'core-crawlers' })
		);
	});

	it.each(['story', 'dialogue'] as const)(
		'preserves the flee grace while %s holds the world',
		async (hold) => {
			const { buildDialogueFallback } = await import('$lib/game/core/dialogue');
			const { createNewSaveState } = await import('$lib/game/save/save-state');
			const { SnareBattleScene } = await import('./SnareBattleScene');
			const { WorldScene } = await import('./WorldScene');
			const scene = new WorldScene();
			const save = {
				...createNewSaveState(),
				mapId: 'ruins-core',
				player: { ...createNewSaveState().player, x: 2_880, y: 3_240, facing: 'up' as const }
			};
			const sceneState = scene as unknown as {
				story: {
					storyEffectRunning: boolean;
				};
				dialogue: {
					session: ReturnType<typeof buildDialogueFallback> | null;
				};
			};

			scene.create({
				saveState: save,
				reason: 'battle-result',
				battleResult: {
					outcome: 'fled',
					sourceMapId: 'ruins-core',
					sourceEncounterId: 'core-crawlers',
					sourceEnemyId: 'tunnel-crawler',
					finalHeroHp: 12,
					inventory: save.inventory,
					defeatedUnits: []
				},
				recentlyFled: { encounterId: 'core-crawlers' }
			});
			scene.update(0, 16);
			if (hold === 'story') {
				sceneState.story.storyEffectRunning = true;
			} else {
				sceneState.dialogue.session = buildDialogueFallback('Traveler', 'Wait');
			}
			scene.update(5_000, 16);
			sceneState.story.storyEffectRunning = false;
			sceneState.dialogue.session = null;
			scene.update(5_016, 16);
			expect(scene.scene.start).not.toHaveBeenCalledWith(SnareBattleScene.key, expect.anything());

			for (let time = 5_266; time <= 9_266; time += 250) {
				scene.update(time, 250);
			}
			expect(scene.scene.start).toHaveBeenCalledWith(
				SnareBattleScene.key,
				battlePayload({ sourceEncounterId: 'core-crawlers' })
			);
		}
	);
});
