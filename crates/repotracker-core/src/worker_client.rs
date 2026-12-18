use std::path::Path;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::outbox::{list_pending, read_snapshot, remove_snapshot};
use crate::schema::{MachineInfo, RepoState, Snapshot};

pub const DEFAULT_BATCH_SIZE: usize = 10;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerMachineSummary {
    pub machine_id: String,
    pub display_name: String,
    pub os: String,
    pub git_version: Option<String>,
    pub app_version: String,
    pub last_seen_at: i64,
    pub last_snapshot_id: Option<String>,
    pub scan_interval_secs: i64,
    pub age_secs: i64,
    pub stale: bool,
    #[serde(default)]
    pub auth_source: Option<String>,
    #[serde(default)]
    pub active_token_count: i64,
    #[serde(default)]
    pub agent_last_seen_at: Option<i64>,
    #[serde(default)]
    pub agent_online: bool,
    #[serde(default)]
    pub allow_remote_actions: bool,
    #[serde(default)]
    pub accept_jobs_from: Option<serde_json::Value>,
    #[serde(default)]
    pub role: Option<String>,
    #[serde(default)]
    pub revoked_at: Option<i64>,
    #[serde(default)]
    pub revoked_reason: Option<String>,
    #[serde(default)]
    pub last_auth_error: Option<String>,
    pub repo_count: i64,
    pub error_count: i64,
    pub dirty_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerMachinesResponse {
    pub machines: Vec<WorkerMachineSummary>,
    pub server_time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerRepoEntry {
    pub machine_id: String,
    pub repo_key: String,
    pub snapshot_id: String,
    pub received_at: i64,
    pub scanned_at: i64,
    pub dirty_count: i64,
    pub ahead_count: i64,
    pub behind_count: i64,
    pub default_behind_origin: Option<i64>,
    pub worktree_count: i64,
    pub stash_count: i64,
    pub plan_file_count: i64,
    pub has_error: bool,
    pub state: Option<RepoState>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerReposResponse {
    pub repos: Vec<WorkerRepoEntry>,
    pub next_cursor: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerAttentionItem {
    pub item_key: String,
    pub kind: String,
    pub machine_id: String,
    pub repo_key: String,
    pub ref_name: Option<String>,
    pub severity: i64,
    pub age_secs: i64,
    pub reason: String,
    pub computed_at: i64,
    #[serde(default)]
    pub first_seen_at: Option<i64>,
    #[serde(default)]
    pub snoozed_until: Option<i64>,
    #[serde(default)]
    pub snooze_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerAttentionResponse {
    pub items: Vec<WorkerAttentionItem>,
    #[serde(default)]
    pub snoozed_count: usize,
    pub next_cursor: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerHistoryPoint {
    pub snapshot_id: String,
    pub machine_id: String,
    pub received_at: i64,
    pub scanned_at: i64,
    pub dirty_count: i64,
    pub ahead_count: i64,
    pub behind_count: i64,
    pub default_behind_origin: Option<i64>,
    pub worktree_count: i64,
    pub stash_count: i64,
    pub plan_file_count: i64,
    pub has_error: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerHistoryResponse {
    pub repo_key: String,
    pub points: Vec<WorkerHistoryPoint>,
    pub next_cursor: Option<String>,
}

#[derive(Serialize)]
struct RepoBatchRequest<'a> {
    schema_version: u32,
    machine: &'a MachineInfo,
    scanned_at: i64,
    repos: &'a [RepoState],
}

#[derive(Serialize)]
struct CompleteSnapshotRequest<'a> {
    schema_version: u32,
    machine: &'a MachineInfo,
    scanned_at: i64,
    duration_ms: u64,
    repo_count: usize,
    error_count: usize,
    repo_keys: Vec<&'a str>,
}

pub fn normalize_server_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("Worker URL must not be empty".to_string());
    }
    let allowed = trimmed.starts_with("https://")
        || trimmed.starts_with("http://127.0.0.1")
        || trimmed.starts_with("http://localhost");
    if !allowed {
        return Err(
            "Worker URL must use https:// (or http://localhost / http://127.0.0.1 for local tests)"
                .to_string(),
        );
    }
    Ok(trimmed.to_string())
}

pub fn build_http_client() -> Result<reqwest::Client, String> {
    let roots: Vec<reqwest::Certificate> = webpki_root_certs::TLS_SERVER_ROOT_CERTS
        .iter()
        .map(|der| reqwest::Certificate::from_der(der.as_ref()))
        .collect::<Result<_, _>>()
        .map_err(|e| format!("failed to parse webpki root certs: {e}"))?;

    reqwest::Client::builder()
        .tls_certs_only(roots)
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| format!("failed to build HTTP client: {e}"))
}

pub async fn push_snapshot(
    server_url: &str,
    token: &str,
    snapshot: &Snapshot,
    batch_size: usize,
) -> Result<(), String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let chunk_len = batch_size.max(1);

    let repos_url = format!("{base}/v1/snapshots/{}/repos", snapshot.snapshot_id);
    if snapshot.repos.is_empty() {
        post_batch(
            &client,
            &repos_url,
            token,
            &RepoBatchRequest {
                schema_version: snapshot.schema_version,
                machine: &snapshot.machine,
                scanned_at: snapshot.scanned_at,
                repos: &[],
            },
        )
        .await?;
    } else {
        for chunk in snapshot.repos.chunks(chunk_len) {
            post_batch(
                &client,
                &repos_url,
                token,
                &RepoBatchRequest {
                    schema_version: snapshot.schema_version,
                    machine: &snapshot.machine,
                    scanned_at: snapshot.scanned_at,
                    repos: chunk,
                },
            )
            .await?;
        }
    }

    let complete_url = format!("{base}/v1/snapshots/{}/complete", snapshot.snapshot_id);
    let complete_res = client
        .post(&complete_url)
        .bearer_auth(token)
        .json(&CompleteSnapshotRequest {
            schema_version: snapshot.schema_version,
            machine: &snapshot.machine,
            scanned_at: snapshot.scanned_at,
            duration_ms: snapshot.duration_ms,
            repo_count: snapshot.repo_count,
            error_count: snapshot.error_count,
            repo_keys: snapshot.repos.iter().map(|r| r.repo_key.as_str()).collect(),
        })
        .send()
        .await
        .map_err(|e| format!("snapshot complete request failed: {e}"))?;

    if !complete_res.status().is_success() {
        let status = complete_res.status();
        let body = complete_res.text().await.unwrap_or_default();
        return Err(format!("snapshot complete rejected ({status}): {body}"));
    }

    Ok(())
}

async fn post_batch(
    client: &reqwest::Client,
    url: &str,
    token: &str,
    payload: &RepoBatchRequest<'_>,
) -> Result<(), String> {
    let res = client
        .post(url)
        .bearer_auth(token)
        .json(payload)
        .send()
        .await
        .map_err(|e| format!("snapshot batch upload failed: {e}"))?;

    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        return Err(format!("snapshot batch rejected ({status}): {body}"));
    }
    Ok(())
}

