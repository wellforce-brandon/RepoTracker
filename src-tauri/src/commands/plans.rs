use std::path::PathBuf;

use repotracker_core::plan_actions::{update_local_plan_status, PlanStatusUpdateOutcome};

#[tauri::command]
pub async fn update_plan_status_cmd(
    repo_path: String,
    rel_path: String,
    new_status: String,
) -> Result<PlanStatusUpdateOutcome, String> {
    let trimmed = repo_path.trim();
    if trimmed.is_empty() {
        return Err("Repository path must not be empty.".to_string());
    }
    let dir = PathBuf::from(trimmed);
    if !dir.is_dir() {
        return Err(format!("Repository directory does not exist: {trimmed}"));
    }
    tokio::task::spawn_blocking(move || update_local_plan_status(&dir, &rel_path, &new_status))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}
