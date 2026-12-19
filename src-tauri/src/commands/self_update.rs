use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use repotracker_core::worker_jobs::CompleteJobRequest;

pub const DEFAULT_RESTART_COUNTDOWN_SECS: u64 = 10;
const FALLBACK_GRACE_SECS: u64 = 5;
const MIN_DELAY_SECS: u64 = 60;
const MAX_DELAY_SECS: u64 = 86_400;

static NEXT_RESTART_ID: AtomicU64 = AtomicU64::new(1);

pub struct ReadyDesktopUpdate {
    pub update: Update,
    pub bytes: Vec<u8>,
    pub previous_version: String,
    pub target_version: String,
}

pub struct DesktopUpdateOutcome {
    pub completion: CompleteJobRequest,
    pub ready_to_install: Option<ReadyDesktopUpdate>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PendingRestartPayload {
    pub id: String,
    pub version: String,
    pub previous_version: String,
    pub source: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub job_id: Option<String>,
    pub countdown_secs: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub delayed_until_ms: Option<u64>,
    pub postponed: bool,
}

struct PendingDesktopUpdate {
    payload: PendingRestartPayload,
    ready: ReadyDesktopUpdate,
    fallback_task: Option<tauri::async_runtime::JoinHandle<()>>,
}

#[derive(Default)]
pub struct PendingDesktopUpdateState(Mutex<Option<PendingDesktopUpdate>>);

fn clamp_delay_secs(secs: u64) -> u64 {
    secs.clamp(MIN_DELAY_SECS, MAX_DELAY_SECS)
}

fn next_restart_id(version: &str) -> String {
    let seq = NEXT_RESTART_ID.fetch_add(1, Ordering::Relaxed);
    format!("remote:{version}:{seq}")
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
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
            previous_version: current_version,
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
        let message = format!(
            "Failed to install RepoTracker desktop update v{}: {err}",
            ready.target_version
        );
        log::error!("{message}");
        let _ = app.emit("updater:restart_error", message);
        return;
    }
    app.restart();
}

fn spawn_fallback_install_task(
    app: AppHandle,
    id: String,
    wait_secs: u64,
) -> tauri::async_runtime::JoinHandle<()> {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(wait_secs)).await;
        let ready = {
            let state = app.state::<PendingDesktopUpdateState>();
            let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
            if guard.as_ref().is_some_and(|p| p.payload.id == id) {
                guard.take().map(|entry| entry.ready)
            } else {
                None
            }
        };
        if let Some(ready) = ready {
            let app_clone = app.clone();
            let _ = tauri::async_runtime::spawn_blocking(move || {
                install_and_restart_desktop_update(&app_clone, ready);
            })
            .await;
        }
    })
}

pub fn stage_pending_desktop_update(
    app: &AppHandle,
    ready: ReadyDesktopUpdate,
    job_id: Option<String>,
    countdown_secs: u64,
) {
    let id = next_restart_id(&ready.target_version);
    let payload = PendingRestartPayload {
        id: id.clone(),
        version: ready.target_version.clone(),
        previous_version: ready.previous_version.clone(),
        source: "remote".to_string(),
        job_id,
        countdown_secs,
        delayed_until_ms: None,
        postponed: false,
    };
    let wait_secs = countdown_secs.saturating_add(FALLBACK_GRACE_SECS);
    let fallback_task = spawn_fallback_install_task(app.clone(), id, wait_secs);

    {
        let state = app.state::<PendingDesktopUpdateState>();
        let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(mut previous) = guard.take() {
            if let Some(handle) = previous.fallback_task.take() {
                handle.abort();
            }
        }
        *guard = Some(PendingDesktopUpdate {
            payload: payload.clone(),
            ready,
            fallback_task: Some(fallback_task),
        });
    }

    let _ = app.emit("updater:restart_pending", payload);
}

#[tauri::command]
pub fn updater_get_pending_restart(
    state: State<'_, PendingDesktopUpdateState>,
) -> Option<PendingRestartPayload> {
    let guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
    guard.as_ref().map(|entry| entry.payload.clone())
}

