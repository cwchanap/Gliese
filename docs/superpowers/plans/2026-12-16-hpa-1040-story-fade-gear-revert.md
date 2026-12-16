# HPA-1040 — Story-Fade Gear Revert Fix (Implementation Plan)

**Linear:** [HPA-1040 — Gear changed during a story fade reverts when Grik arrives](https://linear.app/cwchanap/issue/HPA-1040/gear-changed-during-a-story-fade-reverts-when-grik-arrives)
**Design Spec:** [2026-12-16-hpa-1040-story-fade-gear-revert-design.md](../specs/2026-12-16-hpa-1040-story-fade-gear-revert-design.md)
**Reviews addressed:** [plan review 1](https://github.com/cwchanap/Gliese/pull/99#pullrequestreview-6381093174); [plan review 2](https://github.com/cwchanap/Gliese/pull/99#pullrequestreview-6381247601)
**PR Scope:** Single PR containing the spec, plan, fix in `story.ts`, and regression test in `world-scene.story.test.ts`.

## Single-PR Implementation Plan

### Minimal Change Set

| File | Change |
| --- | --- |
| `src/lib/game/phaser/world/story.ts` | Move `const saveState = scene.saves.buildSaveState();` inside `arrive` in `WorldStory.runQuestEffect`. |
| `src/lib/game/phaser/scenes/world-scene.story.test.ts` | Add one scene test verifying an unequip during a `move-player` fade survives arrival and durable slot-0 autosave with HP equal to the new `maxHp`. |

No other source, test-harness, UI, save-schema, or Rust files need changes.

### Ordered Implementation Checklist

- [ ] **Step 1 — Write the failing fade-window regression test (RED)** in `src/lib/game/phaser/scenes/world-scene.story.test.ts`:
  1. Install `memoryStorage = createSlotCaptureStorage()` via `storage.setSaveStorage(memoryStorage)` (restoring `storage.setSaveStorage(undefined)` in `finally`) so the same test verifies durable slot-0 persistence across the fade and arrival.
  2. Seed a `WorldScene` on `'overworld'` with:
     - `traveler-vest` (`slot: 'body'`, `+4 maxHp`) in both `inventory.equipment` and `equipment.body` (equipped `maxHp = 24`, unequipped `maxHp = 20` at level 1).
     - Damaged starting HP (`player.hp = 10`) so the test distinguishes a real rest to the new `maxHp` (`20`) from retaining `10` or resting to the stale `24`.
     - `quests` seeded with `pendingEffects: [{ type: 'move-player', ...homeBedside }]` (using `homeBedside` from `$lib/game/content/player` and `questStateAt('report-boar-king')` from `$lib/game/core/quests.fixtures`).
  3. In the same `try / finally` block, temporarily attach `once` and `fadeOut` spies on `phaserState.mainCamera` to capture the `'camerafadeoutcomplete'` callback and delete/restore those properties in `finally` (leaving `phaser-mock.ts` unchanged for all other tests).
  4. Call `scene.update(0, 16)` to trigger `runQuestEffect`:
     - Assert `fadeOut` was called with `(STORY_FADE_MS, 0, 0, 0)`.
     - Assert `scene.scene.restart` has **not** been called yet.
     - Assert `sceneState.run.equipment.body === 'traveler-vest'` (proving the vest is still on when the fade starts).
  5. Dispatch `sceneState.handleHudCommand({ type: 'unequip-slot', slot: 'body' })` while the fade is held:
     - Before releasing the captured `'camerafadeoutcomplete'` callback, assert `sceneState.run.equipment.body === null` and `sceneState.run.playerProgress.hp === 10` (proving the unequip occurred inside the fade window before arrival rest).
  6. Invoke the captured `'camerafadeoutcomplete'` callback to complete the fade:
     - Assert `scene.scene.restart` was called once with `reason: 'story-move'`, destination coordinates matching `homeBedside`, `saveState.equipment.body === null`, and `saveState.player.hp === 20`.
  7. Reuse the arrival persistence pattern from `src/lib/game/phaser/scenes/world-scene.saves.test.ts:130–144`: pass the captured restart payload into a re-created arrival scene (`arrivalScene.create(restartPayload)`), emit `arrivalScene.events.emit('render')` so the `story-move` arrival autosave writes slot 0, and assert:
     - Live arrived scene: `run.equipment.body === null`, `run.playerProgress.hp === 20`, and `effectiveStats(run).maxHp === 20`.
     - Persisted autosave in slot 0 (`slots.loadSaveSlots(memoryStorage).slots[0]`): `kind === 'autosave'`, `state.mapId === 'hero-house'`, `state.equipment.body === null`, and `state.player.hp === 20`.
  8. Run `bun run test:unit -- --run src/lib/game/phaser/scenes/world-scene.story.test.ts` and confirm the new test fails on pre-fix code (because `restartPayload.saveState.equipment.body` reverts to `'traveler-vest'` and the arrival `render` autosave overwrites slot 0 with the reverted vest).

- [ ] **Step 2 — Apply the fix (GREEN)** in `src/lib/game/phaser/world/story.ts`:
  1. Move `const saveState = scene.saves.buildSaveState();` from line 272 into the body of `const arrive = () => { ... };` immediately before `scene.scene.restart(...)`.
  2. Re-run `bun run test:unit -- --run src/lib/game/phaser/scenes/world-scene.story.test.ts` and confirm all tests in the file pass.

- [ ] **Step 3 — Run automated checks**:
  - Always run locally (DVC-free):
    1. `bun run test:unit -- --run src/lib/game/phaser/scenes/world-scene.story.test.ts`
    2. `bun run check`
    3. `bun run lint`
    4. `bun run build`
  - Only when DVC assets are hydrated (`dvc status --json` prints `{}`; run `dvc pull -j 4` first if credentials are available; otherwise CI's hydrated `Unit Tests` and `Playwright E2E` jobs run them):
    5. `bun run test:unit -- --run`
    6. `bun run test:e2e`

## Automated Acceptance Criteria

> **Scope applicability:**
> - **UI changes:** None — no Svelte, CSS, layout, or visual asset changes; visual parity / mock-up comparison is not applicable.
> - **Backend changes:** None — `src-tauri/` Rust code is untouched.
> - **Multi-platform verification:** `src/lib/game/phaser/world/story.ts` is shared TypeScript runtime logic across macOS, Windows, and browser builds; single-platform verification against the Vitest and Playwright browser-preview suites is sufficient.
> - **Timing proof:** The captured `camerafadeoutcomplete` callback and `render` event in `world-scene.story.test.ts` deterministically prove fade-window timing and durable slot-0 arrival persistence.

An agent verifies acceptance end-to-end with zero human sign-off:

1. **Fade-window + durable arrival regression passes (Vitest, DVC-free):**
   - Run `bun run test:unit -- --run src/lib/game/phaser/scenes/world-scene.story.test.ts`.
   - Pass condition: All tests pass, including the new fade-window test proving:
     - `traveler-vest` is equipped when `fadeOut` starts,
     - `equipment.body === null` and `playerProgress.hp === 10` before `camerafadeoutcomplete` fires,
     - the `story-move` restart and recreated arrival scene hold `equipment.body === null` and `hp === effectiveStats(run).maxHp === 20`, and
     - after `render`, autosave slot 0 holds `mapId === 'hero-house'`, `equipment.body === null`, and `player.hp === 20`.
2. **Static and build gates pass (DVC-free):**
   - Run `bun run check`, `bun run lint`, and `bun run build`.
   - Pass condition: Every command exits with code `0`.
3. **Full unit and browser E2E suites pass when hydrated (local or CI):**
   - Precondition: `dvc status --json` prints `{}` (run `dvc pull -j 4` if unhydrated locally; in an unhydrated worktree without DVC access, rely on CI's hydrated `Unit Tests` and `Playwright E2E` jobs).
   - Run `bun run test:unit -- --run` and `bun run test:e2e` (single platform against built `dist/`).
   - Pass condition: All unit tests (including DVC asset checks) and Playwright E2E specs pass with zero failures.
