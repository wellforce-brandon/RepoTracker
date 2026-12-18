use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::worker_client::{build_http_client, normalize_server_url, percent_encode};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PinnedRepoEntry {
    pub repo_key: String,
    pub pinned_at: i64,
    pub pinned_by: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PinnedReposResponse {
    pub pinned_repos: Vec<PinnedRepoEntry>,
    pub repo_keys: Vec<String>,
    pub count: usize,
    pub server_time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PinReposResponse {
    pub pinned: Vec<String>,
    pub count: usize,
    pub total_pinned: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UnpinReposResponse {
    pub unpinned: Vec<String>,
    pub removed_count: usize,
    pub total_pinned: usize,
}

#[derive(Serialize)]
struct PinKeysBody<'a> {
    repo_keys: &'a [String],
}

fn format_worker_error(prefix: &str, status: reqwest::StatusCode, body: &str) -> String {
    if let Ok(val) = serde_json::from_str::<Value>(body) {
        if let Some(msg) = val.get("message").and_then(|v| v.as_str()) {
            return format!("{prefix} ({status}): {msg}");
        }
        if let Some(err) = val.get("error").and_then(|v| v.as_str()) {
            return format!("{prefix} ({status}): {err}");
        }
    }
    let trimmed = body.trim();
    if trimmed.is_empty() {
        format!("{prefix} ({status})")
    } else {
        format!("{prefix} ({status}): {trimmed}")
    }
}

pub async fn fetch_pinned_repos(
    server_url: &str,
    token: &str,
) -> Result<PinnedReposResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .get(format!("{base}/v1/pins"))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to fetch pinned repos: {e}"))?;
    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(format_worker_error("GET /v1/pins failed", status, &body));
    }
    res.json::<PinnedReposResponse>()
        .await
        .map_err(|e| format!("invalid pinned repos response: {e}"))
}

pub async fn pin_repos_remote(
    server_url: &str,
    token: &str,
    repo_keys: &[String],
) -> Result<PinReposResponse, String> {
    if repo_keys.is_empty() {
        return Err("provide at least one repo_key to pin".to_string());
    }
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .post(format!("{base}/v1/pins"))
        .bearer_auth(token)
        .json(&PinKeysBody { repo_keys })
        .send()
        .await
        .map_err(|e| format!("failed to pin repos: {e}"))?;
    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(format_worker_error("POST /v1/pins failed", status, &body));
    }
    res.json::<PinReposResponse>()
        .await
        .map_err(|e| format!("invalid pin repos response: {e}"))
}

pub async fn unpin_repos_remote(
    server_url: &str,
    token: &str,
    repo_keys: &[String],
) -> Result<UnpinReposResponse, String> {
    if repo_keys.is_empty() {
        return Err("provide at least one repo_key to unpin".to_string());
    }
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let req = if repo_keys.len() == 1 {
        let url = format!("{base}/v1/pins?repo_key={}", percent_encode(&repo_keys[0]));
        client.delete(url).bearer_auth(token)
    } else {
        client
            .delete(format!("{base}/v1/pins"))
            .bearer_auth(token)
            .json(&PinKeysBody { repo_keys })
    };
    let res = req
        .send()
        .await
        .map_err(|e| format!("failed to unpin repos: {e}"))?;
    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(format_worker_error("DELETE /v1/pins failed", status, &body));
    }
    res.json::<UnpinReposResponse>()
        .await
        .map_err(|e| format!("invalid unpin repos response: {e}"))
}
