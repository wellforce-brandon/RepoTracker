use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde_json::json;

use crate::config::{default_outbox_dir, AppScannerConfig};
use crate::outbox::write_snapshot;
use crate::probe::ProbeOptions;
use crate::pull_actions::{batch_safe_fast_forward_repos, BatchPullItemResult};
use crate::scanner::{run_scan, ScanRequest};
use crate::schema::{PullSafetyVerdict, Snapshot};
use crate::worker_client::{flush_outbox, push_snapshot, DEFAULT_BATCH_SIZE};
use crate::worker_jobs::{CompleteJobRequest, RemoteJob};

fn failed(message: impl Into<String>) -> CompleteJobRequest {
    CompleteJobRequest {
        status: "failed".to_string(),
        result: None,
        error_message: Some(message.into()),
    }
}

async fn push_with_outbox(
    server_url: &str,
    token: &str,
    snapshot: &Snapshot,
    outbox_override: Option<&Path>,
) -> Result<(), String> {
    let resolved_outbox = match outbox_override {
        Some(p) => Some(p.to_path_buf()),
        None => default_outbox_dir().ok(),
    };
    if let Some(dir) = resolved_outbox {
        write_snapshot(&dir, snapshot).map_err(|e| format!("failed to queue snapshot: {e}"))?;
        flush_outbox(&dir, server_url, token).await?;
        Ok(())
    } else {
        push_snapshot(server_url, token, snapshot, DEFAULT_BATCH_SIZE).await
    }
}

fn build_scan_request(cfg: &AppScannerConfig, fetch: bool) -> ScanRequest {
    ScanRequest {
        roots: cfg.scan_roots.clone(),
        single_repo: None,
        excluded: cfg.excluded_paths.clone(),
        max_depth: cfg.max_depth,
        machine_id: cfg.machine_id.clone(),
        display_name: cfg.display_name.clone(),
        probe: ProbeOptions {
            fetch,
            redact_subjects: cfg.redact_subjects,
            redacted_repos: cfg.redacted_repos.clone(),
            allow_safe_directory: false,
            ..ProbeOptions::default()
        },
        concurrency: 8,
    }
}

pub async fn execute_claimed_job(
    cfg: &AppScannerConfig,
    token: &str,
    job: &RemoteJob,
) -> CompleteJobRequest {
    execute_claimed_job_with_outbox(cfg, token, job, None).await
}

pub async fn execute_claimed_job_with_outbox(
    cfg: &AppScannerConfig,
    token: &str,
    job: &RemoteJob,
    outbox_override: Option<&Path>,
) -> CompleteJobRequest {
    if !cfg.allow_remote_actions {
        return failed("Remote actions are disabled on this machine (allow_remote_actions=false).");
    }
    if cfg.scan_roots.is_empty() {
        return failed("No scan roots configured on this machine.");
    }
    let Some(server_url) = cfg.server_url.as_deref() else {
        return failed("Worker server_url is not configured on this machine.");
    };

    match job.action.as_str() {
        "rescan" => run_rescan_job(cfg, server_url, token, job, outbox_override).await,
        "pull_safe" => run_pull_safe_job(cfg, server_url, token, job, outbox_override).await,
        other => failed(format!("Unsupported remote job action '{other}'.")),
    }
}

async fn run_rescan_job(
    cfg: &AppScannerConfig,
    server_url: &str,
    token: &str,
    job: &RemoteJob,
    outbox_override: Option<&Path>,
) -> CompleteJobRequest {
    let fetch = job.payload.fetch.unwrap_or(false);
    let snapshot = run_scan(build_scan_request(cfg, fetch)).await;
    if let Err(err) = push_with_outbox(server_url, token, &snapshot, outbox_override).await {
        return failed(format!("Rescan completed but snapshot push failed: {err}"));
    }

    CompleteJobRequest {
        status: "succeeded".to_string(),
        result: Some(json!({
            "action": "rescan",
            "snapshot_id": snapshot.snapshot_id,
            "repo_count": snapshot.repo_count,
            "error_count": snapshot.error_count,
            "duration_ms": snapshot.duration_ms,
            "pushed": true,
        })),
        error_message: None,
    }
}

async fn run_pull_safe_job(
    cfg: &AppScannerConfig,
    server_url: &str,
    token: &str,
    job: &RemoteJob,
    outbox_override: Option<&Path>,
) -> CompleteJobRequest {
    let fetch = job.payload.fetch.unwrap_or(false);
    let snapshot = run_scan(build_scan_request(cfg, fetch)).await;

    let mut target_paths: Vec<PathBuf> = Vec::new();
    let mut missing_results: Vec<BatchPullItemResult> = Vec::new();

    if let Some(ref requested_keys) = job.payload.repo_keys {
        if !requested_keys.is_empty() {
            let mut matched = HashSet::new();
            let normalized: Vec<String> = requested_keys
                .iter()
                .map(|k| k.trim().to_ascii_lowercase())
                .filter(|k| !k.is_empty())
                .collect();
            let wanted: HashSet<&str> = normalized.iter().map(|s| s.as_str()).collect();
            for repo in &snapshot.repos {
                let rk = repo.repo_key.to_ascii_lowercase();
                if wanted.contains(rk.as_str()) {
                    matched.insert(rk);
                    target_paths.push(PathBuf::from(&repo.path));
                }
            }
            for key in normalized {
                if !matched.contains(&key) {
                    missing_results.push(BatchPullItemResult {
                        path: String::new(),
                        name: key.clone(),
                        status: "skipped".to_string(),
                        verdict: None,
                        target_ref: None,
                        target_sha: None,
                        message: "Repository not found in configured scan roots.".to_string(),
                    });
                }
            }
        }
    }

    if job.payload.repo_keys.as_deref().unwrap_or(&[]).is_empty() {
        for repo in &snapshot.repos {
            let Some(ref ps) = repo.pull_safety else {
                continue;
            };
            let is_safe = ps.verdict == PullSafetyVerdict::SafeFastForward
                && ps.safe_to_ff
                && ps.ahead_count == 0
                && ps.behind_count > 0
                && ps.overlapping_local_files.is_empty()
                && ps.merge_tree_conflicts.is_empty();
            if is_safe {
                target_paths.push(PathBuf::from(&repo.path));
            }
        }
    }

    let mut summary =
        batch_safe_fast_forward_repos(&target_paths, cfg.redact_subjects, false).await;
    if !missing_results.is_empty() {
        summary.skipped_count += missing_results.len();
        summary.total += missing_results.len();
        summary.results.extend(missing_results);
    }

    let mut snapshot_pushed = false;
    let mut push_warning: Option<String> = None;
    if summary.pulled_count > 0 || fetch {
        let post_snapshot = run_scan(build_scan_request(cfg, false)).await;
        match push_with_outbox(server_url, token, &post_snapshot, outbox_override).await {
            Ok(()) => snapshot_pushed = true,
            Err(err) => push_warning = Some(err),
        }
    }

    let mut payload = json!({
        "action": "pull_safe",
        "summary": summary,
        "snapshot_pushed": snapshot_pushed,
    });
    if let Some(warn) = push_warning {
        if let Some(obj) = payload.as_object_mut() {
            obj.insert("push_warning".to_string(), json!(warn));
        }
    }

    CompleteJobRequest {
        status: "succeeded".to_string(),
        result: Some(payload),
        error_message: None,
    }
}
