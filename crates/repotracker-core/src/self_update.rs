use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde_json::json;
use tokio::time::timeout;

use crate::config::AppScannerConfig;
use crate::process::{hidden_command, run_git, GitCommandOptions};
use crate::discovery::discover_repos;
use crate::worker_jobs::CompleteJobRequest;

const CARGO_BUILD_TIMEOUT: Duration = Duration::from_secs(600);

fn failed(message: impl Into<String>) -> CompleteJobRequest {
    CompleteJobRequest {
        status: "failed".to_string(),
        result: None,
        error_message: Some(message.into()),
    }
}

fn is_repotracker_repo(path: &Path) -> bool {
    let cargo_toml = path.join("Cargo.toml");
    let cli_crate = path.join("crates").join("repotracker-cli").join("Cargo.toml");
    if !cargo_toml.is_file() || !cli_crate.is_file() {
        return false;
    }
    fs::read_to_string(&cargo_toml)
        .map(|s| s.contains("crates/repotracker-cli"))
        .unwrap_or(false)
}

async fn locate_repotracker_repo(cfg: &AppScannerConfig) -> Option<PathBuf> {
    let repos = discover_repos(&cfg.scan_roots, &cfg.excluded_paths, cfg.max_depth).await;
    repos.into_iter().find(|p| is_repotracker_repo(p))
}

fn install_built_binary(built_bin: &Path) -> Result<(Option<String>, bool), String> {
    if !built_bin.is_file() {
        return Err(format!(
            "Built CLI binary not found at {}",
            built_bin.display()
        ));
    }
    let Ok(current_exe) = std::env::current_exe() else {
        return Ok((None, false));
    };
    let canon_built = fs::canonicalize(built_bin).unwrap_or_else(|_| built_bin.to_path_buf());
    let canon_cur = fs::canonicalize(&current_exe).unwrap_or_else(|_| current_exe.clone());
    if canon_built == canon_cur {
        return Ok((Some(canon_cur.display().to_string()), true));
    }

    let Some(parent) = current_exe.parent() else {
        return Ok((Some(current_exe.display().to_string()), false));
    };
    let tmp_path = parent.join(format!(
        ".repotracker-update-{}",
        std::process::id()
    ));
    if fs::copy(&canon_built, &tmp_path).is_err() {
        let _ = fs::remove_file(&tmp_path);
        return Ok((Some(canon_built.display().to_string()), false));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&tmp_path, fs::Permissions::from_mode(0o755));
    }
    if fs::rename(&tmp_path, &current_exe).is_ok() {
        return Ok((Some(current_exe.display().to_string()), true));
    }
    let _ = fs::remove_file(&tmp_path);
    Ok((Some(canon_built.display().to_string()), false))
}

async fn is_systemd_user_unit_active(unit: &str) -> bool {
    #[cfg(target_os = "linux")]
    {
        let mut cmd = hidden_command("systemctl");
        cmd.args(["--user", "is-active", "--quiet", unit]);
        cmd.status().await.map(|s| s.success()).unwrap_or(false)
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = unit;
        false
    }
}

pub fn trigger_systemd_user_restart_if_requested(result: &Option<serde_json::Value>) {
    #[cfg(target_os = "linux")]
    {
        let should_restart = result
            .as_ref()
            .and_then(|v| v.get("restart_systemd"))
            .and_then(serde_json::Value::as_bool)
            .unwrap_or(false);
        if should_restart {
            let unit = result
                .as_ref()
                .and_then(|v| v.get("systemd_unit"))
                .and_then(serde_json::Value::as_str)
                .unwrap_or("repotracker");
            let mut cmd = std::process::Command::new("systemctl");
            cmd.args(["--user", "restart", unit]);
            let _ = cmd.spawn();
        }
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = result;
    }
}

