use std::path::PathBuf;

use repotracker_core::config::load_config;
use repotracker_core::probe::ProbeOptions;
use repotracker_core::scanner::{run_scan, ScanRequest};
use repotracker_core::schema::Snapshot;
use repotracker_core::ssh_pull::pull_snapshot_via_ssh;

#[tauri::command]
pub async fn scan_local_snapshot(
    directories: Vec<String>,
    excluded: Option<Vec<String>>,
    fetch: Option<bool>,
) -> Result<Snapshot, String> {
    let cfg = load_config().unwrap_or_default();
    let mut merged_excluded = cfg.excluded_paths;
    if let Some(extra) = excluded {
        merged_excluded.extend(extra);
    }

    let roots: Vec<PathBuf> = directories.into_iter().map(PathBuf::from).collect();
    let probe = ProbeOptions {
        fetch: fetch.unwrap_or(false),
        auto_fetch_repos: cfg.auto_fetch_repos,
        auto_fetch_interval_secs: u64::from(cfg.auto_fetch_interval_hours.max(1)) * 3600,
        redact_subjects: cfg.redact_subjects,
        redacted_repos: cfg.redacted_repos,
        plan_max_per_repo: cfg.plan_max_per_repo,
        plan_globs: cfg.plan_globs,
        repo_plan_globs: cfg.repo_plan_globs,
        repo_overrides: cfg.repo_overrides,
        repo_aliases: cfg.repo_aliases,
        personal_owners: cfg.personal_owners,
        ..ProbeOptions::default()
    };

    let req = ScanRequest {
        roots,
        single_repo: None,
        excluded: merged_excluded,
        max_depth: cfg.max_depth,
        machine_id: cfg.machine_id,
        display_name: cfg.display_name,
        probe,
        concurrency: 8,
    };

    Ok(run_scan(req).await)
}

#[tauri::command]
pub async fn pull_ssh_snapshot(
    host: String,
    remote_cmd: Option<String>,
) -> Result<Snapshot, String> {
    pull_snapshot_via_ssh(&host, remote_cmd.as_deref(), 90).await
}
