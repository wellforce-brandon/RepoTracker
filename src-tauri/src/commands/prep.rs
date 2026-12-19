use std::path::PathBuf;

use serde::Serialize;

use repotracker_core::config::{load_config, save_config};
use repotracker_core::prep_handoff::{build_prep_handoff, PrepHandoffBundle, PrepHandoffMode};
use repotracker_core::prep_scan::{scan_repo_for_prep, PrepScanReport};
use repotracker_core::process::{run_git, GitCommandOptions};
use repotracker_core::remote::build_repo_key_with_aliases;
use repotracker_core::repo_config::RepoPlanOverride;
use repotracker_core::t3_launcher::{detect_t3_status, launch_t3_handoff, T3LaunchRequest};
use repotracker_core::worker_client::percent_encode;
use repotracker_core::worker_prep::{
    fetch_prep_status, update_prep_state, WorkerPrepStateItem, WorkerPrepStatusResponse,
};

use crate::commands::worker::require_worker_creds;

const MAX_FALLBACK_URL_LEN: usize = 7500;

#[derive(Debug, Clone, Serialize)]
pub struct PrepT3LaunchResult {
    pub launched_via: String,
    pub thread_id: Option<String>,
    pub link: Option<String>,
    pub fallback_url: Option<String>,
    pub clipboard_required: bool,
    pub message: String,
}

async fn scan_repo_report(repo_path: &str) -> Result<PrepScanReport, String> {
    let trimmed = repo_path.trim();
    if trimmed.is_empty() {
        return Err("Repository path must not be empty.".to_string());
    }
    let repo = PathBuf::from(trimmed);
    if !repo.is_dir() {
        return Err(format!("Repository directory not found: {trimmed}"));
    }

    let cfg = load_config().unwrap_or_default();
    let git_opts = GitCommandOptions::default();
    let remote_url = run_git(&repo, &["remote", "get-url", "origin"], &git_opts)
        .await
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let repo_key = build_repo_key_with_aliases(
        remote_url.as_deref(),
        &cfg.machine_id,
        &repo,
        &cfg.repo_aliases,
    );
    let repo_name = repo
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| repo.display().to_string());
    let dirty = run_git(&repo, &["status", "--porcelain"], &git_opts)
        .await
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    let detached = run_git(&repo, &["symbolic-ref", "--quiet", "HEAD"], &git_opts)
        .await
        .is_err();
    let app_override = cfg
        .repo_overrides
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(&repo_key) || k.eq_ignore_ascii_case(&repo_name))
        .map(|(_, v)| v);

    Ok(scan_repo_for_prep(
        &repo,
        &repo_key,
        &repo_name,
        remote_url.as_deref(),
        dirty,
        detached,
        app_override,
        &cfg.personal_owners,
    ))
}

fn parse_mode(mode: &str) -> Result<PrepHandoffMode, String> {
    match mode.trim().to_ascii_lowercase().as_str() {
        "initial" | "" => Ok(PrepHandoffMode::Initial),
        "upgrade" => Ok(PrepHandoffMode::Upgrade),
        "remove" => Ok(PrepHandoffMode::Remove),
        other => Err(format!(
            "Invalid prep mode '{other}'. Expected initial, upgrade, or remove."
        )),
    }
}

#[tauri::command]
pub async fn prep_scan_repo_cmd(repo_path: String) -> Result<PrepScanReport, String> {
    scan_repo_report(&repo_path).await
}

#[tauri::command]
pub async fn prep_build_handoff_cmd(
    repo_path: String,
    mode: Option<String>,
    from_version: Option<u32>,
) -> Result<PrepHandoffBundle, String> {
    let report = scan_repo_report(&repo_path).await?;
    let parsed_mode = parse_mode(mode.as_deref().unwrap_or("initial"))?;
    Ok(build_prep_handoff(&report, parsed_mode, from_version))
}