pub async fn run_cli_self_update_job(
    cfg: &AppScannerConfig,
    check_only: bool,
) -> CompleteJobRequest {
    let current_version = env!("CARGO_PKG_VERSION").to_string();
    let Some(repo_path) = locate_repotracker_repo(cfg).await else {
        return failed(
            "RepoTracker repository not found inside configured scan_roots on this machine.",
        );
    };

    let git_opts = GitCommandOptions::default();
    if let Err(err) = run_git(&repo_path, &["fetch", "origin", "--prune"], &git_opts).await {
        return failed(format!("git fetch origin failed: {err}"));
    }

    let branch = run_git(&repo_path, &["rev-parse", "--abbrev-ref", "HEAD"], &git_opts)
        .await
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    if branch != "main" {
        return failed(format!(
            "Refusing CLI self-update: RepoTracker checkout at {} is on branch '{branch}' instead of 'main'.",
            repo_path.display()
        ));
    }

    let dirty = run_git(&repo_path, &["status", "--porcelain"], &git_opts)
        .await
        .map(|s| !s.trim().is_empty())
        .unwrap_or(true);
    if dirty {
        return failed(format!(
            "Refusing CLI self-update: RepoTracker checkout at {} has uncommitted changes.",
            repo_path.display()
        ));
    }

    let behind_count: u32 = run_git(
        &repo_path,
        &["rev-list", "--count", "HEAD..origin/main"],
        &git_opts,
    )
    .await
    .ok()
    .and_then(|s| s.trim().parse().ok())
    .unwrap_or(0);

    if check_only || behind_count == 0 {
        return CompleteJobRequest {
            status: "succeeded".to_string(),
            result: Some(json!({
                "action": "self_update",
                "mode": "cli",
                "repo_path": repo_path.display().to_string(),
                "current_version": current_version,
                "behind_commits": behind_count,
                "up_to_date": behind_count == 0,
                "check_only": check_only,
                "updated": false,
            })),
            error_message: None,
        };
    }

    if let Err(err) = run_git(&repo_path, &["pull", "--ff-only", "origin", "main"], &git_opts).await
    {
        return failed(format!("git pull --ff-only origin main failed: {err}"));
    }

    let mut build_cmd = hidden_command("cargo");
    build_cmd
        .current_dir(&repo_path)
        .args(["build", "--release", "-p", "repotracker-cli"]);
    let build_out = match timeout(CARGO_BUILD_TIMEOUT, build_cmd.output()).await {
        Ok(Ok(out)) => out,
        Ok(Err(e)) => return failed(format!("Failed to invoke cargo build: {e}")),
        Err(_) => return failed("cargo build --release -p repotracker-cli timed out after 10 minutes."),
    };
    if !build_out.status.success() {
        let stderr = String::from_utf8_lossy(&build_out.stderr);
        let tail: String = stderr.chars().rev().take(600).collect::<String>().chars().rev().collect();
        return failed(format!("cargo build failed: {tail}"));
    }

    let bin_name = if cfg!(windows) {
        "repotracker.exe"
    } else {
        "repotracker"
    };
    let built_bin = repo_path.join("target").join("release").join(bin_name);
    let (installed_path, replaced_running_binary) = match install_built_binary(&built_bin) {
        Ok(v) => v,
        Err(e) => return failed(e),
    };

    let mut systemd_unit: Option<&str> = None;
    for candidate in ["repotracker", "repotracker-agent"] {
        if is_systemd_user_unit_active(candidate).await {
            systemd_unit = Some(candidate);
            break;
        }
    }
    let restart_systemd = replaced_running_binary && systemd_unit.is_some();

    CompleteJobRequest {
        status: "succeeded".to_string(),
        result: Some(json!({
            "action": "self_update",
            "mode": "cli",
            "repo_path": repo_path.display().to_string(),
            "previous_version": current_version,
            "pulled_commits": behind_count,
            "updated": true,
            "installed_path": installed_path,
            "replaced_running_binary": replaced_running_binary,
            "restart_systemd": restart_systemd,
            "systemd_unit": systemd_unit,
        })),
        error_message: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_repotracker_workspace_root() {
        let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let root = manifest_dir.parent().and_then(Path::parent).unwrap();
        assert!(is_repotracker_repo(root));
        assert!(!is_repotracker_repo(&manifest_dir));
    }
}
