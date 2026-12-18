use repotracker_core::config::{load_config, save_config};
use repotracker_core::process::detect_git_version;
use repotracker_core::remote::slugify_machine_id;
use repotracker_core::token::store_machine_token_for_platform;
use repotracker_core::worker_admin::{
    create_mcp_token, create_pairing_code, list_mcp_tokens, list_pairing_codes,
    redeem_pairing_code, remove_machine, revoke_machine_tokens, revoke_mcp_token,
    revoke_pairing_code, update_machine, McpTokenCreated, McpTokensListResponse,
    PairingCodeCreated, PairingCodesResponse, RedeemPairingRequest, RemoveMachineResponse,
    RevokeMachineResponse, RevokeMcpTokenResponse, RevokePairingResponse, UpdateMachineResponse,
};
use repotracker_core::worker_client::normalize_server_url;

use super::worker::{require_worker_creds, to_dto, WorkerConfigDto};

#[tauri::command]
pub async fn worker_create_pairing_code(
    suggested_machine_id: Option<String>,
    suggested_display_name: Option<String>,
    expires_minutes: Option<u32>,
) -> Result<PairingCodeCreated, String> {
    let (url, token) = require_worker_creds()?;
    create_pairing_code(
        &url,
        &token,
        suggested_machine_id.as_deref(),
        suggested_display_name.as_deref(),
        expires_minutes,
    )
    .await
}

#[tauri::command]
pub async fn worker_list_pairing_codes() -> Result<PairingCodesResponse, String> {
    let (url, token) = require_worker_creds()?;
    list_pairing_codes(&url, &token).await
}

#[tauri::command]
pub async fn worker_revoke_pairing_code(code_id: String) -> Result<RevokePairingResponse, String> {
    let (url, token) = require_worker_creds()?;
    revoke_pairing_code(&url, &token, &code_id).await
}

#[tauri::command]
pub async fn worker_redeem_pairing_code(
    server_url: String,
    code: String,
    machine_id: String,
    display_name: Option<String>,
) -> Result<WorkerConfigDto, String> {
    let base_url = normalize_server_url(&server_url)?;
    let clean_id = slugify_machine_id(&machine_id);
    if clean_id.is_empty() {
        return Err("Machine ID must not be empty".to_string());
    }

    let mut cfg = load_config().map_err(|e| e.to_string())?;
    let clean_display = display_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| cfg.display_name.clone());

    let git_version = detect_git_version().await.map(|(_, _, _, v)| v);
    let redeemed = redeem_pairing_code(
        &base_url,
        &RedeemPairingRequest {
            code,
            machine_id: clean_id,
            display_name: Some(clean_display),
            os: Some(std::env::consts::OS.to_string()),
            git_version,
            app_version: Some(env!("CARGO_PKG_VERSION").to_string()),
        },
    )
    .await?;

    store_machine_token_for_platform(&redeemed.token)?;
    cfg.server_url = Some(base_url);
    cfg.machine_id = redeemed.machine_id;
    cfg.display_name = redeemed.display_name;
    save_config(&cfg).map_err(|e| e.to_string())?;

    Ok(to_dto(&cfg))
}

#[tauri::command]
pub async fn worker_update_machine(
    machine_id: String,
    display_name: Option<String>,
    scan_interval_secs: Option<u32>,
    accept_jobs_from: Option<serde_json::Value>,
) -> Result<UpdateMachineResponse, String> {
    let (url, token) = require_worker_creds()?;
    update_machine(
        &url,
        &token,
        &machine_id,
        display_name.as_deref(),
        scan_interval_secs,
        accept_jobs_from.as_ref(),
    )
    .await
}

#[tauri::command]
pub async fn worker_list_mcp_tokens() -> Result<McpTokensListResponse, String> {
    let (url, token) = require_worker_creds()?;
    list_mcp_tokens(&url, &token).await
}

#[tauri::command]
pub async fn worker_create_mcp_token(
    label: String,
    scope: String,
) -> Result<McpTokenCreated, String> {
    let (url, token) = require_worker_creds()?;
    create_mcp_token(&url, &token, &label, &scope).await
}

#[tauri::command]
pub async fn worker_revoke_mcp_token(token_id: String) -> Result<RevokeMcpTokenResponse, String> {
    let (url, token) = require_worker_creds()?;
    revoke_mcp_token(&url, &token, &token_id).await
}

#[tauri::command]
pub async fn worker_revoke_machine_tokens(
    machine_id: String,
) -> Result<RevokeMachineResponse, String> {
    let (url, token) = require_worker_creds()?;
    revoke_machine_tokens(&url, &token, &machine_id).await
}

#[tauri::command]
pub async fn worker_remove_machine(machine_id: String) -> Result<RemoveMachineResponse, String> {
    let (url, token) = require_worker_creds()?;
    remove_machine(&url, &token, &machine_id).await
}
