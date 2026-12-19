use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::worker_client::{build_http_client, normalize_server_url, percent_encode};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerTagItem {
    pub tag_slug: String,
    pub label: String,
    pub kind: String,
    pub parent_slug: Option<String>,
    pub plan_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerMergeSuggestion {
    pub from_slug: String,
    pub to_slug: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerTagsResponse {
    pub taxonomy_version: u32,
    pub max_categories: u32,
    pub max_subtopics_per_category: u32,
    pub categories: Vec<WorkerTagItem>,
    pub subtopics: Vec<WorkerTagItem>,
    pub merge_suggestions: Vec<WorkerMergeSuggestion>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerTagProposal {
    pub proposal_id: String,
    pub normalized_slug: String,
    pub label: String,
    pub kind: String,
    pub parent_slug: Option<String>,
    pub reason: Option<String>,
    pub proposed_by_model: Option<String>,
    pub plan_count: u32,
    pub status: String,
    pub mapped_to_slug: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerTagProposalsResponse {
    pub taxonomy_version: u32,
    pub proposals: Vec<WorkerTagProposal>,
}

pub async fn fetch_tags(server_url: &str, token: &str) -> Result<WorkerTagsResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .get(format!("{base}/v1/tags"))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to fetch tags: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("GET /v1/tags failed ({})", res.status()));
    }
    res.json::<WorkerTagsResponse>()
        .await
        .map_err(|e| format!("invalid tags response: {e}"))
}

pub async fn fetch_tag_proposals(
    server_url: &str,
    token: &str,
    status: Option<&str>,
) -> Result<WorkerTagProposalsResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let mut url = format!("{base}/v1/tag-proposals");
    if let Some(st) = status.map(str::trim).filter(|s| !s.is_empty()) {
        url.push_str("?status=");
        url.push_str(&percent_encode(st));
    }
    let res = client
        .get(&url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to fetch tag proposals: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("GET /v1/tag-proposals failed ({})", res.status()));
    }
    res.json::<WorkerTagProposalsResponse>()
        .await
        .map_err(|e| format!("invalid tag proposals response: {e}"))
}

#[allow(clippy::too_many_arguments)]
pub async fn resolve_tag_proposal(
    server_url: &str,
    token: &str,
    action: &str,
    proposal_id: Option<&str>,
    tag_slug: Option<&str>,
    target_slug: Option<&str>,
    new_label: Option<&str>,
) -> Result<Value, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .post(format!("{base}/v1/tag-proposals/resolve"))
        .bearer_auth(token)
        .json(&serde_json::json!({
            "action": action,
            "proposal_id": proposal_id,
            "tag_slug": tag_slug,
            "target_slug": target_slug,
            "new_label": new_label,
        }))
        .send()
        .await
        .map_err(|e| format!("failed to resolve tag proposal: {e}"))?;
    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        return Err(format!("POST /v1/tag-proposals/resolve failed ({status}): {body}"));
    }
    res.json::<Value>()
        .await
        .map_err(|e| format!("invalid resolve tag proposal response: {e}"))
}

pub async fn set_manual_plan_tags(
    server_url: &str,
    token: &str,
    repo_key: &str,
    path: &str,
    plan_id: Option<&str>,
    tags: &[String],
    clear_manual: bool,
) -> Result<Value, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .post(format!("{base}/v1/plan-tags"))
        .bearer_auth(token)
        .json(&serde_json::json!({
            "repo_key": repo_key,
            "path": path,
            "plan_id": plan_id,
            "tags": tags,
            "source": "manual",
            "clear_manual": clear_manual,
        }))
        .send()
        .await
        .map_err(|e| format!("failed to update plan tags: {e}"))?;
    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        return Err(format!("POST /v1/plan-tags failed ({status}): {body}"));
    }
    res.json::<Value>()
        .await
        .map_err(|e| format!("invalid plan tags response: {e}"))
}

pub async fn fetch_overlaps(
    server_url: &str,
    token: &str,
    repo_key: Option<&str>,
) -> Result<Value, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let mut url = format!("{base}/v1/overlaps");
    if let Some(rk) = repo_key.map(str::trim).filter(|s| !s.is_empty()) {
        url.push_str("?repo_key=");
        url.push_str(&percent_encode(rk));
    }
    let res = client
        .get(&url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to fetch overlaps: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("GET /v1/overlaps failed ({})", res.status()));
    }
    res.json::<Value>()
        .await
        .map_err(|e| format!("invalid overlaps response: {e}"))
}

pub async fn resolve_overlap(
    server_url: &str,
    token: &str,
    plan_a_key: &str,
    plan_b_key: &str,
    action: &str,
    snooze_days: Option<u32>,
    reason: Option<&str>,
) -> Result<Value, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .post(format!("{base}/v1/overlaps/resolve"))
        .bearer_auth(token)
        .json(&serde_json::json!({
            "plan_a_key": plan_a_key,
            "plan_b_key": plan_b_key,
            "action": action,
            "snooze_days": snooze_days,
            "reason": reason,
        }))
        .send()
        .await
        .map_err(|e| format!("failed to resolve overlap: {e}"))?;
    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        return Err(format!("POST /v1/overlaps/resolve failed ({status}): {body}"));
    }
    res.json::<Value>()
        .await
        .map_err(|e| format!("invalid resolve overlap response: {e}"))
}
