use repotracker_core::worker_pins::{
    fetch_pinned_repos, pin_repos_remote, unpin_repos_remote, PinReposResponse,
    PinnedReposResponse, UnpinReposResponse,
};

use super::worker::require_worker_creds;

#[tauri::command]
pub async fn worker_list_pinned_repos() -> Result<PinnedReposResponse, String> {
    let (url, token) = require_worker_creds()?;
    fetch_pinned_repos(&url, &token).await
}

#[tauri::command]
pub async fn worker_pin_repos(repo_keys: Vec<String>) -> Result<PinReposResponse, String> {
    let (url, token) = require_worker_creds()?;
    pin_repos_remote(&url, &token, &repo_keys).await
}

#[tauri::command]
pub async fn worker_unpin_repos(repo_keys: Vec<String>) -> Result<UnpinReposResponse, String> {
    let (url, token) = require_worker_creds()?;
    unpin_repos_remote(&url, &token, &repo_keys).await
}
