use std::time::Duration;

use repotracker_core::config::load_config;
use repotracker_core::job_executor::execute_claimed_job;
use repotracker_core::token::resolve_worker_token;
use repotracker_core::worker_jobs::{
    cancel_remote_job, claim_next_remote_job, complete_remote_job, create_remote_job,
    get_remote_job, list_remote_jobs, CancelRemoteJobResponse, CreateRemoteJobRequest,
    CreateRemoteJobResponse, RemoteJobDetailResponse, RemoteJobPayload, RemoteJobsListResponse,
};
use serde::Serialize;
use tauri::Emitter;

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

#[tauri::command]
pub async fn worker_create_remote_job(
    machine_id: String,
    action: String,
    repo_keys: Option<Vec<String>>,
    fetch: Option<bool>,
    ttl_minutes: Option<u32>,
) -> Result<CreateRemoteJobResponse, String> {
    let (url, token) = require_worker_creds()?;
    let payload = RemoteJobPayload {
        repo_keys: repo_keys.filter(|v| !v.is_empty()),
        fetch,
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
            let (Some(server_url), Some(token)) = (cfg.server_url.clone(), resolve_worker_token())
            else {
                tokio::time::sleep(Duration::from_secs(AGENT_POLL_INTERVAL_SECS)).await;
                continue;
            };
            if !cfg.allow_remote_actions {
                tokio::time::sleep(Duration::from_secs(AGENT_POLL_INTERVAL_SECS)).await;
                continue;
            }

            let wait_secs = match claim_next_remote_job(&server_url, &token, true).await {
                Ok(claim) => {
                    backoff_secs = AGENT_POLL_INTERVAL_SECS;
                    if let Some(job) = claim.job {
                        let _ = app.emit(
                            "remote_agent:job_started",
                            AgentJobEvent {
                                job_id: job.job_id.clone(),
                                action: job.action.clone(),
                                status: None,
                            },
                        );
                        let completion = execute_claimed_job(&cfg, &token, &job).await;
                        let final_status = completion.status.clone();
                        let _ =
                            complete_remote_job(&server_url, &token, &job.job_id, &completion)
                                .await;
                        let _ = app.emit(
                            "remote_agent:job_finished",
                            AgentJobEvent {
                                job_id: job.job_id,
                                action: job.action,
                                status: Some(final_status),
                            },
                        );
                        // Check immediately for any additional queued jobs
                        0
                    } else {
                        AGENT_POLL_INTERVAL_SECS
                    }
                }
                Err(err) => {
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
