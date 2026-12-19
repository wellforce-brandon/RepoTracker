use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::discovery::DEFAULT_MAX_DEPTH;
use crate::handoff_fs::DEFAULT_HANDOFF_DIR;
use crate::remote::slugify_machine_id;
use crate::repo_config::RepoPlanOverride;

fn default_handoff_dir() -> String {
    DEFAULT_HANDOFF_DIR.to_string()
}

pub const DEFAULT_AUTO_FETCH_INTERVAL_HOURS: u32 = 24;
pub const DEFAULT_PLAN_MAX_PER_REPO: usize = 500;

fn default_auto_fetch_interval_hours() -> u32 {
    DEFAULT_AUTO_FETCH_INTERVAL_HOURS
}

fn default_plan_max_per_repo() -> usize {
    DEFAULT_PLAN_MAX_PER_REPO
}

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("could not determine platform config directory")]
    NoConfigDir,
    #[error("failed to read config at {0}: {1}")]
    Read(PathBuf, std::io::Error),
    #[error("failed to parse config at {0}: {1}")]
    Parse(PathBuf, serde_json::Error),
    #[error("failed to write config at {0}: {1}")]
    Write(PathBuf, std::io::Error),
}

/// Scanner configuration persisted to disk.
/// Tokens are intentionally excluded here and read from REPOTRACKER_TOKEN or OS keychain.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AppScannerConfig {
    pub machine_id: String,
    pub display_name: String,
    pub scan_roots: Vec<PathBuf>,
    pub excluded_paths: Vec<String>,
    pub server_url: Option<String>,
    pub max_depth: usize,
    pub redact_subjects: bool,
    #[serde(default)]
    pub redacted_repos: Vec<String>,
    #[serde(default = "default_handoff_dir")]
    pub handoff_dir: String,
    #[serde(default)]
    pub allow_remote_actions: bool,
    #[serde(default)]
    pub auto_fetch_repos: Vec<String>,
    #[serde(default = "default_auto_fetch_interval_hours")]
    pub auto_fetch_interval_hours: u32,
    #[serde(default = "default_plan_max_per_repo")]
    pub plan_max_per_repo: usize,
    #[serde(default)]
    pub plan_globs: Vec<String>,
    #[serde(default)]
    pub repo_plan_globs: BTreeMap<String, Vec<String>>,
    #[serde(default)]
    pub repo_overrides: BTreeMap<String, RepoPlanOverride>,
    #[serde(default)]
    pub repo_aliases: BTreeMap<String, String>,
    #[serde(default)]
    pub personal_owners: Vec<String>,
}

impl Default for AppScannerConfig {
    fn default() -> Self {
        let host = hostname::get()
            .ok()
            .and_then(|s| s.into_string().ok())
            .unwrap_or_else(|| "unknown-machine".to_string());
        Self {
            machine_id: slugify_machine_id(&host),
            display_name: host,
            scan_roots: Vec::new(),
            excluded_paths: vec![
                "OneDrive".to_string(),
                "node_modules".to_string(),
                "target".to_string(),
                ".venv".to_string(),
            ],
            server_url: None,
            max_depth: DEFAULT_MAX_DEPTH,
            redact_subjects: false,
            redacted_repos: Vec::new(),
            handoff_dir: default_handoff_dir(),
            allow_remote_actions: false,
            auto_fetch_repos: Vec::new(),
            auto_fetch_interval_hours: DEFAULT_AUTO_FETCH_INTERVAL_HOURS,
            plan_max_per_repo: DEFAULT_PLAN_MAX_PER_REPO,
            plan_globs: Vec::new(),
            repo_plan_globs: BTreeMap::new(),
            repo_overrides: BTreeMap::new(),
            repo_aliases: BTreeMap::new(),
            personal_owners: Vec::new(),
        }
    }
}

pub fn add_personal_owner(list: &mut Vec<String>, raw_owner: &str) {
    let trimmed = raw_owner.trim().to_ascii_lowercase();
    if trimmed.is_empty() {
        return;
    }
    if !list.iter().any(|item| item.eq_ignore_ascii_case(&trimmed)) {
        list.push(trimmed);
    }
}

pub fn normalize_redacted_repo_entry(raw: &str) -> Option<String> {
    let trimmed = raw.trim().to_ascii_lowercase();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed)
    }
}

pub fn set_repo_redaction(list: &mut Vec<String>, raw_entry: &str, redacted: bool) {
    let Some(target) = normalize_redacted_repo_entry(raw_entry) else {
        return;
    };
    if redacted {
        if !list.iter().any(|item| item.eq_ignore_ascii_case(&target)) {
            list.push(target);
        }
    } else {
        list.retain(|item| !item.eq_ignore_ascii_case(&target));
    }
}

pub fn default_config_path() -> Result<PathBuf, ConfigError> {
    let base = dirs::config_dir().ok_or(ConfigError::NoConfigDir)?;
    #[cfg(windows)]
    {
        Ok(base.join("RepoTracker").join("config.json"))
    }
    #[cfg(not(windows))]
    {
        Ok(base.join("repotracker").join("config.json"))
    }
}

pub fn default_outbox_dir() -> Result<PathBuf, ConfigError> {
    #[cfg(windows)]
    {
        let base = dirs::config_dir().ok_or(ConfigError::NoConfigDir)?;
        Ok(base.join("RepoTracker").join("outbox"))
    }
    #[cfg(not(windows))]
    {
        let base = dirs::data_local_dir().ok_or(ConfigError::NoConfigDir)?;
        Ok(base.join("repotracker").join("outbox"))
    }
}

pub fn load_config() -> Result<AppScannerConfig, ConfigError> {
    let path = default_config_path()?;
    load_config_from(&path)
}

pub fn load_config_from(path: &Path) -> Result<AppScannerConfig, ConfigError> {
    if !path.exists() {
        return Ok(AppScannerConfig::default());
    }
    let text = fs::read_to_string(path).map_err(|e| ConfigError::Read(path.to_path_buf(), e))?;
    serde_json::from_str(&text).map_err(|e| ConfigError::Parse(path.to_path_buf(), e))
}

pub fn save_config(cfg: &AppScannerConfig) -> Result<PathBuf, ConfigError> {
    let path = default_config_path()?;
    save_config_to(&path, cfg)?;
    Ok(path)
}

pub fn save_config_to(path: &Path, cfg: &AppScannerConfig) -> Result<(), ConfigError> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| ConfigError::Write(path.to_path_buf(), e))?;
    }
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(cfg)
        .map_err(|e| ConfigError::Write(path.to_path_buf(), std::io::Error::other(e)))?;
    fs::write(&tmp, json).map_err(|e| ConfigError::Write(tmp.clone(), e))?;
    fs::rename(&tmp, path).map_err(|e| ConfigError::Write(path.to_path_buf(), e))?;
    Ok(())
}
