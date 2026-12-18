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
