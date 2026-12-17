use std::process::Stdio;
use std::time::Duration;
use tokio::time::timeout;

use crate::process::hidden_command;
use crate::schema::Snapshot;

pub const DEFAULT_REMOTE_SCAN_CMD: &str = "repotracker scan --json";

pub fn validate_ssh_host(host: &str) -> Result<(), String> {
    let trimmed = host.trim();
    if trimmed.is_empty() || trimmed.len() > 253 {
        return Err("SSH host must be 1 to 253 characters".to_string());
    }
    if trimmed.starts_with('-') {
        return Err("SSH host must not start with '-'".to_string());
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '@' | '-'))
    {
        return Err(
            "SSH host may only contain ASCII letters, digits, '.', '_', '@', and '-'".to_string(),
        );
    }
    Ok(())
}

pub async fn pull_snapshot_via_ssh(
    host: &str,
    remote_cmd: Option<&str>,
    timeout_secs: u64,
) -> Result<Snapshot, String> {
    let clean_host = host.trim();
    validate_ssh_host(clean_host)?;

    let cmd_str = remote_cmd
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_REMOTE_SCAN_CMD);

    let mut cmd = hidden_command("ssh");
    cmd.stdin(Stdio::null())
        .kill_on_drop(true)
        .args(["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", clean_host, cmd_str]);

    let output = timeout(Duration::from_secs(timeout_secs.max(5)), cmd.output())
        .await
        .map_err(|_| format!("SSH scan on {clean_host} timed out after {timeout_secs}s"))?
        .map_err(|e| format!("failed to launch ssh for {clean_host}: {e}"))?;

    let code = output.status.code();
    if matches!(code, Some(0) | Some(2)) {
        serde_json::from_slice::<Snapshot>(&output.stdout).map_err(|e| {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            if stderr.is_empty() {
                format!("invalid snapshot JSON from {clean_host}: {e}")
            } else {
                format!("invalid snapshot JSON from {clean_host}: {e} ({stderr})")
            }
        })
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let detail = if stderr.is_empty() {
            String::from_utf8_lossy(&output.stdout).trim().to_string()
        } else {
            stderr
        };
        Err(format!(
            "ssh {clean_host} failed (exit {:?}): {detail}",
            code
        ))
    }
}
