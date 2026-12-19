use serde::{Deserialize, Serialize};

use crate::worker_client::{build_http_client, normalize_server_url, percent_encode};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerPrepStateItem {
    pub repo_key: String,
    pub state: String,
    pub convention_version: u32,
    pub target_version: u32,
    pub branch: Option<String>,
    pub sent_at: Option<i64>,
    pub sent_via: Option<String>,
    pub agent_done_at: Option<i64>,
    pub verified_at: Option<i64>,
    pub updated_at: i64,
    pub notes: Option<String>,
    pub answer_check_status: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerPrepStatusResponse {
    pub target_convention_version: u32,
    pub repos: Vec<WorkerPrepStateItem>,
}

pub async fn fetch_prep_status(
    server_url: &str,
    token: &str,
    repo_key: Option<&str>,
) -> Result<WorkerPrepStatusResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let mut url = format!("{base}/v1/prep/status");
    if let Some(rk) = repo_key.map(str::trim).filter(|s| !s.is_empty()) {
        url.push_str("?repo_key=");
        url.push_str(&percent_encode(rk));
    }
    let res = client
        .get(&url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to fetch prep status: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("GET /v1/prep/status failed ({})", res.status()));
    }
    res.json::<WorkerPrepStatusResponse>()
        .await
        .map_err(|e| format!("invalid prep status response: {e}"))
}

#[allow(clippy::too_many_arguments)]
pub async fn update_prep_state(
    server_url: &str,
    token: &str,
    repo_key: &str,
    state: &str,
    branch: Option<&str>,
    sent_via: Option<&str>,
    convention_version: Option<u32>,
    notes: Option<&str>,
    questions_json: Option<&str>,
) -> Result<WorkerPrepStateItem, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .post(format!("{base}/v1/prep/state"))
        .bearer_auth(token)
        .json(&serde_json::json!({
            "repo_key": repo_key,
            "state": state,
            "branch": branch,
            "sent_via": sent_via,
            "convention_version": convention_version,
            "notes": notes,
            "questions_json": questions_json,
        }))
        .send()
        .await
        .map_err(|e| format!("failed to update prep state: {e}"))?;
    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        return Err(format!("POST /v1/prep/state failed ({status}): {body}"));
    }
    #[derive(Deserialize)]
    struct Envelope {
        prep: WorkerPrepStateItem,
    }
    res.json::<Envelope>()
        .await
        .map(|e| e.prep)
        .map_err(|e| format!("invalid prep state response: {e}"))
}
