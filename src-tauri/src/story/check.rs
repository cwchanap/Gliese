use std::collections::{BTreeSet, HashSet};
use std::error::Error;
use std::fmt;
use std::fs;
use std::io::ErrorKind;
use std::path::Path;

use super::beat::{parse_beat_markdown, BeatLine, StoryBeat, UnsupportedHook};
use super::codegen::{generate_browser_catalogs_json, generate_story_catalogs_source};
use super::compiler::{compile_catalog, parse_branch_condition};
use super::manifest::{parse_manifest, validate_manifest, StoryManifest};
use super::reference;
use super::types::{StoryBranchCondition, StoryCatalog};

const GENERATED_RUST_PATH: &str = "src-tauri/src/story/generated.rs";
const GENERATED_BROWSER_PATH: &str = "src/lib/game/story/browser-catalog.generated.json";
const REPORT_PATH: &str = "story/reports/story-integration-report.md";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CheckMode {
    Draft,
    Strict,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoryCheckResult {
    pub integration_report: String,
    /// The default locale first, then each translation in manifest order.
    pub catalogs: Vec<StoryCatalog>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoryCheckArgs {
    pub mode: CheckMode,
    pub write_report: bool,
    pub write_generated: bool,
    pub check_generated: bool,
}

/// Game content ids the story may reference, exported from TypeScript into `reference.rs`.
#[derive(Debug, Clone, Copy)]
pub struct ContentReferences {
    pub quest_ids: &'static [&'static str],
    pub objective_ids: &'static [&'static str],
    pub shop_ids: &'static [&'static str],
    /// `(mapId, dialogueId)` for every NPC placed in the world.
    pub npc_placements: &'static [(&'static str, &'static str)],
    /// Scene ids that quest content plays; each must be defined by a beat.
    pub scene_ids: &'static [&'static str],
}

impl ContentReferences {
    pub fn generated() -> Self {
        Self {
            quest_ids: reference::QUEST_IDS,
            objective_ids: reference::OBJECTIVE_IDS,
            shop_ids: reference::SHOP_IDS,
            npc_placements: reference::NPC_PLACEMENTS,
            scene_ids: reference::SCENE_IDS,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StoryCheckError {
    message: String,
}

impl fmt::Display for StoryCheckError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl Error for StoryCheckError {}

impl StoryCheckError {
    fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
        }
    }
}

pub fn parse_story_check_args<I, S>(args: I) -> Result<StoryCheckArgs, StoryCheckError>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    let mut mode = None;
    let mut write_report = false;
    let mut write_generated = false;
    let mut check_generated = false;

    for arg in args {
        match arg.as_ref() {
            "--mode=draft" => {
                if mode.replace(CheckMode::Draft).is_some() {
                    return Err(StoryCheckError::new("mode specified more than once"));
                }
            }
            "--mode=strict" => {
                if mode.replace(CheckMode::Strict).is_some() {
                    return Err(StoryCheckError::new("mode specified more than once"));
                }
            }
            arg if arg.starts_with("--mode=") => {
                return Err(StoryCheckError::new(format!("invalid mode argument {arg}")));
            }
            "--write-report" => write_report = true,
            "--write-generated" => write_generated = true,
            "--check-generated" => check_generated = true,
            arg => {
                return Err(StoryCheckError::new(format!("unknown argument {arg}")));
            }
        }
    }

    if write_generated && check_generated {
        return Err(StoryCheckError::new(
            "cannot combine --write-generated with --check-generated",
        ));
    }

    Ok(StoryCheckArgs {
        mode: mode.unwrap_or(CheckMode::Draft),
        write_report,
        write_generated,
        check_generated,
    })
}

pub fn run_story_check(
    mode: CheckMode,
    write_report: bool,
    write_generated: bool,
    check_generated: bool,
) -> Result<StoryCheckResult, StoryCheckError> {
    let root = std::env::current_dir().map_err(|error| {
        StoryCheckError::new(format!("failed to determine current directory: {error}"))
    })?;
    let result = check_story_package(mode, &root, ContentReferences::generated())?;

    if write_report {
        write_file(&root.join(REPORT_PATH), &result.integration_report)?;
    }

    let generated = [
        (
            GENERATED_RUST_PATH,
            generate_story_catalogs_source(&result.catalogs),
        ),
        (
            GENERATED_BROWSER_PATH,
            generate_browser_catalogs_json(&result.catalogs),
        ),
    ];
    for (relative_path, contents) in &generated {
        let path = root.join(relative_path);
        if write_generated {
            write_file(&path, contents)?;
        }
        if check_generated {
            let current = fs::read_to_string(&path).map_err(|error| {
                StoryCheckError::new(format!("failed to read {}: {error}", path.display()))
            })?;
            if &current != contents {
                return Err(StoryCheckError::new(format!(
                    "{} is out of date; run bun run story:check",
                    path.display()
                )));
            }
        }
    }

    println!("{}", result.integration_report);
    Ok(result)
}

