use std::path::Path;

use serde_json::Value;

use repotracker_core::plan_actions::{
    merge_items_into_local_plan, update_local_plan_tags, PlanMergeOutcome, PlanTagsWriteOutcome,
};
use repotracker_core::worker_tags::{
    fetch_overlaps, fetch_tag_proposals, fetch_tags, resolve_overlap, resolve_tag_proposal,
    set_manual_plan_tags, WorkerTagProposalsResponse, WorkerTagsResponse,
};

use crate::commands::worker::require_worker_creds;

#[tauri::command]
pub fn write_plan_tags_cmd(
    repo_path: String,
    rel_path: String,
    tags: Vec<String>,
) -> Result<PlanTagsWriteOutcome, String> {
    let trimmed = repo_path.trim();
    if trimmed.is_empty() {
        return Err("Repository path must not be empty.".to_string());
    }
    update_local_plan_tags(Path::new(trimmed), &rel_path, &tags)
}

#[tauri::command]
pub fn merge_plan_items_cmd(
    repo_path: String,
    source_rel_path: String,
    target_rel_path: String,
    items: Vec<String>,
    mark_source_superseded: Option<bool>,
) -> Result<PlanMergeOutcome, String> {
    let trimmed = repo_path.trim();
    if trimmed.is_empty() {
        return Err("Repository path must not be empty.".to_string());
    }
    merge_items_into_local_plan(
        Path::new(trimmed),
        &source_rel_path,
        &target_rel_path,
        &items,
        mark_source_superseded.unwrap_or(true),
    )
}

#[tauri::command]
pub async fn worker_fetch_tags() -> Result<WorkerTagsResponse, String> {
    let (url, token) = require_worker_creds()?;
    fetch_tags(&url, &token).await
}

#[tauri::command]
pub async fn worker_fetch_tag_proposals(
    status: Option<String>,
) -> Result<WorkerTagProposalsResponse, String> {
    let (url, token) = require_worker_creds()?;
    fetch_tag_proposals(&url, &token, status.as_deref()).await
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn worker_resolve_tag_proposal(
    action: String,
    proposal_id: Option<String>,
    tag_slug: Option<String>,
    target_slug: Option<String>,
    new_label: Option<String>,
) -> Result<Value, String> {
    let (url, token) = require_worker_creds()?;
    resolve_tag_proposal(
        &url,
        &token,
        &action,
        proposal_id.as_deref(),
        tag_slug.as_deref(),
        target_slug.as_deref(),
        new_label.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn worker_set_plan_tags(
    repo_key: String,
    path: String,
    plan_id: Option<String>,
    tags: Vec<String>,
    clear_manual: Option<bool>,
) -> Result<Value, String> {
    let (url, token) = require_worker_creds()?;
    set_manual_plan_tags(
        &url,
        &token,
        &repo_key,
        &path,
        plan_id.as_deref(),
        &tags,
        clear_manual.unwrap_or(false),
    )
    .await
}

#[tauri::command]
pub async fn worker_fetch_overlaps(repo_key: Option<String>) -> Result<Value, String> {
    let (url, token) = require_worker_creds()?;
    fetch_overlaps(&url, &token, repo_key.as_deref()).await
}

#[tauri::command]
pub async fn worker_resolve_overlap(
    plan_a_key: String,
    plan_b_key: String,
    action: String,
    snooze_days: Option<u32>,
    reason: Option<String>,
) -> Result<Value, String> {
    let (url, token) = require_worker_creds()?;
    resolve_overlap(
        &url,
        &token,
        &plan_a_key,
        &plan_b_key,
        &action,
        snooze_days,
        reason.as_deref(),
    )
    .await
}