#[tauri::command]
pub async fn prep_launch_t3_cmd(
    repo_path: String,
    repo_name: String,
    prompt: String,
    title: Option<String>,
) -> Result<PrepT3LaunchResult, String> {
    let trimmed = repo_path.trim();
    if trimmed.is_empty() {
        return Err("Repository path must not be empty.".to_string());
    }
    if prompt.trim().is_empty() {
        return Err("Handoff prompt must not be empty.".to_string());
    }

    let status = detect_t3_status().await;
    if status.available {
        let req = T3LaunchRequest {
            repo_path: PathBuf::from(trimmed),
            repo_name,
            title,
            prompt,
            save_handoff_file: false,
            handoff_dir: None,
            provider: None,
            model: None,
            focus_app: true,
        };
        let launched = launch_t3_handoff(&req).await?;
        return Ok(PrepT3LaunchResult {
            launched_via: "t3_cli".to_string(),
            thread_id: Some(launched.thread_id),
            link: launched.link,
            fallback_url: None,
            clipboard_required: false,
            message: "Launched new T3 Code thread with prep handoff.".to_string(),
        });
    }

    let encoded = percent_encode(&prompt);
    let url = format!("https://app.t3.codes/new?prompt={encoded}");
    if url.len() <= MAX_FALLBACK_URL_LEN {
        Ok(PrepT3LaunchResult {
            launched_via: "web_url".to_string(),
            thread_id: None,
            link: None,
            fallback_url: Some(url),
            clipboard_required: false,
            message: "T3 Code CLI not detected. Open the T3 web link to start the prep thread."
                .to_string(),
        })
    } else {
        Ok(PrepT3LaunchResult {
            launched_via: "clipboard".to_string(),
            thread_id: None,
            link: None,
            fallback_url: Some("https://app.t3.codes/new".to_string()),
            clipboard_required: true,
            message: "T3 Code CLI not detected and handoff exceeds URL length. Copied handoff to clipboard; paste into T3 Code."
                .to_string(),
        })
    }
}

#[tauri::command]
pub fn prep_set_local_only_cmd(
    repo_key: String,
    local_only: bool,
    counts_only: Option<bool>,
    plan_globs: Option<Vec<String>>,
    plan_ignores: Option<Vec<String>>,
) -> Result<RepoPlanOverride, String> {
    let trimmed = repo_key.trim();
    if trimmed.is_empty() {
        return Err("repo_key must not be empty.".to_string());
    }
    let mut cfg = load_config().map_err(|e| e.to_string())?;
    let entry = cfg
        .repo_overrides
        .entry(trimmed.to_string())
        .or_default();
    entry.local_only = local_only;
    if let Some(c) = counts_only {
        entry.counts_only = c;
    }
    if let Some(globs) = plan_globs {
        entry.plan_globs = globs
            .into_iter()
            .map(|g| g.trim().to_string())
            .filter(|g| !g.is_empty())
            .collect();
    }
    if let Some(ignores) = plan_ignores {
        entry.plan_ignores = ignores
            .into_iter()
            .map(|g| g.trim().to_string())
            .filter(|g| !g.is_empty())
            .collect();
    }
    let saved = entry.clone();
    save_config(&cfg).map_err(|e| e.to_string())?;
    Ok(saved)
}

#[tauri::command]
pub async fn worker_fetch_prep_status(
    repo_key: Option<String>,
) -> Result<WorkerPrepStatusResponse, String> {
    let (url, token) = require_worker_creds()?;
    fetch_prep_status(&url, &token, repo_key.as_deref()).await
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn worker_update_prep_state(
    repo_key: String,
    state: String,
    branch: Option<String>,
    sent_via: Option<String>,
    convention_version: Option<u32>,
    notes: Option<String>,
    questions_json: Option<String>,
) -> Result<WorkerPrepStateItem, String> {
    let (url, token) = require_worker_creds()?;
    update_prep_state(
        &url,
        &token,
        &repo_key,
        &state,
        branch.as_deref(),
        sent_via.as_deref(),
        convention_version,
        notes.as_deref(),
        questions_json.as_deref(),
    )
    .await
}
