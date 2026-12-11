---
name: 2d-game-asset-workflow
description: Use when generating, regenerating, importing, or wiring 2D game art in this Vite, Svelte, and Phaser project, especially for sprite sheets, tiles, HUD art, transparent PNG requests, frame manifests, or replacing placeholder visuals.
---

# 2D Game Asset Workflow

## Overview

Generate 2D game assets as production-ready runtime files, not just concept art. Verify real transparency, import assets into the project, centralize frame metadata, and wire the result into Phaser before calling the work done.

## Workflow

### 1. Scope the asset batch

Clarify these decisions before generating anything:

- Asset type: characters, enemies, tiles, pickups, UI, or mixed starter pack
- Packaging: single sheet, per-category sheet, or individual PNGs
- Art direction: pixel art vs non-pixel, palette, camera angle, mood
- Runtime constraints: transparency, cell size, expected scaling, desktop vs mobile readability

Default to a coherent sheet when several related assets ship together. Default to square cells around `96x96` unless the user asks for a different size.

### 2. Generate assets deliberately

Use the image generation tool for new art. If no image generation tool is available in the current environment, direct the user to run the request in the Codex app.

Write prompts that specify:

- transparent background
- fixed grid or predictable sheet layout
- readable top-down or side-view silhouettes
- limited palette if the project is pixel-art driven
- no matte background, no checkerboard baked into the image

When generating a sheet, keep categories visually separated enough that crop rectangles are straightforward to author.

### 3. Verify real alpha before wiring

Never assume a generated PNG is actually transparent just because it looks transparent in a viewer.

Inspect every asset that is supposed to have transparency:

```bash
python3 .agents/skills/2d-game-asset-workflow/scripts/inspect_png_alpha.py public/game/assets/starter-pack.png
```

Require all of these before accepting the file:

- the image has an alpha channel
- `alpha_min` is `0` when true transparency was requested
- `transparent_pixels` is greater than `0`

If the file is still fully opaque:

- regenerate with a stricter prompt, or
- perform deterministic cleanup before import, then re-run alpha inspection

For flat opaque backgrounds around the sheet, use:

```bash
python3 .agents/skills/2d-game-asset-workflow/scripts/remove_border_background.py input.png output.png
```

This helper removes border-connected pixels whose RGB values stay within a configurable tolerance of the sampled edge colors. Use it for generated art that should have been transparent but arrived as an opaque PNG.

Do not wire opaque faux-transparent art into Phaser and hope it looks fine later.

### 4. Import into project runtime paths

Place runtime art in `public/game/assets/`.

Prefer stable, descriptive names:

- `characters-sheet.png`
- `environment-sheet.png`
- `ui-sheet.png`
- `starter-pack.png`

If replacing an existing asset, keep the path stable unless there is a good reason to split or rename the file.

Many runtime paths are DVC-managed targets (the full list and workflow are in `CLAUDE.md`, "DVC-managed assets"): run `dvc pull -j 4` and confirm `dvc status --json` prints exactly `{}` before importing or inspecting art — otherwise the asset bytes are absent at that path (Git stores only a sibling pointer: `<name>.png.dvc` for file targets, `<dir>.dvc` for directory targets — never YAML at the image path itself). GitHub/MCP reads likewise cannot see the bytes: the readable files are those sibling `.dvc` pointers, which carry metadata only; verify alpha, dimensions, and bytes solely on a hydrated checkout.

After placing or replacing bytes in a DVC target, publish through the owning target: `dvc add <target>`, then `dvc push -j 4`, then commit and push the pointer change. Only a machine/agent with working local Drive write authentication may publish — verify the push succeeds before committing pointers. MCP/cloud agents without OAuth must not publish pointer-only changes: stage generated assets outside the repo for an authorized workstation to add and push. Never hand-edit `*.dvc` pointers and never commit `.dvc/config.local` or credentials. DVC-managed directories are binary-only; keep text files, screenshots, and captures out of them (evidence belongs in ignored `test-results/`, `.artifacts/`, or `verification-output/`).

