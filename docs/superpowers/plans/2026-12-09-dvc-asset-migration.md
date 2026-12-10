# Gliese — DVC asset migration: design specification and implementation plan

Status: draft design / implementation handoff (2026-12-09). One PR for the migration; extend this draft branch for implementation rather than opening a second migration PR. History rewriting is a separately authorized **post-merge operation**, not a PR change.

Source: **Game Repo Slimming & DVC Migration Plan v2 (Agent Handoff)**, sections 1–6. This repository-specific plan supplements that runbook; its retention, backup, authentication, verification, and rollback requirements remain binding. The private handoff document URL is intentionally not copied to this public repository.

## 1. Current state and motivation

Read-only audit of `cwchanap/Gliese` at main `b475642df449e9cb2540ef9d807d2c45d6092134` (GitHub branch metadata, complete recursive Git tree, selected source files and workflow). Re-audit against current main before executing.

- Svelte 5 + Phaser 4 + Vite 8 frontend, Bun lockfile, Tauri 2/Rust native shell. Vite serves `public/` directly and copies it into `dist/`; Tauri consumes `../dist`. Keep the filesystem layout and asset URLs unchanged.
- GitHub repository size field: 800,271 KB (API-reported, not a measured fresh clone or .git size). Current main contains 859 blobs totaling 120,535,423 bytes, including 230 proposed DVC binary files totaling 66,874,453 bytes (~66.9 MB decimal). This is a logical tree inventory, not a deduplicated pack size or historical-blob measurement.
- Runtime art: 73 PNG/JPEG files (54,924,170 bytes), including the 10,555,120-byte `public/game/assets/overworld/tiles.png` and 4,708,114-byte `animation-pack.png`. Audio: 27 MP3 files (7,422,947 bytes). Tile-ready inputs: 130 PNG files (4,527,336 bytes) under `art/overworld/`.
- Documentation: 113 tracked PNG/JPG/GIF files totaling 47,008,226 bytes; these include curated visual references and reports. Tauri icons: 16 files totaling 513,373 bytes.
- `.github/workflows/ci.yml` is the only current workflow: Build & Lint, Unit Tests (Vitest + coverage), Rust Build & Lint, Rust Unit Tests (coverage), Playwright E2E. Already triggers on main pushes and PRs (including drafts). E2E uses Chromium, two CI workers, zero retries, a 20-minute job cap and setup-aware timeout calculation.
- `AGENTS.md` is a symlink to `CLAUDE.md`; edit the real target and retain the symlink. README describes browser and native commands. Preserve the Rust-owned story pipeline, checked-in generated.rs, JSON manifests, navigation and textual asset definitions.
- No .dvc config, .gitattributes or .lfsconfig found at the inspected tip. This does **not** establish no historical LFS usage.
- GitHub returned 45 branches (main plus 44 non-main), zero open PRs and no tag refs at the audit point. Some branches are old agent/design branches, but their merge status and pending binary edits are not established. Do not assume they are disposable. Branch metadata reported main unprotected; re-check branch protection and rulesets before the rewrite.
- Full history/local Git object audit, local stashes, clone sizes, LFS object inventory, remote authentication and CI runtime measurements require a real Git checkout and credentials. They are Phase 0/1 implementation gates, not completed checks.

Evidence: `package.json`, `vite.config.ts`, `playwright.config.ts`, `.github/workflows/ci.yml`, `.gitignore`, `.prettierignore`, `src-tauri/tauri.conf.json`, `CLAUDE.md`, `README.md`, `codecov.yml` at the audited SHA.

## 2. Goals and non-goals

Move large versioned binary inputs/runtime assets out of Git and restore them at the same paths before asset-dependent development, builds and tests. Personal Google Drive is the default DVC remote; local desktop OAuth for writes, Viewer service account for headless CI reads. No paid storage service, runtime downloads, new asset formats, art creation, application changes, packing/atlasing, DVC pipelines, bespoke asset scripts, automated remote GC, or Git LFS migration of historical assets. Document the future R2 path only. Retain all remote DVC objects from migration onward; pre-migration commits need not build from rewritten Git alone and remain recoverable from the external backup.

