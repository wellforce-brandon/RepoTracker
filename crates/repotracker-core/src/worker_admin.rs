use serde::{Deserialize, Serialize};

use crate::worker_client::{build_http_client, normalize_server_url, percent_encode};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PairingCodeCreated {
    pub code_id: String,
    pub code: String,
    pub code_hint: String,
    pub suggested_machine_id: Option<String>,
    pub suggested_display_name: Option<String>,
    pub created_at: i64,
    pub expires_at: i64,
    pub expires_in_secs: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PairingCodeSummary {
    pub code_id: String,
    pub code_hint: String,
    pub suggested_machine_id: Option<String>,
    pub suggested_display_name: Option<String>,
    pub created_by: String,
    pub created_at: i64,
    pub expires_at: i64,
    pub used_at: Option<i64>,
    pub used_by_machine_id: Option<String>,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PairingCodesResponse {
    pub pairing_codes: Vec<PairingCodeSummary>,
    pub server_time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RevokePairingResponse {
    pub revoked: bool,
    pub code_id: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct RedeemPairingRequest {
    pub code: String,
    pub machine_id: String,
    pub display_name: Option<String>,
    pub os: Option<String>,
    pub git_version: Option<String>,
    pub app_version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RedeemPairingResponse {
    pub machine_id: String,
    pub display_name: String,
    pub token: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateMachineResponse {
    pub machine_id: String,
    pub display_name: String,
    pub scan_interval_secs: i64,
    #[serde(default)]
    pub accept_jobs_from: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExchangeTokenResponse {
    pub machine_id: String,
    pub token: String,
    pub exchanged: bool,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpTokenSummary {
    pub token_id: String,
    pub label: String,
    pub scope: String,
    pub created_at: i64,
    pub last_used_at: Option<i64>,
    pub revoked_at: Option<i64>,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpTokenCreated {
    pub token_id: String,
    pub token: String,
    pub label: String,
    pub scope: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpTokensListResponse {
    pub tokens: Vec<McpTokenSummary>,
    pub server_time: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RevokeMcpTokenResponse {
    pub revoked: bool,
    pub token_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RevokeMachineResponse {
    pub machine_id: String,
    pub revoked_count: i64,
    pub has_static_env_token: bool,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemoveMachineResponse {
    pub machine_id: String,
    pub removed: bool,
    pub deleted_snapshots: i64,
    pub revoked_tokens: i64,
    pub has_static_env_token: bool,
}

#[derive(Serialize)]
struct CreatePairingBody<'a> {
    suggested_machine_id: Option<&'a str>,
    suggested_display_name: Option<&'a str>,
    expires_minutes: Option<u32>,
}

#[derive(Serialize)]
struct UpdateMachineBody<'a> {
    #[serde(skip_serializing_if = "Option::is_none")]
    display_name: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    scan_interval_secs: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    accept_jobs_from: Option<&'a serde_json::Value>,
}

#[derive(Serialize)]
struct CreateMcpTokenBody<'a> {
    label: &'a str,
    scope: &'a str,
}

#[derive(Deserialize)]
struct WorkerErrorBody {
    error: Option<String>,
}

async fn read_error_message(res: reqwest::Response, label: &str) -> String {
    let status = res.status();
    if let Ok(text) = res.text().await {
        if let Ok(parsed) = serde_json::from_str::<WorkerErrorBody>(&text) {
            if let Some(msg) = parsed.error {
                return format!("{label} failed ({status}): {msg}");
            }
        }
    }
    format!("{label} failed ({status})")
}

pub async fn create_pairing_code(
    server_url: &str,
    token: &str,
    suggested_machine_id: Option<&str>,
    suggested_display_name: Option<&str>,
    expires_minutes: Option<u32>,
) -> Result<PairingCodeCreated, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .post(format!("{base}/v1/pairing-codes"))
        .bearer_auth(token)
        .json(&CreatePairingBody {
            suggested_machine_id,
            suggested_display_name,
            expires_minutes,
        })
        .send()
        .await
        .map_err(|e| format!("failed to create pairing code: {e}"))?;

    if !res.status().is_success() {
        return Err(read_error_message(res, "POST /v1/pairing-codes").await);
    }
    res.json::<PairingCodeCreated>()
        .await
        .map_err(|e| format!("invalid pairing code response: {e}"))
}

pub async fn list_pairing_codes(
    server_url: &str,
    token: &str,
) -> Result<PairingCodesResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .get(format!("{base}/v1/pairing-codes"))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to list pairing codes: {e}"))?;

    if !res.status().is_success() {
        return Err(read_error_message(res, "GET /v1/pairing-codes").await);
    }
    res.json::<PairingCodesResponse>()
        .await
        .map_err(|e| format!("invalid pairing codes response: {e}"))
}

pub async fn revoke_pairing_code(
    server_url: &str,
    token: &str,
    code_id: &str,
) -> Result<RevokePairingResponse, String> {
    let clean = code_id.trim();
    if clean.is_empty() {
        return Err("code_id must not be empty".to_string());
    }
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .delete(format!("{base}/v1/pairing-codes/{}", percent_encode(clean)))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to revoke pairing code: {e}"))?;

    if !res.status().is_success() {
        return Err(read_error_message(res, "DELETE /v1/pairing-codes").await);
    }
    res.json::<RevokePairingResponse>()
        .await
        .map_err(|e| format!("invalid revoke pairing code response: {e}"))
}

pub async fn redeem_pairing_code(
    server_url: &str,
    req: &RedeemPairingRequest,
) -> Result<RedeemPairingResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .post(format!("{base}/v1/pairing-codes/redeem"))
        .json(req)
        .send()
        .await
        .map_err(|e| format!("failed to redeem pairing code: {e}"))?;

    if !res.status().is_success() {
        return Err(read_error_message(res, "POST /v1/pairing-codes/redeem").await);
    }
    res.json::<RedeemPairingResponse>()
        .await
        .map_err(|e| format!("invalid redeem pairing response: {e}"))
}

pub async fn update_machine(
    server_url: &str,
    token: &str,
    machine_id: &str,
    display_name: Option<&str>,
    scan_interval_secs: Option<u32>,
    accept_jobs_from: Option<&serde_json::Value>,
) -> Result<UpdateMachineResponse, String> {
    let clean = machine_id.trim();
    if clean.is_empty() {
        return Err("machine_id must not be empty".to_string());
    }
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .patch(format!("{base}/v1/machines/{}", percent_encode(clean)))
        .bearer_auth(token)
        .json(&UpdateMachineBody {
            display_name,
            scan_interval_secs,
            accept_jobs_from,
        })
        .send()
        .await
        .map_err(|e| format!("failed to update machine: {e}"))?;

    if !res.status().is_success() {
        return Err(read_error_message(res, "PATCH /v1/machines").await);
    }
    res.json::<UpdateMachineResponse>()
        .await
        .map_err(|e| format!("invalid update machine response: {e}"))
}

pub async fn exchange_static_token(
    server_url: &str,
    token: &str,
) -> Result<ExchangeTokenResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .post(format!("{base}/v1/auth/exchange"))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to exchange static token: {e}"))?;
    if !res.status().is_success() {
        return Err(read_error_message(res, "POST /v1/auth/exchange").await);
    }
    res.json::<ExchangeTokenResponse>()
        .await
        .map_err(|e| format!("invalid exchange token response: {e}"))
}

/// Resolves the worker token from the managed local store (or REPOTRACKER_TOKEN env var).
/// When authenticated only via REPOTRACKER_TOKEN, attempts a one-time exchange into the
/// managed store (Windows Credential Manager or ~/.config/repotracker/credentials mode 0600).
pub async fn ensure_managed_worker_token(
    server_url: &str,
) -> Result<(String, Option<String>), String> {
    let Some((token, source)) = crate::token::resolve_worker_token_checked()? else {
        return Err(
            "worker bearer token not configured (set REPOTRACKER_TOKEN or run `repotracker pair`)"
                .to_string(),
        );
    };
    if source == "env" || !token.starts_with("rtk_") {
        if let Ok(exchanged) = exchange_static_token(server_url, &token).await {
            if let Ok(location) = crate::token::store_machine_token_for_platform(&exchanged.token) {
                let notice = if source == "env" {
                    format!(
                        "Exchanged static machine token for managed D1 token (stored in {location}). You can now remove REPOTRACKER_TOKEN from your environment."
                    )
                } else {
                    format!(
                        "Exchanged static machine token for managed D1 token (stored in {location})."
                    )
                };
                return Ok((exchanged.token, Some(notice)));
            }
        }
    }
    Ok((token, None))
}

pub async fn list_mcp_tokens(
    server_url: &str,
    token: &str,
) -> Result<McpTokensListResponse, String> {
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .get(format!("{base}/v1/mcp-tokens"))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to list MCP tokens: {e}"))?;
    if !res.status().is_success() {
        return Err(read_error_message(res, "GET /v1/mcp-tokens").await);
    }
    res.json::<McpTokensListResponse>()
        .await
        .map_err(|e| format!("invalid list MCP tokens response: {e}"))
}

pub async fn create_mcp_token(
    server_url: &str,
    token: &str,
    label: &str,
    scope: &str,
) -> Result<McpTokenCreated, String> {
    let clean_label = label.trim();
    if clean_label.is_empty() {
        return Err("MCP token label must not be empty".to_string());
    }
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .post(format!("{base}/v1/mcp-tokens"))
        .bearer_auth(token)
        .json(&CreateMcpTokenBody {
            label: clean_label,
            scope: scope.trim(),
        })
        .send()
        .await
        .map_err(|e| format!("failed to create MCP token: {e}"))?;
    if !res.status().is_success() {
        return Err(read_error_message(res, "POST /v1/mcp-tokens").await);
    }
    res.json::<McpTokenCreated>()
        .await
        .map_err(|e| format!("invalid create MCP token response: {e}"))
}

pub async fn revoke_mcp_token(
    server_url: &str,
    token: &str,
    token_id: &str,
) -> Result<RevokeMcpTokenResponse, String> {
    let clean = token_id.trim();
    if clean.is_empty() {
        return Err("token_id must not be empty".to_string());
    }
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .delete(format!("{base}/v1/mcp-tokens/{}", percent_encode(clean)))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to revoke MCP token: {e}"))?;
    if !res.status().is_success() {
        return Err(read_error_message(res, "DELETE /v1/mcp-tokens").await);
    }
    res.json::<RevokeMcpTokenResponse>()
        .await
        .map_err(|e| format!("invalid revoke MCP token response: {e}"))
}

pub async fn revoke_machine_tokens(
    server_url: &str,
    token: &str,
    machine_id: &str,
) -> Result<RevokeMachineResponse, String> {
    let clean = machine_id.trim();
    if clean.is_empty() {
        return Err("machine_id must not be empty".to_string());
    }
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .post(format!("{base}/v1/machines/{}/revoke", percent_encode(clean)))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to revoke machine tokens: {e}"))?;

    if !res.status().is_success() {
        return Err(read_error_message(res, "POST /v1/machines/revoke").await);
    }
    res.json::<RevokeMachineResponse>()
        .await
        .map_err(|e| format!("invalid revoke machine response: {e}"))
}

pub async fn remove_machine(
    server_url: &str,
    token: &str,
    machine_id: &str,
) -> Result<RemoveMachineResponse, String> {
    let clean = machine_id.trim();
    if clean.is_empty() {
        return Err("machine_id must not be empty".to_string());
    }
    let base = normalize_server_url(server_url)?;
    let client = build_http_client()?;
    let res = client
        .delete(format!("{base}/v1/machines/{}", percent_encode(clean)))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| format!("failed to remove machine: {e}"))?;

    if !res.status().is_success() {
        return Err(read_error_message(res, "DELETE /v1/machines").await);
    }
    res.json::<RemoveMachineResponse>()
        .await
        .map_err(|e| format!("invalid remove machine response: {e}"))
}
