use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

pub const CURRENT_CONVENTION_VERSION: u32 = 1;
pub const PLAN_PARSER_VERSION: u32 = 2;

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct RepoTrackerRepoConfig {
    pub convention_version: Option<u32>,
    #[serde(default)]
    pub plan_globs: Vec<String>,
    #[serde(default)]
    pub plan_ignores: Vec<String>,
    #[serde(default)]
    pub phase_keywords: Vec<String>,
    #[serde(default)]
    pub status_words: BTreeMap<String, Vec<String>>,
    #[serde(default)]
    pub local_only: bool,
    #[serde(default)]
    pub counts_only: bool,
    #[serde(default)]
    pub tags: Vec<String>,
}

/// Per-repo overrides stored in local desktop/CLI AppScannerConfig for repos
/// that should remain untouched on disk (shared/org repos or counts-only repos).
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct RepoPlanOverride {
    #[serde(default)]
    pub local_only: bool,
    #[serde(default)]
    pub counts_only: bool,
    #[serde(default)]
    pub plan_globs: Vec<String>,
    #[serde(default)]
    pub plan_ignores: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct EffectiveRepoPlanSettings {
    pub plan_globs: Vec<String>,
    pub plan_ignores: Vec<String>,
    pub local_only: bool,
    pub counts_only: bool,
    pub convention_version: Option<u32>,
    pub config_present: bool,
    pub repo_tags: Vec<String>,
}

pub fn load_repo_config(repo_path: &Path) -> Option<RepoTrackerRepoConfig> {
    for rel in [".repotracker/config.yml", ".repotracker/config.yaml"] {
        let p = repo_path.join(rel);
        if p.is_file() {
            if let Ok(raw) = fs::read_to_string(&p) {
                return Some(parse_repo_config_yaml(&raw));
            }
        }
    }
    None
}

pub fn resolve_effective_plan_settings(
    repo_config: Option<&RepoTrackerRepoConfig>,
    app_override: Option<&RepoPlanOverride>,
    legacy_repo_globs: Option<&[String]>,
    global_globs: &[String],
) -> EffectiveRepoPlanSettings {
    let config_present = repo_config.is_some();
    let mut plan_globs = global_globs.to_vec();
    let mut plan_ignores = Vec::new();
    let mut local_only = false;
    let mut counts_only = false;
    let mut convention_version = None;
    let mut repo_tags = Vec::new();

    if let Some(cfg) = repo_config {
        convention_version = cfg.convention_version;
        if !cfg.plan_globs.is_empty() {
            plan_globs = cfg.plan_globs.clone();
        }
        if !cfg.plan_ignores.is_empty() {
            plan_ignores = cfg.plan_ignores.clone();
        }
        local_only = cfg.local_only;
        counts_only = cfg.counts_only;
        repo_tags = cfg.tags.clone();
    }

    if let Some(legacy) = legacy_repo_globs {
        if !legacy.is_empty() {
            plan_globs = legacy.to_vec();
        }
    }

    // App overrides always win over both repo config and global defaults
    if let Some(ov) = app_override {
        if !ov.plan_globs.is_empty() {
            plan_globs = ov.plan_globs.clone();
        }
        if !ov.plan_ignores.is_empty() {
            plan_ignores = ov.plan_ignores.clone();
        }
        if ov.local_only {
            local_only = true;
        }
        if ov.counts_only {
            counts_only = true;
        }
    }

    EffectiveRepoPlanSettings {
        plan_globs,
        plan_ignores,
        local_only,
        counts_only,
        convention_version,
        config_present,
        repo_tags,
    }
}

fn strip_comment(raw: &str) -> &str {
    let mut in_s = false;
    let mut in_d = false;
    let bytes = raw.as_bytes();
    for (i, &b) in bytes.iter().enumerate() {
        match b {
            b'\'' if !in_d => in_s = !in_s,
            b'"' if !in_s => in_d = !in_d,
            b'#' if !in_s && !in_d && (i == 0 || bytes[i - 1].is_ascii_whitespace()) => {
                return raw[..i].trim();
            }
            _ => {}
        }
    }
    raw.trim()
}

fn clean_scalar(raw: &str) -> String {
    strip_comment(raw)
        .trim()
        .trim_matches(|c: char| c == '"' || c == '\'')
        .trim()
        .to_string()
}

fn parse_inline_list(raw: &str) -> Vec<String> {
    let inner = raw.trim().trim_start_matches('[').trim_end_matches(']');
    inner
        .split(',')
        .map(clean_scalar)
        .filter(|s| !s.is_empty())
        .collect()
}

fn parse_bool(raw: &str) -> bool {
    matches!(
        clean_scalar(raw).to_ascii_lowercase().as_str(),
        "true" | "yes" | "1" | "on"
    )
}

/// Pure-Rust subset YAML parser for `.repotracker/config.yml` (zero extra crates).
pub fn parse_repo_config_yaml(raw: &str) -> RepoTrackerRepoConfig {
    let mut cfg = RepoTrackerRepoConfig::default();
    let mut active_list: Option<String> = None;
    let mut active_status_key: Option<String> = None;

    for raw_line in raw.strip_prefix('\u{feff}').unwrap_or(raw).lines() {
        let indent = raw_line.bytes().take_while(|&b| b == b' ' || b == b'\t').count();
        let trimmed = strip_comment(raw_line);
        if trimmed.is_empty() {
            continue;
        }

        if let Some(item_raw) = trimmed.strip_prefix("- ") {
            let val = clean_scalar(item_raw);
            if val.is_empty() {
                continue;
            }
            match active_list.as_deref() {
                Some("plan_globs") => cfg.plan_globs.push(val),
                Some("plan_ignores") => cfg.plan_ignores.push(val),
                Some("phase_keywords") => cfg.phase_keywords.push(val),
                Some("tags") => cfg.tags.push(val),
                Some("status_words") => {
                    if let Some(ref sk) = active_status_key {
                        cfg.status_words.entry(sk.clone()).or_default().push(val);
                    }
                }
                _ => {}
            }
            continue;
        }

        let Some((key_raw, val_raw)) = trimmed.split_once(':') else {
            continue;
        };
        let key = key_raw.trim().to_ascii_lowercase();
        let val = val_raw.trim();

        if indent > 0 && active_list.as_deref() == Some("status_words") {
            if val.starts_with('[') && val.ends_with(']') {
                cfg.status_words.insert(key, parse_inline_list(val));
                active_status_key = None;
            } else {
                active_status_key = Some(key);
            }
            continue;
        }

        active_status_key = None;
        active_list = None;

        match key.as_str() {
            "convention_version" => {
                if let Ok(v) = clean_scalar(val).parse::<u32>() {
                    cfg.convention_version = Some(v);
                }
            }
            "local_only" => cfg.local_only = parse_bool(val),
            "counts_only" => cfg.counts_only = parse_bool(val),
            "plan_globs" => {
                if val.starts_with('[') && val.ends_with(']') {
                    cfg.plan_globs = parse_inline_list(val);
                } else {
                    active_list = Some("plan_globs".to_string());
                }
            }
            "plan_ignores" => {
                if val.starts_with('[') && val.ends_with(']') {
                    cfg.plan_ignores = parse_inline_list(val);
                } else {
                    active_list = Some("plan_ignores".to_string());
                }
            }
            "phase_keywords" => {
                if val.starts_with('[') && val.ends_with(']') {
                    cfg.phase_keywords = parse_inline_list(val);
                } else {
                    active_list = Some("phase_keywords".to_string());
                }
            }
            "tags" => {
                if val.starts_with('[') && val.ends_with(']') {
                    cfg.tags = parse_inline_list(val);
                } else {
                    active_list = Some("tags".to_string());
                }
            }
            "status_words" => {
                active_list = Some("status_words".to_string());
            }
            _ => {}
        }
    }

    cfg
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_repotracker_config_yaml_and_respects_precedence() {
        let yaml = "\
convention_version: 1
plan_globs:
  - custom-plans/**
  - ROADMAP.md
plan_ignores: [custom-plans/archive/**]
phase_keywords: [Phase, Wave]
status_words:
  done: [Shipped, Verified]
local_only: false
counts_only: true
tags:
  - TCG | Deck builder
";
        let parsed = parse_repo_config_yaml(yaml);
        assert_eq!(parsed.convention_version, Some(1));
        assert_eq!(parsed.plan_globs, vec!["custom-plans/**", "ROADMAP.md"]);
        assert_eq!(parsed.plan_ignores, vec!["custom-plans/archive/**"]);
        assert_eq!(parsed.phase_keywords, vec!["Phase", "Wave"]);
        assert_eq!(
            parsed.status_words.get("done").cloned(),
            Some(vec!["Shipped".to_string(), "Verified".to_string()])
        );
        assert!(parsed.counts_only);
        assert_eq!(parsed.tags, vec!["TCG | Deck builder"]);

        // App override beats repo config which beats global defaults
        let app_ov = RepoPlanOverride {
            local_only: true,
            counts_only: false,
            plan_globs: vec!["override/**".to_string()],
            plan_ignores: Vec::new(),
        };
        let eff = resolve_effective_plan_settings(
            Some(&parsed),
            Some(&app_ov),
            None,
            &["tasks/**".to_string()],
        );
        assert_eq!(eff.plan_globs, vec!["override/**"]);
        assert_eq!(eff.plan_ignores, vec!["custom-plans/archive/**"]);
        assert!(eff.local_only);
        assert!(eff.counts_only);
    }
}