Gliese is a rollout candidate. Confirm pilot status first: if no prior repository completed the v2 pilot, designate one pilot before other destructive rollouts; use Gliese as the pilot only if selected. Record Gliese metrics regardless.

## 3. Proposed path classification (Phase 0 approval required)

| Path(s), at current main | Disposition | Rationale |
| --- | --- | --- |
| `public/game/audio/` | DVC directory | 27 MP3s; binary-only. |
| `public/game/assets/{interiors,items,overworld,snare-battle}/` | DVC four directories | Binary-only at audited SHA; interiors 9 PNGs; overworld 2 PNGs and 1 JPG; item and battle sprites. |
| `public/game/assets/heroic-ui/{busts,enemies}/` | DVC two directories | Binary-only. Do not DVC-track the whole heroic-ui directory. |
| Eight top-level PNGs in `public/game/assets/` | DVC explicit files | animation-pack, battle-neutral, battle-ruins, environment-dressing, interior-props, npc-pack, starter-pack, terrain-tiles (all .png). |
| Five top-level PNGs in `public/game/assets/heroic-ui/` | DVC explicit files | battle-backdrop, grik-paper-doll, grik-portrait, title-key-art, victory-flourish (all .png). |
| `art/overworld/` (includes objects/) | DVC directory | 130 tile-ready PNG source inputs required to rebake tiles/objects. Version both input and shipped output; do not regenerate on every build. |
| `public/game/assets/heroic-ui/icons/*.svg`, other SVGs | Git | 8 tiny textual command icons, favicon and source SVGs; keep text editable and Git-visible. |
| `src-tauri/icons/` | Git | Small ~0.51 MB packaging inputs; Rust/Tauri jobs can stay DVC-free. |
| `docs/**` curated current screenshots, GIFs, visual references | Git (proposed explicit exception) | ~47 MB current evidence; keeps Markdown images rendered on GitHub, preserves `validate-heroic-ui-art` runtime capture checks. Review whether any current evidence is unnecessary at Phase 0; no automatic deletion or migration of curated references. |
| All source code, scripts, story Markdown/YAML, `generated.rs`, TS/JSON manifests, configs, lockfiles and DVC metadata | Git | Build-critical textual inputs, code review and agent readability. |
| `node_modules/`, `dist/`, `src-tauri/target/`, `src-tauri/gen/`, coverage, test-results, playwright-report, `.artifacts/`, verification-output, output, artifacts and generated debug captures | Exclude | Reproducible output, not DVC content. Extend narrow ignore rules only if audit identifies gaps. |
| Historical obsolete/renamed/deleted binaries and generated captures | Strip approved paths after merge | Inventory across retained refs; protect current curated evidence and intentionally retained binary OIDs. No speculative blanket docs/, public/, art/ or extension strip. |
| Uncompressed working sources (.psd/.blend/raw captures) | External only if encountered | Not in inspected tree; do not add to DVC or Git. |

Expected initial targets: 8 directory pointers (audio, four runtime dirs, two Heroic UI dirs, art/overworld), 13 individual PNG pointers; verify exact set after full inventory. Each binary-only directory must be revalidated immediately before `dvc add`; if it gains text, use narrower targets instead. Directory pointers group metadata, not remote objects (230 unique files at most plus manifests, dedup dependent). New assets should follow the existing ownership pattern; never add textual files into DVC-only dirs. No path/URL changes or asset changes in this PR.

## 4. Target developer and CI architecture

### Storage, toolchain and developer workflow

Use one root `requirements-dvc.txt` with exact, tested compatible `dvc` and `dvc-gdrive` pins; test with Python 3.12 in local/CI and select pins during implementation rather than claiming unverified versions. Initialize DVC with default `gdrive_storage`, approved folder ID, `core.autostage true`, `gdrive_acknowledge_abuse true`, jobs 4. Use --local for every auth option. Secret JSON and OAuth secrets remain outside Git; never commit .dvc/config.local. This repo is public: do not publish a private folder ID or credentials without confirming folder ID disclosure is acceptable (folder ID is not a credential; permissions remain restricted). If required, choose a local remote URL override and document it explicitly before execution, with identical CI/dev target.

