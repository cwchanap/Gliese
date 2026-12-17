# HPA-1085 — Longer First Morning at Home & Chapter Title Card (Design Spec)

**Linear:** [HPA-1085 — Longer first morning at home: about 10 minutes of family before the first errand, with a chapter title card](https://linear.app/cwchanap/issue/HPA-1085/longer-first-morning-at-home-about-10-minutes-of-family-before-the)
**Prerequisites:** [HPA-1111](https://linear.app/cwchanap/issue/HPA-1111/sound-dream-ambience-beast-charge-and-title-card-sting-for-the-new) (Done — `title-card.mp3` already registered in `sfxKeys` in `src/lib/game/content/audio.ts`).
**Follow-up:** [HPA-1084](https://linear.app/cwchanap/issue/HPA-1084/dream-hunt-opening-a-10-minute-playable-hunt-with-father-and-drogg) (Dream hunt opening — builds on the control hint pill introduced here).
**Delivery:** Single PR (design spec, implementation plan, quest/map/story/UI changes, translations, generated Rust story files, and tests).

## Goal and Scope

### Problem Summary

Today, a new run wakes Grik at his bedside (`homeBedside`), plays a 5-line opening (`prologue.opening`), and immediately hands over control to talk to Old Mott with no chapter title card, no control hints, and almost no time with Grik's family. The proving hunt's weight gets a single line, which is too thin to ground the player in Sundrop before the raid.

`HPA-1085` expands the opening morning inside `prologue-proving-morning` into an ~10-minute family sequence (~125 lines at default text speed) culminating in a talk with Drogg outside Grik's door, morning narration over Sundrop, and the prologue chapter title card—while introducing three small, reusable field UI pieces: the quest tracker pulse, the bottom-center control hint pill (starting with the Menu hint), and the chapter title card. Until `HPA-1084` lands, a new run still opens at Grik's bedside.

### In-Scope Deliverables

1. **Expanded `prologue-proving-morning` objective chain** (`src/lib/game/content/quests.ts`):
   - Prepend four new objectives around the existing `talk-to-mott` step, leaving `collect-practice-spear`, `collect-herb-pouch`, and `report-to-borak` untouched:
     1. `put-on-hunting-gear` (`inspect`: `home-gear-hooks`)
     2. `read-father-desk` (`inspect`: `home-father-desk`)
     3. `eat-breakfast` (`inspect`: `home-breakfast-table`)
     4. `talk-to-mott` (existing `talk-to-npc`: `mott-hearth`, keeps `ancestral-amulet` reward)
     5. `talk-to-drogg-door` (`talk-to-npc`: `drogg-door`, `onComplete`: `[play-scene('prologue.morning-narration'), show-chapter-title]`)
     6. `collect-practice-spear` → `collect-herb-pouch` → `report-to-borak` (unchanged)
2. **House discoveries, Sundrop door anchor, and Drogg gating**:
   - Add three story-gated discoveries in `hero-house` (`src/lib/game/content/maps.ts`): `home-gear-hooks`, `home-father-desk`, `home-breakfast-table`, each active only during its objective and wired to its own `sceneId`.
   - Add anchor `z` (`sundrop-drogg-home-door`) on the dirt path beside Grik's door in `src/lib/game/content/maps/overworld/chunks/sundrop.ts`, place story-gated NPC `drogg-door` in `src/lib/game/content/maps/overworld/prologue.ts` (`activeDuring: { objectives: ['talk-to-drogg-door'] }`), and register `'drogg-door': bust('drogg')` in `src/lib/game/content/heroic-ui.ts`.
   - Gate `drogg-lodge` in `src/lib/game/content/maps.ts` with `hiddenDuring` across the five morning-at-home objectives so Drogg never appears in two places at once.
3. **Story beats, translations, Rust pipeline, and docs**:
   - Expand `story/beats/prologue/proving-morning.md` and its `zh-Hant` and `ja` translations in lockstep (~125 lines total across the 7 morning steps within ±15%, no conversation over 26 lines, preserving Old Mott's 6 existing amulet lines, adjusting `drogg-lodge`'s greeting by one line, and adding `drogg-door`'s required `always` fallback).
   - Regenerate `src-tauri/src/story/reference.rs` and `src-tauri/src/story/generated.rs` via `bun run story:check`.
   - Add new objective, discovery, and UI strings across `en.ts`, `zh-Hant.ts`, and `ja.ts` (including zh-Hant title card 「序章　最後的寧靜之日」).
   - Update `docs/stories/prologue.md` to describe the expanded morning.
4. **Three new UI pieces matching the Linear mockups**:
   - **Quest tracker pulse** (`FieldHud.svelte` + `GameShell.svelte`): gold glow + `NEW` badge for ~2 s whenever the visible active objective changes, across the whole game.
   - **Control hint pill** (`ControlHintPill.svelte` + `control-hints.ts`): bottom-center pill using `<PromptGlyph>` (`Auto` / `Pad` / `Keys`), showing the Menu hint (`Esc` / `Start` — "Menu and journal") only during `put-on-hunting-gear`, ticking off with gold `✓` when opened or auto-fading after 8 s, ephemeral (never saved).
   - **Chapter title card** (`ChapterTitleCard.svelte` + `show-chapter-title` quest effect): dims the live Sundrop field, hides HUD and input, plays `title-card` SFX, fades in `"PROLOGUE"` / gold diamond rule / `"The Last Quiet Day"` / `"Sundrop, deep in the Wildwood"`, holds ~3 s, and fades out automatically—playing once.
5. **Save schema bump and tests**:
   - Accept `{ type: 'show-chapter-title' }` in `isQuestEffect` and bump `SAVE_STATE_VERSION` from `11` to `12` (no migration).
   - Update affected unit, Svelte component, Rust, and Playwright E2E tests to follow the new morning order and assert the new UI and gating behavior.

### Explicit Non-Goals

- **Dream hunt and Move / Talk / Examine hints:** Deferred to `HPA-1084`; only the pill container and its `menu` entry land here.
- **New art or sound generation:** All house props (hooks, cloak, desk, wall map, table) are already painted in `hero-house`; `title-card.mp3` already landed in `HPA-1111`. Grik's mother is never drawn.
- **Skip-intro option, dialogue choices/branches, or optional house examine points:** Explicitly out of scope.
- **Changes to the other six quests:** Untouched beyond `drogg-lodge`'s one-line greeting update (Tikka's breakfast stew promise naturally pays off her existing dinner line in `hunters-name.md`).
- **Backward compatibility / save migration:** Existing v11 saves are rejected cleanly by bumping `SAVE_STATE_VERSION` to `12`; no migration shims.
- **Deferred edge-case hardening:** No persistent hint tracking, no retry/replay machinery if the browser closes mid-title-card after consumption autosave, and no generic toast/notification queue abstraction.

## Architecture and Design Spec

### Affected Modules

| File | Responsibility | Change |
| --- | --- | --- |
| `src/lib/game/content/quests.ts` | Quest chain & `QuestEffect` union | Add `{ type: 'show-chapter-title' }`; prepend 4 morning objectives around `talk-to-mott` in `prologue-proving-morning`. |
| `src/lib/game/content/maps.ts` | `hero-house` & `guild-hall` definitions | Add `home-gear-hooks`, `home-father-desk`, `home-breakfast-table` discoveries; add `hiddenDuring` on `drogg-lodge`. |
| `src/lib/game/content/maps/overworld/chunks/sundrop.ts` | Sundrop text-grid anchors | Add anchor `z: 'sundrop-drogg-home-door'` at row 43, col 14 (`g,z,,,,`). |
| `src/lib/game/content/maps/overworld/prologue.ts` | Story-gated overworld placements | Add `drogg-door` NPC at `sundrop-drogg-home-door`, `activeDuring: { objectives: ['talk-to-drogg-door'] }`. |
| `src/lib/game/content/heroic-ui.ts` | NPC dialogue bust registry | Add `'drogg-door': bust('drogg')`. |
| `src/lib/game/save/save-state.ts` | Save schema validation | Bump `SAVE_STATE_VERSION` to `12`; accept `show-chapter-title` in `isQuestEffect`. |
| `src/lib/game/ui-bridge/events.ts` & `store.ts` | Phaser ↔ Svelte event bridge | Add `HUD_CHAPTER_TITLE_EVENT` (`emitChapterTitle` / `onChapterTitle`) and `HudCommand` `{ type: 'chapter-title-done' }` (`notifyChapterTitleDone`). |
| `src/lib/game/phaser/world/story.ts` & `hud-commands.ts` | Field story effect execution | Handle `show-chapter-title` (freeze world, play `title-card` SFX, autosave consumption, emit `gliese:chapter-title`); handle `chapter-title-done` to release freeze. |
| `src/lib/game/ui/control-hints.ts` | Declarative control hint catalog | Small typed config table (`CONTROL_HINTS`) with the `menu` entry; ready for `HPA-1084` to append `move`/`talk`/`examine`. |
| `src/lib/game/ui/ControlHintPill.svelte` | Bottom-center hint pill | Renders `<PromptGlyph>` + localized label, 8 s auto-fade, and gold `✓` tick-off fade on completion. |
| `src/lib/game/ui/ChapterTitleCard.svelte` | Chapter title card overlay | Renders dimmed scrim, `PROLOGUE` kicker, gold diamond rule, title, and place subtitle; auto-fades in/hold/out and notifies `onDone`. |
| `src/lib/game/ui/FieldHud.svelte` | Field HUD & quest tracker | Accept `objectivePulse?: boolean`; render gold glow + `NEW` badge on `.quest-banner`. |
| `src/lib/game/GameShell.svelte` | Top-level shell orchestration | Track `objectivePulse`, ephemeral `dismissedHintIds` / `completedHintId`, and `chapterTitleVisible`; hide HUD and block shortcuts during the title card. |
| `src/lib/game/i18n/messages/{en,zh-Hant,ja}.ts` | Localized UI & content strings | Add objective, discovery, `NEW` badge, Menu hint, and chapter title card keys across all three locales. |
| `story/beats/prologue/proving-morning.md` & `story/translations/{zh-Hant,ja}/beats/prologue/proving-morning.md` | Story beats & translations | Expand `prologue.opening` & `mott-hearth`; add 3 house discovery scenes, `drogg-door` dialogue (`objective:` + `always`), `prologue.morning-narration`; tweak 1 line of `drogg-lodge`. |
| `src-tauri/src/story/{reference.rs,generated.rs}` | Generated Rust story artifacts | Regenerated by `bun run story:check` (never hand-edited). |
| `docs/stories/prologue.md` | Story outline doc | Update P1 morning section to describe the expanded home sequence and title card. |

### Spatial Layout & Story-Gate Geometry

#### `hero-house` Discoveries (704×576 px interior)

In `NpcDialogue.handleInteractInput` (`src/lib/game/phaser/world/dialogue.ts`), a nearby NPC within `PLAYER_COLLISION_RADIUS (12) + NPC_INTERACTION_RADIUS (36) + NPC_PACK_COLLISION_RADIUS (17) = 65 px` takes interact priority over discoveries. Each new discovery is placed on its painted landmark with comfortable clearance from `mott-hearth` (`128, 352`) and `tikka-home` (`152, 432`):

| Discovery ID | Coordinates | Radius (Reach) | Painted Landmark | Approach Clearance |
| --- | --- | --- | --- | --- |
| `home-gear-hooks` | `(176, 300)` | `64` (`76 px`) | Wall hooks & Mother's green cloak on the bedroom south divider (`y = 288`), matching `mock-3-morning-tracker-pulse.jpg` | Standing at `(208, 308)` is `33 px` from hooks and `91 px` from Mott (`> 65 px`). |
| `home-father-desk` | `(544, 208)` | `72` (`84 px`) | Study desk (`propCollisions.studyStorage`: `x 496–608, y 112–208`) beneath Father's wall map | Standing south of desk at `(544, 228)` is `20 px` from desk; no NPCs in study. |
| `home-breakfast-table` | `(280, 432)` | `72` (`84 px`) | Living-room table (`propCollisions.livingTable`: `x 224–336, y 400–464`) | Reachable from north `(280, 384)`, south `(280, 480)`, or east `(352, 432)`—all `≥ 136 px` from Tikka and Mott. |

Each discovery carries `activeDuring: { objectives: [<its objective id>] }` and `sceneId: 'prologue.<discovery-id>'`. Existing `renderDiscoveries`, `FieldInteractions.updateDiscoveryMarkers`, and `buildMainQuestMarkers` automatically render the animated gold glint and minimap/area-map quest pin with zero engine changes.

#### Sundrop Exterior Anchor & Drogg Gating

- **Anchor `z` (`sundrop-drogg-home-door`)** in `sundropChunk` (`chunks/sundrop.ts`, row 43, col 14): change `g,,,,,,` to `g,z,,,,` (2 tiles east of `g` `sundrop-grik-home-door`).
  - Clearance from door trigger `g`: `64 px` (`> 30 px` `MAP_TRANSITION_TRIGGER_RADIUS`).
  - Clearance from `overworldMap.spawn` (`g.x, g.y + 32`): `hypot(64, 32) = 71.5 px` (never collides on exit).
  - Clearance from ambient woodcutter `n` (row 44, col 16): `hypot(64, 32) = 71.5 px`.
  - Satisfies `world.test.ts` (walkable tile, reachable by day and during raid) and `map.test.ts` (reachable from `overworldMap.spawn` at `talk-to-drogg-door`).
- **`drogg-door` placement** (`overworld/prologue.ts`): `storyNpc('drogg-door', 'sundrop-drogg-home-door', 'drogg', 'droggNpc', during('talk-to-drogg-door'))`.
- **`drogg-lodge` gating** (`content/maps.ts`): add `hiddenDuring: { objectives: ['put-on-hunting-gear', 'read-father-desk', 'eat-breakfast', 'talk-to-mott', 'talk-to-drogg-door'] }` alongside its existing `activeDuring`.

### Story Structure & Line Budget

All morning content lives in `story/beats/prologue/proving-morning.md` (and identical structural copies in `story/translations/zh-Hant/` and `story/translations/ja/`):

| # | Block / ID | Kind | Target Lines (±15%) | Notes |
| --- | --- | --- | --- | --- |
| 1 | `prologue.opening` | `::: scene` | ~14 | Tikka & Grik bicker; proving hunt carves name beside Father & Grandfather; dream hint (keeps second half secret); 3 chores. |
| 2 | `prologue.home-gear-hooks` | `::: scene` | ~18 | Three hooks: Grik's pack, Father's empty hook, Mother's green cloak aired each spring. |
| 3 | `prologue.home-father-desk` | `::: scene` | ~18 | Father's one-line note ("Eyes on the ground, ears on the trees."), hand-drawn Sundrop map blank south of the hills, Tikka shouts from kitchen. |
| 4 | `prologue.home-breakfast-table` | `::: scene` | ~25 | Pre-dawn cooking, Drogg's rabbit bet vs Tikka's honey-cake bet, promise to be home before dark for tonight's stew (`hunters-name.md` payoff). |
| 5 | `mott-hearth` (`objective:talk-to-mott`) | `::: dialogue` | ~25 | Keeps all 6 existing amulet lines verbatim; adds Mott humming the old song, steady-hands remark, birds flying north before laughing it off. |
| 6 | `drogg-door` (`objective:talk-to-drogg-door`) | `::: dialogue` | ~21 | Whetstone excuse (hanging on his belt), pure jokes (zero advice/sincerity), race to the lodge ("last one carries the other's pack"), then runs. Also add a 1-line `branch: always` fallback. |
| 7 | `prologue.morning-narration` | `::: scene` | ~4 | Short morning narration over Sundrop before the title card. |

Total morning budget: ~125 lines (~9.4 minutes at ~4.5 s/line plus house/door walking ≈ 10 minutes). Every uninterrupted conversation stays ≤ 26 lines. `drogg-lodge`'s `quest:prologue-proving-morning` branch changes line 1 to acknowledge the race instead of greeting Grik for the first time that day.

### Data, Event & Lifecycle Contracts

#### 1. `QuestEffect`, `WorldStory`, and `SaveState`

- `QuestEffect` (`src/lib/game/content/quests.ts`): add `| { type: 'show-chapter-title' }`.
- `SaveState` (`src/lib/game/save/save-state.ts`): bump `SAVE_STATE_VERSION = 12 as const`; accept `value.type === 'show-chapter-title'` in `isQuestEffect`.
- `ui-bridge/events.ts`:
  - Add `HUD_CHAPTER_TITLE_EVENT = 'gliese:chapter-title'`, `emitChapterTitle()`, `onChapterTitle(listener)`.
  - Add `| { type: 'chapter-title-done' }` to `HudCommand` (listed in `NON_MUTATING_HUD_COMMANDS` in `hud-commands.ts`).
- `WorldStory` (`src/lib/game/phaser/world/story.ts`):
  - Keep `WorldStory.update()`'s existing invariant (`pendingEffects` run before `storyRefreshPending`) untouched.
  - When `runQuestEffect` receives `{ type: 'show-chapter-title' }`:
    1. Keep `this.storyEffectRunning = true` and set an internal `chapterTitleRunning = true` flag.
    2. Call `playSfx(scene, 'title-card')`.
    3. Immediately persist consumption via `void scene.saves.writeAutosave(scene.saves.buildSaveState())` so a reload cannot replay the card.
    4. Call `emitChapterTitle()`.
  - `finishChapterTitle()` (invoked by `handleHudCommand` on `'chapter-title-done'`): if `chapterTitleRunning`, clears both `chapterTitleRunning` and `storyEffectRunning` to `false`. On the very next `WorldStory.update()` tick, `storyRefreshPending` detects the story-gate change and restarts the overworld in place (`reason: 'story'`), removing `drogg-door` cleanly right as the title card finishes fading out.

#### 2. Quest Tracker Pulse (`GameShell.svelte` + `FieldHud.svelte`)

- `FieldHud` unmounts during dialogues, battles, and the title card, so pulse state must live in `GameShell.svelte` (which persists across the run):
  - Track `seenObjectiveKey = $state<string | null>(null)` and `objectivePulse = $state(false)` with a 2000 ms timeout; reset both in `beginRun()` and `returnToTitle()`.
  - Trigger only when `fieldHudVisible` (`$hudState.ready && !battleLocked && !$hudState.dialogue && !prologueEnd && !chapterTitleVisible`) is true, so the 2-second pulse never burns unseen behind a long dialogue or title card.
  - On `'resume'` boot, seed `seenObjectiveKey` on the first ready frame without pulsing; on `'new'` boot (and on every subsequent objective transition), trigger `objectivePulse = true` for 2000 ms.
- Visual parity (`mock-3-morning-tracker-pulse.jpg` / HTML mockup `.pulse` + `.new`):
  - `.quest-banner-pulse` adds gold glow (`0 0 0 2px rgba(255, 224, 138, 0.9), 0 0 26px 6px rgba(255, 224, 138, 0.45)`) and renders top-right gold pill `<span class="quest-new-badge font-display" data-testid="quest-tracker-new-badge">{t($locale, 'ui.newBadge')}</span>`.
  - Under `.heroic-motion-reduced` / `prefers-reduced-motion`, CSS pulse keyframes stop while the static gold border and `NEW` badge still display for the 2 s window.

#### 3. Control Hint Pill (`control-hints.ts` + `ControlHintPill.svelte`)

- `src/lib/game/ui/control-hints.ts` defines the declarative table:
  ```ts
  export type ControlHintId = 'menu';

  export interface ControlHintSpec {
  	id: ControlHintId;
  	objectiveId: string;
  	keys: string;
  	pad: string;
  	labelKey: MessageKey;
  }

  export const CONTROL_HINTS: readonly ControlHintSpec[] = [
  	{
  		id: 'menu',
  		objectiveId: 'put-on-hunting-gear',
  		keys: 'Esc',
  		pad: 'Start',
  		labelKey: 'ui.hints.menu'
  	}
  ];
  ```
- Ephemeral state in `GameShell.svelte` (never saved, reset on `beginRun()` / `returnToTitle()`): `dismissedHintIds` (`Set<ControlHintId>`) and `completedHintId` (`ControlHintId | null`).
- Visibility rule: active hint = matching entry in `CONTROL_HINTS` for `$hudState.quests.main?.objectiveId` that is not in `dismissedHintIds`, rendered only while `fieldHudVisible`.
- When `openCommand()` runs while `'menu'` is active, `GameShell` sets `completedHintId = 'menu'`. `ControlHintPill` renders the ticked-off state (`opacity: 0.42` + gold `✓`) for ~600 ms and invokes `onDismiss('menu')` to add `'menu'` to `dismissedHintIds`.
- If not completed by the player, `ControlHintPill` runs an 8000 ms timeout and invokes `onDismiss(hint.id)`. If the active objective changes before 8 s, the pill unmounts immediately and never shows on any other objective.
- Visual parity (`mock-3-morning-tracker-pulse.jpg` / HTML mockup `.hint`): bottom-center pill (`bottom: 2.125rem; left: 50%; transform: translateX(-50%)`, nudged to `bottom: 4.25rem` on narrow `<= 832px` viewports to clear `.heroic-field-status`), `<PromptGlyph mode={$preferences.promptMode} keys={hint.keys} pad={hint.pad} />` + label.

#### 4. Chapter Title Card (`ChapterTitleCard.svelte`)

- Mounted in `GameShell.svelte` when `chapterTitleVisible` is true (`onChapterTitle` clears overlays and sets `chapterTitleVisible = true`).
- While `chapterTitleVisible` is true:
  - Field HUD, Menu anchor, and `ControlHintPill` are hidden (`!chapterTitleVisible`).
  - `handleGlobalKeydown` and `handlePadUiAction` return early (blocking Menu, Bag, Map, and pad navigation, matching `prologueEnd`).
- Visual parity (`mock-4-title-card.jpg` / HTML mockup `.scrim` + `.title`):
  - Full-screen overlay (`z-index: 60; pointer-events: none`), dimmed radial scrim (`radial-gradient(90% 80% at 50% 50%, rgba(4, 6, 18, 0.5), rgba(4, 6, 18, 0.8))`) over the live Sundrop canvas.
  - Centered column: uppercase gold-shade kicker (`PROLOGUE` / `序章` / `プロローグ`), 260 px gold gradient hairline with centered 9×9 rotated gold diamond, bold gold-bright heading (`The Last Quiet Day` / `最後的寧靜之日` / `最後の静かな日`), italic parchment place line (`Sundrop, deep in the Wildwood` / `晴滴村，野林深處` / `野林の奥、サンドロップ`).
- Auto-lifecycle: 600 ms fade-in → 3000 ms hold → 600 ms fade-out → `onDone()` (total 4200 ms; under reduced motion, 0 ms fade + 3000 ms hold → `onDone()`). `onDone()` sets `chapterTitleVisible = false`, calls `notifyChapterTitleDone()`, and restores focus to `mountNode`.

### Key Trade-Offs (YAGNI & KISS)

- **Chosen: Dedicated `{ type: 'show-chapter-title' }` effect & `gliese:chapter-title` one-shot event.** Mirrors `show-prologue-end` / `gliese:prologue-end` with minimal surface area instead of inventing a generic cutscene/overlay DSL for two cards.
- **Chosen: Preserve `WorldStory.update()` order (`pendingEffects` before `storyRefreshPending`).** Avoids destabilizing tested `storySceneHold` / checkpoint invariants in `world-scene.story.test.ts`; `drogg-door` disappears cleanly right as the title card finishes fading out.
- **Chosen: Thin declarative `CONTROL_HINTS` table for `menu` only.** Gives `HPA-1084` a clean seam to add `move`, `talk`, and `examine` without prematurely building proximity/movement trigger plumbing that this ticket does not use.
- **Chosen: Bump `SAVE_STATE_VERSION` to `12` with no migration.** Honors both `save-state.ts`'s lockstep validation contract and the ticket's explicit no-migration non-goal.
