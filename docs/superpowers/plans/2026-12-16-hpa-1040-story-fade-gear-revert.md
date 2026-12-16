# HPA-1040 — Story-Fade Gear Revert Fix (Implementation Plan)

**Linear:** [HPA-1040 — Gear changed during a story fade reverts when Grik arrives](https://linear.app/cwchanap/issue/HPA-1040/gear-changed-during-a-story-fade-reverts-when-grik-arrives)
**Design Spec:** [2026-12-16-hpa-1040-story-fade-gear-revert-design.md](../specs/2026-12-16-hpa-1040-story-fade-gear-revert-design.md)
**PR Scope:** Single PR containing the spec, plan, fix in `story.ts`, and regression test in `world-scene.story.test.ts`.

## Single-PR Implementation Plan

### Minimal Change Set

| File | Change |
| --- | --- |
| `src/lib/game/phaser/world/story.ts` | Move `const saveState = scene.saves.buildSaveState();` inside `arrive` in `WorldStory.runQuestEffect`. |
| `src/lib/game/phaser/scenes/world-scene.story.test.ts` | Add one scene test verifying an unequip during a `move-player` fade survives arrival with HP equal to the new `maxHp`. |

No other source, test-harness, UI, save-schema, or Rust files need changes.

### Ordered Implementation Checklist

- [ ] **Step 1 — Write the failing fade-window regression test (RED)** in `src/lib/game/phaser/scenes/world-scene.story.test.ts`:
  1. Seed a `WorldScene` on `'overworld'` with:
     - `traveler-vest` (`slot: 'body'`, `+4 maxHp`) in both `inventory.equipment` and `equipment.body` (equipped `maxHp = 24`, unequipped `maxHp = 20` at level 1).
     - Damaged starting HP (`player.hp = 10`) so the test also verifies arrival rests HP to the new `maxHp` (`20`) rather than leaving HP at `10` or resting to the stale `24`.
     - `quests` seeded with `pendingEffects: [{ type: 'move-player', ...homeBedside }]` (using `homeBedside` from `$lib/game/content/player` and `questStateAt('report-boar-king')` from `$lib/game/core/quests.fixtures`).
  2. In a `try / finally` block, temporarily attach `once` and `fadeOut` spies on `phaserState.mainCamera` to capture the `'camerafadeoutcomplete'` callback and delete/restore those properties in `finally` (leaving `phaser-mock.ts` unchanged for all other tests).
  3. Call `scene.update(0, 16)` to trigger `runQuestEffect`:
     - Assert `fadeOut` was called with `(STORY_FADE_MS, 0, 0, 0)`.
     - Assert `scene.scene.restart` has **not** been called yet.
  4. Dispatch `sceneState.handleHudCommand({ type: 'unequip-slot', slot: 'body' })` while the fade is in progress.
  5. Invoke the captured `'camerafadeoutcomplete'` callback to complete the fade:
     - Assert `scene.scene.restart` was called once with `reason: 'story-move'`, destination coordinates matching `homeBedside`, `saveState.equipment.body === null`, and `saveState.player.hp === 20`.
  6. Pass the captured restart payload into `scene.create(restartPayload)` (matching the re-create pattern already used in `world-scene.story.test.ts`), and assert that after arrival:
     - `sceneState.run.equipment.body === null`.
     - `sceneState.run.playerProgress.hp === 20`.
     - `effectiveStats(sceneState.run).maxHp === 20`.
  7. Run `bun run test:unit -- --run src/lib/game/phaser/scenes/world-scene.story.test.ts` and confirm the new test fails on pre-fix code (because `restartPayload.saveState.equipment.body` reverts to `'traveler-vest'`).

- [ ] **Step 2 — Apply the fix (GREEN)** in `src/lib/game/phaser/world/story.ts`:
  1. Move `const saveState = scene.saves.buildSaveState();` from line 272 into the body of `const arrive = () => { ... };` immediately before `scene.scene.restart(...)`.
  2. Re-run `bun run test:unit -- --run src/lib/game/phaser/scenes/world-scene.story.test.ts` and confirm all tests in the file pass.

- [ ] **Step 3 — Run full automated checks**:
  1. `bun run test:unit -- --run`
  2. `bun run check`
  3. `bun run lint`
  4. `bun run build`
  5. `bun run test:e2e`

## E2E Acceptance Criteria (MCP)

> **Scope applicability:**
> - **UI changes:** None — no Svelte, CSS, layout, or visual asset changes; visual parity / mock-up comparison is not applicable.
> - **Backend changes:** None — `src-tauri/` Rust code is untouched.
> - **Multi-platform verification:** `src/lib/game/phaser/world/story.ts` is shared TypeScript runtime logic across macOS, Windows, and browser builds; single-platform verification against the browser preview build (`dist/` on `vite preview`) is sufficient.

An agent verifies acceptance end-to-end with zero human sign-off:

1. **Scene regression passes (Vitest):**
   - Run `bun run test:unit -- --run src/lib/game/phaser/scenes/world-scene.story.test.ts`.
   - Pass condition: All tests pass, including the new fade-window test proving `equipment.body === null` and `hp === effectiveStats(run).maxHp === 20` after arrival.
2. **Full unit, static, and build gates pass:**
   - Run `bun run test:unit -- --run`, `bun run check`, `bun run lint`, and `bun run build`.
   - Pass condition: Every command exits with code `0`.
3. **Browser E2E suite passes against built `dist/` (single platform):**
   - Run `bun run test:e2e`.
   - Pass condition: All Playwright E2E specs pass with zero failures.
4. **Live fade-window E2E check via Chrome DevTools MCP (single platform, `vite preview`):**
   - Start `bun run preview` (serving `dist/` on `http://localhost:4173`).
   - Using `chrome-devtools` MCP (`new_page` / `navigate_page` to `http://localhost:4173`, then `evaluate_script`):
     1. Seed `localStorage['gliese.saves.v1']` with a valid autosave slot 0 on `overworld` containing `traveler-vest` equipped in `body` (and in `inventory.equipment`), `player.hp = 10`, and `quests.pendingEffects = [{ type: 'move-player', mapId: 'hero-house', x: 160, y: 224, facing: 'down' }]`.
     2. Reload and click **Continue** (via `click`) to enter `WorldScene`, which immediately starts the 600 ms `move-player` fade.
     3. Immediately during the fade window (`< 250 ms` after entering `WorldScene`), dispatch `window.dispatchEvent(new CustomEvent('gliese:hud-command', { detail: { type: 'unequip-slot', slot: 'body' } }))` via `evaluate_script`.
     4. Wait until `gliese:hud-state` reports `mapId === 'hero-house'` (fade finished and arrival scene created and rendered).
     5. Inspect both the latest `gliese:hud-state` and `JSON.parse(localStorage.getItem('gliese.saves.v1')).slots[0].state` via `evaluate_script`, and check `list_console_messages` for errors.
   - Pass condition:
     - Arrived `mapId` is `'hero-house'`.
     - Autosave slot 0 `state.equipment.body === null`.
     - Autosave slot 0 `state.player.hp === 20` (equal to unequipped level-1 `maxHp`, not `10` and not `24`).
     - `list_console_messages` reports zero runtime errors.