In clean checkouts, install pinned tools then `dvc checkout` and verify clean `dvc status --json`; fall back to `dvc pull -j 4` with local auth if missing. Active working trees: `git status` AND `dvc status` before restoring; don't force checkout or overwrite intentional edits; run `dvc add` on the owning target after edits, push DVC first, then commit/push pointer(s). Document tile workflow: restore source and runtime assets, edit source, `bun run map:tileset`, add both changed owning DVC targets, run validators, push. Local `dvc gc -w` allowed only with awareness of pending edits; cloud GC prohibited. README quick start and real CLAUDE.md guide include asset restore prerequisite before bun dev/build/e2e/Tauri, explicit commands, troubleshooting, and instructions for MCP-only coding agents: GitHub file reads return pointer metadata, not binaries; actual binary inspection requires authorized DVC checkout or resolving the directory manifest and object in the connected storage. Never assume a pointer is an image or edit it manually.

### CI job dependency mapping

Keep existing workflow and commands; introduce one lightweight local composite action (CI step reuse only, no new DVC CLI wrapper) for cache restore/checkout/fallback/prune/save; one asset-cache seed job prepares the common cache outside E2E's timed job. Consumers restore the same key, run local checkout/status, and retain the same conditional fallback if cache is unavailable. Use existing Ubuntu 24.04 runners and checkout settings unless there is a verified need to change them. Keep all current checks blocking.

| Existing job | Migration change |
| --- | --- |
| build-and-lint | Separate code-only lint/type check/story-reference consistency from Vite web + Tauri-mode frontend builds/prose assertion. Code-only job runs on unhydrated checkout. Asset-dependent build waits for seed and restores assets before Vite build. |
| unit-test | Split only byte-dependent tests into explicit Vitest asset project/selection; existing node/browser code-only tests remain DVC-free and keep coverage. Keep asset project blocking in asset build/check job or dedicated job if needed; preserve coverage across both reports (distinct report flags/files; verify Codecov combined frontend/Rust statuses and no lost coverage). |
| rust-build-lint, rust-test | Remain DVC-free (keep native icons, textual story assets and generated.rs in Git); verify both commands actually pass on unhydrated checkout; if a real additional dependency exists, classify it narrowly rather than weakening checks. |
| e2e | Needs asset-cache seed; checkout and restore assets before `bun run test:e2e` (which already builds). Existing Chromium install, two workers, zero retries, 20-minute cap and report upload remain; record restore time in setup budget, don't silently reduce suite coverage. |

Confirmed byte-dependent tests (inspect all tests/imports and extend this list before switching):
- `src/lib/game/content/assets.test.ts` reads animation sheet with sharp.
- `src/lib/game/content/maps/grid/tileset.test.ts` reads shipped PNG and JPEG.
- `src/lib/game/content/village-interior-assets.asset.test.ts` verifies exact image SHA-256, dimensions and alpha via `tools/validate-village-interior-art.ts`.
- `tools/validate-heroic-ui-art.test.ts` validates runtime art and `docs/visual-references/heroic-ui/runtime` captures via sharp/stat. Keep the captures tracked.

Prefer a small explicit list shared by Vitest project include/exclude; no changes to assertions or renaming test cases merely to make CI green. Run full suite locally (all projects), code-only suite on unhydrated checkout, asset tests on hydrated checkout and compare discovered test counts and coverage to baseline. Audit other asset tests/tools (including `world.test.ts`, navigation generators, etc.) by actual reads/imports, not filenames alone. Update prettier ignores for DVC-generated metadata if required by lint. Exclude .dvc/cache from formatting/lint scans without suppressing code checks.

### Cache-first contract

