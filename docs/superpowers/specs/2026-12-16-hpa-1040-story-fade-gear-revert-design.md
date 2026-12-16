# HPA-1040 — Story-Fade Gear Revert Fix (Design Spec)

**Linear:** [HPA-1040 — Gear changed during a story fade reverts when Grik arrives](https://linear.app/cwchanap/issue/HPA-1040/gear-changed-during-a-story-fade-reverts-when-grik-arrives)
**Reviews:** [plan review 1](https://github.com/cwchanap/Gliese/pull/99#pullrequestreview-6381093174); [plan review 2](https://github.com/cwchanap/Gliese/pull/99#pullrequestreview-6381247601)
**Delivery:** Single PR (design spec, implementation plan, fix, and scene regression test).

## Goal and Scope

### Problem Summary

When a quest completes with a `move-player` effect (sleeping at home, moving to the lodge, or emerging from the tunnel), `WorldStory.runQuestEffect` (`src/lib/game/phaser/world/story.ts`) fades the camera out for `STORY_FADE_MS` (600 ms) and restarts `WorldScene` at the destination on `camerafadeoutcomplete`.

Today, `runQuestEffect` calls `scene.saves.buildSaveState()` **before** starting the fade, while `WorldScene`'s `gliese:hud-command` listener remains active throughout the 600 ms window. If the player equips gear, unequips gear, or uses an item via the HUD during the fade:

1. `handleHudCommand` (`src/lib/game/phaser/world/hud-commands.ts`) mutates `scene.run` (`equipment`, `inventory`, `playerProgress.hp`) and autosaves the updated state to slot 0.
2. When `camerafadeoutcomplete` fires, `arrive()` restarts the scene using the **stale pre-fade `saveState`** (reverting `equipment` and `inventory`), while computing `player.hp` from `effectiveStats(scene.run).maxHp` (the **live post-mutation** `scene.run`).
3. Grik arrives with reverted gear and an HP value calculated for the unequipped/changed loadout. On the restarted scene's first `render` event, `WorldScene.create` writes that reverted state back over the autosave slot.

### In-Scope Deliverables

1. Move the `scene.saves.buildSaveState()` call in `WorldStory.runQuestEffect` (`src/lib/game/phaser/world/story.ts`) inside the `arrive` callback so equipment, inventory, and rested HP are all read from live `scene.run` at arrival.
2. Add one regression test in `src/lib/game/phaser/scenes/world-scene.story.test.ts` that starts a `move-player` fade, unequips an HP-boosting item during the fade, completes the fade, re-creates the arrival scene, emits `render`, and verifies that both the arrived scene and the persisted autosave in slot 0 keep the item unequipped with `hp` equal to the new `maxHp`.

### Explicit Non-Goals

- **Blocking or queueing HUD commands during fades:** Explicitly out of scope; menu interaction during the 600 ms fade remains allowed.
- **Preserving an in-flight `move-player` effect in mid-fade saves:** `takeNextQuestEffect` pops `move-player` before the fade starts, and unlike `storySceneInFlight` for `play-scene`, no in-flight hold restores it into saves written *during* the 600 ms window (a mid-fade HUD autosave if the app crashes before arrival render, or a manual `save-slot` to slot 1/2). Fixing that rare gap (in `story.ts` and `saves.ts`, dropping the held effect before the arrival snapshot so arrival does not replay the move) is deferred to a separate follow-up if needed.
- **Other quest effects:** No changes to `play-scene` or `show-prologue-end`.
- **Deferred lifecycle hardening and edge cases:** Do not add speculative `camerafadeoutcomplete` cancellation/incarnation fences on teardown, input-locking frameworks, or fade-state locks unless a separate ticket requires them.
- **Backward compatibility / save migrations:** None required — `SaveState` format and storage keys are unchanged.

## Architecture and Design Spec

### Affected Modules

| File | Responsibility | Change |
| --- | --- | --- |
| `src/lib/game/phaser/world/story.ts` | Executes queued `QuestEffect` items for `WorldScene`. | Move `const saveState = scene.saves.buildSaveState();` inside `arrive` in `runQuestEffect`. |
| `src/lib/game/phaser/scenes/world-scene.story.test.ts` | Scene-level tests for `WorldStory` effects, fencing, and persistence. | Add one fade-window unequip + arrival autosave regression test. |

No changes to `WorldScene.ts`, `WorldSaves`, `handleHudCommand`, `core/quests.ts`, `save-state.ts`, Svelte HUD components, or `src-tauri/`.

### Concrete Design

In `WorldStory.runQuestEffect` (`src/lib/game/phaser/world/story.ts`, lines 271–298), defer snapshotting until `arrive` executes:

```ts
// Sleep, or wake somewhere new: fade out, rest to full HP, and arrive.
const arrive = () => {
	const saveState = scene.saves.buildSaveState();
	scene.scene.restart({
		saveState: {
			...saveState,
			mapId: effect.mapId,
			player: {
				...saveState.player,
				hp: effectiveStats(scene.run).maxHp,
				x: effect.x,
				y: effect.y,
				facing: effect.facing
			}
		},
		reason: 'story-move',
		// A held reward status rides the fade so the move cannot drop it;
		// an omitted status keeps the default arrival line otherwise.
		status: scene.hud.pendingFieldStatus ?? undefined
	});
};
```

#### Why This Preserves All Invariants

- **Single source of truth at arrival:** Both `saveState` (equipment, inventory, wallet, quests, exploration, flags) and `effectiveStats(scene.run).maxHp` now read from the exact same `scene.run` state when `arrive()` runs (mid-fade saves prior to arrival remain outside this scope, as noted above).
- **World updates remain safely frozen during the fade:** `this.storyEffectRunning` is set to `true` at the start of `runQuestEffect`, so `WorldStory.update` holds field movement, transitions, pickups, encounters, and further queued effects until the restart completes. `takeNextQuestEffect` already popped the `move-player` effect before `runQuestEffect` ran, so `saveState.quests` is identical except for any valid HUD mutations to gear/inventory/wallet.
- **Fallback path parity:** When `!camera.fadeOut` (headless or unstubbed camera mocks), `arrive()` still runs synchronously with the exact same snapshot logic.

### Data and API Contracts

- No changes to `SaveState`, `HudCommand`, `WorldSceneData`, `QuestEffect`, or `gliese:hud-state` / `gliese:hud-command` event payloads.

### Key Trade-Offs (YAGNI & KISS)

- **Chosen: Snapshot on arrival (1-line relocation).** Keeps `WorldStory` decoupled from HUD command handling, fixes gear equips, unequips, and consumable uses in one stroke, and introduces zero new flags or UI states.
- **Rejected: Blocking HUD commands while `storyEffectRunning` is true.** Explicitly out of scope in `HPA-1040`; would add cross-module coupling between `WorldStory`, `handleHudCommand`, and menu UX for a 600 ms window when late snapshotting solves the root cause cleanly.
- **Test harness isolation:** `phaserState.mainCamera` in `src/lib/game/phaser/scenes/test-harness/phaser-mock.ts` omits `fadeOut` and `once` by default so existing scene tests take the synchronous `!camera.fadeOut` path. The new test will stub `fadeOut` and `once` locally on `phaserState.mainCamera` and restore them in `finally` (matching existing local-stub conventions in `world-scene.story.test.ts` such as `renderer.once`), keeping the shared mock unchanged.
