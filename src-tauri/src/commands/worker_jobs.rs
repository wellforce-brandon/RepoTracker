use std::time::Duration;

use repotracker_core::config::load_config;
use repotracker_core::job_executor::execute_claimed_job_with_heartbeat;
use repotracker_core::worker_admin::ensure_managed_worker_token;
use repotracker_core::worker_jobs::{
    cancel_remote_job, claim_next_remote_job, complete_remote_job, create_remote_job,
    get_remote_job, list_remote_jobs, CancelRemoteJobResponse, CreateRemoteJobRequest,
    CreateRemoteJobResponse, RemoteJobDetailResponse, RemoteJobPayload, RemoteJobsListResponse,
};
use serde::Serialize;
use tauri::Emitter;

use super::self_update::{
    prepare_desktop_self_update, stage_pending_desktop_update, DEFAULT_RESTART_COUNTDOWN_SECS,
};
use super::worker::require_worker_creds;

const AGENT_INITIAL_DELAY_SECS: u64 = 10;
const AGENT_POLL_INTERVAL_SECS: u64 = 30;
const AGENT_MAX_BACKOFF_SECS: u64 = 300;

#[derive(Debug, Clone, Serialize)]
struct AgentJobEvent {
    job_id: String,
    action: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    status: Option<String>,
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn worker_create_remote_job(
    machine_id: String,
    action: String,
    repo_keys: Option<Vec<String>>,
    fetch: Option<bool>,
    repo_key: Option<String>,
    title: Option<String>,
    handoff_dir: Option<String>,
    save_handoff_file: Option<bool>,
    provider: Option<String>,
    model: Option<String>,
    check_only: Option<bool>,
    rel_path: Option<String>,
    source_worktree: Option<String>,
    ttl_minutes: Option<u32>,
) -> Result<CreateRemoteJobResponse, String> {
    let (url, token) = require_worker_creds()?;
    let payload = RemoteJobPayload {
        repo_keys: repo_keys.filter(|v| !v.is_empty()),
        fetch,
        repo_key: repo_key.filter(|s| !s.trim().is_empty()),
        title: title.filter(|s| !s.trim().is_empty()),
        handoff_dir: handoff_dir.filter(|s| !s.trim().is_empty()),
        save_handoff_file,
        provider: provider.filter(|s| !s.trim().is_empty()),
        model: model.filter(|s| !s.trim().is_empty()),
        check_only,
        rel_path: rel_path.filter(|s| !s.trim().is_empty()),
        source_worktree: source_worktree.filter(|s| !s.trim().is_empty()),
    };
    let req = CreateRemoteJobRequest {
        action,
        payload: Some(payload),
        ttl_minutes,
    };
    create_remote_job(&url, &token, &machine_id, &req).await
}

#[tauri::command]
pub async fn worker_list_remote_jobs(
    machine_id: Option<String>,
    status: Option<String>,
    limit: Option<u32>,
    cursor: Option<String>,
) -> Result<RemoteJobsListResponse, String> {
    let (url, token) = require_worker_creds()?;
    list_remote_jobs(
        &url,
        &token,
        machine_id.as_deref(),
        status.as_deref(),
        limit,
        cursor.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn worker_get_remote_job(job_id: String) -> Result<RemoteJobDetailResponse, String> {
    let (url, token) = require_worker_creds()?;
    get_remote_job(&url, &token, &job_id).await
}

#[tauri::command]
pub async fn worker_cancel_remote_job(job_id: String) -> Result<CancelRemoteJobResponse, String> {
    let (url, token) = require_worker_creds()?;
    cancel_remote_job(&url, &token, &job_id).await
}

pub fn spawn_local_agent_loop(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(AGENT_INITIAL_DELAY_SECS)).await;
        let mut backoff_secs = AGENT_POLL_INTERVAL_SECS;

        loop {
            let cfg = match load_config() {
                Ok(c) => c,
                Err(_) => {
                    tokio::time::sleep(Duration::from_secs(AGENT_POLL_INTERVAL_SECS)).await;
                    continue;
                }
            };
            let Some(server_url) = cfg.server_url.clone() else {
                tokio::time::sleep(Duration::from_secs(AGENT_POLL_INTERVAL_SECS)).await;
                continue;
            };
            let Ok((token, notice)) = ensure_managed_worker_token(&server_url).await else {
                tokio::time::sleep(Duration::from_secs(AGENT_POLL_INTERVAL_SECS)).await;
                continue;
            };
            if let Some(msg) = notice {
                log::info!("{msg}");
            }
            if !cfg.allow_remote_actions {
                tokio::time::sleep(Duration::from_secs(AGENT_POLL_INTERVAL_SECS)).await;
                continue;
            }

            let wait_secs = match claim_next_remote_job(&server_url, &token, true).await {
                Ok(claim) => {
                    backoff_secs = AGENT_POLL_INTERVAL_SECS;
                    if let Some(job) = claim.job {
                        let job_id_for_update = job.job_id.clone();
                        let _ = app.emit(
                            "remote_agent:job_started",
                            AgentJobEvent {
                                job_id: job.job_id.clone(),
                                action: job.action.clone(),
                                status: None,
                            },
                        );
                        let (completion, ready_desktop_update) = if job.action == "self_update" {
                            let out = prepare_desktop_self_update(
                                &app,
                                job.payload.check_only.unwrap_or(false),
                            )
                            .await;
                            (out.completion, out.ready_to_install)
                        } else {
                            (
                                execute_claimed_job_with_heartbeat(
                                    &cfg,
                                    &server_url,
                                    &token,
                                    &job,
                                )
                                .await,
                                None,
                            )
                        };
                        let final_status = match complete_remote_job(
                            &server_url,
                            &token,
                            &job.job_id,
                            &completion,
                        )
                        .await
                        {
                            Ok(saved) => saved.job.status,
                            Err(_) => completion.status.clone(),
                        };
                        let _ = app.emit(
                            "remote_agent:job_finished",
                            AgentJobEvent {
                                job_id: job.job_id,
                                action: job.action,
                                status: Some(final_status),
                            },
                        );
                        if let Some(ready) = ready_desktop_update {
                            stage_pending_desktop_update(
                                &app,
                                ready,
                                Some(job_id_for_update),
                                DEFAULT_RESTART_COUNTDOWN_SECS,
                            );
                        }
                        // Check immediately for any additional queued jobs
                        0
                    } else {
                        AGENT_POLL_INTERVAL_SECS
                    }
                }
                Err(err) => {
                    if err.contains("401") || err.contains("Unauthorized") {
                        let _ = app.emit("worker:auth_error", err.clone());
                    }
                    log::warn!("local remote agent poll error: {err}");
                    let next = backoff_secs;
                    backoff_secs = backoff_secs
                        .saturating_mul(2)
                        .min(AGENT_MAX_BACKOFF_SECS);
                    next
                }
            };

            if wait_secs > 0 {
                tokio::time::sleep(Duration::from_secs(wait_secs)).await;
            }
        }
    });
}