- Trigger on both PRs to main and pushes to main (already present). Workflow concurrency group workflow/ref; cancel in progress on non-default refs only.
- Use actions/setup-python with pinned Python 3.12 and install requirements-dvc.txt. Restore only .dvc/cache with actions/cache/restore@v4; key `dvc-cache-v1-${{ hashFiles('**/*.dvc', '.dvc/config') }}` and restore prefix `dvc-cache-v1-`. Bump version when cache layout changes; not keyed by commit.
- No Drive credentials in checkout/status step. Checkout must succeed **and** JSON status be exactly empty object (parse JSON and fail closed on malformed/nonzero). Do not use `dvc status` alone as proof of bytes; SHA-256 parity checked separately.
- On failure only, configure local gdrive_use_service_account and expose GDRIVE_CREDENTIALS_DATA in that pull step, run `dvc pull -j 4`, repeat local clean status verification. Fail clearly if secret absent, access denied or missing objects; do not skip asset-dependent checks. Remove local auth override after fallback (even on failure); no key material in caches or artifacts. Fork PRs have no secret: warm main cache can be used for unchanged asset revisions; cold or new-object fork runs fail with actionable guidance, use trusted same-repository branch for changes. Never use pull_request_target to run untrusted code with secrets.
- On non-exact hit (including prefix hit), local-only `dvc gc -w -f` then immediately actions/cache/save@v4 before build/tests. Asset seed serializes initial restoration so consumers ordinarily do not multiply Drive reads; consumers run same fallback if eviction/race/failed save, verify restored bytes before using. If an exact cache key is corrupt, fail/repair pull and explicitly delete the bad key using supported cache controls before re-verification; immutable key cannot be overwritten silently. Main push seeds baseline; rely on GitHub LRU, no automated cleanup.
- Keep .dvc/config.local ignored, no secret environment on warm-cache runs. Record cold/warm timings, footprint, hit/miss and Drive API usage. Watch runner disk with copy cache plus working tree; preserve E2E time budget. No extra asset artifact transport or custom service.

## 5. Execution plan — single migration PR (Phases 0–3)

### Phase 0: audit and immutable backup (before untracking any asset)
1. Ensure clean worktree or preserve all uncommitted changes externally; identify local worktrees/stashes and remote heads/tags/PRs, exact SHAs and whether branches are active. Record fresh full clone and .git sizes, git count-objects -vH, disk/file counts, file extensions and source/test asset dependencies.
2. Run git-filter-repo --analyze on a fresh clone and a full rev-list/cat-file largest-blob scan over all refs. Review obsolete and renamed paths, including old generated verification screenshots; build explicit strip path list and approved unwanted blob OID inventory (exclude deliberately retained shared OIDs). Detect historical LFS using git log --all -S "filter=lfs" on .gitattributes (including nested files), .lfsconfig history, command -v git-lfs and git lfs ls-files --all, without swallowing errors. Obtain operator approval of classification, including curated-evidence exception, before proceeding.
3. Make immutable external pre-migration mirror (Recovery Point 1) and capture full remote refs. If LFS was ever used, fetch all required historical LFS objects into mirror; verify isolated restore including representative historical LFS payloads. Abort if unavailable. Materialize current LFS objects, reject pointer stub files, generate sorted SHA-256 manifest of all 230 approved targets (adjust count if audit changes), and store externally. Measure baseline visual captures/audio using identical browser build, viewport, locale and save/scene state. Keep comparison evidence outside the repository / generated output ignored.
4. Resolve prerequisite Drive folder, API enablement, local OAuth desktop client, Viewer service account secret and pilot decision. Validate exact requirements pins on Python 3.12. Do not commit auth or backup materials.

