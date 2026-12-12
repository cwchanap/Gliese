use serde::Deserialize;
use std::collections::HashSet;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[serde(deny_unknown_fields)]
pub struct StoryManifest {
    pub id: String,
    pub title: String,
    pub entry_beat: String,
    pub default_locale: String,
    /// Locales with a translated copy of every beat under `story/translations/<locale>/`.
    #[serde(default)]
    pub translations: Vec<String>,
    pub chapters: Vec<StoryManifestChapter>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
#[serde(deny_unknown_fields)]
pub struct StoryManifestChapter {
    pub id: String,
    pub title: String,
    pub beats: Vec<StoryManifestBeat>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StoryManifestBeat {
    pub id: String,
    pub file: String,
}

pub fn parse_manifest(source: &str) -> Result<StoryManifest, serde_yaml::Error> {
    serde_yaml::from_str(source)
}

/// The game's non-default locales; a `translations` entry must be one of them.
const TRANSLATION_LOCALES: [&str; 2] = ["ja", "zh-Hant"];

pub fn validate_manifest(manifest: &StoryManifest) -> Vec<String> {
    let mut errors = Vec::new();
    let mut chapter_ids = HashSet::new();
    let mut beat_ids = HashSet::new();

    if manifest.default_locale != "en" {
        errors.push(format!(
            "unsupported defaultLocale {}",
            manifest.default_locale
        ));
    }

    let mut translations = HashSet::new();
    for locale in &manifest.translations {
        if !TRANSLATION_LOCALES.contains(&locale.as_str()) {
            errors.push(format!("unsupported translations entry {locale}"));
        } else if !translations.insert(locale.as_str()) {
            errors.push(format!("duplicate translations entry {locale}"));
        }
    }

    for chapter in &manifest.chapters {
        if !chapter_ids.insert(chapter.id.clone()) {
            errors.push(format!("duplicate chapter id {}", chapter.id));
        }
        for beat in &chapter.beats {
            if !beat_ids.insert(beat.id.clone()) {
                errors.push(format!("duplicate beat id {}", beat.id));
            }
        }
    }

    if !beat_ids.contains(&manifest.entry_beat) {
        errors.push(format!(
            "entryBeat {} is not listed in chapters",
            manifest.entry_beat
        ));
    }

    errors
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_manifest() {
        let manifest = parse_manifest(
            r#"
id: sundrop-ruins
title: Sundrop Ruins
entryBeat: prologue.guild-master
defaultLocale: en
chapters:
  - id: prologue
    title: Prologue
    beats:
      - id: prologue.guild-master
        file: beats/prologue/guild-master.md
"#,
        )
        .expect("manifest should parse");

        assert_eq!(manifest.id, "sundrop-ruins");
        assert_eq!(manifest.entry_beat, "prologue.guild-master");
        assert_eq!(
            manifest.chapters[0].beats[0].file,
            "beats/prologue/guild-master.md"
        );
        assert!(manifest.translations.is_empty());
        assert!(validate_manifest(&manifest).is_empty());
    }

    fn manifest_with_translations(translations: &str) -> StoryManifest {
        parse_manifest(&format!(
            r#"
id: sundrop-ruins
title: Sundrop Ruins
entryBeat: prologue.guild-master
defaultLocale: en
translations: {translations}
chapters:
  - id: prologue
    title: Prologue
    beats:
      - id: prologue.guild-master
        file: beats/prologue/guild-master.md
"#
        ))
        .expect("manifest should parse")
    }

    #[test]
    fn parses_and_accepts_translations() {
        let manifest = manifest_with_translations("[zh-Hant, ja]");

        assert_eq!(manifest.translations, vec!["zh-Hant", "ja"]);
        assert!(validate_manifest(&manifest).is_empty());
    }

    #[test]
    fn rejects_unsupported_and_duplicate_translations() {
        for entry in ["zh-hant", "en", "fr", "\"\""] {
            let errors = validate_manifest(&manifest_with_translations(&format!("[{entry}]")));
            assert!(
                errors
                    .iter()
                    .any(|error| error.starts_with("unsupported translations entry")),
                "{entry} should be rejected: {errors:?}"
            );
        }
        let typo = validate_manifest(&manifest_with_translations("[zh-hant]"));
        assert!(typo
            .iter()
            .any(|error| error == "unsupported translations entry zh-hant"));

        let duplicate = validate_manifest(&manifest_with_translations("[zh-Hant, zh-Hant]"));
        assert!(duplicate
            .iter()
            .any(|error| error.contains("duplicate translations entry zh-Hant")));
    }

    #[test]
    fn rejects_duplicate_chapter_ids() {
        let manifest = parse_manifest(
            r#"
id: sundrop-ruins
title: Sundrop Ruins
entryBeat: prologue.guild-master
defaultLocale: en
chapters:
  - id: prologue
    title: Prologue
    beats:
      - id: prologue.guild-master
        file: beats/prologue/guild-master.md
  - id: prologue
    title: Duplicate
    beats:
      - id: prologue.villager
        file: beats/prologue/villager.md
"#,
        )
        .expect("yaml parses");

        let errors = validate_manifest(&manifest);
        assert!(errors
            .iter()
            .any(|error| error.contains("duplicate chapter id")));
    }

    #[test]
    fn rejects_duplicate_beat_ids() {
        let manifest = parse_manifest(
            r#"
id: sundrop-ruins
title: Sundrop Ruins
entryBeat: prologue.guild-master
defaultLocale: en
chapters:
  - id: prologue
    title: Prologue
    beats:
      - id: prologue.guild-master
        file: beats/prologue/guild-master.md
      - id: prologue.guild-master
        file: beats/prologue/duplicate.md
"#,
        )
        .expect("yaml parses");

        let errors = validate_manifest(&manifest);
        assert!(errors
            .iter()
            .any(|error| error.contains("duplicate beat id")));
    }

    #[test]
    fn rejects_unknown_top_level_or_nested_yaml_key() {
        assert!(parse_manifest(
            r#"
id: sundrop-ruins
title: Sundrop Ruins
entryBeat: prologue.guild-master
defaultLocale: en
unexpected: value
chapters:
  - id: prologue
    title: Prologue
    beats:
      - id: prologue.guild-master
        file: beats/prologue/guild-master.md
"#,
        )
        .is_err());

        assert!(parse_manifest(
            r#"
id: sundrop-ruins
title: Sundrop Ruins
entryBeat: prologue.guild-master
defaultLocale: en
chapters:
  - id: prologue
    title: Prologue
    beats:
      - id: prologue.guild-master
        file: beats/prologue/guild-master.md
      - id: prologue.other
        file: beats/prologue/other.md
        extra: value
"#,
        )
        .is_err());
    }

    #[test]
    fn reports_unsupported_default_locale() {
        let manifest = parse_manifest(
            r#"
id: sundrop-ruins
title: Sundrop Ruins
entryBeat: prologue.guild-master
defaultLocale: ja
chapters:
  - id: prologue
    title: Prologue
    beats:
      - id: prologue.guild-master
        file: beats/prologue/guild-master.md
"#,
        )
        .expect("yaml parses");

        let errors = validate_manifest(&manifest);
        assert!(errors
            .iter()
            .any(|error| error.contains("unsupported defaultLocale ja")));
    }

    #[test]
    fn reports_entry_beat_missing_from_chapters() {
        let manifest = parse_manifest(
            r#"
id: sundrop-ruins
title: Sundrop Ruins
entryBeat: prologue.guild-master
defaultLocale: en
chapters:
  - id: prologue
    title: Prologue
    beats:
      - id: prologue.villager
        file: beats/prologue/villager.md
"#,
        )
        .expect("yaml parses");

        let errors = validate_manifest(&manifest);
        assert!(errors.iter().any(|error| {
            error.contains("entryBeat prologue.guild-master is not listed in chapters")
        }));
    }
}
