use std::path::{Path, PathBuf};
use std::time::Duration;

use repotracker_core::config::load_config;
use repotracker_core::handoff_fs::{
    save_repo_handoff_file, SavedHandoffFile, DEFAULT_HANDOFF_DIR,
};
use repotracker_core::process::{run_git, GitCommandOptions};
use repotracker_core::pull_actions::{
    process_single_batch_ff_repo, safe_fast_forward_repo, safe_stash_and_fast_forward_repo,
    BatchSafePullSummary, SafePullOutcome,
};
use repotracker_core::pull_safety::review_repo_pull_safety;
use repotracker_core::remote::build_repo_key;
use repotracker_core::schema::PullSafetyReport;
use tauri::Emitter;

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

#[derive(serde::Serialize, Clone)]
pub struct BatchPullProgressPayload {
    pub index: usize,
    pub total: usize,
    pub path: String,
    pub name: String,
    pub phase: String,
}

#[tauri::command]
pub async fn batch_safe_fast_forward_repos_cmd(
    app: tauri::AppHandle,
    paths: Vec<String>,
) -> Result<BatchSafePullSummary, String> {
    if paths.is_empty() {
        return Err("Select at least one repository to fast-forward.".to_string());
    }

    let mut validated = Vec::with_capacity(paths.len());
    for raw in &paths {
        validated.push(validate_repo_dir(raw)?);
    }

    let total = validated.len();
    let mut results = Vec::with_capacity(total);
    let mut pulled_count = 0usize;
    let mut skipped_count = 0usize;
    let mut error_count = 0usize;

    for (index, repo_path) in validated.into_iter().enumerate() {
        let path_str = repo_path.display().to_string();
        let name = repo_path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| path_str.clone());

        let _ = app.emit(
            "pull_safety:batch_progress",
            &BatchPullProgressPayload {
                index,
                total,
                path: path_str.clone(),
                name: name.clone(),
                phase: "checking".to_string(),
            },
        );

        let redact = resolve_redact_for_path(&repo_path).await;
        let item = process_single_batch_ff_repo(&repo_path, redact, false).await;
        match item.status.as_str() {
            "pulled" => pulled_count += 1,
            "skipped" => skipped_count += 1,
            _ => error_count += 1,
        }
        results.push(item);

        let _ = app.emit(
            "pull_safety:batch_progress",
            &BatchPullProgressPayload {
                index,
                total,
                path: path_str,
                name,
                phase: "done".to_string(),
            },
        );
    }

    Ok(BatchSafePullSummary {
        total,
        pulled_count,
        skipped_count,
        error_count,
        results,
    })
}

#[tauri::command]
pub async fn save_repo_handoff_file_cmd(
    path: String,
    repo_name: String,
    handoff_dir: Option<String>,
    content: String,
) -> Result<SavedHandoffFile, String> {
    let repo_path = validate_repo_dir(&path)?;
    let dir = handoff_dir
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(DEFAULT_HANDOFF_DIR);
    save_repo_handoff_file(&repo_path, dir, &repo_name, &content)
}
