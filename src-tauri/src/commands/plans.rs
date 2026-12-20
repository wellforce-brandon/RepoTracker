use std::path::{Path, PathBuf};

use repotracker_core::config::load_config;
use repotracker_core::plan_actions::{
    format_local_plan_file_path, read_local_plan_file, resolve_local_plan_file_path,
    update_local_plan_status, PlanFileContent, PlanStatusUpdateOutcome,
};
use repotracker_core::plan_cleanup::{
    archive_local_plan_file, delete_local_plan_file, inspect_local_plan_cleanup,
    PlanArchiveOutcome, PlanCleanupInspection, PlanDeleteOutcome,
};
use repotracker_core::remote_plan_files::{
    check_saved_dir_overlaps_scan_roots, default_remote_plan_cache_dir, default_saved_files_dir,
    find_remote_plan_copy, now_unix_secs, validate_file_within_base, write_remote_plan_copy,
    RemotePlanLocalCopy, SaveRemotePlanInput, SavedRemotePlanMeta,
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

fn resolve_storage_dir(
    target_kind: &str,
    custom_saved_dir: Option<&str>,
) -> Result<PathBuf, String> {
    match target_kind.trim() {
        "cache" => default_remote_plan_cache_dir(),
        "saved" => {
            if let Some(custom) = custom_saved_dir.map(str::trim).filter(|s| !s.is_empty()) {
                Ok(PathBuf::from(custom))
            } else {
                default_saved_files_dir()
            }
        }
        other => Err(format!(
            "Unsupported target_kind '{other}'; expected 'cache' or 'saved'."
        )),
    }
}

async fn open_path_in_default_app(display_path: &str) -> Result<(), String> {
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
            .env("RT_OPEN_PLAN_PATH", display_path)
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
            .arg(display_path)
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
            .arg(display_path)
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

    Ok(())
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
pub async fn inspect_plan_cleanup_cmd(
    repo_path: String,
    rel_path: String,
) -> Result<PlanCleanupInspection, String> {
    let dir = validate_repo_dir(&repo_path)?;
    inspect_local_plan_cleanup(&dir, &rel_path, false).await
}

#[tauri::command]
pub async fn archive_plan_file_cmd(
    repo_path: String,
    rel_path: String,
) -> Result<PlanArchiveOutcome, String> {
    let dir = validate_repo_dir(&repo_path)?;
    tokio::task::spawn_blocking(move || archive_local_plan_file(&dir, &rel_path))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
pub async fn delete_plan_file_cmd(
    repo_path: String,
    rel_path: String,
) -> Result<PlanDeleteOutcome, String> {
    let dir = validate_repo_dir(&repo_path)?;
    delete_local_plan_file(&dir, &rel_path, false).await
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

    open_path_in_default_app(&display_path).await?;
    Ok(display_path)
}

#[tauri::command]
pub async fn get_default_saved_files_dir_cmd() -> Result<String, String> {
    tokio::task::spawn_blocking(|| {
        let dir = default_saved_files_dir()?;
        Ok(format_local_plan_file_path(&dir))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
pub async fn check_saved_files_dir_warning_cmd(
    saved_dir: String,
    scan_roots: Vec<String>,
) -> Result<Option<String>, String> {
    tokio::task::spawn_blocking(move || {
        let trimmed = saved_dir.trim();
        let dir = if trimmed.is_empty() {
            default_saved_files_dir()?
        } else {
            PathBuf::from(trimmed)
        };
        let cfg = load_config().unwrap_or_default();
        let mut roots: Vec<PathBuf> = scan_roots
            .into_iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .map(PathBuf::from)
            .collect();
        for cfg_root in cfg.scan_roots {
            if !roots.contains(&cfg_root) {
                roots.push(cfg_root);
            }
        }
        Ok(check_saved_dir_overlaps_scan_roots(
            &dir,
            &roots,
            &cfg.excluded_paths,
        ))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn save_remote_plan_copy_cmd(
    target_kind: String,
    custom_saved_dir: Option<String>,
    machine_id: String,
    machine_name: String,
    repo_key: String,
    repo_name: String,
    rel_path: String,
    content: String,
    source_kind: String,
    remote_modified_at: Option<i64>,
    truncated: bool,
) -> Result<SavedRemotePlanMeta, String> {
    tokio::task::spawn_blocking(move || {
        let base_dir = resolve_storage_dir(&target_kind, custom_saved_dir.as_deref())?;
        let input = SaveRemotePlanInput {
            machine_id,
            machine_name,
            repo_key,
            repo_name,
            rel_path,
            content,
            source_kind,
            remote_modified_at,
            truncated,
        };
        write_remote_plan_copy(&base_dir, &input, now_unix_secs())
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
pub async fn read_remote_plan_copy_cmd(
    target_kind: String,
    custom_saved_dir: Option<String>,
    machine_id: String,
    repo_name: String,
    rel_path: String,
) -> Result<Option<RemotePlanLocalCopy>, String> {
    tokio::task::spawn_blocking(move || {
        let base_dir = resolve_storage_dir(&target_kind, custom_saved_dir.as_deref())?;
        find_remote_plan_copy(&base_dir, &machine_id, &repo_name, &rel_path)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

#[tauri::command]
pub async fn open_saved_plan_file_cmd(
    file_path: String,
    allowed_base_dir: String,
) -> Result<String, String> {
    let display_path = tokio::task::spawn_blocking(move || {
        let base = if allowed_base_dir.trim().is_empty() {
            default_saved_files_dir()?
        } else {
            PathBuf::from(allowed_base_dir.trim())
        };
        let canon = validate_file_within_base(Path::new(file_path.trim()), &base)?;
        Ok::<String, String>(format_local_plan_file_path(&canon))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))??;

    open_path_in_default_app(&display_path).await?;
    Ok(display_path)
}

#[tauri::command]
pub async fn reveal_saved_plan_folder_cmd(
    file_path: String,
    allowed_base_dir: String,
) -> Result<(), String> {
    let (display_path, parent_dir) = tokio::task::spawn_blocking(move || {
        let base = if allowed_base_dir.trim().is_empty() {
            default_saved_files_dir()?
        } else {
            PathBuf::from(allowed_base_dir.trim())
        };
        let canon = validate_file_within_base(Path::new(file_path.trim()), &base)?;
        let parent = canon
            .parent()
            .ok_or_else(|| "Saved file has no parent folder.".to_string())?;
        Ok::<(String, String), String>((
            format_local_plan_file_path(&canon),
            format_local_plan_file_path(parent),
        ))
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))??;

    #[cfg(target_os = "windows")]
    {
        let _ = &parent_dir;
        let output = hidden_command("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "Start-Process -FilePath 'explorer.exe' -ArgumentList @('/select,', $env:RT_REVEAL_PLAN_PATH)",
            ])
            .env("RT_REVEAL_PLAN_PATH", &display_path)
            .output()
            .await
            .map_err(|e| format!("Failed to open Explorer: {e}"))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                "Windows Explorer could not reveal the saved plan file.".to_string()
            } else {
                format!("Failed to reveal saved plan file: {stderr}")
            });
        }
    }

    #[cfg(target_os = "macos")]
    {
        let _ = &parent_dir;
        let output = hidden_command("open")
            .args(["-R", &display_path])
            .output()
            .await
            .map_err(|e| format!("Failed to open Finder: {e}"))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                "Finder could not reveal the saved plan file.".to_string()
            } else {
                format!("Failed to reveal saved plan file: {stderr}")
            });
        }
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let _ = &display_path;
        let output = hidden_command("xdg-open")
            .arg(&parent_dir)
            .output()
            .await
            .map_err(|e| format!("Failed to open file manager: {e}"))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(if stderr.is_empty() {
                "Failed to open saved plan folder with xdg-open.".to_string()
            } else {
                format!("Failed to reveal saved plan folder: {stderr}")
            });
        }
    }

    Ok(())
}
