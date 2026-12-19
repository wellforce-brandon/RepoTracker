use serde::{Deserialize, Serialize};

use crate::worker_client::{build_http_client, normalize_server_url, percent_encode};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerAttentionChangeItem {
    pub item_key: String,
    pub kind: String,
    pub machine_id: String,
    pub repo_key: String,
    pub ref_name: Option<String>,
    pub severity: i64,
    pub age_secs: i64,
    pub reason: String,
    pub computed_at: i64,
    pub first_seen_at: i64,
    pub resolved_at: Option<i64>,
    #[serde(default)]
    pub pinned: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerAttentionChangesResponse {
    pub since: i64,
    pub appeared: Vec<WorkerAttentionChangeItem>,
    pub resolved: Vec<WorkerAttentionChangeItem>,
    pub appeared_count: usize,
    pub resolved_count: usize,
    pub server_time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerAttentionSnooze {
    pub item_key: String,
    pub snoozed_until: i64,
    pub reason: String,
    pub snoozed_by: String,
    pub snoozed_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerPlanFamilyMember {
    pub path: String,
    pub role: String,
    pub title: Option<String>,
    pub open_tasks: u32,
    pub done_tasks: u32,
    pub modified_at: i64,
    pub committed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerCurrentPhaseSummary {
    pub id: String,
    pub label: String,
    pub title: String,
    pub status: String,
    pub percent_done: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerEvaluatedPhaseItem {
    pub text: String,
    pub status: String,
    pub source: String,
    pub confidence: f64,
    #[serde(default)]
    pub likely_done_hint: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerEvaluatedPhase {
    pub id: String,
    pub label: String,
    pub title: String,
    pub keyword: String,
    #[serde(default)]
    pub number: Option<String>,
    pub level: u8,
    #[serde(default)]
    pub parent_id: Option<String>,
    pub status: String,
    pub source: String,
    pub confidence: f64,
    pub complete_count: u32,
    pub countable_count: u32,
    pub deferred_count: u32,
    pub ignored_count: u32,
    pub percent_done: u32,
    #[serde(default)]
    pub evidence_note: Option<String>,
    #[serde(default)]
    pub items: Vec<WorkerEvaluatedPhaseItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerPlanItem {
    pub machine_id: String,
    pub repo_key: String,
    pub repo_name: String,
    #[serde(default)]
    pub pinned: bool,
    pub path: String,
    pub title: Option<String>,
    pub open_tasks: u32,
    pub done_tasks: u32,
    #[serde(default)]
    pub partial_tasks: u32,
    pub modified_at: i64,
    pub committed: bool,
    pub is_handoff: bool,
    #[serde(default)]
    pub frontmatter_status: Option<String>,
    #[serde(default)]
    pub body_status: Option<String>,
    #[serde(default)]
    pub frontmatter_branch: Option<String>,
    #[serde(default)]
    pub plan_id: Option<String>,
    #[serde(default)]
    pub source_branch: Option<String>,
    #[serde(default)]
    pub source_worktree: Option<String>,
    #[serde(default)]
    pub open_task_items: Vec<String>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub status_source: Option<String>,
    #[serde(default)]
    pub status_confidence: Option<f64>,
    #[serde(default)]
    pub linked_branch: Option<String>,
    #[serde(default)]
    pub linked_pr: Option<u64>,
    #[serde(default)]
    pub family_slug: Option<String>,
    #[serde(default)]
    pub family_members: Vec<WorkerPlanFamilyMember>,
    #[serde(default)]
    pub plans_truncated: bool,
    #[serde(default)]
    pub phase_count: u32,
    #[serde(default)]
    pub completed_phases: u32,
    #[serde(default)]
    pub percent_done: Option<u32>,
    #[serde(default)]
    pub current_phase: Option<WorkerCurrentPhaseSummary>,
    #[serde(default)]
    pub evidence_badge: Option<String>,
    #[serde(default)]
    pub evaluated_phases: Vec<WorkerEvaluatedPhase>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerPlansSummary {
    pub total: usize,
    pub with_open_tasks: usize,
    pub uncommitted: usize,
    pub committed: usize,
    pub handoffs_excluded: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerPlansResponse {
    pub plans: Vec<WorkerPlanItem>,
    pub summary: WorkerPlansSummary,
    pub next_cursor: Option<String>,
}

pub async fn fetch_attention_changes(
    server_url: &str,
    token: &str,
    since: i64,
    machine_id: Option<&str>,
    limit: Option<u32>,
) -> Result<WorkerAttentionChangesResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let mut url = format!(
        "{base}/v1/attention/changes?since={}&limit={}",
        since.max(0),
        limit.unwrap_or(50).clamp(1, 200)
    );
    if let Some(m) = machine_id.map(str::trim).filter(|s| !s.is_empty()) {
        url.push_str("&machine=");
        url.push_str(&percent_encode(m));
    }
    let res = client
        .get(&url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to fetch attention changes: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("GET /v1/attention/changes failed ({})", res.status()));
    }
    res.json::<WorkerAttentionChangesResponse>()
        .await
        .map_err(|e| format!("invalid attention changes response: {e}"))
}

pub async fn snooze_attention(
    server_url: &str,
    token: &str,
    item_key: &str,
    days: u32,
    reason: &str,
) -> Result<WorkerAttentionSnooze, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .post(format!("{base}/v1/attention/snooze"))
        .bearer_auth(token)
        .json(&serde_json::json!({
            "item_key": item_key,
            "days": days.clamp(1, 365),
            "reason": reason,
        }))
        .send()
        .await
        .map_err(|e| format!("failed to snooze attention item: {e}"))?;
    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        return Err(format!("POST /v1/attention/snooze failed ({status}): {body}"));
    }
    #[derive(Deserialize)]
    struct Envelope {
        snooze: WorkerAttentionSnooze,
    }
    res.json::<Envelope>()
        .await
        .map(|e| e.snooze)
        .map_err(|e| format!("invalid snooze response: {e}"))
}

pub async fn unsnooze_attention(
    server_url: &str,
    token: &str,
    item_key: &str,
) -> Result<bool, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .delete(format!(
            "{base}/v1/attention/snooze?item_key={}",
            percent_encode(item_key)
        ))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to unsnooze attention item: {e}"))?;
    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        return Err(format!("DELETE /v1/attention/snooze failed ({status}): {body}"));
    }
    #[derive(Deserialize)]
    struct ResBody {
        removed: bool,
    }
    res.json::<ResBody>()
        .await
        .map(|r| r.removed)
        .map_err(|e| format!("invalid unsnooze response: {e}"))
}

const MAX_PLAN_PAGES: usize = 25;

pub async fn fetch_plans(
    server_url: &str,
    token: &str,
    machine_id: Option<&str>,
    include_handoffs: bool,
) -> Result<WorkerPlansResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let mut base_url = format!("{base}/v1/plans?limit=200&include_reference=true");
    if include_handoffs {
        base_url.push_str("&include_handoffs=true");
    }
    if let Some(m) = machine_id.map(str::trim).filter(|s| !s.is_empty()) {
        base_url.push_str("&machine=");
        base_url.push_str(&percent_encode(m));
    }

    let mut all_plans: Vec<WorkerPlanItem> = Vec::new();
    let mut summary: Option<WorkerPlansSummary> = None;
    let mut cursor: Option<String> = None;
    let next_cursor: Option<String>;

    let mut pages_fetched = 0usize;
    loop {
        let mut url = base_url.clone();
        if let Some(ref cur) = cursor {
            url.push_str("&cursor=");
            url.push_str(&percent_encode(cur));
        }

        let res = client
            .get(&url)
            .bearer_auth(token)
            .send()
            .await
            .map_err(|e| format!("failed to fetch plans: {e}"))?;
        if !res.status().is_success() {
            return Err(format!("GET /v1/plans failed ({})", res.status()));
        }
        let page = res
            .json::<WorkerPlansResponse>()
            .await
            .map_err(|e| format!("invalid plans response: {e}"))?;

        if summary.is_none() {
            summary = Some(page.summary);
        }
        all_plans.extend(page.plans);
        pages_fetched += 1;

        let trimmed_next = page
            .next_cursor
            .map(|c| c.trim().to_string())
            .filter(|c| !c.is_empty());

        if trimmed_next.is_none() || trimmed_next == cursor || pages_fetched >= MAX_PLAN_PAGES {
            next_cursor = trimmed_next.filter(|c| Some(c) != cursor.as_ref());
            break;
        }
        cursor = trimmed_next;
    }

    Ok(WorkerPlansResponse {
        plans: all_plans,
        summary: summary.unwrap_or(WorkerPlansSummary {
            total: 0,
            with_open_tasks: 0,
            uncommitted: 0,
            committed: 0,
            handoffs_excluded: 0,
        }),
        next_cursor,
    })
}
