use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::worker_client::{build_http_client, normalize_server_url, percent_encode};

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct RemoteJobPayload {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repo_keys: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fetch: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repo_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub handoff_dir: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub save_handoff_file: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub provider: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub check_only: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rel_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_worktree: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct RemoteJob {
    pub job_id: String,
    pub machine_id: String,
    pub action: String,
    #[serde(default)]
    pub payload: RemoteJobPayload,
    pub status: String,
    pub requested_by: String,
    pub created_at: i64,
    pub expires_at: i64,
    pub started_at: Option<i64>,
    pub completed_at: Option<i64>,
    pub result: Option<Value>,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CreateRemoteJobRequest {
    pub action: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub payload: Option<RemoteJobPayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ttl_minutes: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateRemoteJobResponse {
    pub job: RemoteJob,
    pub warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemoteJobsListResponse {
    pub jobs: Vec<RemoteJob>,
    pub next_cursor: Option<String>,
    pub server_time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemoteJobDetailResponse {
    pub job: RemoteJob,
    pub server_time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CancelRemoteJobResponse {
    pub cancelled: bool,
    pub job: RemoteJob,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClaimJobResponse {
    pub job: Option<RemoteJob>,
    pub poll_interval_secs: u64,
    pub server_time: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct CompleteJobRequest {
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompleteJobResponse {
    pub job: RemoteJob,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HeartbeatJobResponse {
    pub ok: bool,
    pub job_id: String,
    pub lease_expires_at: i64,
}

#[derive(Serialize)]
struct ClaimBody {
    allow_remote_actions: bool,
}

fn format_worker_error(prefix: &str, status: reqwest::StatusCode, body: &str) -> String {
    if let Ok(val) = serde_json::from_str::<Value>(body) {
        let msg = val.get("message").and_then(|v| v.as_str());
        let err = val.get("error").and_then(|v| v.as_str());
        let hint = val.get("hint").and_then(|v| v.as_str());
        if let Some(m) = msg {
            return match hint {
                Some(h) if !h.trim().is_empty() => format!("{prefix} ({status}): {m} ({h})"),
                _ => format!("{prefix} ({status}): {m}"),
            };
        }
        if let Some(e) = err {
            return format!("{prefix} ({status}): {e}");
        }
    }
    let trimmed = body.trim();
    if trimmed.is_empty() {
        format!("{prefix} ({status})")
    } else {
        format!("{prefix} ({status}): {trimmed}")
    }
}

pub async fn create_remote_job(
    server_url: &str,
    token: &str,
    machine_id: &str,
    req: &CreateRemoteJobRequest,
) -> Result<CreateRemoteJobResponse, String> {
    let clean_machine = machine_id.trim();
    if clean_machine.is_empty() {
        return Err("machine_id must not be empty".to_string());
    }
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let url = format!("{base}/v1/machines/{}/jobs", percent_encode(clean_machine));
    let res = client
        .post(&url)
        .bearer_auth(token)
        .json(req)
        .send()
        .await
        .map_err(|e| format!("failed to queue remote job: {e}"))?;
    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(format_worker_error("POST /v1/machines/:id/jobs failed", status, &body));
    }
    res.json::<CreateRemoteJobResponse>()
        .await
        .map_err(|e| format!("invalid create job response: {e}"))
}

pub async fn list_remote_jobs(
    server_url: &str,
    token: &str,
    machine_id: Option<&str>,
    status_filter: Option<&str>,
    limit: Option<u32>,
    cursor: Option<&str>,
) -> Result<RemoteJobsListResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let clamped = limit.unwrap_or(25).clamp(1, 100);
    let mut url = format!("{base}/v1/jobs?limit={clamped}");
    if let Some(m) = machine_id.map(str::trim).filter(|s| !s.is_empty()) {
        url.push_str("&machine=");
        url.push_str(&percent_encode(m));
    }
    if let Some(s) = status_filter.map(str::trim).filter(|s| !s.is_empty()) {
        url.push_str("&status=");
        url.push_str(&percent_encode(s));
    }
    if let Some(c) = cursor.map(str::trim).filter(|s| !s.is_empty()) {
        url.push_str("&cursor=");
        url.push_str(&percent_encode(c));
    }
    let res = client
        .get(&url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to list remote jobs: {e}"))?;
    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(format_worker_error("GET /v1/jobs failed", status, &body));
    }
    res.json::<RemoteJobsListResponse>()
        .await
        .map_err(|e| format!("invalid list jobs response: {e}"))
}

pub async fn get_remote_job(
    server_url: &str,
    token: &str,
    job_id: &str,
) -> Result<RemoteJobDetailResponse, String> {
    let clean_id = job_id.trim();
    if clean_id.is_empty() {
        return Err("job_id must not be empty".to_string());
    }
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let url = format!("{base}/v1/jobs/{}", percent_encode(clean_id));
    let res = client
        .get(&url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to get remote job: {e}"))?;
    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(format_worker_error("GET /v1/jobs/:id failed", status, &body));
    }
    res.json::<RemoteJobDetailResponse>()
        .await
        .map_err(|e| format!("invalid get job response: {e}"))
}

pub async fn cancel_remote_job(
    server_url: &str,
    token: &str,
    job_id: &str,
) -> Result<CancelRemoteJobResponse, String> {
    let clean_id = job_id.trim();
    if clean_id.is_empty() {
        return Err("job_id must not be empty".to_string());
    }
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let url = format!("{base}/v1/jobs/{}/cancel", percent_encode(clean_id));
    let res = client
        .post(&url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to cancel remote job: {e}"))?;
    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(format_worker_error("POST /v1/jobs/:id/cancel failed", status, &body));
    }
    res.json::<CancelRemoteJobResponse>()
        .await
        .map_err(|e| format!("invalid cancel job response: {e}"))
}

pub async fn claim_next_remote_job(
    server_url: &str,
    token: &str,
    allow_remote_actions: bool,
) -> Result<ClaimJobResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let url = format!("{base}/v1/machines/me/jobs/claim");
    let res = client
        .post(&url)
        .bearer_auth(token)
        .json(&ClaimBody {
            allow_remote_actions,
        })
        .send()
        .await
        .map_err(|e| format!("failed to claim remote job: {e}"))?;
    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(format_worker_error("POST /v1/machines/me/jobs/claim failed", status, &body));
    }
    res.json::<ClaimJobResponse>()
        .await
        .map_err(|e| format!("invalid claim job response: {e}"))
}

pub async fn heartbeat_remote_job(
    server_url: &str,
    token: &str,
    job_id: &str,
) -> Result<HeartbeatJobResponse, String> {
    let clean_id = job_id.trim();
    if clean_id.is_empty() {
        return Err("job_id must not be empty".to_string());
    }
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let url = format!("{base}/v1/jobs/{}/heartbeat", percent_encode(clean_id));
    let res = client
        .post(&url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to send job heartbeat: {e}"))?;
    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(format_worker_error(
            "POST /v1/jobs/:id/heartbeat failed",
            status,
            &body,
        ));
    }
    res.json::<HeartbeatJobResponse>()
        .await
        .map_err(|e| format!("invalid heartbeat response: {e}"))
}

pub async fn complete_remote_job(
    server_url: &str,
    token: &str,
    job_id: &str,
    req: &CompleteJobRequest,
) -> Result<CompleteJobResponse, String> {
    let clean_id = job_id.trim();
    if clean_id.is_empty() {
        return Err("job_id must not be empty".to_string());
    }
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let url = format!("{base}/v1/jobs/{}/complete", percent_encode(clean_id));
    let res = client
        .post(&url)
        .bearer_auth(token)
        .json(req)
        .send()
        .await
        .map_err(|e| format!("failed to complete remote job: {e}"))?;
    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(format_worker_error("POST /v1/jobs/:id/complete failed", status, &body));
    }
    res.json::<CompleteJobResponse>()
        .await
        .map_err(|e| format!("invalid complete job response: {e}"))
}
