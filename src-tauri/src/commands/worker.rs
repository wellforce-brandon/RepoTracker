use std::path::PathBuf;

use serde::Serialize;

use repotracker_core::config::{
    add_personal_owner, load_config, save_config, set_repo_redaction,
};
use repotracker_core::remote::slugify_machine_id;
use repotracker_core::token::{
    delete_worker_token, has_worker_token, resolve_worker_token, resolve_worker_token_checked,
    store_worker_token, token_source,
};
use repotracker_core::worker_admin::ensure_managed_worker_token;
use repotracker_core::worker_client::{
    fetch_attention, fetch_history, fetch_machines, fetch_repos, normalize_server_url,
    WorkerAttentionResponse, WorkerHistoryResponse, WorkerMachinesResponse, WorkerReposResponse,
};
use repotracker_core::worker_jobs::claim_next_remote_job;

#[derive(Debug, Clone, Serialize)]
pub struct WorkerConfigDto {
    pub machine_id: String,
    pub display_name: String,
    pub server_url: Option<String>,
    pub has_token: bool,
    pub token_source: String,
    pub redact_subjects: bool,
    pub redacted_repos: Vec<String>,
    pub allow_remote_actions: bool,
    pub auto_fetch_repos: Vec<String>,
    pub auto_fetch_interval_hours: u32,
}

pub(crate) fn to_dto(cfg: &repotracker_core::config::AppScannerConfig) -> WorkerConfigDto {
    WorkerConfigDto {
        machine_id: cfg.machine_id.clone(),
        display_name: cfg.display_name.clone(),
        server_url: cfg.server_url.clone(),
        has_token: has_worker_token(),
        token_source: token_source().to_string(),
        redact_subjects: cfg.redact_subjects,
        redacted_repos: cfg.redacted_repos.clone(),
        allow_remote_actions: cfg.allow_remote_actions,
        auto_fetch_repos: cfg.auto_fetch_repos.clone(),
        auto_fetch_interval_hours: cfg.auto_fetch_interval_hours,
    }
}

#[tauri::command]
pub fn worker_get_config() -> Result<WorkerConfigDto, String> {
    let cfg = load_config().map_err(|e| e.to_string())?;
    Ok(to_dto(&cfg))
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn worker_save_config(
    server_url: Option<String>,
    machine_id: String,
    display_name: String,
    redact_subjects: bool,
    redacted_repos: Option<Vec<String>>,
    allow_remote_actions: Option<bool>,
    auto_fetch_repos: Option<Vec<String>>,
    auto_fetch_interval_hours: Option<u32>,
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
    if let Some(entries) = redacted_repos {
        cfg.redacted_repos.clear();
        for entry in entries {
            set_repo_redaction(&mut cfg.redacted_repos, &entry, true);
        }
    }
    if let Some(allow) = allow_remote_actions {
        cfg.allow_remote_actions = allow;
    }
    if let Some(entries) = auto_fetch_repos {
        cfg.auto_fetch_repos.clear();
        for entry in entries {
            set_repo_redaction(&mut cfg.auto_fetch_repos, &entry, true);
        }
    }
    if let Some(hours) = auto_fetch_interval_hours {
        cfg.auto_fetch_interval_hours = hours.clamp(1, 168);
    }
    save_config(&cfg).map_err(|e| e.to_string())?;
    if allow_remote_actions.is_some() {
        if let (Some(url), Some(token)) = (cfg.server_url.clone(), resolve_worker_token()) {
            let allow_flag = cfg.allow_remote_actions;
            tauri::async_runtime::spawn(async move {
                let _ = claim_next_remote_job(&url, &token, allow_flag).await;
            });
        }
    }
    Ok(to_dto(&cfg))
}

#[tauri::command]
pub fn worker_toggle_repo_redaction(
    repo_key: String,
    redacted: bool,
) -> Result<WorkerConfigDto, String> {
    if repo_key.trim().is_empty() {
        return Err("repo_key must not be empty".to_string());
    }
    let mut cfg = load_config().map_err(|e| e.to_string())?;
    set_repo_redaction(&mut cfg.redacted_repos, &repo_key, redacted);
    save_config(&cfg).map_err(|e| e.to_string())?;
    Ok(to_dto(&cfg))
}

#[tauri::command]
pub fn sync_scanner_setup_config(
    scan_roots: Option<Vec<String>>,
    personal_owners: Option<Vec<String>>,
) -> Result<WorkerConfigDto, String> {
    let mut cfg = load_config().map_err(|e| e.to_string())?;
    if let Some(roots) = scan_roots {
        for raw in roots {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                continue;
            }
            let path = PathBuf::from(trimmed);
            if !cfg.scan_roots.iter().any(|existing| existing == &path) {
                cfg.scan_roots.push(path);
            }
        }
    }
    if let Some(owners) = personal_owners {
        for owner in owners {
            add_personal_owner(&mut cfg.personal_owners, &owner);
        }
    }
    save_config(&cfg).map_err(|e| e.to_string())?;
    Ok(to_dto(&cfg))
}

#[tauri::command]
pub fn worker_toggle_repo_auto_fetch(
    repo_key: String,
    enabled: bool,
) -> Result<WorkerConfigDto, String> {
    if repo_key.trim().is_empty() {
        return Err("repo_key must not be empty".to_string());
    }
    let mut cfg = load_config().map_err(|e| e.to_string())?;
    set_repo_redaction(&mut cfg.auto_fetch_repos, &repo_key, enabled);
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

pub(crate) fn require_worker_creds() -> Result<(String, String), String> {
    let cfg = load_config().map_err(|e| e.to_string())?;
    let url = cfg
        .server_url
        .ok_or_else(|| "Worker URL is not configured".to_string())?;
    let token = resolve_worker_token_checked()?
        .map(|(t, _)| t)
        .ok_or_else(|| "Worker token is not configured in keychain or env".to_string())?;
    Ok((url, token))
}

pub(crate) async fn require_worker_creds_with_exchange() -> Result<(String, String), String> {
    let cfg = load_config().map_err(|e| e.to_string())?;
    let url = cfg
        .server_url
        .ok_or_else(|| "Worker URL is not configured".to_string())?;
    let (token, notice) = ensure_managed_worker_token(&url).await?;
    if let Some(msg) = notice {
        log::info!("{msg}");
    }
    Ok((url, token))
}

#[tauri::command]
pub async fn worker_fetch_machines() -> Result<WorkerMachinesResponse, String> {
    let (url, token) = require_worker_creds_with_exchange().await?;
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
    include_snoozed: Option<bool>,
) -> Result<WorkerAttentionResponse, String> {
    let (url, token) = require_worker_creds()?;
    fetch_attention(
        &url,
        &token,
        machine_id.as_deref(),
        include_snoozed.unwrap_or(false),
    )
    .await
}

#[tauri::command]
pub async fn worker_fetch_history(
    repo_key: String,
    machine_id: Option<String>,
    limit: Option<u32>,
) -> Result<WorkerHistoryResponse, String> {
    let (url, token) = require_worker_creds()?;
    fetch_history(&url, &token, &repo_key, machine_id.as_deref(), limit).await
}