fn write_file(path: &Path, contents: &str) -> Result<(), StoryCheckError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| {
            StoryCheckError::new(format!(
                "failed to create directory {}: {error}",
                parent.display()
            ))
        })?;
    }
    fs::write(path, contents).map_err(|error| {
        StoryCheckError::new(format!("failed to write {}: {error}", path.display()))
    })
}

fn check_story_package(
    mode: CheckMode,
    root: &Path,
    references: ContentReferences,
) -> Result<StoryCheckResult, StoryCheckError> {
    let story_root = root.join("story");
    let manifest_path = story_root.join("manifest.yaml");
    let manifest_source = fs::read_to_string(&manifest_path).map_err(|error| {
        StoryCheckError::new(format!(
            "failed to read manifest {}: {error}",
            manifest_path.display()
        ))
    })?;

    let manifest = parse_manifest(&manifest_source).map_err(|error| {
        StoryCheckError::new(format!(
            "failed to parse manifest {}: {error}",
            manifest_path.display()
        ))
    })?;

    let mut beat_sources = Vec::new();
    for manifest_beat in manifest_beats(&manifest) {
        let beat_path = story_root.join(&manifest_beat.file);
        let source = fs::read_to_string(&beat_path).map_err(|error| {
            StoryCheckError::new(format!(
                "failed to read beat {}: {error}",
                beat_path.display()
            ))
        })?;
        beat_sources.push((manifest_beat.file.clone(), manifest_beat.id.clone(), source));
    }

    let mut translation_sources = Vec::new();
    for locale in &manifest.translations {
        for manifest_beat in manifest_beats(&manifest) {
            let path = story_root.join(translation_file(locale, &manifest_beat.file));
            match fs::read_to_string(&path) {
                Ok(source) => {
                    translation_sources.push((locale.clone(), manifest_beat.file.clone(), source))
                }
                // `check_story_package_sources` reports the file as missing.
                Err(error) if error.kind() == ErrorKind::NotFound => {}
                Err(error) => {
                    return Err(StoryCheckError::new(format!(
                        "failed to read translation {}: {error}",
                        path.display()
                    )));
                }
            }
        }
    }

    check_story_package_sources(
        mode,
        &manifest_source,
        beat_sources,
        translation_sources,
        references,
    )
}

/// Where the translation of the manifest beat file `file` lives, relative to `story/`.
fn translation_file(locale: &str, file: &str) -> String {
    format!("translations/{locale}/{file}")
}

/// `beat_sources` is `(file, beat id, source)` for each manifest beat. `translation_sources`
/// is `(locale, beat file, source)` for each translation file that exists; a file missing
/// for a declared locale is reported here.
fn check_story_package_sources(
    mode: CheckMode,
    manifest_source: &str,
    beat_sources: Vec<(String, String, String)>,
    translation_sources: Vec<(String, String, String)>,
    references: ContentReferences,
) -> Result<StoryCheckResult, StoryCheckError> {
    let manifest = parse_manifest(manifest_source).map_err(|error| {
        StoryCheckError::new(format!("failed to parse story manifest: {error}"))
    })?;

    let mut errors = validate_manifest(&manifest);
    let manifest_is_valid = errors.is_empty();
    let mut beats = Vec::new();
    for (path, expected_id, source) in beat_sources {
        match parse_beat_markdown(&source) {
            Ok(beat) => {
                if beat.id != expected_id {
                    errors.push(format!(
                        "{}: beat id {} does not match manifest id {}",
                        path, beat.id, expected_id
                    ));
                }
                errors.extend(
                    validate_beat_references(&beat, &references)
                        .into_iter()
                        .map(|error| format!("{}: {}", path, error)),
                );
                beats.push(beat);
            }
            Err(error) => errors.push(format!("{}: {}", path, error)),
        }
    }
    errors.extend(validate_manifest_beat_references(&manifest, &beats));

    // Translations are checked once the manifest itself is valid. Content references and
    // coverage stay on the default locale; a translation only has to mirror its beat's shape.
    let mut translated_beats = Vec::new();
    if manifest_is_valid {
        for locale in &manifest.translations {
            let translated = parse_translated_beats(
                locale,
                &manifest,
                &beats,
                &translation_sources,
                &mut errors,
            );
            translated_beats.push((locale, translated));
        }
    }

    if !errors.is_empty() {
        return Err(StoryCheckError::new(format_errors(
            "story check failed",
            &errors,
        )));
    }

    let unsupported_hooks = collect_unsupported_hooks(&beats);
    if mode == CheckMode::Strict && !unsupported_hooks.is_empty() {
        let errors = unsupported_hooks
            .iter()
            .map(|hook| {
                format!(
                    "unsupported hook {} in beat {} ({})",
                    hook.hook.id, hook.beat_id, hook.hook.reason
                )
            })
            .collect::<Vec<_>>();
        return Err(StoryCheckError::new(format_errors(
            "strict story check failed",
            &errors,
        )));
    }

    let catalog =
        compile_catalog(&manifest.id, &manifest.default_locale, &beats).map_err(|error| {
            StoryCheckError::new(format!("failed to compile story catalog: {error}"))
        })?;

    let catalog_errors = validate_catalog_coverage(&catalog, &references);
    if !catalog_errors.is_empty() {
        return Err(StoryCheckError::new(format_errors(
            "story check failed",
            &catalog_errors,
        )));
    }

    let mut translations = Vec::new();
    let mut translation_errors = Vec::new();
    for (locale, beats) in translated_beats {
        match compile_catalog(&manifest.id, locale, &beats) {
            Ok(translated) => translations.push(translated),
            Err(error) => translation_errors.push(format!(
                "{locale}: failed to compile story catalog: {error}"
            )),
        }
    }
    if !translation_errors.is_empty() {
        return Err(StoryCheckError::new(format_errors(
            "story check failed",
            &translation_errors,
        )));
    }

    let integration_report =
        build_integration_report(&manifest, &catalog, &translations, &unsupported_hooks);
    let mut catalogs = vec![catalog];
    catalogs.extend(translations);
    Ok(StoryCheckResult {
        integration_report,
        catalogs,
    })
}