pub async fn flush_outbox(
    outbox_dir: &Path,
    server_url: &str,
    token: &str,
) -> Result<usize, String> {
    let pending = list_pending(outbox_dir).map_err(|e| e.to_string())?;
    let mut flushed = 0usize;
    for path in pending {
        let snapshot = read_snapshot(&path).map_err(|e| e.to_string())?;
        push_snapshot(server_url, token, &snapshot, DEFAULT_BATCH_SIZE).await?;
        remove_snapshot(&path).map_err(|e| e.to_string())?;
        flushed += 1;
    }
    Ok(flushed)
}

pub async fn fetch_machines(
    server_url: &str,
    token: &str,
) -> Result<WorkerMachinesResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .get(format!("{base}/v1/machines"))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to fetch machines: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("GET /v1/machines failed ({})", res.status()));
    }
    res.json::<WorkerMachinesResponse>()
        .await
        .map_err(|e| format!("invalid machines response: {e}"))
}

pub async fn fetch_repos(
    server_url: &str,
    token: &str,
    machine_id: Option<&str>,
) -> Result<WorkerReposResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let mut all_repos = Vec::new();
    let mut cursor: Option<String> = None;

    for _ in 0..20 {
        let mut url = format!("{base}/v1/repos?limit=200");
        if let Some(m) = machine_id {
            url.push_str("&machine=");
            url.push_str(&percent_encode(m));
        }
        if let Some(ref c) = cursor {
            url.push_str("&cursor=");
            url.push_str(&percent_encode(c));
        }

        let res = client
            .get(&url)
            .bearer_auth(token)
            .send()
            .await
            .map_err(|e| format!("failed to fetch repos: {e}"))?;
        if !res.status().is_success() {
            return Err(format!("GET /v1/repos failed ({})", res.status()));
        }
        let page = res
            .json::<WorkerReposResponse>()
            .await
            .map_err(|e| format!("invalid repos response: {e}"))?;
        all_repos.extend(page.repos);
        match page.next_cursor {
            Some(next) if !next.is_empty() => cursor = Some(next),
            _ => break,
        }
    }

    Ok(WorkerReposResponse {
        repos: all_repos,
        next_cursor: None,
    })
}

