# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Tauri v2 desktop app shipping a Phaser 4 JRPG vertical slice. The
frontend is plain Svelte 5 (runes mode) + Vite, with Phaser dynamically
imported. Saves are written to a JSON file in the OS app-data directory
via Tauri's `fs` plugin.

The story follows Grik, a goblin hunter whose village is raided by humans (see
`docs/stories/prologue.md` and the high-level story plan on Notion). Sundrop is his
village, and the playable slice is the prologue main quest.

- **Language**: TypeScript (Svelte 5 runes mode enforced project-wide via `svelte.config.js`)
- **Package Manager**: bun
- **Frontend**: Vite + Svelte 5; single mounted `App.svelte` (no router, no SvelteKit). Despite the `sv create` lineage, there is no SvelteKit and no `/game` route — the game mounts at the app root.
- **Desktop shell**: Tauri v2 (`src-tauri/` Rust crate)
- **Targets**: macOS, Windows
- **`AGENTS.md` is a symlink to this file** — both Claude and other agents read the same instructions; edit `CLAUDE.md` only.

## Image Generation

If the user asks to generate an image, always use the `imagegen` skill and
built-in image generation tool when they are available. If image generation is
not available in the current environment, tell the user to run the request in
the Codex app.

## Commands

```sh
bun run dev          # Vite dev server (browser only, http://localhost:5173). Saves go to localStorage.
bun run tauri dev    # Tauri window + Vite dev server. Saves go to the on-disk file.
bun run build        # vite build → dist/. BROWSER mode: bundles the story fixture, prose inlined.
bun run build:tauri  # release frontend: strict story check → vite build --mode tauri → prose assertion → hydrated dist-metadata check (--release)
bun run preview      # vite preview on :4173
bun run tauri build  # full Tauri release; its beforeBuildCommand runs build:tauri, not build
bun run check        # svelte-check
bun run lint         # prettier + eslint check
bun run format       # auto-format
```

### Story pipeline

```sh
bun run story:check          # draft mode: rewrites src-tauri/src/story/generated.rs + the report
bun run story:check:strict   # strict mode: fails if generated.rs is stale (what CI runs)
```

Run these from the repo root — `story_check` resolves `story/` relative to the current
directory.

### Overworld grid maps

```sh
bun run map:preview                    # whole continent, 4px tiles → .artifacts/previews/overworld.png
bun run map:preview -- --chunk sundrop # one chunk at 16px (add --overlay all for story terrain)
bun run map:tileset                    # bakes the grid tileset from art/overworld/
```

### Rust

CI enforces all three; run them from `src-tauri/`.

```sh
cargo fmt --all -- --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test
```

### Tests

```sh
bun run test:unit              # vitest in WATCH mode (all unit + browser-component tests)
bun run test:unit -- --run     # one-shot run, exits when complete
bun run test:e2e               # playwright e2e (uses vite preview against dist/)
bun run test                   # test:unit --run then test:e2e

# Single test file (one-shot)
bun run test:unit -- --run src/lib/game/core/combat.test.ts
# Single e2e test by name
bun run test:e2e -- --grep "game route boots"
```

**Test split in `vite.config.ts`:**

- `*.svelte.{test,spec}.ts` → `client` project, runs in Chromium via vitest-browser-svelte
- `*.{test,spec}.ts` (non-svelte) → `server` project, runs in node
- `tests/e2e/*.e2e.ts` → Playwright, runs against `vite preview` on :4173 (auto-spun by `playwright.config.ts`)

`vite.config.ts` sets `expect: { requireAssertions: true }` — any test that runs without calling `expect()` will fail.

The Phaser scene tests are split by area (`src/lib/game/phaser/scenes/boot-scene.test.ts` and
`world-scene.<area>.test.ts`) and share `scenes/test-harness/`: the Phaser mock state
(`phaser-mock.ts`), the module-mock factories and their state (`module-mocks.ts`), and the fixtures
plus the `setUpWorldScene` / `tearDownWorldScene` hooks (`scene-harness.ts`). Vitest hoists `vi.mock`
only within the file that calls it, so every scene test file repeats the same short `vi.mock(...)`
block that delegates to the harness; copy it from an existing file when adding one.