/// Parses the translation of every manifest beat for `locale`, reporting a missing file,
/// a parse failure, a beat id that differs from the manifest's, or a beat whose shape
/// differs from its default-locale beat in `base_beats`.
fn parse_translated_beats(
    locale: &str,
    manifest: &StoryManifest,
    base_beats: &[StoryBeat],
    translation_sources: &[(String, String, String)],
    errors: &mut Vec<String>,
) -> Vec<StoryBeat> {
    let mut beats = Vec::new();
    for manifest_beat in manifest_beats(manifest) {
        let path = translation_file(locale, &manifest_beat.file);
        let Some((_, _, source)) = translation_sources.iter().find(|(source_locale, file, _)| {
            source_locale == locale && *file == manifest_beat.file
        }) else {
            errors.push(format!("{locale}: missing translation file {path}"));
            continue;
        };
        match parse_beat_markdown(source) {
            Ok(beat) if beat.id == manifest_beat.id => {
                let base = base_beats.iter().find(|base| base.id == beat.id);
                errors.extend(base.and_then(|base| {
                    validate_translated_beat(&path, &manifest.default_locale, base, &beat)
                }));
                beats.push(beat);
            }
            Ok(beat) => errors.push(format!(
                "{path}: beat id {} does not match manifest id {}",
                beat.id, manifest_beat.id
            )),
            Err(error) => errors.push(format!("{path}: {error}")),
        }
    }
    beats
}

/// Everything about a beat but its speakers and prose, one entry per block: the chapter,
/// then each scene, each dialogue, and each unsupported hook in source order, with its
/// metadata and its lines (see `line_shape`).
fn beat_shape(beat: &StoryBeat) -> Vec<String> {
    let mut shape = vec![format!("chapter {}", beat.chapter)];
    shape.extend(beat.scenes.iter().map(|scene| {
        let speaker = if scene.speaker.is_some() {
            " with speaker"
        } else {
            ""
        };
        format!("scene {}{speaker} ({})", scene.id, line_shape(&scene.lines))
    }));
    shape.extend(beat.dialogues.iter().map(|dialogue| {
        format!(
            "dialogue npc {} map {} branch {} choices [{}] shop {} ({})",
            dialogue.npc_id,
            dialogue.map_id,
            dialogue.branch,
            dialogue.choices.join(", "),
            dialogue.shop.as_deref().unwrap_or("none"),
            line_shape(&dialogue.lines)
        )
    }));
    shape.extend(
        beat.unsupported_hooks
            .iter()
            .map(|hook| format!("unsupported-hook {} ({})", hook.id, hook.kind)),
    );
    shape
}

/// A block's lines as `N lines: ` and one mark per line: `P` for a line with a `[Name] `
/// prefix, `.` for one in the block's own voice. A prefix typed without its ASCII space
/// reads as prose, so it shows up here as a `.` where English has a `P`.
fn line_shape(lines: &[BeatLine]) -> String {
    let marks = lines
        .iter()
        .map(|line| if line.speaker.is_some() { 'P' } else { '.' })
        .collect::<String>();
    format!("{} lines: {marks}", lines.len())
}

