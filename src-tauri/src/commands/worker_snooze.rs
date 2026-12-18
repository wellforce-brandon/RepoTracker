use repotracker_core::worker_snooze::{
    fetch_attention_changes, fetch_plans, snooze_attention, unsnooze_attention,
    WorkerAttentionChangesResponse, WorkerAttentionSnooze, WorkerPlansResponse,
};

use crate::commands::worker::require_worker_creds;

#[tauri::command]
pub async fn worker_fetch_attention_changes(
    since: i64,
    machine_id: Option<String>,
    limit: Option<u32>,
) -> Result<WorkerAttentionChangesResponse, String> {
    let (url, token) = require_worker_creds()?;
    fetch_attention_changes(&url, &token, since, machine_id.as_deref(), limit).await
}

#[tauri::command]
pub async fn worker_snooze_attention(
    item_key: String,
    days: Option<u32>,
    reason: Option<String>,
) -> Result<WorkerAttentionSnooze, String> {
    let (url, token) = require_worker_creds()?;
    snooze_attention(
        &url,
        &token,
        &item_key,
        days.unwrap_or(30),
        reason.as_deref().unwrap_or(""),
    )
    .await
}

#[tauri::command]
pub async fn worker_unsnooze_attention(item_key: String) -> Result<bool, String> {
    let (url, token) = require_worker_creds()?;
    unsnooze_attention(&url, &token, &item_key).await
}

#[tauri::command]
pub async fn worker_fetch_plans(
    machine_id: Option<String>,
    include_handoffs: Option<bool>,
) -> Result<WorkerPlansResponse, String> {
    let (url, token) = require_worker_creds()?;
    fetch_plans(
        &url,
        &token,
        machine_id.as_deref(),
        include_handoffs.unwrap_or(false),
    )
    .await
}
