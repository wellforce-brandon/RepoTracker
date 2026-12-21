use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::t3_launcher::validate_provider_model;

fn find_in_path(candidates: &[&str]) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        for name in candidates {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

pub fn resolve_latest_runtime_version(versions_dir: &Path, exe_name: &str) -> Option<PathBuf> {
    let entries = fs::read_dir(versions_dir).ok()?;
    let mut best: Option<(SystemTime, String, PathBuf)> = None;

    for entry in entries.flatten() {
        let dir_path = entry.path();
        if !dir_path.is_dir() {
            continue;
        }
        let candidate = dir_path.join(exe_name);
        let Ok(meta) = fs::metadata(&candidate) else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        let mtime = meta.modified().unwrap_or(SystemTime::UNIX_EPOCH);
        let dir_name = entry.file_name().to_string_lossy().to_string();
        let replace = match &best {
            None => true,
            Some((best_mtime, best_name, _)) => {
                mtime > *best_mtime || (mtime == *best_mtime && dir_name > *best_name)
            }
        };
        if replace {
            best = Some((mtime, dir_name, candidate));
        }
    }

    best.map(|(_, _, path)| path)
}

pub fn resolve_t3_binary() -> Option<(PathBuf, &'static str)> {
    if let Some(env_bin) = std::env::var_os("T3_BIN") {
        let p = PathBuf::from(env_bin);
        if p.is_file() {
            return Some((p, "env"));
        }
    }

    if let Some(home) = dirs::home_dir() {
        let bin_dir = home.join(".t3").join("bin");
        #[cfg(windows)]
        let home_candidates = ["t3.cmd", "t3.exe"];
        #[cfg(not(windows))]
        let home_candidates = ["t3"];
        for name in home_candidates {
            let candidate = bin_dir.join(name);
            if candidate.is_file() {
                return Some((candidate, "t3_home"));
            }
        }
    }

    #[cfg(windows)]
    let path_candidates = ["t3.cmd", "t3.exe", "t3"];
    #[cfg(not(windows))]
    let path_candidates = ["t3"];
    if let Some(found) = find_in_path(&path_candidates) {
        return Some((found, "path"));
    }

    if let Some(home) = dirs::home_dir() {
        let versions_dir = home.join(".t3").join("runtime").join("versions");
        #[cfg(windows)]
        let exe_name = "t3.exe";
        #[cfg(not(windows))]
        let exe_name = "t3";
        if let Some(found) = resolve_latest_runtime_version(&versions_dir, exe_name) {
            return Some((found, "runtime_versions"));
        }
    }

    None
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct T3ModelOption {
    pub provider: String,
    pub model: String,
    pub label: String,
    pub is_default: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct T3LocalCatalog {
    pub default_provider: Option<String>,
    pub default_model: Option<String>,
    pub fallback_provider: Option<String>,
    pub fallback_model: Option<String>,
    pub options: Vec<T3ModelOption>,
}

impl T3LocalCatalog {
    pub fn preferred_pair(&self) -> Option<(String, String)> {
        if let (Some(p), Some(m)) = (&self.default_provider, &self.default_model) {
            return Some((p.clone(), m.clone()));
        }
        if let (Some(p), Some(m)) = (&self.fallback_provider, &self.fallback_model) {
            return Some((p.clone(), m.clone()));
        }
        self.options
            .first()
            .map(|o| (o.provider.clone(), o.model.clone()))
    }
}

pub fn is_missing_default_model_error(output: &str) -> bool {
    let low = output.to_ascii_lowercase();
    low.contains("no default model")
        || (low.contains("modelselection") && low.contains("default model"))
}

pub fn resolve_t3_userdata_dir() -> Option<PathBuf> {
    if let Some(base) = std::env::var_os("T3CODE_HOME") {
        let p = PathBuf::from(base);
        let userdata = p.join("userdata");
        if userdata.is_dir() {
            return Some(userdata);
        }
        if p.is_dir() {
            return Some(p);
        }
    }
    let home = dirs::home_dir()?;
    let userdata = home.join(".t3").join("userdata");
    if userdata.is_dir() {
        Some(userdata)
    } else {
        None
    }
}

fn extract_model_selection(root: &Value, key: &str) -> Option<(String, String)> {
    let obj = root.get(key)?.as_object()?;
    let provider = obj
        .get("instanceId")
        .or_else(|| obj.get("provider"))
        .and_then(Value::as_str)?;
    let model = obj.get("model").and_then(Value::as_str)?;
    match validate_provider_model(Some(provider), Some(model)) {
        Ok((Some(p), Some(m))) => Some((p, m)),
        _ => None,
    }
}

fn push_unique_option(
    options: &mut Vec<T3ModelOption>,
    seen: &mut HashSet<(String, String)>,
    provider: &str,
    model: &str,
    label: &str,
    is_default: bool,
) {
    let key = (
        provider.to_ascii_lowercase(),
        model.to_ascii_lowercase(),
    );
    if seen.insert(key) {
        options.push(T3ModelOption {
            provider: provider.to_string(),
            model: model.to_string(),
            label: label.to_string(),
            is_default,
        });
    }
}

pub fn read_t3_catalog_from_dir(userdata_dir: &Path) -> T3LocalCatalog {
    let mut catalog = T3LocalCatalog::default();
    let mut seen: HashSet<(String, String)> = HashSet::new();

    if let Ok(raw) = fs::read_to_string(userdata_dir.join("settings.json")) {
        if let Ok(val) = serde_json::from_str::<Value>(&raw) {
            if let Some((p, m)) = extract_model_selection(&val, "defaultModelSelection") {
                catalog.default_provider = Some(p.clone());
                catalog.default_model = Some(m.clone());
                push_unique_option(
                    &mut catalog.options,
                    &mut seen,
                    &p,
                    &m,
                    &format!("{p} / {m}"),
                    true,
                );
            }
            if let Some((p, m)) = extract_model_selection(&val, "fallbackModelSelection") {
                catalog.fallback_provider = Some(p.clone());
                catalog.fallback_model = Some(m.clone());
                push_unique_option(
                    &mut catalog.options,
                    &mut seen,
                    &p,
                    &m,
                    &format!("{p} / {m}"),
                    false,
                );
            }
        }
    }

    if let Ok(raw) = fs::read_to_string(userdata_dir.join("model-manifest.json")) {
        if let Ok(val) = serde_json::from_str::<Value>(&raw) {
            if let Some(providers) = val
                .get("manifest")
                .and_then(|m| m.get("providers"))
                .and_then(Value::as_object)
            {
                let mut provider_keys: Vec<&String> = providers.keys().collect();
                provider_keys.sort();
                for provider_id in provider_keys {
                    let Some(models) = providers
                        .get(provider_id)
                        .and_then(|p| p.get("models"))
                        .and_then(Value::as_array)
                    else {
                        continue;
                    };
                    for item in models {
                        let status = item
                            .get("status")
                            .and_then(Value::as_str)
                            .unwrap_or("current");
                        if status != "current" {
                            continue;
                        }
                        let Some(slug) = item.get("slug").and_then(Value::as_str) else {
                            continue;
                        };
                        let Ok((Some(p), Some(m))) =
                            validate_provider_model(Some(provider_id), Some(slug))
                        else {
                            continue;
                        };
                        let name = item
                            .get("name")
                            .and_then(Value::as_str)
                            .map(str::trim)
                            .filter(|s| !s.is_empty())
                            .unwrap_or(&m);
                        push_unique_option(
                            &mut catalog.options,
                            &mut seen,
                            &p,
                            &m,
                            &format!("{name} ({p})"),
                            false,
                        );
                    }
                }
            }
        }
    }

    catalog
}

pub fn load_local_t3_catalog() -> T3LocalCatalog {
    match resolve_t3_userdata_dir() {
        Some(dir) => read_t3_catalog_from_dir(&dir),
        None => T3LocalCatalog::default(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_t3_settings_and_manifest_catalog() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(
            dir.path().join("settings.json"),
            r#"{
                "defaultModelSelection": { "instanceId": "antigravity", "model": "gemini-4-neon" },
                "fallbackModelSelection": { "instanceId": "claudeAgent", "model": "claude-sonnet-5-5" }
            }"#,
        )
        .unwrap();
        fs::write(
            dir.path().join("model-manifest.json"),
            r#"{
                "manifest": {
                    "providers": {
                        "claudeAgent": {
                            "models": [
                                { "slug": "claude-sonnet-5-5", "name": "Claude Sonnet 5.5", "status": "current" },
                                { "slug": "claude-opus-5-5", "name": "Claude Opus 5.5", "status": "current" },
                                { "slug": "claude-old", "name": "Old", "status": "legacy" }
                            ]
                        }
                    }
                }
            }"#,
        )
        .unwrap();

        let catalog = read_t3_catalog_from_dir(dir.path());
        assert_eq!(catalog.default_provider.as_deref(), Some("antigravity"));
        assert_eq!(catalog.default_model.as_deref(), Some("gemini-4-neon"));
        assert_eq!(
            catalog.preferred_pair(),
            Some(("antigravity".to_string(), "gemini-4-neon".to_string()))
        );
        assert_eq!(catalog.options.len(), 3);
        assert!(catalog.options[0].is_default);
        assert_eq!(catalog.options[0].model, "gemini-4-neon");
        assert_eq!(catalog.options[1].model, "claude-sonnet-5-5");
        assert_eq!(catalog.options[2].model, "claude-opus-5-5");
    }

    #[test]
    fn detects_missing_default_model_error_messages() {
        assert!(is_missing_default_model_error(
            "Pass modelSelection: the project has no default model. orchestrator_capabilities lists providers and models."
        ));
        assert!(is_missing_default_model_error(
            "Project has no default model configured"
        ));
        assert!(!is_missing_default_model_error("Project not found"));
        assert!(!is_missing_default_model_error("Authentication failed"));
    }
}
