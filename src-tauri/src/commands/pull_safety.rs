use std::path::{Path, PathBuf};
use std::time::Duration;

use repotracker_core::config::load_config;
use repotracker_core::process::{run_git, GitCommandOptions};
use repotracker_core::pull_actions::{
    safe_fast_forward_repo, safe_stash_and_fast_forward_repo, SafePullOutcome,
};
use repotracker_core::pull_safety::review_repo_pull_safety;
use repotracker_core::remote::build_repo_key;
use repotracker_core::schema::PullSafetyReport;

fn validate_repo_dir(path: &str) -> Result<PathBuf, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Repository path must not be empty".to_string());
    }
    let dir = PathBuf::from(trimmed);
    if !dir.is_dir() {
        return Err(format!("Repository directory does not exist: {trimmed}"));
    }
    Ok(dir)
}

async fn resolve_redact_for_path(repo_path: &Path) -> bool {
    let cfg = load_config().unwrap_or_default();
    if cfg.redact_subjects {
        return true;
    }
    if cfg.redacted_repos.is_empty() {
        return false;
    }

    let git_opts = GitCommandOptions {
        timeout: Duration::from_secs(5),
        allow_safe_directory: false,
    };
    let remote_url = run_git(repo_path, &["remote", "get-url", "origin"], &git_opts)
        .await
        .ok()
        .map(|u| u.trim().to_string())
        .filter(|u| !u.is_empty());

    let repo_key = build_repo_key(remote_url.as_deref(), &cfg.machine_id, repo_path);
    let name = repo_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();

    cfg.redacted_repos.iter().any(|entry| {
        let trimmed = entry.trim();
        !trimmed.is_empty()
            && (trimmed.eq_ignore_ascii_case(&repo_key) || trimmed.eq_ignore_ascii_case(&name))
    })
}

#[tauri::command]
pub async fn review_repo_pull_safety_cmd(
    path: String,
    fetch: Option<bool>,
) -> Result<PullSafetyReport, String> {
    let repo_path = validate_repo_dir(&path)?;
    let redact = resolve_redact_for_path(&repo_path).await;
    review_repo_pull_safety(&repo_path, fetch.unwrap_or(false), redact, false).await
}

#[tauri::command]
pub async fn safe_fast_forward_repo_cmd(path: String) -> Result<SafePullOutcome, String> {
    let repo_path = validate_repo_dir(&path)?;
    let redact = resolve_redact_for_path(&repo_path).await;
    safe_fast_forward_repo(&repo_path, redact, false).await
}

#[tauri::command]
pub async fn safe_stash_and_fast_forward_repo_cmd(path: String) -> Result<SafePullOutcome, String> {
    let repo_path = validate_repo_dir(&path)?;
    let redact = resolve_redact_for_path(&repo_path).await;
    safe_stash_and_fast_forward_repo(&repo_path, redact, false).await
}
