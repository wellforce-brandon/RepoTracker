use std::path::PathBuf;

use repotracker_core::plan_actions::{
    format_local_plan_file_path, read_local_plan_file, resolve_local_plan_file_path,
    update_local_plan_status, PlanFileContent, PlanStatusUpdateOutcome,
};

use crate::commands::process::hidden_command;

fn validate_repo_dir(repo_path: &str) -> Result<PathBuf, String> {
    let trimmed = repo_path.trim();
    if trimmed.is_empty() {
        return Err("Repository path must not be empty.".to_string());
    }
    let dir = PathBuf::from(trimmed);
    if !dir.is_dir() {
        return Err(format!("Repository directory does not exist: {trimmed}"));
    }
    Ok(dir)
}

#[tauri::command]
pub async fn update_plan_status_cmd(
    repo_path: String,
    rel_path: String,
    new_status: String,
) -> Result<PlanStatusUpdateOutcome, String> {
    let dir = validate_repo_dir(&repo_path)?;
    tokio::task::spawn_blocking(move || update_local_plan_status(&dir, &rel_path, &new_status))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
pub async fn read_plan_file_cmd(
    repo_path: String,
    rel_path: String,
) -> Result<PlanFileContent, String> {
    let dir = validate_repo_dir(&repo_path)?;
    tokio::task::spawn_blocking(move || read_local_plan_file(&dir, &rel_path))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
pub async fn open_plan_file_cmd(repo_path: String, rel_path: String) -> Result<String, String> {
    let dir = validate_repo_dir(&repo_path)?;
    let display_path = tokio::task::spawn_blocking(move || {
        let resolved = resolve_local_plan_file_path(&dir, &rel_path)?;
        Ok::<String, String>(format_local_plan_file_path(&resolved))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))??;

    #[cfg(target_os = "windows")]
    {
        let output = hidden_command("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "Start-Process -LiteralPath $env:RT_OPEN_PLAN_PATH",
            ])
            .env("RT_OPEN_PLAN_PATH", &display_path)
            .output()
            .await
            .map_err(|e| format!("Failed to launch default Markdown app: {e}"))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                "Windows could not open the Markdown file with a default application.".to_string()
            } else {
                format!("Failed to open plan file: {stderr}")
            });
        }
    }

    #[cfg(target_os = "macos")]
    {
        let output = hidden_command("open")
            .arg(&display_path)
            .output()
            .await
            .map_err(|e| format!("Failed to launch default Markdown app: {e}"))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                "macOS could not open the Markdown file.".to_string()
            } else {
                format!("Failed to open plan file: {stderr}")
            });
        }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let output = hidden_command("xdg-open")
            .arg(&display_path)
            .output()
            .await
            .map_err(|e| format!("Failed to launch default Markdown app: {e}"))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                "Failed to open the Markdown file with xdg-open.".to_string()
            } else {
                format!("Failed to open plan file: {stderr}")
            });
        }
    }

    Ok(display_path)
}