### Phase 1: DVC setup and migration
1. Initialize and configure DVC; configure local OAuth and test write with a small real temporary file. In an empty isolated cache, verify headless read-only service-account pull; ensure it cannot write by Viewer role. Remove temporary DVC target, file, and ignore entry; confirm no smoke artifacts in commit (remote smoke object need not be GC'd).
2. Untrack approved binary-only dirs/files with git rm --cached (recursive only for approved dirs), retain working bytes, remove only obsolete LFS rules if needed, dvc add exact targets, verify SHA-256 before and after add, dvc push -j 4 before pushing Git pointers.
3. Review staged tree: no missing textual files, no secrets/LFS stubs/outputs, exact pointer/ignore coverage, unchanged runtime paths, retained docs and Tauri icons; verify all expected target paths are represented and no tracked binary duplication remains under approved targets. Commit DVC metadata and requirements.

### Phase 2: adapt CI and documentation
1. Implement cache restore action, seed job, consumer steps, concurrency and split jobs as in section 4. Retain existing checkout credentials policy and coverage checks; keep story generation and frontend prose guard intact.
2. Classify tests, configure explicit Vitest project selection, update commands/documentation while preserving full local default suite; make code-only jobs prove they work before hydration.
3. Update real CLAUDE.md (AGENTS symlink unchanged), README, relevant ignore/format config. Explain source/output tile pairing, DVC-only paths, restore workflows, safe active edits, LFS if retained, CI secret names and troubleshooting. Document future R2 migration (complete non-shallow history; dvc fetch --all-commits from Drive; push all to new remote; verify intermediate and head revisions; locally override remote at old commits; cutover only after completeness; no implementation now).

### Phase 3: automated verification before merge

Use same PR for Phases 0–3. A disposable scratch branch is only a verification fixture, never a second PR. Do not merge before passing checks. Restore a fresh clone of PR branch from Drive with empty cache and compare full SHA-256 manifest. On scratch branch, commit a small reversible asset change that preserves asset validity, DVC push first, and restore both revisions from empty caches with exact checksums; run incremental cache case on the scratch branch using a PR-context-compatible workflow run (if current triggers do not cover scratch pushes, use a temporary push trigger restricted to the scratch branch, or an isolated test on the same draft PR branch then revert the temporary revision before merge). Ensure scratch refs and test-only workflow changes are removed before merge; never discard remote historical objects by cloud GC. Verify final main push seeds cache.

| Automated acceptance criterion | Evidence / verification |
| --- | --- |
| Asset and text parity | Fresh PR clone SHA-256 matches 100% of approved binary paths, zero LFS stubs; exact preserved tree path/mode/blob comparison for non-migrated files (allow only intended metadata/CI/doc changes); all tracked asset URLs unchanged. |
| Cold-cache CI | Remove relevant caches via supported UI/gh controls or use isolated new key; fallback reads as Viewer, verifies clean status, local GC, saves cache before build/test; all checks pass. |
| Warm-cache CI | Same pointer/config hash, code-only change or rerun; checkout/status succeeds, fallback skipped, no Drive credentials/API requests; log/cache evidence. |
| Incremental reuse and multi-revision restore | One valid modified asset revision uses prefix cache, fetches only missing object(s) and any new directory manifest, GC/save new cache, both revisions restore checksum-exact from empty caches. Record logs and delete scratch branch before merge. |
| Existing CI unchanged in quality | Lint, typecheck, story references, Vite and Tauri-mode frontend builds/prose guard, all Vitest projects including byte checks, Codecov baseline/status, Rust fmt/clippy/build/story check/test, entire Playwright suite pass; no tests omitted or weakened. Unhydrated code-only jobs pass without DVC pulls. |
| MCP E2E gameplay (one platform) | Browser MCP launch of hydrated `bun run dev` or production preview, title -> new game -> field movement -> interior -> encounter/battle -> return; verify no asset 404/decode/Phaser console errors, loaded textures and representative music/SFX via browser/network/audio observations. Existing Playwright E2E (including 'entry map boots with no game console errors') still runs. |
| Visual and audio parity | MCP before/after captures at same viewport, locale, save/test state (title, field, painted interior, battle/HUD); compare screenshots with deterministic frame/capture setup or document transient animation differences. No UI changes or new mockups intended. Verify representative title BGM, field/ambience and battle SFX playback, no unexpected silence or errors; checksums match. Save evidence externally or CI artifacts, not generated images in Git. |
| Developer workflow and recovery | Tested pins same on dev/CI, auth smoke cleanup, fresh clone instructions, pending asset edit preservation, DVC push-before-Git, no remote GC; Recovery Point 1 restores in isolated checkout. |

No human sign-off is an acceptance criterion; operator approvals are execution prerequisites for protected actions. No native visual acceptance required (no platform-specific changes). Do not claim these tests passed until executed.

## 6. Post-merge history rewrite — Phases 4–5 (separate operator-authorized maintenance)

Follow v2 sections 4–5 exactly. This is **not** authorized by creation/merge of this draft. Do not start before successful Phase 3, a main cache seed, and explicit operator authorization for write freeze, branch/tag treatment and temporary force-push permissions.

1. Freeze writes through all verification; inventory branches/tags/PRs again. Reconcile all active pre-DVC branch changes, including branch-specific assets, with migrated main and push all DVC objects; archive/delete stale branches only as explicitly approved, no guessed branch deletions. Verify both LFS and non-LFS recoverability. Capture Recovery Point 2 (verified post-merge/pre-rewrite external mirror + exact refs + retained LFS data if applicable). Store pre-rewrite main and active branch tree entries (path, mode, blob SHA) and expected retained metadata, DVC pointers, code, docs, icons.
2. Create isolated bare repo; fetch only refs/heads/* and refs/tags/*, excluding GitHub-managed refs/pull/*; run git-filter-repo --paths-from-file <approved-strip-paths> --invert-paths. Include current migrated paths, obsolete/renamed/deleted binary paths and generated outputs, not any retained files. Re-add origin without fetching old objects. Compare all expected preserved main/active branch tip tree entries byte-for-byte (full trees should match for migrated active tips); exact comm intersection of approved unwanted OIDs vs reachable OIDs across rewritten heads/tags must be empty. Inspect largest remaining blobs, refs removed by rewrite, expected rewritten tips and new pack sizes; abort before publishing on mismatch.
3. Compare old/new ref inventories; publish only inventoried rewritten heads/tags, using explicit expected SHA force-with-lease per ref, including explicitly approved deletions of dropped refs; no unrestricted mirror push, no blind force-push. Ignore peeled tag entries when comparing actual refs. Keep freeze active if any partial push or mismatch.
4. Under freeze, clone freshly from GitHub; record .git/clone size and verify stripped OIDs absent from retained branch/tag history, preserved tree, fresh dvc pull and checksums, build/tests. Restore both recovery mirrors in scratch clones. Clear exact and fallback DVC cache keys and rerun CI on the exact rewritten main SHA: cold fallback/save success then warm checkout/status without Drive access. Check CI and ref inventory before releasing freeze; no new verification commits during freeze. GitHub PR refs/server GC may retain objects temporarily; report fresh-clone reduction separately.
5. If Phase 4/5 fails, restore Recovery Point 2 (merged DVC migration retained): snapshot current remote refs, restore LFS payloads first if required, push only approved refs with expected current SHAs (empty expected value for deleted refs to recreate), verify restored ref inventory equals Recovery Point 2. Keep freeze until verified; Recovery Point 1 is immutable historical recovery if ever needed, using same scoped lease procedure. Never use git push --mirror for rollback.
6. Restore branch protection/rules, lift freeze only after success, require fresh clones for every agent/developer. Publish metrics: pre/post .git and fresh-clone sizes, cold/warm times, cache footprint/hit rate, Drive API requests/quota, runner free disk, remaining intentional Git binaries and GitHub storage reclamation caveat. Confirm material shrinkage relative to measured baseline (no invented numeric target); if not, analyze retained refs/blobs before concluding. No automatic remote GC.

## 7. Risks and decisions to verify

- Current docs evidence exception intentionally trades ~47 MB of current tracked tree for GitHub-rendered documentation; Phase 0 operator may choose narrower retention. Historical generated capture bloat must still be audited and stripped where approved.
- Public repository and Drive service-account availability: confirm folder ID handling and read-only credentials, do not make Drive folder public merely to make fork CI pass.
- Many stale branches can reintroduce old assets; do not rewrite until active branch content/refs resolved, backups verified, and authorized freeze in place.
- CI time budget and coverage: seed once, restore outside E2E tests, retain all assertions and Codecov coverage. If cold restoration is too slow, use measured pilot results to decide any job timeout/cache optimization, not a new storage service or silent timeout inflation.
- Exact pins, historical strip paths/OIDs, LFS retention and actual before/after metrics are deliberately deferred to executable audit; neither backup nor migration nor history rewrite has been performed in this planning PR.
