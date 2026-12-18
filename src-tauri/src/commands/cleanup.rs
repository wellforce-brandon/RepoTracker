use std::path::PathBuf;

use repotracker_core::cleanup_actions::{
    batch_remove_safe_worktrees, delete_merged_branch, drop_stash, inspect_stash,
    remove_safe_worktree, BatchCleanupWorktreesOutcome, DeleteBranchOutcome, DropStashOutcome,
    RemoveWorktreeOutcome, StashInspection,
};

fn validate_repo_dir(path: &str) -> Result<PathBuf, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Repository path must not be empty".to_string());
    }
    let dir = PathBuf::from(trimmed);
    if !dir.is_dir() {
        return Err(format!("Repository directory does not exist: {trimmed}"));
    }
    Ok(dir)
}

#[tauri::command]
pub async fn inspect_stash_cmd(
    path: String,
    stash_ref: String,
) -> Result<StashInspection, String> {
    let repo_path = validate_repo_dir(&path)?;
    inspect_stash(&repo_path, &stash_ref, false).await
}

#[tauri::command]
pub async fn drop_stash_cmd(
    path: String,
    stash_ref: String,
    expected_sha: String,
) -> Result<DropStashOutcome, String> {
    let repo_path = validate_repo_dir(&path)?;
    drop_stash(&repo_path, &stash_ref, &expected_sha, false).await
}

#[tauri::command]
pub async fn remove_safe_worktree_cmd(
    path: String,
    worktree_path: String,
    delete_merged_branch: Option<bool>,
) -> Result<RemoveWorktreeOutcome, String> {
    let repo_path = validate_repo_dir(&path)?;
    remove_safe_worktree(
        &repo_path,
        &worktree_path,
        delete_merged_branch.unwrap_or(false),
        false,
    )
    .await
}

#[tauri::command]
pub async fn batch_remove_safe_worktrees_cmd(
    path: String,
    worktree_paths: Vec<String>,
    delete_merged_branches: Option<bool>,
) -> Result<BatchCleanupWorktreesOutcome, String> {
    let repo_path = validate_repo_dir(&path)?;
    if worktree_paths.is_empty() {
        return Err("Select at least one worktree to remove.".to_string());
    }
    Ok(batch_remove_safe_worktrees(
        &repo_path,
        &worktree_paths,
        delete_merged_branches.unwrap_or(false),
        false,
    )
    .await)
}

#[tauri::command]
pub async fn delete_merged_branch_cmd(
    path: String,
    branch_name: String,
) -> Result<DeleteBranchOutcome, String> {
    let repo_path = validate_repo_dir(&path)?;
    delete_merged_branch(&repo_path, &branch_name, false).await
}
