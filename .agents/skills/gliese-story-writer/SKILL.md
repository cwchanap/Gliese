---
name: gliese-story-writer
description: Use when writing or editing Gliese story beat Markdown for the Rust story pipeline.
---

# Gliese Story Writer

Use this when writing or editing Gliese story content.

## Required Workflow

1. Read `story/manifest.yaml`.
2. Read only the beat files you need under `story/beats/`.
3. Preserve existing IDs unless explicitly asked to rename them.
4. Write dialogue as normal Markdown paragraphs.
5. Use directive blocks only for engine metadata.
6. Use `::: unsupported-hook` for story needs the engine cannot run yet.
7. When you edit an English beat, update each of its translations in the same change:
   `story/translations/<locale>/<same path>` for every locale in the manifest's
   `translations` (zh-Hant and ja, for example
   `story/translations/ja/beats/prologue/raid.md`). Keep the same blocks and the same line
   count per block, with `[Name] ` prefixes (ASCII space after `]`) on the same lines; only
   `speaker:` values, the names in those prefixes, and prose differ. Names follow
   that locale's UI file (`src/lib/game/i18n/messages/zh-Hant.ts`, `ja.ts`).
8. Run `bun run story:check`; it fails when a translation drifts from the English shape.
9. Summarize changed beats and any integration-report entries.

## Do Not Edit

- `src-tauri/src/story/generated.rs`
- compiled Rust story output
- frontend generated assets

## References

- `story/schema/directives.md`
- `.agents/skills/gliese-story-writer/examples/dialogue-beat.md`
- `.agents/skills/gliese-story-writer/references/story-format.md`