/// A translated beat must have the shape of the default-locale beat: the same chapter, the
/// same scenes, dialogues, and hooks in the same order with the same metadata, and the same
/// lines in each, with `[Name] ` prefixes on the same lines. Speaker names and prose are
/// free. Reports the first difference.
fn validate_translated_beat(
    path: &str,
    base_locale: &str,
    base: &StoryBeat,
    translated: &StoryBeat,
) -> Option<String> {
    let expected = beat_shape(base);
    let found = beat_shape(translated);
    let mut found_blocks = found.iter();
    for want in &expected {
        match found_blocks.next() {
            Some(got) if got == want => {}
            Some(got) => {
                return Some(format!(
                    "{path}: has `{got}` where {base_locale} has `{want}`"
                ))
            }
            None => return Some(format!("{path}: is missing `{want}`")),
        }
    }
    found_blocks
        .next()
        .map(|extra| format!("{path}: has `{extra}`, which {base_locale} does not"))
}

fn validate_beat_references(beat: &StoryBeat, references: &ContentReferences) -> Vec<String> {
    let placements = references
        .npc_placements
        .iter()
        .copied()
        .collect::<HashSet<_>>();
    let mut errors = Vec::new();

    for dialogue in &beat.dialogues {
        if !placements.contains(&(dialogue.map_id.as_str(), dialogue.npc_id.as_str())) {
            errors.push(format!(
                "beat {} dialogue npc {} is not placed on map {}",
                beat.id, dialogue.npc_id, dialogue.map_id
            ));
        }
        if let Some(shop_id) = &dialogue.shop {
            if !references.shop_ids.contains(&shop_id.as_str()) {
                errors.push(format!(
                    "beat {} dialogue npc {} references unknown shop {}",
                    beat.id, dialogue.npc_id, shop_id
                ));
            }
        }
        match parse_branch_condition(&dialogue.branch) {
            Ok(StoryBranchCondition::Quest(id)) if !references.quest_ids.contains(&id.as_str()) => {
                errors.push(format!(
                    "beat {} dialogue npc {} branch references unknown quest {}",
                    beat.id, dialogue.npc_id, id
                ));
            }
            Ok(StoryBranchCondition::Objective(id))
                if !references.objective_ids.contains(&id.as_str()) =>
            {
                errors.push(format!(
                    "beat {} dialogue npc {} branch references unknown objective {}",
                    beat.id, dialogue.npc_id, id
                ));
            }
            // Malformed conditions are reported by the compiler.
            _ => {}
        }
    }

    errors
}

/// Every placed NPC must be talkable at any point of the story, and every scene the
/// quest content plays must exist.
fn validate_catalog_coverage(
    catalog: &StoryCatalog,
    references: &ContentReferences,
) -> Vec<String> {
    let mut errors = Vec::new();

    for (map_id, npc_id) in references.npc_placements {
        let has_fallback = catalog.npc_dialogues.iter().any(|dialogue| {
            dialogue.npc_id == *npc_id
                && dialogue
                    .branches
                    .iter()
                    .any(|branch| branch.condition == StoryBranchCondition::Always)
        });
        if !has_fallback {
            errors.push(format!(
                "npc {} placed on map {} has no always dialogue branch",
                npc_id, map_id
            ));
        }
    }

    let scene_ids = catalog
        .scenes
        .iter()
        .map(|scene| scene.id.as_str())
        .collect::<HashSet<_>>();
    for scene_id in references.scene_ids {
        if !scene_ids.contains(scene_id) {
            errors.push(format!(
                "scene {} is played by game content but no beat defines it",
                scene_id
            ));
        }
    }

    errors
}

fn validate_manifest_beat_references(manifest: &StoryManifest, beats: &[StoryBeat]) -> Vec<String> {
    let manifest_ids = manifest_beats(manifest)
        .iter()
        .map(|beat| beat.id.as_str())
        .collect::<BTreeSet<_>>();
    let parsed_ids = beats
        .iter()
        .map(|beat| beat.id.as_str())
        .collect::<BTreeSet<_>>();
    let mut errors = Vec::new();

    for missing_id in manifest_ids.difference(&parsed_ids) {
        errors.push(format!("manifest beat {} was not parsed", missing_id));
    }

    for extra_id in parsed_ids.difference(&manifest_ids) {
        errors.push(format!("beat {} is not listed in manifest", extra_id));
    }

    for beat in beats {
        if !manifest
            .chapters
            .iter()
            .any(|chapter| chapter.id == beat.chapter)
        {
            errors.push(format!(
                "beat {} references unknown chapter {}",
                beat.id, beat.chapter
            ));
        }
    }

    errors
}

#[derive(Debug)]
struct UnsupportedHookReport<'a> {
    beat_id: &'a str,
    hook: &'a UnsupportedHook,
}

fn collect_unsupported_hooks(beats: &[StoryBeat]) -> Vec<UnsupportedHookReport<'_>> {
    beats
        .iter()
        .flat_map(|beat| {
            beat.unsupported_hooks
                .iter()
                .map(|hook| UnsupportedHookReport {
                    beat_id: &beat.id,
                    hook,
                })
        })
        .collect()
}

fn count_lines(catalog: &StoryCatalog) -> usize {
    catalog
        .npc_dialogues
        .iter()
        .flat_map(|dialogue| dialogue.branches.iter())
        .map(|branch| branch.lines.len())
        .chain(catalog.scenes.iter().map(|scene| scene.lines.len()))
        .sum()
}

