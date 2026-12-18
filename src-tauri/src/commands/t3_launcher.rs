use std::path::PathBuf;

use repotracker_core::t3_launcher::{
    detect_t3_status, launch_t3_handoff, T3LaunchRequest, T3LaunchResult, T3Status,
};

#[tauri::command]
pub async fn detect_t3_launcher_cmd() -> T3Status {
    detect_t3_status().await
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn launch_t3_handoff_cmd(
    path: String,
    repo_name: String,
    prompt: String,
    title: Option<String>,
    save_handoff_file: Option<bool>,
    handoff_dir: Option<String>,
    provider: Option<String>,
    model: Option<String>,
    focus_app: Option<bool>,
) -> Result<T3LaunchResult, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Repository path must not be empty.".to_string());
    }
    let req = T3LaunchRequest {
        repo_path: PathBuf::from(trimmed),
        repo_name,
        title,
        prompt,
        save_handoff_file: save_handoff_file.unwrap_or(false),
        handoff_dir,
        provider,
        model,
        focus_app: focus_app.unwrap_or(true),
    };
    launch_t3_handoff(&req).await
}
