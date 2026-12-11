# Gliese

A JRPG vertical slice: a [Phaser 4](https://phaser.io/) game embedded in a
[Svelte 5](https://svelte.dev/) UI, shipped as a [Tauri v2](https://tauri.app/)
desktop app for macOS and Windows.

You play Grik, a young goblin hunter. The humans who came to his island raid his village,
kill his family and carry off his sister and the girl he loves, and he swears revenge.
See the [high-level story plan](https://app.notion.com/p/403586265aa9813c9adbdd7f93a4df56) on Notion
and `docs/stories/prologue.md`.

The game world — a village hub, its interiors, a layered overworld, and a two-stage
ruins dungeon — is authored as data under `src/lib/game/content/`. Story prose lives
separately in `story/` and is compiled by Rust, so it never ships inside the frontend
bundle.

## Prerequisites

- [Bun](https://bun.sh/)
- A [Rust toolchain](https://rustup.rs/) (1.77.2+) and the
  [Tauri system dependencies](https://tauri.app/start/prerequisites/) for your platform —
  needed for the desktop shell, but not for browser-only development.
- Python 3.12 + pip (or an existing `dvc` install matching the pins) for
  restoring the DVC-managed game assets — see below.

## Game assets (DVC)

Large art/audio binaries are tracked with [DVC](https://dvc.org/) on Google
Drive, not in Git: a fresh clone contains only small sibling `*.dvc` pointer
files — the image paths themselves are absent. Restore the real bytes before
running or building the game:

```sh
pip install -r requirements-dvc.txt   # Python 3.12
dvc pull -j 4                         # fetch missing objects and check them out
dvc status --json                     # must print exactly {}
```

Pulling needs your local Drive auth (`.dvc/config.local`, never committed); a
bare `dvc checkout` only works once the cache is populated. A new writer first creates that file
with `dvc remote modify --local gdrive_storage gdrive_acknowledge_abuse true`
(your Google account needs access to the shared Drive folder), then runs
`dvc pull -j 4` on the empty cache as the first real step — DVC opens a
browser OAuth flow with its bundled default client (the shared client can be
slow or rate-limited; alternatively configure your own OAuth client with
`dvc remote modify --local gdrive_storage gdrive_client_id <id>` and
`dvc remote modify --local gdrive_storage gdrive_client_secret <secret>` —
`gdrive_user_credentials_file` instead points at a stored user-token file,
not a client JSON). To change an asset, edit it in its
owning DVC target, run `dvc add <target>` then `dvc push -j 4` **before**
committing and pushing the pointer files; only a machine with working Drive
write access can publish. Generated screenshots and verification evidence go
in `test-results/`, `.artifacts/`, or `verification-output/` — never inside
DVC-managed directories. The full workflow, tile source/output pairing, and
troubleshooting live in `CLAUDE.md` ("DVC-managed assets").

## Running it

```sh
bun install
```

There are two ways to run the game, and they differ in more than just the window:

```sh
bun run dev          # browser only, http://localhost:5173 — saves go to localStorage
bun run tauri dev    # full desktop app — saves go to a JSON file in the OS app-data dir
```

`bun run dev` is the fast loop and needs no Rust toolchain. It serves story dialogue from
a browser fixture rather than the Rust story runtime, which is fine for gameplay work but
means it is not a faithful preview of a release build.

## Building

```sh
bun run build        # browser bundle → dist/
bun run tauri build  # desktop release: installers for the current platform
```

`bun run tauri build` is the real release path. It runs a strict story check, builds the
frontend in Tauri mode, and verifies no story prose leaked into the bundle before packaging.
It also requires a fully hydrated checkout (`dvc checkout`): a release build fails rather
than shipping without the game assets.

## Testing

```sh
bun run test                   # unit + e2e
bun run test:unit -- --run     # unit only, one-shot (omit --run to watch)
bun run test:e2e               # Playwright, against a preview build
bun run check                  # svelte-check
bun run lint                   # prettier + eslint
```

Rust tests live in `src-tauri/` and run with `cargo test` from that directory.

## Editing the story

Dialogue is authored as Markdown beats under `story/beats/`, indexed by `story/manifest.yaml`.
After changing anything there, regenerate the compiled Rust catalog and commit the result:

```sh
bun run story:check
```

Skipping this fails CI and `bun run tauri build`, both of which check that the generated
catalog matches the source.

## More

- `CLAUDE.md` — architecture reference: the Phaser↔Svelte bridge, save format, story
  pipeline, and content model. The most detailed map of the codebase.
- `docs/plans/` — implementation plans, including the original vertical slice and the
  Rust story pipeline.
- `docs/stories/prologue.md` — the scene-by-scene prologue outline. The high-level story
  plan lives on Notion.