The nine painted interior PNGs under `public/game/assets/interiors/` are a
DVC-managed directory (see [DVC-managed assets](#dvc-managed-assets)): a normal
checkout holds only the `interiors.dvc` pointer until `dvc checkout` restores
the bytes. `src/lib/game/content/village-interior-assets.asset.test.ts` is their byte check: it
validates each file's SHA-256 and decoded dimensions against
`content/backgrounds/manifests/`, and separately checks the decoded alpha channel
(bases fully opaque, foregrounds containing both transparent and visible pixels),
so a pointer or altered PNG fails the unit job.

In CI, `bun run test:e2e` is the single Playwright job in
`.github/workflows/ci.yml`. It runs on pushes to `main` and on manual runs, not on
pull requests, with a 35-minute job cap. When `PLAYWRIGHT_GLOBAL_TIMEOUT_MS` is
unset, CI falls back to a 30-minute global timeout. `playwright.config.ts` sets
`fullyParallel`, `workers: 2` on CI (1 locally) and `retries: 0`; the workflow
uploads `playwright-report/` and `test-results/` as artifacts unless the job is
cancelled. The Unit Tests and Playwright E2E jobs first hydrate DVC-managed
assets through `.github/actions/restore-dvc-assets/`; Build & Lint and both
Rust jobs deliberately run unhydrated (see [DVC-managed assets](#dvc-managed-assets)).

## DVC-managed assets

Large binary assets are tracked with [DVC](https://dvc.org/) (Google Drive
remote; folder ID in `.dvc/config`) instead of Git blobs. Git holds only the
`*.dvc` pointer files, DVC's per-directory `.gitignore` files, and
`.dvc/config`; the real bytes live in Drive and the local `.dvc/cache/`
(gitignored, and listed in the root `.gitignore` so ESLint never traverses
it; `.dvc/` and `**/*.dvc` are in `.prettierignore` but stay tracked in Git).

**DVC-managed targets** (binary-only — never add text files inside these
directories, or `dvc add` would track them as assets): `public/game/audio/`,
`public/game/assets/interiors/`, `public/game/assets/items/`,
`public/game/assets/overworld/`, `public/game/assets/snare-battle/`,
`public/game/assets/battle-effects/`, `public/game/assets/battle-stages/`,
`public/game/assets/heroic-ui/busts/`, `public/game/assets/heroic-ui/enemies/`,
`art/overworld/`, the eight top-level PNGs in `public/game/assets/`
(`animation-pack`, `battle-allies`, `environment-dressing`,
`hero-facings`, `interior-props`, `npc-pack`, `starter-pack`, `terrain-tiles`),
and the four top-level PNGs in `public/game/assets/heroic-ui/` (`grik-paper-doll`, `grik-portrait`,
`title-key-art`, `victory-flourish`).
Everything else — code, story Markdown, JSON manifests, Tauri icons, the
heroic-ui SVGs — stays in Git. Rationale and the full inventory:
`docs/superpowers/plans/2026-12-09-dvc-asset-migration.md`.

**Restore before dev/build/test.** A fresh clone has pointers, not bytes, so
before `bun run dev`, `bun run build`, `bun run test:e2e`, or `bun run tauri dev`
(Python 3.12 is the tested version):

```sh
pip install -r requirements-dvc.txt   # exact pins; or an existing matching dvc
dvc pull -j 4                         # fetch missing objects and check them out
dvc status --json                     # must print exactly {}
```

`dvc pull -j 4` fetches any missing objects using your local auth from the
gitignored `.dvc/config.local` (a bare `dvc checkout` only works from a
populated cache). A clean status is necessary but
not byte proof on its own — the unit suite's SHA-256 asset checks are the byte
proof. In an active tree, inspect `git status` **and** `dvc status` before
restoring, and never force-checkout over intentional edits.

`bun run dev` (and so `bun run tauri dev`) first runs `tools/check-dvc-assets.ts`, a
stat-only check that refuses to start while any `public/` DVC target is missing or differs
in size or file count from its pointer, and prints the `dvc pull -j 4` fix. The husky
`post-merge` and branch `post-checkout` hooks print the same warning after a `git pull` or
branch switch without ever failing git, since a pull brings new pointers but not their
bytes. `bunx vite` bypasses the check.

**New writer read auth.** To publish (or read on a machine with an empty DVC
cache), first create the gitignored `.dvc/config.local` with
`dvc remote modify --local gdrive_storage gdrive_acknowledge_abuse true`
(harmless local override; your Google account must have access to the shared
Drive folder — Viewer to read, Editor to push). The first real step is then
`dvc pull -j 4` on the empty cache: DVC opens a browser OAuth flow using its
bundled default client and caches the token outside Git. Caveat: that shared
default OAuth client can be slow or rate-limited and Google may show
unverified-app warnings; for a quieter setup configure your own OAuth client
with `dvc remote modify --local gdrive_storage gdrive_client_id <id>` and
`dvc remote modify --local gdrive_storage gdrive_client_secret <secret>`
(both or neither). `gdrive_user_credentials_file` is a separate setting —
the path to a stored user-token file, not an OAuth client JSON.
CI uses the separate service-account route (see below); credentials never
live in Git either way.

**Publishing asset changes (writer-only).** Only a machine/agent with working
local write authentication may publish: edit the owning target, run
`dvc add <target>`, then **`dvc push -j 4` first**, and only then commit and
push the pointer/`.gitignore` change — verify the push succeeded before
committing pointers. Agents without Drive OAuth (cloud/MCP-only environments)
can read pointer metadata but cannot see or publish binaries: do code-only
work there, or stage generated assets outside the repo for an authorized
workstation to add and push. Never hand-edit a `*.dvc` pointer, never commit
`.dvc/config.local` or any credential, and never run remote/cloud GC. A local
`dvc gc -w` prunes only your workspace cache, but it can discard objects you
have not pushed yet. Local `dvc status` cannot prove an object was pushed —
it only sees the current workspace, so a stashed pointer hides its object
from status while `gc -w` deletes the only cached copy. Before `dvc gc -w`,
push every pending object (or back up `.dvc/cache/`); a clean status alone
is not enough.

**Tile source/output pairing.** `art/overworld/` holds the tile-ready source
PNGs; `public/game/assets/overworld/tiles.png`, `objects.png`, and `sea.jpg`
are the baked outputs. Both sides are DVC targets and must move together:
restore both, edit the source, run `bun run map:tileset`, then `dvc add` both
owning targets, push, and commit the pointers in the same change.

**Evidence output.** Generated captures, screenshots, and debug dumps belong
in ignored `test-results/`, `.artifacts/`, or `/verification-output/` (shared
via CI artifacts or PR attachments), never inside DVC-managed paths — a later
`dvc add` could otherwise sweep evidence into the asset remote.

**Build output and CI.** Vite copies `public/` verbatim, so a build-only
plugin in `vite.config.ts` strips `*.dvc` pointers and nested `.gitignore`
files from the resolved output dir after the public copy; after any build,
`bun tools/assert-dist-no-dvc-metadata.ts` verifies zero DVC metadata in
`dist/` plus SHA-256 parity for sampled assets when hydrated (the server
project's `tools/strip-dvc-output-metadata.test.ts` covers the plugin
itself). The dev server may still serve the sibling `*.dvc` pointer files
from `public/` (asset paths themselves are absent while unhydrated) —
harmless non-secret metadata, but do not deploy `bun run dev` publicly; use a
production build. In CI only the Unit Tests and Playwright E2E jobs hydrate
assets, via `.github/actions/restore-dvc-assets/`: uv-cached exact-pin
install, CI-local `hardlink,copy` cache type, cache restore of `.dvc/cache/`
only, credential-free `dvc checkout` with a fail-closed `dvc status --json`
check, and a service-account `dvc pull -j 4` fallback (repo secret
`GDRIVE_CREDENTIALS_DATA`, set by an operator; the local auth override is
removed afterwards even on failure), then local `dvc gc -w -f` + cache save on
non-exact hits. Build & Lint and both Rust jobs stay DVC-free. Fork PRs get no
secret: unchanged assets can hydrate from a warm cache, but cold or
new-object fork runs fail with guidance — use a trusted same-repository branch
for asset changes. Never switch this workflow to `pull_request_target`.

**Troubleshooting.** Missing images (asset paths absent — only the sibling
`.dvc` pointers are in Git), or sharp/decode failures in tests, means the
tree is unhydrated: run the restore steps above. `dvc status --json` printing anything but `{}` (or
output that does not parse as JSON) means objects are missing or differ.
Access denied on pull means your local auth in `.dvc/config.local` is missing
or expired — re-authenticate locally; credentials never live in Git.

**MCP read limitation.** GitHub/MCP file reads cannot see DVC-managed asset
bytes: the asset paths are absent until hydration, and the readable files are
the sibling `.dvc` pointers (per-file `<name>.png.dvc`, per-directory
`<dir>.dvc`) and their `.dir` manifests in metadata only. Binary inspection
requires a hydrated checkout (`dvc checkout`), or resolving the directory
manifest (`*.dvc`) and the object in `.dvc/cache/`/Drive. Never assume a
pointer file is an image, and never edit one as if it were.

**Future R2 remote (documented only — do not implement yet).** Moving the DVC
remote to R2 later means: take a complete non-shallow history, `dvc fetch
--all-commits` from Drive, push every object to the new remote, verify
intermediate and head revisions restore checksum-exact, override the remote
locally at old commits, and cut over only once completeness is proven.

## Architecture

### Top-level layout

```
index.html             Vite entry HTML, hosts <div id="app">
src/
  main.ts              Async bootstrap: hydrate save storage → mount(App)
  App.svelte           Renders <GameShell />
  app.css              Global styles (Tailwind import)
  lib/                 Game code — see below
src-tauri/             Rust shell: fs plugin, window config, packaging, story pipeline
story/                 Story source: manifest.yaml + Markdown beats — see Story Pipeline below
tools/                 Build-time guards (assert-no-frontend-story-prose.ts) and asset tools
art/overworld/         Tile-ready source art that `bun run map:tileset` bakes into the tileset
public/                Static assets served at root (sprite sheets, etc.)
tests/e2e/             Playwright e2e suite
```

### Save storage

`src/lib/game/save/storage.ts` exposes a synchronous `SaveStorage`
interface. The active adapter is module-level state, swapped at boot
via `setSaveStorage(...)`. `main.ts` calls
`hydrateTauriStorage()` (in `src/lib/game/save/tauri-storage.ts`)
which:

- In Tauri: reads `gliese-save.json` from `$APPDATA/com.gliese.app/`
  via `@tauri-apps/plugin-fs`, returns an in-memory adapter that
  coalesces and atomically rewrites (tmp + rename) on every setItem.
- In a plain browser: returns `globalThis.localStorage` so dev and
  Playwright work unchanged.

A `tauri://close-requested` handler in `main.ts` flushes pending writes
(3s timeout) before the window closes.

The same `SaveStorage` adapter also backs **non-save** preferences: a `UiPreferences`
record (locale, textSpeed, motion, promptMode) persisted under key
`gliese.preferences.v1` (`PREFERENCES_STORAGE_KEY` in `src/lib/game/i18n/preferences.ts`).
In Tauri the adapter routes each key through the `persistedFiles` table to its own
file — `gliese.saves.v1` → `gliese-save.json`, `gliese.saves.v1.backup` →
`gliese-save-backup.json`, `gliese.preferences.v1` → `gliese-preferences.json`;
keys not in the table stay cache-only. In a plain browser each key lands in
`localStorage` under its own entry.

### Game Layer (`src/lib/game/`)

```
content/     Static game definitions (assets, dialogue, enemies, items, player, quests, shops)
  maps.ts    direct maps (interiors and ruins WorldMapDefinition literals) and the registry
  maps/
    grid/      the text-grid compiler, legend, tileset, and collision layers
    overworld/ the continent: chunks, world.ts (compile + anchors), places.ts and prologue.ts
               (placements on anchors), map.ts (the playable overworld map)
    layouts/   interior room layouts (village-interiors-v2.ts) and rect helpers
core/        Pure TS game logic — no Phaser, no DOM
             (combat, battle, rank-battle, boss, progression, input, types, inventory, equipment,
              shop, stats, loot, dialogue runtime, quests, area-map, map-exploration)
phaser/      Phaser integration
  scenes/
    BootScene.ts    Loads the sprite sheet asset, then hands off to WorldScene
    WorldScene.ts   Thin Phaser scene: lifecycle, input keys, the `update` loop, and the
                    wiring of the `world/` modules. Holds the per-create run state (`run`, `mapId`,
                    `facing`, `player`, `nav`, `renderOptions`), one instance of each `world/`
                    module, and the input keys; what outlives `create()` is the story fencing
                    counters, `sceneShutDown`, `fieldClock`, `interactCooldownMs`, listener
                    unsubscribers, and the `WorldSaves` instance (with its render epoch).
    RankBattleScene.ts  The game's only battle: the two-squad real-time fight on the tilted
                    floor. WorldScene hands it a BattleStartPayload and takes a BattleResult
                    back; the rules live in core/rank-battle/ (encounter.ts joins payload and
                    result to the fight), with the HUD built by rank-battle-hud.ts.
  world/            What the field scene is made of, plain TS taking the scene via `import type`.
                    Stateless code is exported functions; stateful concerns are small classes
                    created fresh in `create()`, except `WorldSaves`, which is built once per scene:
                      constants.ts       shared field constants
                      run-state.ts       RunState: the save-bound run (hp, inventory, quests, ...)
                      status.ts          WorldSceneStatus and status text
                      backgrounds.ts, terrain.ts, content.ts, actors.ts, collision-debug.ts
                                         map and sprite rendering (WorldTerrain is a class)
                      movement.ts        movePlayer, navigation, map-reveal
                      camera.ts          FieldCamera: zoom, bounds, lighting grade, and the lift that
                                         keeps Grik above an open dialogue
                      fog.ts             WorldFog: the dream's drifting fog and the haze round Grik
                      charge.ts          the black shape that rushes Grik at the end of the dream
                      canvas-texture.ts  textures drawn in code, for the two above
                      bed.ts             BedPose: Grik drawn in his bed while a scene that wakes
                                         him there is owed or playing (picture only)
                      interactions.ts    FieldInteractions: transitions, pickups, discoveries
                      encounters.ts      FieldEncounters: field enemies, contact, battle hand-off
                      dialogue.ts        NpcDialogue: proximity, prompts, sessions, shops
                      story.ts           WorldStory: quest effects, scenes, gate refresh, audio
                      hud.ts             WorldHud: publishes HudState, held field status
                      hud-commands.ts    handleHudCommand: the HudCommand switch
                      saves.ts           WorldSaves: SaveState build, autosave, slots, thumbnail
  battle-hud.ts     Builds the HudState the battle publishes (live fight, then summary)
                    and its summary/inventory mapping helpers
  rank-battle-hud.ts  Builds the live two-squad active HUD model (foe plates, snares,
                    allies, Nerve, lesson, orders and wind-up flags)
  rank-test-payload.ts  The reference save and payload behind the `?battleTest=<encounter id>` dev link
  createGame.ts     Dynamic-imports Phaser, instantiates the Game with
                    [BootScene, WorldScene, RankBattleScene]
save/        SaveState type, serialize/parse/validate, storage adapter swapping
story/       Story client boundary: client.ts routes to the Tauri command or browser fixture
i18n/        Locale-aware UI text: locales registry (en, ja, zh-Hant), translate()/content
             helpers, UiPreferences persistence, and Svelte-readable `preferences`/`locale`
             stores. Boot calls `initializePreferences()` from `main.ts` after the save
             storage is wired up.
ui-bridge/   Phaser ↔ Svelte communication
  events.ts   Custom DOM events: gliese:hud-state (Phaser → UI) and gliese:hud-command (UI → Phaser)
  store.ts    Svelte readable store wrapping onHudState; exposes request helpers
GameShell.svelte    Mounts the Phaser canvas in a $effect once play starts (Continue /
                    New Run / direct boot), renders the HUD overlay
DialoguePanel.svelte NPC / system dialogue UI driven by `HudState.dialogue`
```

### Phaser ↔ Svelte Bridge

Phaser and Svelte communicate exclusively through custom `window` events (defined in `ui-bridge/events.ts`), keeping the two runtimes fully decoupled:

- `WorldScene` publishes after every meaningful state change through `WorldHud.publish` (`world/hud.ts`), which calls `emitHudState(...)`
- The Svelte HUD reads `$hudState` (a readable store backed by `onHudState`)
- The Svelte HUD dispatches commands via `emitHudCommand(...)`, which `WorldScene` receives via `onHudCommand`. The `HudCommand` union currently covers: `heal`, `save-slot`, `pause-game`, `resume-game`, `use-item`, `equip-item`, `unequip-slot`, `open-shop`, `close-shop`, `buy-shop-item`, `sell-inventory-item`, `dialogue-advance`, `dialogue-close`, `dialogue-choose`, `dialogue-layout` (where the dialogue UI sits, so the camera can look past it), `chapter-title-done`, `battle-cycle-target`, `battle-select-target`, `battle-cycle-order`, `battle-call-ally` (`{ slot: 0 | 1 }`), `battle-flee`, `dismiss-battle-summary`. When adding a new command, add it to the `HudCommand` union in `ui-bridge/events.ts` and dispatch it from the Svelte HUD either way: a field command is handled in `world/hud-commands.ts` (`WorldScene`), a battle command in `RankBattleScene`. The battle-scoped ones (`battle-cycle-target` / `battle-select-target` / `battle-cycle-order` / `battle-call-ally` / `battle-flee` / `dismiss-battle-summary`) are ignored by `WorldScene`.

### Content / Data Model

- **Maps**: `overworld` is the one outdoor map and the opening map (see "Overworld grid maps" below), with interior maps (`hero-house`, `guild-hall`, `item-shop`, `blacksmith-interior`, `villager-house-1/2/3`, `shrine-of-aurora-interior`) behind Sundrop's doors and the old tunnel `ruins-threshold` → `ruins-core` (the prologue's escape route) behind the Whispering Cave. Interiors and ruins are direct `WorldMapDefinition` literals in `src/lib/game/content/maps.ts`; their exits return through `overworldDoorArrival(...)` and `caveArrival` in `content/maps/overworld/places.ts`. Everything on the overworld stands on a named anchor: doors, caches, ambient NPCs, and signs in `places.ts`, story placements in `prologue.ts`, composed in `overworld/map.ts`.

## Structure Before Art

For a substantial spatial revision, define and review functional bounds, lots,
rooms, corridors, walls, doors, routes, transition approaches, and NPC approaches
before generating final art or placing decorative content. Prove the geometry with
a walkable graybox first.

- **Story gates**: map NPCs, encounters, pickups, discoveries, blockers, transitions, and grid-map tile overlays can carry `activeDuring` / `hiddenDuring` (quest ids, objective ids, or the shared `storyWindows` in `content/quests.ts`). `core/story-gates.ts` filters a map by the current story progress, so one overworld plays the dream, the proving day, the raid, and the escape. During `storyWindows.dream` each chunk's `dream` overlay closes the map to the hunting trail, and every day-one placement, cache, and neighbour is hidden. The prologue's story placements live in `content/maps/overworld/prologue.ts`. A discovery with `trigger: 'enter'` reads itself when Grik walks into its radius (no glint, no prompt, not on the interact key).
- **Enemies**: prologue beasts `forest-wolf`, `mist-toad`, `thornback-boar`, `tunnel-crawler`; humans `human-soldier`, `sun-crest-captain`; boss `boar-king` (phase-2 enrage at ≤50% HP). `content/enemies.ts` keeps the shared facts (`xpReward`, `coinReward`, `loot`, `boss.phaseTwoColor`, `unbeatable`, field `moveSpeed`); battle numbers live in `core/rank-battle/tuning.ts` and the pack overrides in `content/rank-battle.ts`. Each enemy has its own actor block in `animation-pack.png` and its own battle plate under `heroic-ui/enemies/<enemy-id>.png` (`content/assets.ts`). The field marker and health bar show the encounter's lead foe at its effective pack HP.
- **Battle**: every live map encounter opens the two-squad battle (`RankBattleScene`, rules in `core/rank-battle/`, projected by `phaser/battle-stage.ts`). The scene keeps the input, the fight loop, foes, Grik and the HUD; the drawing is handed out: `phaser/battle-backdrop.ts` paints the stage (five paintings chosen per encounter by `rankStages`/`battleStageAssets`, each cut once at row 590 of 1440 into scenery and ground; only `dream-wolf`'s fight is graded with the dream light — the battle no longer reads the field's lighting), `phaser/battle-allies.ts` draws the allies (sheet `battle-allies.png` behind `battleAlliesAsset`, idle/attack/big-move clips, hand points, and the big move's late landing), and `phaser/battle-effects.ts` draws the set snare, the coils and projectiles (shots), the spit/arrow rain and the placed effect strips from the one effects table `battleEffectAssets`, while the floor's tile marks (lane lines, lit spots, snare tiles) are `phaser/rank-floor.ts`. Big moves land late: the press plays the call's sound and the clip, and the numbers, hit flashes, falls and the Boar King's rage land with the blow under 200 ms later (on the scene's frame clock, not Phaser timers); a winning blow holds its last frame for the 500 ms impact hold before the summary, the return or the restart. Fight sounds come from `battleSounds` in `core/rank-battle/battle-sounds.ts` — a pure function from a batch of fight events plus Nerve/ally/landing context to the nine sounds (`snare-set`, `snare-spring`, `snare-break`, `shield-glance`, `drogg-bow`, `drogg-arrow-rain`, `borak-axe`, `lirra-heal`, `nerve-ready`) plus the kept hit/swing/hurt/defeat/roar sounds; one batch plays each sound once, a big move's landing suppresses its own hit sound, and the start, victory, defeat, flee and potion sounds stay where they are. `content/rank-battle.ts` holds the one pack table: all 22 prologue encounters (`rankEncounterIds` / `RankEncounterId`), each encounter's `foes` as typed `RankFoeSetup`s (`lane`, `rank`, optional `hp`/`damage` overrides for grown wolves and the dream wolf), who fights beside Grik by story window, the reference points, and the dream settings. The first foe is the trail's beast: it supplies the map marker, name and battle music (Mistfen packs keep the toad first). Map quest pins and progress count a pack when any foe matches, and the journal names the lead foe. `BattleStartPayload` carries the pack's `foes`, `allies`, optional dream `settings` and `hero`; `buildRankBattleResult` turns the finished fight into the existing `BattleResult` (per-unit `enemyId`/rewards/loot, lead foe as `sourceEnemyId`).
  Every fight opens still (`Step to begin`): Grik's first fresh step or his flee starts the clock, and a field key held into the battle does not count. Foes wind up by lunge/charge (front/back lane spots) or spit (toads from rank); snaring a beast holds it and earns 1 Nerve, Grik's first flank on each hold earns 1 more. Up to two allies stand in the back corners, shoot every 1.2 s and take one shared order (`Z`: held first / with Grik / back rank; lessons teach orders with Lirra, the dream has them off); keys `1`/`2` (and the HUD card) call their big move for 3 Nerve: Drogg arrow rain (40 to every living foe), Borak ground slam (40 to Grik's target), Lirra heal (40% max HP). `Q` drinks a Field Potion, `E` cycles the pinned target, `Esc` starts the 2.4 s flee channel; standing still throws spears, and a held beast hit from another lane takes ×3. Human soldiers' shields block hero throws while they are in rank or running (`Blocked`); the Boar King enrages at half HP for a second charge and shorter holds; the Sun Crest Captain cannot be held or drop below 1 HP and lights all six hunter spots at 25 s for the scripted loss (`unbeatable`). The dream wolf has its own numbers and settings: Drogg and Borak shoot for 1 damage with their normal shots (their big moves keep their usual numbers), 1 starting Nerve, no orders, the five-step lesson strip (see where it lands, leave a snare, step aside, strike from another lane, call your family) and a half-health floor until a snare holds it. Fleeing ends any fight and protects the fled pack briefly; a `face-enemy` objective (the dream wolf) is completed however its fight ends, with no summary, XP, coins or loot, the bag unchanged and Grik at full HP where he began (a win plays its `onWin` scene instead of `onComplete`). The HUD (`BattleHud.svelte`) shows foe plates with name/HP/status (`Shield up`, `Can't be snared`, `Snared`, `Enraged`, `Blocked`, target pin), Grik's card with snares, the ally card (one or two rows), Nerve pips, the lesson strip or `Step to begin`, the control hint, Potion and Flee, in en/ja/zh-Hant. The battle's effect art lives behind `battleEffectAssets` in `content/assets.ts`: the eleven placed strips in the DVC-managed `public/game/assets/battle-effects/` (snare set/spring/snap, toad spit and splash, arrow, throwing axe, herb pouch, arrow strike, herb heal, shield block) plus the original DVC-managed `public/game/assets/snare-battle/` pictures still used for their remaining moments — Grik's spear, the rope coils round a held beast, the hit sparks and the stun dust.
  The dev link `?battleTest=<encounter id>` (any of the 22 live ids; unknown/retired ids boot the normal game) opens that encounter at its story reference point (objective, XP, gear, pack, allies, dream settings) as a throwaway fight that restarts in place and never writes a save slot. `tools/rank-battle-sim.ts` runs all 22 encounters (35 forms) at their reference points against the balance targets.
- **Items / shops**: Items are defined in `content/items.ts` (consumables, equipment with `StatModifiers`, key items). Shops in `content/shops.ts` reference item IDs with per-shop stock and pricing. Wallet/coin state lives in `core/shop.ts`.
- **Dialogue**: NPC **prose and choices live in `story/`, not in TypeScript** (see Story Pipeline). Scripted scenes (`::: scene`) are played by quest effects and discoveries. Runtime traversal/state lives in `core/dialogue.ts` and is surfaced to the HUD as `HudState.dialogue` (modes: `conversation`, `choice`, `system`). The HUD drives it with the `dialogue-advance` / `dialogue-close` / `dialogue-choose` commands. The field's interact key is ignored for `INTERACT_COOLDOWN_MS` after a dialogue ends, so the press that closed it does not reopen it. In an NPC conversation the portrait follows whoever is speaking (`getDialoguePortrait`, by localized name). An NPC authored `lying` stands while a story scene is queued or playing and lies down once the field is clear.
- **Quests**: The prologue is one chain of main quests (`mainQuestIds` in `content/quests.ts`); each quest is an ordered list of objectives (`talk-to-npc`, `defeat-enemy`, `collect-item`, `inspect`, `lose-battle`, `face-enemy`). Finishing the last objective completes the quest and starts the next one; there is no accept step. Objectives and quests can queue presentation effects (`play-scene`, `move-player` with an optional `fade: 'white'`, black otherwise, and `forgetMap` to clear the explored map on arrival, as waking from the dream does) that `WorldScene` plays in order. The chain opens with the dream hunt (`prologue-dream-hunt`), a `silentCompletion` quest (no sound or toast; until its closing white-out arrives, `getStagedProgress` keeps the dream's gates, light, music and map in the field, and the next quest stays off the HUD). A new run (`createNewSaveState`) starts there; `createMorningSaveState` starts at the proving morning with the dream recorded as done. Runtime state machine in `core/quests.ts`; `QuestState` is part of `SaveState`, and the HUD surfaces it as `HudState.quests` (`main` plus `completed`). The journal's chapter list names only the chapters reached; the rest show `???`.
- **i18n**: Locales are `en` (default), `ja`, `zh-Hant`. `initializePreferences()` resolves preference order: persisted preference (key `gliese.preferences.v1` via `SaveStorage`) → first supported `navigator.languages` match → `defaultLocale`. Use `translate(...)` for UI strings and `content(...)` for content-derived text; new UI strings must be added to every locale file under `i18n/messages/`. The store also sets `<html lang>`; `app.css` gives `:lang(zh-Hant)` its own display face (Chiron GoRound TC), since Zen Maru Gothic lacks many Traditional Chinese characters.
- **Audio**: Sound effects, ambience loops, and background music are MP3s in `public/game/audio/` (a DVC-managed directory — see [DVC-managed assets](#dvc-managed-assets)), generated with ElevenLabs (prompts in `docs/audio/sfx-sources.md` and `docs/audio/bgm-sources.md`). Keys, the story-scene cues (`sceneSfx`, `sceneMusic`), the per-map ambience rule (`ambienceFor`), and the music rules (`musicFor` for the field, `battleMusicFor` for fights) live in `content/audio.ts`; `phaser/audio.ts` preloads them in `BootScene` and exposes `playSfx` / `setAmbience` / `setMusic`, which no-op when a sound is not loaded. `setMusic` crossfades on the game's step event, so a fade survives scene restarts; `setMusic(null)` fades to silence. The dream has no field music, and `amb-dream` plays only until Grik goes looking for Father and Drogg. Phaser is not loaded on the Title screen, so `ui/title-music.ts` loops `bgm-title` there with its own Web Audio context. The `sound` preference (System → Audio) mutes the game-wide Phaser sound manager from `createGame` and the title theme.
- **Control hints**: the field's hint pill comes from the table in `ui/control-hints.ts`, keyed by the current objective; an entry with `near` shows only while `HudState.inReach` (the NPC or discovery the interact key would reach) is one of its ids.
- **Field HUD**: the hero card and the quest tracker fade while someone stands behind them (`core/hud-occlusion.ts`, zones mirroring FieldHud's breakpoints). The tracker also counts the map's NPCs, and stays readable while a new objective pulses. The whole field HUD is off (`HudState.fieldHidden`) while a story scene is on its way, and from the start of a story move until its fade-in has cleared; FieldHud stays mounted so its status region survives, and a failed scene load keeps it on screen. The "Save resumed" status clears itself after a few seconds of clear field.
- **Sprites**: Sprite sheets are the DVC-managed top-level PNGs in `public/game/assets/` (see
  [DVC-managed assets](#dvc-managed-assets)): `starter-pack.png` for the base sprites,
  `animation-pack.png` for the actor clips, `hero-facings.png` for Grik walking up and down, plus the
  NPC, dressing and prop packs. Frame coordinates are declared in `content/assets.ts` and registered
  at runtime by `registerAssetFrames` in `phaser/world/actors.ts`.
  On the field Grik's clip follows `scene.facing` (`heroClipForFacing` in `content/assets.ts`): right and
  left use the side-view `hero-*` clips (left mirrored with `flipX`), while up and down use the
  `hero-facings.png` clips (`hero-walk-down`, `hero-walk-up`, `hero-idle-up`); the battle stays side view.
  The sprite's x origin sits on his feet (`heroOriginX`), and since Phaser mirrors a flipped frame
  across its centre, `setHeroAnimation` swaps that origin with the flip so a left/right turn keeps his
  feet in place.
- **Save**: Slots persist through the active `SaveStorage` adapter as one envelope under
  key `gliese.saves.v1` (`SAVE_SLOTS_STORAGE_KEY` in `src/lib/game/save/slots.ts`): a
  `SaveSlotsState` holding three `SaveSlotRecord` slots — slot 0 is the autosave, written
  at durable-mutation points; slots 1–2 are manual. In Tauri the adapter persists to
  `gliese-save.json` in the app-data directory; in a plain browser it falls back to
  `localStorage`. Three distinct load outcomes: (1) a missing envelope yields an empty slot
  state (after checking the legacy keys below); (2) a payload that is neither a v1 envelope
  nor a parseable legacy save is first copied under `gliese.saves.v1.backup`, and the envelope
  reads as empty only once that backup is secured — otherwise writes stay blocked until the
  player confirms a discard from New Run; (3) pre-slots legacy data (`gliese.save.v9`/
  `gliese.save.v8` keys, or a bare `SaveState` written to `gliese-save.json` by older desktop
  builds) migrates into the autosave slot. Manual saves additionally await the Tauri disk
  flush and report `status.saveFailed` when the file write fails.
  What the player has not finished reading is still owed: a talk or description writes slot 0
  when it ends (`NpcDialogue.saveOwed` blocks every write until then), and a story scene stays
  at the head of the snapshot's `pendingEffects` until its dialogue ends, so Continue replays
  it from its first line.
  Each slot's `state` payload is a `SaveState` whose `version` field
  (currently `14`) tracks the schema; bump it and update `isSaveState` in
  `save/save-state.ts` whenever `SaveState` changes shape.

### Overworld grid maps

The continent is one text-grid map, `overworld`, 384×384 tiles (plan: the Notion page
「地圖重新設計企劃」). A new run opens on it, in the dream hunt on the trail east of Sundrop's
bridge (`dreamStart` in `content/player.ts`), then wakes in Grik's house. The dev link
`?startMap=<map-id>` (e.g. `http://localhost:5173/?startMap=overworld`) boots a fresh
proving-morning save at that map's spawn (for the overworld, just outside Grik's door); a
dev-link run never writes save slots, so it cannot overwrite real progress. The grid code lives in `content/maps/grid/`;
`content/maps/overworld/world.ts` places the chunks from `overworld/chunks/`.

Sundrop, the Wildwood (`wildwood-north`, `wildwood-east`), Silverpine (`silverpine`), and the
Mistfen basin (the south-east corner of `mistfen`, ringed by reed thicket) are built in detail.
Every other chunk,
and the rest of `mistfen`, is an **outline** (coast, mountains, region borders, solid interiors)
that a later map PR replaces in place, keeping the same rectangle:

|      | W (cols 0–128) | C (cols 128–256)                             | E (cols 256–384) |
| ---- | -------------- | -------------------------------------------- | ---------------- |
| N    | `elven-wood`   | `demon-highlands`                            | `orc-highlands`  |
| midN | `mistfen`      | `silverpine`                                 | `orc-highlands`  |
| mid  | `mistfen`      | `wildwood-north`, `sundrop`, `wildwood-east` | `east-mountains` |
| S    | `west-coast`   | `southern-frontier`                          | `east-coast`     |
| farS | open sea       | `valcrest`                                   | open sea         |

Sundrop's east gate opens into the Wildwood hunting grounds, which climb north to the Whispering
Cave and the ridge and loop back to the north gate's corridor. That corridor climbs on into
Silverpine, three tiers split by cliff bands, up past the falls to the boar king's clearing. The
west gate crosses Lirra's bridge into the Mistfen basin, which loops through the reeds past the
pond. The other routes end at a sealed gate (`gate-south-road`, `gate-east-mountains` off the
hunting grounds, `gate-witchwood` at the north end of the Mistfen basin, and `gate-silver-shrine`
at the top of Silverpine). The region PR behind a gate replaces its outline chunk and removes the gate,
or opens it with a story overlay if the story keeps it shut for a while;
`overworld/world.test.ts` keeps the player inside the built regions and those corridors.

- **Chunks** (`GridChunkSource`): `terrain` is a text block with one glyph per 32px tile and
  every row the same width. A chunk is about 64×64 tiles and is placed at a tile offset in
  `world.ts`; chunks may not overlap, and tiles no chunk covers get the world's `fill`.
- **Anchors**: a lowercase letter declared in `anchors` (`{ d: 'sundrop-elder-door' }`) marks a
  named point. It must appear exactly once, and names are unique across the world. The
  compiler replaces it with the ground around it; `overworldAnchors[name]` gives its tile and
  pixel centre. Place spawns, transitions, NPCs, and story content on anchors, not on raw
  pixel coordinates. Leave one free tile between an anchor and any blocking tile (a building
  wall, a tree) to its south or east: the collision grid samples the half-tile cell below and
  right of a tile centre, so an anchor flush against such a wall sits in a blocked cell.
- **Buildings**: a non-terrain, non-lowercase glyph declared in `buildings`
  (`{ B: 'goblin-hut' }`; types in `grid/buildings.ts`). Each solid rectangle of that glyph is
  one building whose footprint blocks movement, drawn as a sprite standing on it. The art
  puts every door on the south face, so put the door anchor on the row just below the
  footprint and keep the two tiles below the anchor free: the player arrives on the first.
- **Story overlays**: `overlays: [{ id, activeDuring / hiddenDuring, rows }]`, the same size as
  the terrain. `-` keeps the tile underneath and any legend glyph replaces it (fire during the
  raid, a gate that opens). `applyStoryGates` decides which overlays are live.
- **Walkability**: corridors and gaps must be at least 2 tiles wide. A 1-tile gap is closed,
  because the player keeps 12px of clearance. A straight push that is blocked slides the player
  up to 16px sideways around the corner (`resolveMovementSegment`), so being slightly off a lane
  does not wedge. Authored walls stay solid, and a slide never ends in the trigger zone of a door
  the player is not walking toward.
- **Check your work**: run `bun run map:preview` for the continent, or `-- --chunk <id>` for one
  chunk, and look at the PNG (add `--overlay all` for story terrain). Chunks are outlined and
  named, anchors are magenta dots, and chunk views label every 16th tile `col,row`. The base
  map exits non-zero when an anchor is unreachable from spawn; `overworld/world.test.ts`
  checks the same, plus the raid state.

| Glyph | Terrain         | Blocks | Notes                              |
| ----- | --------------- | ------ | ---------------------------------- |
| `.`   | grass           | no     | base ground                        |
| `,`   | dirt path       | no     | autotile, joins `=`, `H`, `*`, `O` |
| `:`   | sand            | no     | autotile, joins `~`                |
| `=`   | bridge          | no     | autotile, joins `,`; lay it on `~` |
| `H`   | stairs          | no     | cuts through `#` cliffs            |
| `T`   | dense forest    | yes    | autotile, drawn above actors       |
| `Y`   | lone tree       | yes    | sprite                             |
| `~`   | water           | yes    | autotile, joins `=` and `V`        |
| `#`   | cliff           | yes    | autotile, joins `H`, all rock face |
| `^`   | mountain        | yes    | autotile; the default world fill   |
| `P`   | palisade        | yes    | sprite                             |
| `!`   | sealed gate     | yes    | gate sprite; open via overlay      |
| `%`   | fenced garden   | yes    | sprite over the whole patch        |
| `R`   | rock            | yes    | sprite                             |
| `O`   | well            | yes    | sprite over the whole patch        |
| `*`   | fire pit        | yes    | sprite                             |
| `I`   | totem           | yes    | sprite                             |
| `X`   | drying rack     | yes    | sprite                             |
| `&`   | fire            | yes    | sprite; for raid overlays          |
| `;`   | marsh water     | yes    | autotile, joins `=` and `D`        |
| `"`   | reeds           | yes    | autotile, drawn above actors       |
| `D`   | dead tree       | yes    | sprite standing in `;`             |
| `A`   | pine forest     | yes    | autotile, drawn above actors       |
| `_`   | rock terrace    | no     | autotile                           |
| `V`   | waterfall       | yes    | sprite over the whole patch        |
| `/`   | broken palisade | yes    | sprite; for raid overlays          |
| `'`   | highland grass  | no     | autotile, blends into `.`          |
| `+`   | wet meadow      | no     | autotile, blends into `.`          |

The tileset image is `public/game/assets/overworld/tiles.png` (the DVC-managed baked output paired with the `art/overworld/` sources — see [DVC-managed assets](#dvc-managed-assets)), baked by `bun run map:tileset`
(`tools/generate-grid-tileset.ts`) from the tile-ready pieces in `art/overworld/`: 256px seamless
textures, the cliff and mountain-foot strips, and 32px sprites cut from the approved Codex art
(briefs in `docs/art/`). `grid/tileset.ts` fixes the layout as a sheet of slots: row 0 holds the
single tiles, and each autotile terrain owns one row of 16 slots indexed by its N=1/E=2/S=4/W=8 edge
mask. Each slot is 8×8 tiles cut from one piece of art, and the map tile at (col, row) draws variant
(col % 8, row % 8), so textures repeat every 8 tiles instead of every tile. Every glyph draws from
exactly one place: `SINGLE_TILE_GLYPHS`, `AUTOTILE_GLYPHS`, `GRASS_PROP_GLYPHS` (props drawn as
sprites over plain grass, with no slot of their own), or the mountain rows. The bake rewrites the
whole sheet, so the lists may be reordered. To add a glyph: add it to `TERRAIN_LEGEND` in
`grid/legend.ts`, add it to one of those lists, give it art or a placeholder colour in the bake, run
`bun run map:tileset`, and add a row to the table above (`grid/tileset.test.ts` checks both).

Every tile stands on a grass: `grassUnder` in `grid/layers.ts` gives each tile the grass nearest it
(`.`, `'`, or `+`), without reaching across a mountain range. Under actors the field draws four
tile layers: `ground` (that grass, or a terrain that fills its whole tile), `terrain` (the edges of
paths, sand, water, marsh, terraces, and cliffs, baked see-through so they fade into the grass
beneath; `overGrass` in `grid/tileset.ts` picks those slots), `corners` (below), and `edges`
(mountain feet and the forest floor). So a Silverpine path fades into highland grass rather than a
rim of lowland grass. `'` and `+` themselves fade only into the base grass `.`. Water whose open
sides are mostly sand stands on sand instead (`onBeach`), so a beach meets the sea with no grass
between.

Paths, sand, water, and marsh (`CORNER_FILL_GLYPHS`) round their corners, so a diagonal of
one-tile steps reads as a slope. Their outer corners are baked round (radius about 23px less the
edge inset). Their inner corners are filled by the `corners` layer, which sits half a tile up and
left of the grid so each cell is centred on a tile corner: `cornerFills` in `grid/layers.ts` puts a
fill where three of the four tiles around a corner are the terrain and the fourth is open ground,
and the fill rounds the notch across both side tiles. Each terrain has 4 fill slots, one per open
corner (`cornerFillSlot`, with river water's frames on the row after), so a new rounded terrain
costs 4 slots rather than a 47-shape row.

Mountains (`^`) draw on two layers: the ground is rock from a 16-slot row after the autotile
rows (`MOUNTAIN_ROCK_ROW`), one of two rock textures per 8×8 block edge, picked by a hash of the
block (`mountainRockWangIndex`), so the rock does not repeat every 8 tiles; the grass edges and the
mountain foot draw on the `edges` layer above it, from one row per grass (`MOUNTAIN_EDGE_ROW`), so
the foot meets the grass the mountain stands on. A forest or pine patch of three tiles or fewer
(`loneTreeTiles` in `grid/layers.ts`) draws as single tree sprites instead of a canopy cut, which
would read as a pit; it still blocks. Keep a forest band at least 2 tiles deep where it should read
as a wall. A tree line is drawn from whole crowns, never part of one: `bun run map:tileset` cuts
the forest and pine textures into crowns, each lying within the 3×3 tiles around its home tile, and
writes them to `grid/canopy-crowns.generated.json` (the pieces sit in `CROWN_ROW` of the tileset).
`grid/canopy.ts` stands a crown when its home tile is forest of its glyph and at most 12% of it
lies over a cliff, stairs, or falls; otherwise the whole crown stays out. So the edge follows the
tree outlines, crowns hang over the open ground beside a forest (Grik walks under them), and gaps
in the edge show the forest floor. Inside a forest every crown stands, and the tile draws the plain
texture, which is opaque, so that tile draws no ground or floor under it. Because crowns overlap,
`canopy` is a stack of layers (about 7 on the overworld), all drawn above actors. The forest floor
(`FLOOR_ROW`) lies under the other forest tiles and shades the ground around a forest on the
`edges` layer, water and marsh included, fading out within a tile and reaching furthest to the
south. The tree line itself still follows the tiles, so one the player can walk up to must not
run straight for 6 tiles or more: step it in and out every few tiles and round its steps into slopes
(`overworld/world.test.ts` checks the straight runs).

Open sea, `~` four or more tiles from anything but water, draws the deep-sea texture and fades
back into the river texture over the three tiles before it (`deepSeaLevels` in `grid/layers.ts`),
so rivers and ponds keep the river look. The fade is baked over still river on the ground layer,
so the sea draws no extra tiles and only the water next to land animates. The deep sea and its fade
sit on their own sheet, `public/game/assets/overworld/sea.jpg` (`GRID_SEA_TILESET`, drawn by the
ground layer with ids after the main sheet's): they are opaque, noisy texture that PNG stores
badly, so the bake writes them as a JPEG at quality 92 and keeps everything else lossless.
Silverpine's walkable ground is highland grass (`'`) and the Mistfen basin's is wet meadow (`+`).

Water, fire, and the falls animate on one field clock in `WorldScene` (loops in
`core/field-animation.ts`), which stops while the game is paused or a dialogue is open. Water
swaps its visible tiles through four frame rows in the tileset (`WATER_FRAME_ROW`, Phaser tile
animation; the deep sea and its fade stay still); fires and falls step through sprite frames, each starting at a frame picked from its
position so neighbours do not move in step. Caches draw `cache` art (`offering` when the pickup's
`marker` says so), other pickups their item icon, and discoveries a glint that loops and rests
(`content/maps/markers.ts`).

The field camera zooms in steps of 0.25 so a window bigger than 1280×720 frames about the same
area (`core/field-camera.ts`). While a dialogue is open and any part of it would hide Grik (he
stands low in a small house or at a map's foot, or the window is small), the camera eases down until
he is above it, or at the top of the screen if the dialogue is too tall (`coveredHeroLift`). The overworld takes a colour grade from the story
(`content/lighting.ts`): cold and dim for the dream, dusk for the evening, red smoke for the raid. The field keeps that lighting; the battle does not read it — its five stage paintings are painted for their places, and only the dream wolf's fight is graded with the dream light (the old battle backdrop light for the raid and the evening is gone).
The dream also lies under fog (`fogFor` there, made in code by `phaser/world/fog.ts`): light through
the hunt, and closed in around Grik from `find-father-and-drogg` on.
The camera draws its fades under that grade, so a white fade lifts the grade as it whitens
(`FieldCamera.fadeStoryMove`). The Map screen and the
minimap draw the terrain (`grid/map-image.ts`, one pixel per tile) under the fog, shown through
the explored cells.

Outline chunks keep the player from seeing open, unfinished land: wherever a built region or its
corridor looks out over an outline, the outline shows forest or mountain within a few tiles of the
walkable ground.

Buildings and the props marked "sprite" above stand taller than a tile, so the tileset bakes
plain ground under them and `grid/objects.ts` draws them as sprites from a second sheet,
`public/game/assets/overworld/objects.png` (same DVC-managed baked output pair), which the same `bun run map:tileset` packs from
`art/overworld/objects/` (one PNG per frame, at the size it is drawn). A building's art comes
from its type's `frames` in `grid/buildings.ts`; while a story overlay covers its whole footprint
with fire (`&`), a type with `burning` art draws that instead, with a smoke plume over the roof; while one covers it with path (`,`), a type with `opened` art draws that (the Whispering Cave on the escape). A sealed gate `!` is drawn as one sprite across its whole patch, the side view (`gate-side`) when the patch is taller than wide. A palisade tile (`P` or `/`) in a north–south run, with wall above or below and none beside it, draws the side strip; corners and east–west runs draw the front. Each sprite stands on the bottom edge of its
footprint; the part above the footprint's top edge draws over actors, so Grik walks behind
roofs and treetops, and the rest draws under them. To add object art: drop the PNG in
`art/overworld/objects/`, add its size to `GRID_OBJECT_SIZES`, and rebake.

### Story Pipeline (Rust-owned)

Story prose is authored in `story/` and **compiled by Rust**, so the release frontend
never bundles it. Rust owns parsing, validation, and runtime lookup; TypeScript only
renders and executes intents.

```
story/manifest.yaml          Strict YAML: chapters → beats, plus requiredContent (maps,
                             npcs, quests, shops, enemies) that the checker cross-validates
story/beats/<chapter>/*.md   Markdown beat files — the actual dialogue prose (English)
story/translations/<locale>/ Translated beats, mirroring beats/ (e.g. translations/zh-Hant/beats/prologue/raid.md)
story/schema/directives.md   Beat directive reference
story/reports/               Generated integration report (story:check --write-report)
src-tauri/src/story/         Rust: manifest → beat → compiler → codegen → commands
src-tauri/src/story/generated.rs   @generated catalogs (`story_catalogs()`) — COMMITTED, never hand-edit
src/lib/game/story/client.ts       Frontend boundary; browser-fixture.ts is the dev stand-in
```

**Translations.** The manifest's optional `translations: [zh-Hant, ja]` lists the locales that
have a translated copy of every beat; the translation of the manifest file `F` lives at
`story/translations/<locale>/F`. It is the same beat format and mirrors the English beat: the
same chapter, scenes, dialogues and hooks (each kind in the same order), ids, npcs, maps,
branches, choices and shops, and the same lines in each block with `[Name] ` prefixes on the
same lines; only `speaker:` values, the names in those prefixes, and prose change. `story_check` compiles each
locale to its own `StoryCatalog` (default locale first), and both draft and strict mode fail if a
declared translation file is missing or its shape drifts from English. `get_npc_dialogue` /
`get_story_scene` serve the catalog whose `locale` equals the request locale and fall back to the
first (English) catalog for any other locale. The check compares shape, not prose, so an
English edit that keeps the same shape passes with a stale translation: when you edit an
English beat, update every translation of it in the same change.

**The workflow that bites:** `generated.rs` is checked into git and CI runs
`story_check --mode=strict --check-generated`. After editing anything under `story/`, run
`bun run story:check` to regenerate it and commit the result — otherwise CI and
`bun run tauri build` both fail with "generated.rs is out of date".

**Runtime split** is driven by `VITE_STORY_RUNTIME` (set to `tauri` in `.env.tauri`, applied
by `vite build --mode tauri`):

- `tauri` → `client.ts` invokes the Rust `get_npc_dialogue` and `get_story_scene` commands with the app locale unchanged; no prose in the bundle.
- unset (plain `bun run dev` / `bun run build`) → falls back to `story/browser-fixture.ts`
  (all catalogs from `browser-catalog.generated.json`, selected by locale like the Rust side),
  which **does** inline prose. That's fine for dev, but it means `bun run build` output is
  not shippable — `build:tauri` runs `tools/assert-no-frontend-story-prose.ts` against
  `dist/` to enforce this.

When writing or editing beats, use the `gliese-story-writer` skill (`.claude/skills/`).

### Project skills

- Use `gliese-world-expansion` for substantial multi-concern map, region, dungeon, interior, NPC/encounter, or approved world-art integration work. It routes by owning source and uses a brief only when the scope warrants one.
- Use `gliese-story-writer` for story prose and beat metadata.
- Use `2d-game-asset-workflow` for generic props, sprites, sheets, transparency, frame manifests, and Phaser asset wiring.

### Repo-level docs

- `docs/plans/` — implementation plans. Read the relevant plan before working on a feature it covers:
  - `2026-04-27-phaser-jrpg-vertical-slice.md` — the base game
  - `2026-05-29-rust-story-pipeline.md` — the story pipeline described above
- `docs/superpowers/{plans,specs}/` — superpowers workflow artifacts.
- High-level story plan (world, peoples, cast, story arc) lives on Notion, not in the repo, under
  the Gliese — Game Wiki (https://app.notion.com/p/403586265aa981339355e26a3593de2f). Plan page:
  https://app.notion.com/p/403586265aa9813c9adbdd7f93a4df56. Story planning is written in
  Traditional Chinese.
- `docs/stories/prologue.md` — scene-by-scene goblin prologue, how it reuses the current slice, engine gaps, and follow-up tasks.

### Hooks

`.husky/pre-commit` runs `lint-staged` (prettier + eslint --fix on staged JS/TS/Svelte).

`.husky/post-merge` and `.husky/post-checkout` (branch switches) run `tools/check-dvc-assets.ts --warn`, which only warns.

---

## Svelte MCP Tools

You have access to comprehensive Svelte 5 and SvelteKit documentation via the Svelte MCP server.

### 1. `list-sections`

Use this **first** to discover all available documentation sections. When asked about Svelte or SvelteKit topics, always call this at the start to find relevant sections.

### 2. `get-documentation`

After calling `list-sections`, analyze the `use_cases` field and fetch **all** relevant sections.

### 3. `svelte-autofixer`

Analyzes Svelte code for issues. **Must** be called whenever you write Svelte code before sending it to the user. Keep calling until no issues are returned.

### 4. `playground-link`

Generates a Svelte Playground link. Only call after user confirmation, and **never** when code was written to project files.