### 5. Centralize frame metadata

Store crop coordinates in `src/lib/game/content/assets.ts`.

Keep this module responsible for:

- asset keys
- public asset paths
- frame rectangles
- helper lookups such as enemy or terrain frame selection

Avoid hardcoding ad hoc crop rectangles inside scene code.

### 6. Wire assets into Phaser

Preload sheets in `src/lib/game/phaser/scenes/BootScene.ts`.

Register frames with `registerAssetFrames` in `src/lib/game/phaser/world/actors.ts` (called from `WorldScene.create`), and consume them from the `src/lib/game/phaser/world/` modules. The battle, `src/lib/game/phaser/scenes/SnareBattleScene.ts`, registers the `animation-pack.png` frames and animations and creates its actor sprites on its own, so a change to shared actor art updates it too.

When replacing placeholder art:

- swap primitive shapes for image objects
- keep sizing explicit with `setDisplaySize(...)`
- preserve gameplay semantics while changing visuals
- update tints, frame selection, and state changes to work with image-based objects

### 7. Verify both code and runtime behavior

Run targeted tests for touched gameplay files. For the current project, prefer focused runs around:

- `src/lib/game/phaser/scenes/` (the `*.test.ts` files; they share `test-harness/`)
- `src/lib/game/phaser/createGame.test.ts`
- any content tests affected by asset metadata changes

Then inspect the running game in the in-app browser and look for:

- opaque backgrounds
- crop drift
- wrong frame names
- scaling distortion
- sprite overlap with UI
- unreadable tiles at runtime size

### 8. Iterate on layout, not just art

If wiring feels fragile, improve the asset packaging:

- split oversized mixed sheets
- regularize the grid
- rename frames for clarity
- tighten the manifest contract

Prefer making sheet layout easier to integrate over compensating with messy crop math.

## Project Conventions

- Keep runtime assets under `public/game/assets/`.
- Keep frame definitions centralized in `src/lib/game/content/assets.ts`.
- Keep Phaser preload in `src/lib/game/phaser/scenes/BootScene.ts`.
- Keep gameplay-facing image usage in the `src/lib/game/phaser/world/` modules: `actors.ts` (actor sprites), `content.ts` (pickup, cache, and discovery markers), `terrain.ts` (grid tiles and object sprites), `backgrounds.ts` (interior backgrounds), and `encounters.ts` (field enemy markers).
- When editing project files, use `apply_patch` for manual changes.
- DVC-managed runtime paths (see `CLAUDE.md` "DVC-managed assets") are published writer-only: `dvc add <owning-target>` → `dvc push -j 4` → commit/push pointers. GitHub/MCP cannot read the image bytes — asset paths are absent until hydration, and only the sibling `.dvc` pointers (metadata) are readable.

## Prompt Checklist

Use wording like this when the user has not supplied a better prompt:

```text
SNES-inspired pixel art sprite sheet for a 2D action JRPG, transparent background, clean top-down readability, fixed grid layout, no baked checkerboard, no background matte, production-ready game asset sheet.
```

Add the specific asset list, palette, and cell sizing for the current request.

## Common Failure Modes

- The PNG has an alpha channel but every pixel is still fully opaque.
- A viewer's transparency checkerboard is mistaken for real transparent pixels.
- Crop rectangles are authored directly in scene code and drift out of sync.
- A single sheet mixes unrelated assets so tightly that frame maintenance becomes brittle.
- Placeholder gameplay objects are replaced visually, but tests still assume primitive shapes.
- Background cleanup removes interior art because the tolerance is too loose. Start with a tighter tolerance and verify the output before wiring it into the game.
- Alpha inspection fails because the asset path is absent (or reads a sibling `.dvc` pointer as text): the checkout is unhydrated. Run `dvc checkout` (plus `dvc pull -j 4` with local auth if objects are missing) and confirm `dvc status --json` prints `{}`.