pub(crate) fn percent_encode(input: &str) -> String {
    const HEX: &[u8; 16] = b"0123456789ABCDEF";
    let mut out = String::with_capacity(input.len());
    for &b in input.as_bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(char::from(b));
        } else {
            out.push('%');
            out.push(char::from(HEX[usize::from(b >> 4)]));
            out.push(char::from(HEX[usize::from(b & 0x0F)]));
        }
    }
    out
}

pub async fn fetch_attention(
    server_url: &str,
    token: &str,
    machine_id: Option<&str>,
    include_snoozed: bool,
) -> Result<WorkerAttentionResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let mut all_items = Vec::new();
    let mut snoozed_count = 0usize;
    let mut cursor: Option<String> = None;

    for _ in 0..10 {
        let mut url = format!("{base}/v1/attention?limit=200");
        if include_snoozed {
            url.push_str("&include_snoozed=true");
        }
        if let Some(m) = machine_id {
            url.push_str("&machine=");
            url.push_str(&percent_encode(m));
        }
        if let Some(ref c) = cursor {
            url.push_str("&cursor=");
            url.push_str(&percent_encode(c));
        }

        let res = client
            .get(&url)
            .bearer_auth(token)
            .send()
            .await
            .map_err(|e| format!("failed to fetch attention: {e}"))?;
        if !res.status().is_success() {
            return Err(format!("GET /v1/attention failed ({})", res.status()));
        }
        let page = res
            .json::<WorkerAttentionResponse>()
            .await
            .map_err(|e| format!("invalid attention response: {e}"))?;
        snoozed_count = snoozed_count.max(page.snoozed_count);
        all_items.extend(page.items);
        match page.next_cursor {
            Some(next) if !next.is_empty() => cursor = Some(next),
            _ => break,
        }
    }

    Ok(WorkerAttentionResponse {
        items: all_items,
        snoozed_count,
        next_cursor: None,
    })
}

pub async fn fetch_history(
    server_url: &str,
    token: &str,
    repo_key: &str,
    machine_id: Option<&str>,
    limit: Option<u32>,
) -> Result<WorkerHistoryResponse, String> {
    let clean_repo = repo_key.trim();
    if clean_repo.is_empty() {
        return Err("repo_key must not be empty".to_string());
    }
    let clamped_limit = limit.unwrap_or(30).clamp(1, 100);
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let mut url = format!(
        "{base}/v1/history?repo_key={}&limit={clamped_limit}",
        percent_encode(clean_repo)
    );
    if let Some(m) = machine_id {
        let trimmed = m.trim();
        if !trimmed.is_empty() {
            url.push_str("&machine=");
            url.push_str(&percent_encode(trimmed));
        }
    }

    let res = client
        .get(&url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to fetch history: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("GET /v1/history failed ({})", res.status()));
    }
    res.json::<WorkerHistoryResponse>()
        .await
        .map_err(|e| format!("invalid history response: {e}"))
}
