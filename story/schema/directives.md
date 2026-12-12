# Story Directives

Beats are Markdown files with a small directive subset. Rust parses and validates them
(`bun run story:check`); TypeScript only renders the compiled lines.

## `::: story`

Required once per beat. Declares `id`, `chapter`, and an optional `map`, which is the
default map for every dialogue block in the beat.

## `::: dialogue`

Declares one NPC dialogue branch. Fields:

- `npc` — the NPC id, which must be placed on the map.
- `branch` — when the branch plays (see below).
- `speaker` — the default speaker for the branch's lines.
- `map` — optional. Overrides the beat's map. One NPC id lives on exactly one map.
- `choices` and `shop` — optional actions (see below).

`branch` takes one of three conditions:

- `always` — the fallback. Every placed NPC needs one, so it can be talked to at any
  point of the story.
- `quest:<questId>` — while that main quest is the active one.
- `objective:<objectiveId>` — while that objective is the current one.

The current objective wins over the current quest, which wins over `always`. An NPC can
have at most one branch per condition. A `talk-to-npc` objective completes as soon as
its dialogue opens, so the `objective:` branch is the conversation that counts.

## `::: scene`

Declares a scripted scene with an `id` and an optional default `speaker` (empty means
narration). Game content plays scenes through quest effects (`play-scene`) and
discoveries (`sceneId`). Every scene the game plays must be defined by a beat.

## Lines

Each non-empty paragraph after a dialogue or scene directive is one line, until the next
directive or heading. A leading `[Name] ` sets that line's speaker, for example
`[Grik] I will, Grandfather.`

## `choices: shop`

Adds a shop action to the branch. Requires a `shop` field with a known shop ID.

## `choices: close`

Adds a Close action that dismisses the dialogue. Combine choices with commas:
`choices: shop, close`.

## `shop: <shopId>`

Required when `choices` includes `shop`. Declares which shop the NPC opens. The shop ID
is validated against the manifest's required content.

## `::: unsupported-hook`

Documents a requested engine behavior that the current parser should report rather than
generate.

Required fields are `id`, `kind`, and `reason`.

## Translations

The manifest's optional `translations: [zh-Hant, ja]` lists the locales that have a translated
copy of every beat. The translation of the manifest beat file `F` (for example
`beats/prologue/raid.md`) lives at `story/translations/<locale>/F`
(`story/translations/zh-Hant/beats/prologue/raid.md`). A declared locale with a missing file
fails the check in draft and strict mode.

A translation is the same Markdown beat format, with the same `::: story`, `::: dialogue`,
`::: scene` and `::: unsupported-hook` blocks, the scenes, dialogues and hooks each in the same
order as in English (where a scene sits between dialogues is not checked): identical beat and
scene ids, `chapter`, `npc`, `map`, `branch`, `choices`, `shop` and hook ids and kinds. Only
these change:

- `speaker:` values and `[Name] ` line prefixes. The prefix needs the ASCII space after `]`
  (a full-width space does not count): `[格里克] 我會的，爺爺。` is a speaker prefix,
  `[格里克]我會的` is plain text.
- The prose.

Each block must have the same number of lines (paragraphs) as in English, with a `[Name] `
prefix on the same lines. The check reports the first difference in each translated file, and
shows each block's lines as marks: `P` for a line with a prefix, `.` for one in the block's own
voice. A prefix typed with a full-width space shows up as a `.` where English has a `P`. For
example:

```text
translations/zh-Hant/beats/prologue/morning.md: has `scene prologue.dusk (1 lines: .)` where en has `scene prologue.opening (1 lines: .)`
```

Content references (quests, objectives, shops, scene coverage) are validated on the English
beats only.

The check compares shape only, never prose or speaker names. An English edit that keeps the
same blocks, line count and prefixes (changing "Four clumps" to "Five clumps", say) passes
with the old translation, and so does an English copy pasted in as a placeholder translation.
Whoever edits an English line updates or reviews every translation of it in the same change.