#[tauri::command]
pub async fn updater_confirm_restart(
    app: AppHandle,
    state: State<'_, PendingDesktopUpdateState>,
    id: String,
) -> Result<bool, String> {
    let taken = {
        let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
        if guard.as_ref().is_some_and(|p| p.payload.id == id) {
            guard.take()
        } else {
            None
        }
    };

    let Some(mut entry) = taken else {
        return Ok(false);
    };

    if let Some(handle) = entry.fallback_task.take() {
        handle.abort();
    }

    let ready = entry.ready;
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(120)).await;
        let app_clone = app.clone();
        let _ = tauri::async_runtime::spawn_blocking(move || {
            install_and_restart_desktop_update(&app_clone, ready);
        })
        .await;
    });

    Ok(true)
}

#[tauri::command]
pub fn updater_delay_restart(
    app: AppHandle,
    state: State<'_, PendingDesktopUpdateState>,
    id: String,
    delay_secs: u64,
) -> Result<Option<PendingRestartPayload>, String> {
    let clamped = clamp_delay_secs(delay_secs);
    let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = guard.as_mut().filter(|p| p.payload.id == id) else {
        return Ok(None);
    };

    if let Some(handle) = entry.fallback_task.take() {
        handle.abort();
    }

    let delayed_until_ms = now_epoch_ms().saturating_add(clamped.saturating_mul(1000));
    entry.payload.postponed = false;
    entry.payload.delayed_until_ms = Some(delayed_until_ms);

    let wait_secs = clamped
        .saturating_add(entry.payload.countdown_secs)
        .saturating_add(FALLBACK_GRACE_SECS);
    entry.fallback_task = Some(spawn_fallback_install_task(app, id, wait_secs));

    Ok(Some(entry.payload.clone()))
}

#[tauri::command]
pub fn updater_postpone_restart(
    state: State<'_, PendingDesktopUpdateState>,
    id: String,
) -> Result<bool, String> {
    let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = guard.as_mut().filter(|p| p.payload.id == id) else {
        return Ok(false);
    };

    if let Some(handle) = entry.fallback_task.take() {
        handle.abort();
    }
    entry.payload.delayed_until_ms = None;
    entry.payload.postponed = true;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamp_delay_secs_enforces_bounds() {
        assert_eq!(clamp_delay_secs(0), MIN_DELAY_SECS);
        assert_eq!(clamp_delay_secs(30), MIN_DELAY_SECS);
        assert_eq!(clamp_delay_secs(300), 300);
        assert_eq!(clamp_delay_secs(900), 900);
        assert_eq!(clamp_delay_secs(999_999), MAX_DELAY_SECS);
    }

    #[test]
    fn next_restart_id_includes_version_and_increments() {
        let first = next_restart_id("1.19.2");
        let second = next_restart_id("1.19.2");
        assert!(first.starts_with("remote:1.19.2:"));
        assert!(second.starts_with("remote:1.19.2:"));
        assert_ne!(first, second);
    }

    #[test]
    fn pending_restart_payload_serializes_expected_fields() {
        let payload = PendingRestartPayload {
            id: "remote:1.19.2:1".to_string(),
            version: "1.19.2".to_string(),
            previous_version: "1.19.1".to_string(),
            source: "remote".to_string(),
            job_id: Some("job-123".to_string()),
            countdown_secs: DEFAULT_RESTART_COUNTDOWN_SECS,
            delayed_until_ms: None,
            postponed: false,
        };
        let value = serde_json::to_value(&payload).expect("serialize payload");
        assert_eq!(value["id"], "remote:1.19.2:1");
        assert_eq!(value["version"], "1.19.2");
        assert_eq!(value["previous_version"], "1.19.1");
        assert_eq!(value["source"], "remote");
        assert_eq!(value["job_id"], "job-123");
        assert_eq!(value["countdown_secs"], 10);
        assert_eq!(value["postponed"], false);
        assert!(value.get("delayed_until_ms").is_none());
    }
}
