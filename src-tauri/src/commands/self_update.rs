use serde_json::json;
use tauri::AppHandle;
use tauri_plugin_updater::{Update, UpdaterExt};

use repotracker_core::worker_jobs::CompleteJobRequest;

pub struct ReadyDesktopUpdate {
    pub update: Update,
    pub bytes: Vec<u8>,
    pub target_version: String,
}

pub struct DesktopUpdateOutcome {
    pub completion: CompleteJobRequest,
    pub ready_to_install: Option<ReadyDesktopUpdate>,
}

fn failed(message: impl Into<String>) -> DesktopUpdateOutcome {
    DesktopUpdateOutcome {
        completion: CompleteJobRequest {
            status: "failed".to_string(),
            result: None,
            error_message: Some(message.into()),
        },
        ready_to_install: None,
    }
}

pub async fn prepare_desktop_self_update(
    app: &AppHandle,
    check_only: bool,
) -> DesktopUpdateOutcome {
    let current_version = app.package_info().version.to_string();
    let updater = match app.updater() {
        Ok(u) => u,
        Err(err) => return failed(format!("Failed to initialize Tauri updater: {err}")),
    };

    let found = match updater.check().await {
        Ok(u) => u,
        Err(err) => return failed(format!("Update check failed: {err}")),
    };

    let Some(update) = found else {
        return DesktopUpdateOutcome {
            completion: CompleteJobRequest {
                status: "succeeded".to_string(),
                result: Some(json!({
                    "action": "self_update",
                    "mode": "desktop",
                    "current_version": current_version,
                    "up_to_date": true,
                    "check_only": check_only,
                    "installing": false,
                })),
                error_message: None,
            },
            ready_to_install: None,
        };
    };

    let target_version = update.version.clone();
    if check_only {
        return DesktopUpdateOutcome {
            completion: CompleteJobRequest {
                status: "succeeded".to_string(),
                result: Some(json!({
                    "action": "self_update",
                    "mode": "desktop",
                    "current_version": current_version,
                    "available_version": target_version,
                    "up_to_date": false,
                    "check_only": true,
                    "installing": false,
                })),
                error_message: None,
            },
            ready_to_install: None,
        };
    }

    let bytes = match update.download(|_, _| {}, || {}).await {
        Ok(b) => b,
        Err(err) => {
            return failed(format!(
                "Found v{target_version} but failed to download update bundle: {err}"
            ))
        }
    };

    DesktopUpdateOutcome {
        completion: CompleteJobRequest {
            status: "succeeded".to_string(),
            result: Some(json!({
                "action": "self_update",
                "mode": "desktop",
                "previous_version": current_version,
                "target_version": target_version,
                "up_to_date": false,
                "check_only": false,
                "installing": true,
            })),
            error_message: None,
        },
        ready_to_install: Some(ReadyDesktopUpdate {
            update,
            bytes,
            target_version,
        }),
    }
}

pub fn install_and_restart_desktop_update(app: &AppHandle, ready: ReadyDesktopUpdate) {
    log::info!(
        "Installing downloaded RepoTracker desktop update v{}...",
        ready.target_version
    );
    if let Err(err) = ready.update.install(ready.bytes) {
        log::error!(
            "Failed to install RepoTracker desktop update v{}: {err}",
            ready.target_version
        );
        return;
    }
    app.restart();
}
