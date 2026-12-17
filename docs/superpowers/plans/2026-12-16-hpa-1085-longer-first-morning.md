# HPA-1085 — Longer First Morning at Home & Chapter Title Card (Implementation Plan)

**Linear:** [HPA-1085 — Longer first morning at home: about 10 minutes of family before the first errand, with a chapter title card](https://linear.app/cwchanap/issue/HPA-1085/longer-first-morning-at-home-about-10-minutes-of-family-before-the)
**Design Spec:** [2026-12-16-hpa-1085-longer-first-morning-design.md](../specs/2026-12-16-hpa-1085-longer-first-morning-design.md)
**Reviews addressed:** [plan review 1](https://github.com/cwchanap/Gliese/pull/101#pullrequestreview-6385853178)
**PR Scope:** Single PR delivering the expanded morning quest & story beats (all 3 locales + regenerated Rust & browser story catalogs), Sundrop/house placements & Drogg staging/gating, field-control-gated quest tracker pulse, control hint pill (Menu hint), chapter title card, `docs/stories/prologue.md` update, and full test coverage.

## Single-PR Implementation Plan

### Ordered Implementation Checklist

- [ ] **Step 1 — Update quest chain, map placements, anchors, busts, and i18n keys**
  1. In `src/lib/game/content/quests.ts`:
     - Extend `QuestEffect` with `| { type: 'show-chapter-title' }`.
     - Update `'prologue-proving-morning'` objectives in exact order:
       1. `put-on-hunting-gear` (`kind: 'inspect'`, `discoveryIds: ['home-gear-hooks']`)
       2. `read-father-desk` (`kind: 'inspect'`, `discoveryIds: ['home-father-desk']`)
       3. `eat-breakfast` (`kind: 'inspect'`, `discoveryIds: ['home-breakfast-table']`)
       4. `talk-to-mott` (existing, unchanged reward `ancestral-amulet`)
       5. `talk-to-drogg-door` (`kind: 'talk-to-npc'`, `npcIds: ['drogg-door']`, `onComplete: [scene('prologue.morning-narration'), { type: 'show-chapter-title' }]`)
       6. `collect-practice-spear`, `collect-herb-pouch`, `report-to-borak` (unchanged).
  2. In `src/lib/game/content/maps.ts`:
     - Add `home-gear-hooks` (`x: 176, y: 300, radius: 64`, `sceneId: 'prologue.home-gear-hooks'`, `activeDuring: { objectives: ['put-on-hunting-gear'] }`), `home-father-desk` (`x: 544, y: 208, radius: 72`, `sceneId: 'prologue.home-father-desk'`, `activeDuring: { objectives: ['read-father-desk'] }`), and `home-breakfast-table` (`x: 280, y: 432, radius: 72`, `sceneId: 'prologue.home-breakfast-table'`, `activeDuring: { objectives: ['eat-breakfast'] }`) to `heroHouseMap.discoveries`.
     - Add `hiddenDuring: { objectives: ['put-on-hunting-gear', 'read-father-desk', 'eat-breakfast', 'talk-to-mott', 'talk-to-drogg-door'] }` to `drogg-lodge` in `guildHallMap.npcs`.
  3. In `src/lib/game/content/maps/overworld/chunks/sundrop.ts`:
     - Add anchor `z: 'sundrop-drogg-home-door'` and replace `g,,,,,,` with `g,z,,,,` on row 43 (2 tiles east of `g`, zero-based col 13).
  4. In `src/lib/game/content/maps/overworld/prologue.ts`:
     - Add `storyNpc('drogg-door', 'sundrop-drogg-home-door', 'drogg', 'droggNpc', during('talk-to-drogg-door'))` to `prologuePlacements.npcs`.
  5. In `src/lib/game/content/heroic-ui.ts`:
     - Add `'drogg-door': bust('drogg')` to `DIALOGUE_BUSTS`.
  6. In `src/lib/game/i18n/messages/en.ts`, `zh-Hant.ts`, and `ja.ts`:
     - Add quest objective `description` + `progressLabel` for `put-on-hunting-gear`, `read-father-desk`, `eat-breakfast`, `talk-to-drogg-door`.
     - Add discovery labels for `home-gear-hooks`, `home-father-desk`, `home-breakfast-table`.
     - Add UI keys:
       - `ui.newBadge` (`'NEW'` in `en` and concise localized badge in `zh-Hant` / `ja`)
       - `ui.hints.menu` (`'Menu and journal'` + `zh-Hant` / `ja`)
       - `ui.chapterTitleKicker` (`'Prologue'` / `'序章'` / `'プロローグ'`)
       - `ui.chapterTitleHeading` (`'The Last Quiet Day'` / `'最後的寧靜之日'` / `'最後の静かな日'`)
       - `ui.chapterTitlePlace` (`'Sundrop, deep in the Wildwood'` / `'晴滴村，野林深處'` / `'野林の奥、サンドロップ'`).

- [ ] **Step 2 — Write story beats, translations, regenerate all story outputs, and update story doc**
  1. Follow `.agents/skills/gliese-story-writer/SKILL.md`: edit `story/beats/prologue/proving-morning.md` and mirror exact block order, line counts, and `[Name] ` prefixes in `story/translations/zh-Hant/beats/prologue/proving-morning.md` and `story/translations/ja/beats/prologue/proving-morning.md`:
     - Expand `prologue.opening` (~14 lines).
     - Add `prologue.home-gear-hooks` (~18 lines), `prologue.home-father-desk` (~18 lines), `prologue.home-breakfast-table` (~25 lines).
     - Expand `mott-hearth` `objective:talk-to-mott` (~25 lines, preserving all 6 existing amulet lines).
     - Rewrite `tikka-home`'s single `branch: quest:prologue-proving-morning` line (`proving-morning.md:45–51`) in all three locales so it reads naturally throughout the entire morning without directing Grik to Oren/Mira before breakfast (no extra branches).
     - Add `drogg-door` (`map: overworld`) `objective:talk-to-drogg-door` (~21 lines, jokes only, race challenge) and `branch: always` (1 line).
     - Add `prologue.morning-narration` (~4 lines).
     - Adjust line 1 of `drogg-lodge` (`quest:prologue-proving-morning`) so it follows the door talk.
     - Verify total morning line count sits within ~125 ±15% (106–144 lines), no single block exceeds 26 lines, **and `drogg-door` + `prologue.morning-narration` combined stay ≤ 26 lines**.
  2. Run `bun run story:check` from repo root to regenerate and stage all tracked story artifacts:
     - `src-tauri/src/story/reference.rs`
     - `src-tauri/src/story/generated.rs`
     - `src/lib/game/story/browser-catalog.generated.json` (checked by `story:check:strict` in `src-tauri/src/story/check.rs:148–164`)
     - the integration report.
  3. Update `docs/stories/prologue.md` (P1 section) to describe the expanded morning at home and chapter title card.

- [ ] **Step 3 — Wire `storyEffectPending`, departing NPC hiding, and `show-chapter-title` through save/bridge/Phaser**
  1. In `src/lib/game/save/save-state.ts`:
     - Bump `SAVE_STATE_VERSION` from `11` to `12`.
     - Accept `value.type === 'show-chapter-title'` in `isQuestEffect`.
  2. In `src/lib/game/ui-bridge/events.ts` and `src/lib/game/ui-bridge/store.ts`:
     - Add `storyEffectPending: boolean` to `HudState` (optional on `HudStatePayload`, defaulted to `false` in `emitHudState` and `createInitialHudState`).
     - Add `HUD_CHAPTER_TITLE_EVENT = 'gliese:chapter-title'`, `WindowEventMap` entry, `emitChapterTitle()`, and `onChapterTitle(listener)`.
     - Add `{ type: 'chapter-title-done' }` to `HudCommand` and export `notifyChapterTitleDone()`.
  3. In `src/lib/game/phaser/world/content.ts`, `dialogue.ts`, and `scenes/WorldScene.ts`:
     - Return `Map<string, Phaser.GameObjects.Image>` keyed by `npc.id` from `renderNpcs(scene, map)` and assign it to `this.dialogue.npcSprites` in `WorldScene.create()`.
     - In `NpcDialogue.end()`, build the set of live NPC ids from `this.scene.currentMap().npcs` and call `.setVisible(false)` on any sprite in `this.npcSprites` no longer active—so `drogg-door` disappears from the canvas as soon as his talk ends, before `prologue.morning-narration` and `show-chapter-title`.
  4. In `src/lib/game/phaser/world/hud.ts`, `story.ts`, and `hud-commands.ts`:
     - Populate `storyEffectPending: scene.story.effectPending` in `WorldHud.publish`.
     - Track `private chapterTitleRunning = false` on `WorldStory`.
     - In `runQuestEffect`: handle `effect.type === 'show-chapter-title'` by setting `chapterTitleRunning = true`, calling `playSfx(scene, 'title-card')`, persisting consumption via `void scene.saves.writeAutosave(scene.saves.buildSaveState())`, and calling `emitChapterTitle()`.
     - Add `finishChapterTitle()` on `WorldStory` to clear `chapterTitleRunning` and `storyEffectRunning` when active and call `scene.hud.publish(scene.hud.lastPublishedStatus)` so `storyEffectPending: false` reaches the shell immediately. Also publish on `runQuestEffect`'s `.finally()` when `storyEffectRunning` clears with no active dialogue and no remaining effects.
     - Add `'chapter-title-done'` to `NON_MUTATING_HUD_COMMANDS` and dispatch `scene.story.finishChapterTitle()` in `applyHudCommand`.

- [ ] **Step 4 — Implement the three UI pieces and wire them in `GameShell.svelte`**
  1. Create `src/lib/game/ui/control-hints.ts` exporting `ControlHintId`, `ControlHintSpec`, `CONTROL_HINTS` (with the `menu` entry for `put-on-hunting-gear`), and `getControlHintForObjective(objectiveId)`.
  2. Create `src/lib/game/ui/ControlHintPill.svelte`:
     - Props: `hint: ControlHintSpec`, `completed: boolean`, `onDismiss: (id: ControlHintId) => void`.
     - Uses `<PromptGlyph mode={$preferences.promptMode} keys={hint.keys} pad={hint.pad} />` and `t($locale, hint.labelKey)`.
     - Styles matching HTML mockup `.hint` & `.hint .done` (`data-testid="control-hint-pill"`), with 8000 ms auto-dismiss timer and ~600 ms ticked-off gold `✓` fade when `completed` becomes true; responsive bottom offset on `<= 832px`.
  3. Create `src/lib/game/ui/ChapterTitleCard.svelte`:
     - Props: `onDone: () => void`.
     - Styles matching HTML mockup `.scrim` + `.title` (`data-testid="chapter-title-card"`): radial dimmed scrim, `PROLOGUE` kicker, gold diamond rule, title heading, italic place subtitle.
     - Lifecycle: 600 ms fade-in, 3000 ms hold, 600 ms fade-out (or 3000 ms static hold when `$motionReduced` / OS reduced motion is active), then `onDone()`; cleans up timers on unmount.
  4. Update `src/lib/game/ui/FieldHud.svelte`:
     - Add `objectivePulse?: boolean` prop; apply `.quest-banner-pulse` and render `<span class="quest-new-badge font-display" data-testid="quest-tracker-new-badge">{t($locale, 'ui.newBadge')}</span>` when true, matching HTML mockup `.pulse` and `.new`.
  5. Update `src/lib/game/GameShell.svelte`:
     - Compute `fieldControlClear = $derived($hudState.ready && !battleLocked && !$hudState.dialogue && !prologueEnd && !chapterTitleVisible && !$hudState.storyEffectPending)`.
     - Manage `chapterTitleVisible` via `onChapterTitle`, clear overlays on trigger, hide Menu/`FieldHud`/`ControlHintPill`, block keyboard and gamepad shortcuts while visible, and call `notifyChapterTitleDone()` + `focusFieldStage()` on `onDone`.
     - Manage `seenObjectiveKey` + `objectivePulse` (2000 ms timer) gated strictly on `fieldControlClear`, skipping initial pulse only on `startRequest.reason === 'resume'`.
     - Manage ephemeral `dismissedHintIds` and `completedHintId`; mount `<ControlHintPill>` only when `fieldControlClear` is true; mark `'menu'` completed in `openCommand()`.
     - Reset all three transient states in `beginRun()` and `returnToTitle()`.

- [ ] **Step 5 — Update existing tests and add targeted unit, component, and E2E tests**
  1. **Unit & scene tests:**
     - `src/lib/game/core/quests.test.ts`: update initial objective expectations (`put-on-hunting-gear`), full-chain effect assertions (including `prologue.morning-narration` and `show-chapter-title`), and Japanese localization assertion.
     - `src/lib/game/save/save-state.test.ts`: update fixture version `11` → `12` and add test validating `{ type: 'show-chapter-title' }` in `pendingEffects`.
     - `src/lib/game/save/slots.test.ts:353–370`: replace the hardcoded `.toBe(11)` check with comparison against the original `createNewSaveState().version` payload so it stays in lockstep with `SAVE_STATE_VERSION`.
     - `src/lib/game/content/maps.test.ts`: verify `hero-house` morning discoveries (walkable approaches including `(280, 368)` north of the table and clearance from Mott/Tikka) and `drogg-lodge` `hiddenDuring` gating before/after `talk-to-drogg-door`.
     - `src/lib/game/phaser/scenes/world-scene.saves.test.ts:668–692`: seed `questStateAt('talk-to-mott')` (the shared harness only drains `pendingEffects`).
     - `src/lib/game/phaser/scenes/world-scene.dialogue.test.ts` & `world-scene.hud.test.ts`: update any `createNewSaveState()` assumptions expecting `talk-to-mott` first (seed via `questStateAt('talk-to-mott')` where appropriate).
     - `src/lib/game/phaser/scenes/world-scene.story.test.ts`: add tests verifying:
       - `HudState.storyEffectPending` is `true` on initial ready frame (before `prologue.opening` opens), on `readDiscovery` publish (before discovery scene opens), and across Drogg → narration → title card, flipping to `false` only when field control returns (including on `chapter-title-done`).
       - `drogg-door`'s rendered sprite is hidden (`visible === false`) immediately on `dialogue.end()`, before the first line of `prologue.morning-narration` and throughout `show-chapter-title`.
       - `show-chapter-title` plays `title-card` SFX, persists empty `pendingEffects` to slot 0 (no replay on reload), freezes updates until `chapter-title-done` arrives, and triggers the post-card `reason: 'story'` gate refresh.
  2. **Svelte component tests (`src/lib/game/GameShell.svelte.spec.ts`):**
     - Pulse & hint hold across `storyEffectPending: true`: initial ready frame with `storyEffectPending: true`, followed by a dialogue lasting > 2 s, followed by `dialogue: null, storyEffectPending: false` → asserts `NEW` badge and Menu hint do **not** appear early, then remain visible for the full 2 s / 8 s windows after control returns.
     - Resume suppression: `'resume'` boot does not pulse on the first `fieldControlClear` frame, then pulses on the next objective transition; closing dialogue/overlay with the same objective does not re-pulse.
     - Menu hint pill appears only during `put-on-hunting-gear`, follows `promptMode` (`Keys` → `Esc`, `Pad` → `Start`), ticks off and dismisses when Menu opens, and auto-fades after 8 s.
     - `gliese:chapter-title` hides Field HUD + Menu chip, blocks `Escape`/`M`/`I`, renders the localized title card, auto-fades after hold, and emits `chapter-title-done`.
  3. **Playwright E2E tests (`tests/e2e/game.e2e.ts` & `tests/e2e/helpers/game.ts`):**
     - Bump `SAVE_VERSION` from `11` to `12` in `tests/e2e/game.e2e.ts`; raise `startNewRunThroughOpening` / `dismissOpeningScene` advance loop caps from `40` to `60` for the 14-line opening.
     - Update `proving morning keyboard journey reaches Oren through the painted forge lane` (keeping `instant` text speed for CI speed) to walk the full new morning sequence:
       1. Wake-up scene → `put-on-hunting-gear` (assert tracker `NEW` pulse + `Esc` Menu hint pill visible after opening closes; capture screenshot for visual parity).
       2. Examine hooks → `read-father-desk` (assert Menu hint gone).
       3. Examine Father's desk → `eat-breakfast`.
       4. Examine breakfast table → `talk-to-mott`.
       5. Talk to Old Mott → amulet auto-equips (`Equipped Ancestral Amulet`), advances to `talk-to-drogg-door`.
       6. Exit house → talk to Drogg outside the door → advance `prologue.morning-narration` (assert Drogg's rendered sprite is already hidden on line 1 of narration) → assert chapter title card appears with HUD hidden and Drogg absent (capture screenshot for visual parity), auto-fades out, objective is `collect-practice-spear`, then continue to Oren as before.
     - Add a separate normally paced New Run verification script/test (using default `normal` 20 ms/char reveal in `src/lib/game/core/text-reveal.ts` with realistic reading/confirm cadence through the chapter title card) to verify the ~10-minute morning pacing end-to-end rather than relying on line count alone.
     - Assert `drogg-lodge` absence before `talk-to-drogg-door` and presence after.

- [ ] **Step 6 — Run full verification suite**
  1. `bun run story:check:strict`
  2. `bun run check`
  3. `bun run lint`
  4. `cargo fmt --all -- --check`, `cargo clippy --all-targets --all-features -- -D warnings`, and `cargo test` in `src-tauri/`
  5. `bun run test:unit -- --run` (requires hydrated DVC assets for asset integrity tests; run `dvc pull -j 4` if needed)
  6. `bun run test:e2e` (builds `dist/` and runs Playwright against `vite preview`)

## E2E Acceptance Criteria (MCP)

> **Scope applicability:**
> - **UI changes:** Yes — mockups are attached to `HPA-1085` (`mock-3-morning-tracker-pulse.jpg`, `mock-4-title-card.jpg`, and the HTML mockup). Visual parity against both mockups is mandatory.
> - **Backend changes:** Yes — `src-tauri/` story pipeline (`reference.rs`, `generated.rs`, `browser-catalog.generated.json`, and Rust `story_check` / runtime tests).
> - **Multi-platform verification:** All changes are shared Svelte/TypeScript and cross-platform Rust story content with zero OS-specific shell changes; single-platform verification against the built web preview (`vite preview`) plus `cargo test` is sufficient.

An agent verifies every criterion end-to-end via automated tools and MCP with zero human sign-off:

1. **UI Visual Parity Against Linear Mockups (Playwright / Chrome DevTools MCP + Linear MCP):**
   - Fetch the reference mockups from `HPA-1085` via `linear_linear:extract_images`.
   - Boot the built app (`bun run preview` or Playwright test capture at `1280×720`) and capture two screenshots into ignored `.artifacts/verification/hpa-1085/`:
     - `morning-first-objective.png`: right after `prologue.opening` closes and field control clears on `put-on-hunting-gear`, showing Grik's house with the wall-hooks glint, the glowing quest tracker with top-right `NEW` badge showing `"Put on your hunting gear."`, and the bottom-center pill showing `Esc` + `"Menu and journal"`.
     - `chapter-title-card.png`: during `show-chapter-title` over the dimmed Sundrop overworld (with `drogg-door` already absent), showing `"PROLOGUE"`, gold diamond rule, `"The Last Quiet Day"`, `"Sundrop, deep in the Wildwood"`, with all field HUD panels and Menu chip hidden.
   - Inspect both captured PNGs against `mock-3-morning-tracker-pulse.jpg` and `mock-4-title-card.jpg` (via `read_file` image inspection) to confirm layout, typography hierarchy, gold glow/rule styling, HUD hiding, Drogg's absence, and zero overlap/clipping (and include both screenshots in the implementation PR description via GitHub MCP / PR assets).
2. **End-to-End Opening Gameplay Flow & Pacing (Playwright E2E):**
   - Run `bun run test:e2e` (against hydrated `dist/`).
   - Pass condition:
     - New Run plays the expanded `prologue.opening` (~14 lines) and only starts the tracker `NEW` pulse and Menu hint pill once `prologue.opening` closes and `storyEffectPending` clears on `put-on-hunting-gear`.
     - Menu hint pill appears only during `put-on-hunting-gear` and disappears on menu open, 8 s timeout, or objective advance.
     - Objectives complete strictly in order: `put-on-hunting-gear` → `read-father-desk` → `eat-breakfast` → `talk-to-mott` (still auto-equips `ancestral-amulet`) → `talk-to-drogg-door` → `drogg-door` sprite hidden before line 1 of `prologue.morning-narration` → chapter title card (shown once, auto-fades, HUD hidden while visible, Drogg absent) → `collect-practice-spear`.
     - `drogg-lodge` is absent before `talk-to-drogg-door` and present after; talking to Tikka during early home objectives does not give premature Oren/Mira directions.
     - A separate normally paced New Run verification (default `normal` 20 ms/char reveal + reading/confirm pacing) confirms the waking-to-title-card duration lands around ~10 minutes.
     - Zero game console errors and zero Playwright test failures.
3. **Backend Story Pipeline & Rust E2E Tests (`src-tauri/`):**
   - Run `bun run story:check:strict` from repo root, and `cargo fmt --all -- --check`, `cargo clippy --all-targets --all-features -- -D warnings`, `cargo test` in `src-tauri/`.
   - Pass condition: Exit code `0` for all commands; `story_check` validates 100% structural/line-count/prefix parity across `en`, `zh-Hant`, and `ja`, confirms `reference.rs`, `generated.rs`, and `browser-catalog.generated.json` are all up to date, and confirms every new scene, objective, and `drogg-door` NPC reference resolves cleanly; all Rust unit/story tests pass.
   - Verify total morning line count in `story/beats/prologue/proving-morning.md` across the 7 steps sits within ~125 ±15%, no single block exceeds 26 lines, and `drogg-door` + `prologue.morning-narration` combined stay ≤ 26 lines.
4. **Frontend Static, Unit & Component Gates:**
   - Run `bun run check`, `bun run lint`, and `bun run test:unit -- --run` (including `world.test.ts`, `map.test.ts`, `maps.test.ts`, `quests.test.ts`, `save-state.test.ts`, `slots.test.ts`, `world-scene.saves.test.ts`, `world-scene.story.test.ts`, `GameShell.svelte.spec.ts`, and DVC asset integrity checks when hydrated).
   - Pass condition: Exit code `0` across all checks with zero warnings or failures.
