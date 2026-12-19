use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde_json::json;

use crate::config::{default_outbox_dir, AppScannerConfig};
use crate::handoff::{build_repo_handoff_markdown, utc_today_ymd, HandoffContext};
use crate::handoff_fs::{sanitize_handoff_dir, DEFAULT_HANDOFF_DIR};
use crate::job_executor_plan::run_read_plan_file_job;
use crate::outbox::write_snapshot;
use crate::probe::ProbeOptions;
use crate::pull_actions::{batch_safe_fast_forward_repos, BatchPullItemResult};
use crate::scanner::{run_scan, ScanRequest};
use crate::schema::{PullSafetyVerdict, Snapshot};
use crate::self_update::run_cli_self_update_job;
use crate::t3_launcher::{launch_t3_handoff, T3LaunchRequest};
use crate::worker_client::{flush_outbox, push_snapshot, DEFAULT_BATCH_SIZE};
use crate::worker_jobs::{heartbeat_remote_job, CompleteJobRequest, RemoteJob};

pub const JOB_HEARTBEAT_INTERVAL_SECS: u64 = 60;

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
            auto_fetch_repos: cfg.auto_fetch_repos.clone(),
            auto_fetch_interval_secs: u64::from(cfg.auto_fetch_interval_hours.max(1)) * 3600,
            redact_subjects: cfg.redact_subjects,
            redacted_repos: cfg.redacted_repos.clone(),
            allow_safe_directory: false,
            plan_max_per_repo: cfg.plan_max_per_repo,
            plan_globs: cfg.plan_globs.clone(),
            repo_plan_globs: cfg.repo_plan_globs.clone(),
            repo_overrides: cfg.repo_overrides.clone(),
            repo_aliases: cfg.repo_aliases.clone(),
            personal_owners: cfg.personal_owners.clone(),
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

/// Runs `execute_claimed_job` while sending a 60s lease heartbeat in the background.
pub async fn execute_claimed_job_with_heartbeat(
    cfg: &AppScannerConfig,
    server_url: &str,
    token: &str,
    job: &RemoteJob,
) -> CompleteJobRequest {
    let hb_url = server_url.to_string();
    let hb_token = token.to_string();
    let hb_job_id = job.job_id.clone();
    let hb_task = tokio::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(JOB_HEARTBEAT_INTERVAL_SECS));
        ticker.tick().await;
        loop {
            ticker.tick().await;
            let _ = heartbeat_remote_job(&hb_url, &hb_token, &hb_job_id).await;
        }
    });
    let result = execute_claimed_job(cfg, token, job).await;
    hb_task.abort();
    result
}

pub fn classify_pull_safe_status(
    pulled_count: usize,
    skipped_count: usize,
    error_count: usize,
) -> (&'static str, Option<String>) {
    if error_count == 0 {
        ("succeeded", None)
    } else if pulled_count == 0 && skipped_count == 0 {
        (
            "failed",
            Some(format!("All {error_count} repository pull(s) failed.")),
        )
    } else {
        (
            "partial",
            Some(format!(
                "{error_count} repository pull(s) failed ({pulled_count} pulled, {skipped_count} skipped)."
            )),
        )
    }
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
        "launch_t3_handoff" => run_launch_t3_handoff_job(cfg, job).await,
        "self_update" => run_cli_self_update_job(cfg, job.payload.check_only.unwrap_or(false)).await,
        "read_plan_file" => run_read_plan_file_job(cfg, job, build_scan_request(cfg, false)).await,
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

    let (status, error_message) = classify_pull_safe_status(
        summary.pulled_count,
        summary.skipped_count,
        summary.error_count,
    );
    CompleteJobRequest {
        status: status.to_string(),
        result: Some(payload),
        error_message,
    }
}

async fn run_launch_t3_handoff_job(cfg: &AppScannerConfig, job: &RemoteJob) -> CompleteJobRequest {
    let Some(raw_key) = job
        .payload
        .repo_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return failed("launch_t3_handoff requires payload.repo_key.");
    };
    let wanted_key = raw_key.to_ascii_lowercase();

    let requested_dir = job
        .payload
        .handoff_dir
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(&cfg.handoff_dir);
    let effective_dir = match sanitize_handoff_dir(requested_dir) {
        Ok(dir) => dir,
        Err(_) => DEFAULT_HANDOFF_DIR.to_string(),
    };

    let snapshot = run_scan(build_scan_request(cfg, false)).await;
    let Some(repo) = snapshot
        .repos
        .iter()
        .find(|r| r.repo_key.eq_ignore_ascii_case(&wanted_key))
    else {
        return failed(format!(
            "Repository '{wanted_key}' was not found in configured scan roots."
        ));
    };

    let date_ymd = utc_today_ymd();
    let prompt = build_repo_handoff_markdown(
        &HandoffContext {
            machine_id: &cfg.machine_id,
            machine_name: &cfg.display_name,
            machine_os: std::env::consts::OS,
            is_remote: false,
            handoff_dir: &effective_dir,
            date_ymd: &date_ymd,
        },
        repo,
    );

    let launch_req = T3LaunchRequest {
        repo_path: PathBuf::from(&repo.path),
        repo_name: repo.name.clone(),
        title: job.payload.title.clone(),
        prompt,
        save_handoff_file: job.payload.save_handoff_file.unwrap_or(false),
        handoff_dir: Some(effective_dir),
        provider: job.payload.provider.clone(),
        model: job.payload.model.clone(),
        focus_app: false,
    };

    match launch_t3_handoff(&launch_req).await {
        Ok(res) => CompleteJobRequest {
            status: "succeeded".to_string(),
            result: Some(json!({
                "action": "launch_t3_handoff",
                "repo_key": repo.repo_key,
                "repo_name": repo.name,
                "thread_id": res.thread_id,
                "project_id": res.project_id,
                "link": res.link,
                "title": res.title,
                "saved_relative_path": res.saved_relative_path,
            })),
            error_message: None,
        },
        Err(err) => failed(err),
    }
}
