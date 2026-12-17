use serde::Serialize;

use repotracker_core::config::{load_config, save_config};
use repotracker_core::remote::slugify_machine_id;
use repotracker_core::token::{
    delete_worker_token, has_worker_token, resolve_worker_token, store_worker_token, token_source,
};
use repotracker_core::worker_client::{
    fetch_attention, fetch_machines, fetch_repos, normalize_server_url, WorkerAttentionResponse,
    WorkerMachinesResponse, WorkerReposResponse,
};

#[derive(Debug, Clone, Serialize)]
pub struct WorkerConfigDto {
    pub machine_id: String,
    pub display_name: String,
    pub server_url: Option<String>,
    pub has_token: bool,
    pub token_source: String,
    pub redact_subjects: bool,
}

fn to_dto(cfg: &repotracker_core::config::AppScannerConfig) -> WorkerConfigDto {
    WorkerConfigDto {
        machine_id: cfg.machine_id.clone(),
        display_name: cfg.display_name.clone(),
        server_url: cfg.server_url.clone(),
        has_token: has_worker_token(),
        token_source: token_source().to_string(),
        redact_subjects: cfg.redact_subjects,
    }
}

#[tauri::command]
pub fn worker_get_config() -> Result<WorkerConfigDto, String> {
    let cfg = load_config().map_err(|e| e.to_string())?;
    Ok(to_dto(&cfg))
}

#[tauri::command]
pub fn worker_save_config(
    server_url: Option<String>,
    machine_id: String,
    display_name: String,
    redact_subjects: bool,
) -> Result<WorkerConfigDto, String> {
    let mut cfg = load_config().map_err(|e| e.to_string())?;
    cfg.server_url = match server_url {
        Some(raw) if !raw.trim().is_empty() => Some(normalize_server_url(&raw)?),
        _ => None,
    };
    let clean_id = slugify_machine_id(&machine_id);
    if clean_id.is_empty() {
        return Err("Machine ID must not be empty".to_string());
    }
    cfg.machine_id = clean_id;
    let clean_name = display_name.trim();
    if !clean_name.is_empty() {
        cfg.display_name = clean_name.to_string();
    }
    cfg.redact_subjects = redact_subjects;
    save_config(&cfg).map_err(|e| e.to_string())?;
    Ok(to_dto(&cfg))
}

#[tauri::command]
pub fn worker_set_token(token: String) -> Result<WorkerConfigDto, String> {
    store_worker_token(&token)?;
    worker_get_config()
}

#[tauri::command]
pub fn worker_clear_token() -> Result<WorkerConfigDto, String> {
    delete_worker_token()?;
    worker_get_config()
}

fn require_worker_creds() -> Result<(String, String), String> {
    let cfg = load_config().map_err(|e| e.to_string())?;
    let url = cfg
        .server_url
        .ok_or_else(|| "Worker URL is not configured".to_string())?;
    let token = resolve_worker_token()
        .ok_or_else(|| "Worker token is not configured in keychain or env".to_string())?;
    Ok((url, token))
}

#[tauri::command]
pub async fn worker_fetch_machines() -> Result<WorkerMachinesResponse, String> {
    let (url, token) = require_worker_creds()?;
    fetch_machines(&url, &token).await
}

#[tauri::command]
pub async fn worker_fetch_repos(
    machine_id: Option<String>,
) -> Result<WorkerReposResponse, String> {
    let (url, token) = require_worker_creds()?;
    fetch_repos(&url, &token, machine_id.as_deref()).await
}

#[tauri::command]
pub async fn worker_fetch_attention(
    machine_id: Option<String>,
) -> Result<WorkerAttentionResponse, String> {
    let (url, token) = require_worker_creds()?;
    fetch_attention(&url, &token, machine_id.as_deref()).await
}