fn build_integration_report(
    manifest: &StoryManifest,
    catalog: &StoryCatalog,
    translations: &[StoryCatalog],
    unsupported_hooks: &[UnsupportedHookReport<'_>],
) -> String {
    let branches = catalog
        .npc_dialogues
        .iter()
        .flat_map(|dialogue| dialogue.branches.iter())
        .collect::<Vec<_>>();
    let line_count = count_lines(catalog);
    let translated = if translations.is_empty() {
        "none".to_string()
    } else {
        translations
            .iter()
            .map(|translation| {
                format!(
                    "{} ({} lines)",
                    translation.locale,
                    count_lines(translation)
                )
            })
            .collect::<Vec<_>>()
            .join(", ")
    };

    let mut report = String::new();
    report.push_str("# Story Integration Report\n\n");
    report.push_str("<!-- DO NOT EDIT — @generated by story:check -->\n\n");
    report.push_str(&format!("- Package: `{}`\n", manifest.id));
    report.push_str(&format!(
        "- Default locale: `{}`\n",
        manifest.default_locale
    ));
    report.push_str(&format!("- Translations: {translated}\n"));
    report.push_str(&format!(
        "- Beats checked: {}\n",
        manifest_beats(manifest).len()
    ));
    report.push_str(&format!(
        "- NPCs with dialogue: {}\n",
        catalog.npc_dialogues.len()
    ));
    report.push_str(&format!("- Dialogue branches: {}\n", branches.len()));
    report.push_str(&format!("- Scenes: {}\n", catalog.scenes.len()));
    report.push_str(&format!("- Lines: {}\n\n", line_count));
    report.push_str("## Unsupported hooks\n\n");

    if unsupported_hooks.is_empty() {
        report.push_str("No unsupported hooks found.\n");
    } else {
        report
            .push_str("Unsupported hooks require runtime support before strict mode can pass:\n\n");
        for hook in unsupported_hooks {
            report.push_str(&format!(
                "- `{}` in `{}` ({}) - {}\n",
                hook.hook.id, hook.beat_id, hook.hook.kind, hook.hook.reason
            ));
        }
    }

    report
}

fn format_errors(title: &str, errors: &[String]) -> String {
    let mut message = title.to_string();
    for error in errors {
        message.push_str("\n- ");
        message.push_str(error);
    }
    message
}

fn manifest_beats(manifest: &StoryManifest) -> Vec<&super::manifest::StoryManifestBeat> {
    manifest
        .chapters
        .iter()
        .flat_map(|chapter| chapter.beats.iter())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const REFERENCES: ContentReferences = ContentReferences {
        quest_ids: &["prologue-morning"],
        objective_ids: &["talk-to-borak"],
        shop_ids: &["herb-hut"],
        npc_placements: &[("hero-house", "borak"), ("item-shop", "mira")],
        scene_ids: &["prologue.opening"],
    };

    const MANIFEST: &str = r#"
id: gliese
title: Gliese
entryBeat: prologue.morning
defaultLocale: en
chapters:
  - id: prologue
    title: Prologue
    beats:
      - id: prologue.morning
        file: beats/prologue/morning.md
"#;

    const VALID_BEAT: &str = r#"::: story
id: prologue.morning
chapter: prologue
map: hero-house
:::

::: scene
id: prologue.opening
:::

Dawn over Sundrop.

::: dialogue
npc: borak
branch: objective:talk-to-borak
speaker: Borak
:::

Sit down, Grik.

::: dialogue
npc: borak
branch: always
speaker: Borak
:::

Rest.

::: dialogue
npc: mira
map: item-shop
branch: always
speaker: Mira
choices: shop, close
shop: herb-hut
:::

Herbs?
"#;

    const TRANSLATED_MANIFEST: &str = r#"
id: gliese
title: Gliese
entryBeat: prologue.morning
defaultLocale: en
translations: [zh-Hant]
chapters:
  - id: prologue
    title: Prologue
    beats:
      - id: prologue.morning
        file: beats/prologue/morning.md
"#;

    /// `VALID_BEAT` in Traditional Chinese: the same blocks and line counts.
    const ZH_BEAT: &str = r#"::: story
id: prologue.morning
chapter: prologue
map: hero-house
:::

::: scene
id: prologue.opening
:::

薩恩卓普的黎明。

::: dialogue
npc: borak
branch: objective:talk-to-borak
speaker: 波拉克
:::

坐下，格里克。

::: dialogue
npc: borak
branch: always
speaker: 波拉克
:::

休息吧。

::: dialogue
npc: mira
map: item-shop
branch: always
speaker: 米拉
choices: shop, close
shop: herb-hut
:::

要買藥草嗎？
"#;

    fn check(mode: CheckMode, beat: &str) -> Result<StoryCheckResult, StoryCheckError> {
        check_story_package_sources(
            mode,
            MANIFEST,
            vec![beat_source(beat)],
            Vec::new(),
            REFERENCES,
        )
    }

    fn beat_source(beat: &str) -> (String, String, String) {
        (
            "beats/prologue/morning.md".to_string(),
            "prologue.morning".to_string(),
            beat.to_string(),
        )
    }

    fn check_translated(
        mode: CheckMode,
        translation: Option<&str>,
    ) -> Result<StoryCheckResult, StoryCheckError> {
        check_translated_beat(mode, VALID_BEAT, translation)
    }

    fn check_translated_beat(
        mode: CheckMode,
        english: &str,
        translation: Option<&str>,
    ) -> Result<StoryCheckResult, StoryCheckError> {
        check_story_package_sources(
            mode,
            TRANSLATED_MANIFEST,
            vec![beat_source(english)],
            translation
                .map(|source| {
                    (
                        "zh-Hant".to_string(),
                        "beats/prologue/morning.md".to_string(),
                        source.to_string(),
                    )
                })
                .into_iter()
                .collect(),
            REFERENCES,
        )
    }

    fn translation_error(translation: &str) -> String {
        check_translated(CheckMode::Strict, Some(translation))
            .unwrap_err()
            .to_string()
    }

    fn check_error(beat: &str) -> String {
        check(CheckMode::Draft, beat).unwrap_err().to_string()
    }

    #[test]
    fn compiles_a_valid_package_and_reports_counts() {
        let result = check(CheckMode::Strict, VALID_BEAT).expect("valid package");

        assert_eq!(result.catalogs.len(), 1);
        assert_eq!(result.catalogs[0].locale, "en");
        assert_eq!(result.catalogs[0].npc_dialogues.len(), 2);
        assert_eq!(result.catalogs[0].scenes.len(), 1);
        assert!(result.integration_report.contains("- Dialogue branches: 3"));
        assert!(result.integration_report.contains("- Lines: 4"));
        assert!(result.integration_report.contains("- Translations: none"));
    }

    #[test]
    fn compiles_translations_after_the_default_catalog_and_reports_them() {
        let result = check_translated(CheckMode::Strict, Some(ZH_BEAT)).expect("valid package");

        let locales = result
            .catalogs
            .iter()
            .map(|catalog| catalog.locale.as_str())
            .collect::<Vec<_>>();
        assert_eq!(locales, ["en", "zh-Hant"]);
        let scene = &result.catalogs[1].scenes[0];
        assert_eq!(scene.id, "prologue.opening");
        assert_eq!(scene.lines[0].text, "薩恩卓普的黎明。");
        assert_eq!(
            result.catalogs[1].npc_dialogues[0].branches[0].lines[0].speaker,
            "波拉克"
        );
        assert!(result
            .integration_report
            .contains("- Translations: zh-Hant (4 lines)"));
        assert!(result.integration_report.contains("- Lines: 4"));
    }

    #[test]
    fn requires_a_translation_file_for_every_declared_locale_in_both_modes() {
        for mode in [CheckMode::Draft, CheckMode::Strict] {
            let error = check_translated(mode, None).unwrap_err().to_string();

            assert!(error.contains(
                "zh-Hant: missing translation file translations/zh-Hant/beats/prologue/morning.md"
            ));
        }
    }

    #[test]
    fn rejects_a_translation_that_does_not_parse_or_has_another_beat_id() {
        let other_id =
            translation_error(&ZH_BEAT.replace("id: prologue.morning", "id: prologue.other"));
        assert!(other_id.contains("translations/zh-Hant/beats/prologue/morning.md"));
        assert!(
            other_id.contains("beat id prologue.other does not match manifest id prologue.morning")
        );

        let broken = translation_error("::: story\nid: prologue.morning\n");
        assert!(broken.contains("translations/zh-Hant/beats/prologue/morning.md"));
    }

    const ZH_PATH: &str = "translations/zh-Hant/beats/prologue/morning.md";
    const BORAK_TALK: &str = "dialogue npc borak map hero-house branch objective:talk-to-borak choices [] shop none (1 lines: .)";
    const BORAK_ALWAYS: &str =
        "dialogue npc borak map hero-house branch always choices [] shop none (1 lines: .)";
    const MIRA: &str =
        "dialogue npc mira map item-shop branch always choices [shop, close] shop herb-hut (1 lines: .)";

    fn assert_shape_error(translation: &str, expected: &str) {
        let error = translation_error(translation);
        assert!(
            error.contains(&format!("{ZH_PATH}: {expected}")),
            "expected `{expected}` in:\n{error}"
        );
    }

    #[test]
    fn translation_parity_reports_a_different_line_count() {
        assert_shape_error(
            &ZH_BEAT.replace("坐下，格里克。", "坐下，格里克。\n\n你遲到了。"),
            &format!(
                "has `{}` where en has `{BORAK_TALK}`",
                BORAK_TALK.replace("(1 lines: .)", "(2 lines: ..)")
            ),
        );
    }

    #[test]
    fn translation_parity_reports_a_speaker_prefix_on_a_different_line() {
        let english = VALID_BEAT.replace("Sit down, Grik.", "[Borak] Sit down, Grik.");
        let prefixed = ZH_BEAT.replace("坐下，格里克。", "[波拉克] 坐下，格里克。");
        let talk = BORAK_TALK.replace("(1 lines: .)", "(1 lines: P)");

        check_translated_beat(CheckMode::Strict, &english, Some(&prefixed))
            .expect("the same prefixed line passes");

        // A full-width space after `]` makes the prefix plain prose.
        let full_width = ZH_BEAT.replace("坐下，格里克。", "[波拉克]\u{3000}坐下，格里克。");
        let error = check_translated_beat(CheckMode::Strict, &english, Some(&full_width))
            .unwrap_err()
            .to_string();
        assert!(error.contains(&format!(
            "{ZH_PATH}: has `{BORAK_TALK}` where en has `{talk}`"
        )));

        assert_shape_error(
            &prefixed,
            &format!("has `{talk}` where en has `{BORAK_TALK}`"),
        );
    }

    #[test]
    fn translation_parity_reports_a_different_chapter() {
        assert_shape_error(
            &ZH_BEAT.replace("chapter: prologue", "chapter: typo"),
            "has `chapter typo` where en has `chapter prologue`",
        );
    }

    #[test]
    fn translation_parity_reports_missing_extra_and_duplicated_blocks() {
        assert_shape_error(
            &ZH_BEAT.replace("id: prologue.opening", "id: prologue.dusk"),
            "has `scene prologue.dusk (1 lines: .)` where en has `scene prologue.opening (1 lines: .)`",
        );

        let without_mira = &ZH_BEAT[..ZH_BEAT.rfind("::: dialogue").unwrap()];
        assert_shape_error(without_mira, &format!("is missing `{MIRA}`"));

        assert_shape_error(
            &format!(
                "{ZH_BEAT}\n::: dialogue\nnpc: mira\nmap: item-shop\nbranch: quest:prologue-morning\nspeaker: 米拉\n:::\n\n多出來的。\n"
            ),
            "has `dialogue npc mira map item-shop branch quest:prologue-morning choices [] shop none (1 lines: .)`, which en does not",
        );

        // Two objective branches would not compile; the shape check names the block first.
        assert_shape_error(
            &ZH_BEAT.replace(
                "branch: always\nspeaker: 波拉克",
                "branch: objective:talk-to-borak\nspeaker: 波拉克",
            ),
            &format!("has `{BORAK_TALK}` where en has `{BORAK_ALWAYS}`"),
        );
    }

    #[test]
    fn translation_parity_reports_a_different_map_choices_or_shop() {
        assert_shape_error(
            &ZH_BEAT.replace("map: item-shop\n", "map: hero-house\n"),
            &format!(
                "has `{}` where en has `{MIRA}`",
                MIRA.replace("map item-shop", "map hero-house")
            ),
        );
        assert_shape_error(
            &ZH_BEAT.replace("choices: shop, close", "choices: close"),
            &format!(
                "has `{}` where en has `{MIRA}`",
                MIRA.replace("[shop, close]", "[close]")
            ),
        );
        // A shop on a block without a shop choice never reaches the catalog, but still
        // differs from English.
        assert_shape_error(
            &ZH_BEAT.replace(
                "branch: always\nspeaker: 波拉克",
                "branch: always\nspeaker: 波拉克\nshop: herb-hut",
            ),
            &format!(
                "has `{}` where en has `{BORAK_ALWAYS}`",
                BORAK_ALWAYS.replace("shop none", "shop herb-hut")
            ),
        );
    }

    #[test]
    fn translation_parity_reports_blocks_in_a_different_order() {
        let swapped_branches = ZH_BEAT
            .replace("branch: objective:talk-to-borak", "branch: TMP")
            .replace(
                "branch: always\nspeaker: 波拉克",
                "branch: objective:talk-to-borak\nspeaker: 波拉克",
            )
            .replace("branch: TMP", "branch: always");
        assert_shape_error(
            &swapped_branches,
            &format!("has `{BORAK_ALWAYS}` where en has `{BORAK_TALK}`"),
        );

        // The catalog sorts npcs by id, so only the source shows that Mira moved first.
        let mira_at = ZH_BEAT.rfind("::: dialogue").unwrap();
        let borak_at = ZH_BEAT.find("::: dialogue").unwrap();
        let mira_first = format!(
            "{}{}\n{}",
            &ZH_BEAT[..borak_at],
            &ZH_BEAT[mira_at..],
            &ZH_BEAT[borak_at..mira_at]
        );
        assert_shape_error(
            &mira_first,
            &format!("has `{MIRA}` where en has `{BORAK_TALK}`"),
        );
    }

    #[test]
    fn translation_parity_reports_a_hook_only_the_translation_has() {
        let hooked = format!(
            "{ZH_BEAT}\n::: unsupported-hook\nid: camera.pan\nkind: camera-pan\nreason: Needs camera support.\n:::\n"
        );

        for mode in [CheckMode::Draft, CheckMode::Strict] {
            let error = check_translated(mode, Some(&hooked))
                .unwrap_err()
                .to_string();
            assert!(error.contains(&format!(
                "{ZH_PATH}: has `unsupported-hook camera.pan (camera-pan)`, which en does not"
            )));
        }
    }

    #[test]
    fn translations_are_not_checked_against_game_content() {
        // `shop: forge` is not a known shop, but only the English beats are validated
        // against game content; the translation just fails to mirror English's shop.
        let error = translation_error(&ZH_BEAT.replace("shop: herb-hut", "shop: forge"));

        assert!(!error.contains("unknown shop"));
        assert!(error.contains("shop forge"));
    }

    #[test]
    fn draft_reports_unsupported_hooks_and_strict_rejects_them() {
        let beat = format!(
            "{VALID_BEAT}\n::: unsupported-hook\nid: camera.pan\nkind: camera-pan\nreason: Needs camera support.\n:::\n"
        );

        let draft = check(CheckMode::Draft, &beat).expect("draft allows hooks");
        assert!(draft.integration_report.contains("`camera.pan`"));

        let strict = check(CheckMode::Strict, &beat).unwrap_err().to_string();
        assert!(strict.contains("unsupported hook camera.pan"));
    }

    #[test]
    fn rejects_beat_id_that_does_not_match_manifest_entry() {
        let error = check_error(&VALID_BEAT.replace("id: prologue.morning", "id: prologue.other"));

        assert!(error.contains("does not match manifest id"));
    }

    #[test]
    fn rejects_dialogue_npc_not_placed_on_its_map() {
        let error = check_error(&VALID_BEAT.replace("map: item-shop\n", ""));

        assert!(error.contains("beats/prologue/morning.md"));
        assert!(error.contains("dialogue npc mira is not placed on map hero-house"));
    }

    #[test]
    fn rejects_unknown_shop_quest_and_objective_ids() {
        assert!(
            check_error(&VALID_BEAT.replace("shop: herb-hut", "shop: forge"))
                .contains("references unknown shop forge")
        );
        assert!(check_error(
            &VALID_BEAT.replace("objective:talk-to-borak", "objective:talk-to-drogg")
        )
        .contains("branch references unknown objective talk-to-drogg"));
        assert!(
            check_error(&VALID_BEAT.replace("objective:talk-to-borak", "quest:prologue-raid"))
                .contains("branch references unknown quest prologue-raid")
        );
    }

    #[test]
    fn requires_an_always_branch_for_every_placed_npc() {
        let error = check_error(&VALID_BEAT.replace(
            "branch: always\nspeaker: Borak",
            "branch: quest:prologue-morning\nspeaker: Borak",
        ));

        assert!(error.contains("npc borak placed on map hero-house has no always dialogue branch"));
    }

    #[test]
    fn requires_every_referenced_scene_to_be_defined() {
        let error = check_error(&VALID_BEAT.replace("id: prologue.opening", "id: prologue.dusk"));

        assert!(error.contains("scene prologue.opening is played by game content"));
    }

    #[test]
    fn rejects_invalid_mode_arg() {
        let error = parse_story_check_args(["--mode=loose"]).unwrap_err();

        assert!(error.to_string().contains("invalid mode"));
    }

    #[test]
    fn rejects_unknown_flag() {
        let error = parse_story_check_args(["--write-report", "--verbose"]).unwrap_err();

        assert!(error.to_string().contains("unknown argument --verbose"));
    }

    #[test]
    fn rejects_duplicate_or_conflicting_mode_args() {
        let duplicate = parse_story_check_args(["--mode=strict", "--mode=strict"]).unwrap_err();
        let conflicting = parse_story_check_args(["--mode=draft", "--mode=strict"]).unwrap_err();

        assert!(duplicate
            .to_string()
            .contains("mode specified more than once"));
        assert!(conflicting
            .to_string()
            .contains("mode specified more than once"));
    }

    #[test]
    fn rejects_write_and_check_generated_together() {
        let error = parse_story_check_args(["--write-generated", "--check-generated"]).unwrap_err();

        assert!(error
            .to_string()
            .contains("cannot combine --write-generated with --check-generated"));
    }

    #[test]
    fn parses_valid_strict_args() {
        let args = parse_story_check_args(["--mode=strict", "--write-report", "--check-generated"])
            .expect("valid strict args should parse");

        assert_eq!(args.mode, CheckMode::Strict);
        assert!(args.write_report);
        assert!(!args.write_generated);
        assert!(args.check_generated);
    }
}
