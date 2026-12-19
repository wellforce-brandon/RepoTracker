use tauri::Emitter;
use super::process::hidden_command;
use repotracker_core::config::load_config;
use repotracker_core::process::detect_git_version;
use repotracker_core::t3_launcher::detect_t3_status;
use tokio::time::{timeout, Duration};

const GH_TIMEOUT: Duration = Duration::from_secs(120);

#[derive(serde::Serialize)]
pub struct EnvironmentStatus {
    pub git_installed: bool,
    pub git_version: Option<String>,
    pub gh_installed: bool,
    pub gh_authenticated: bool,
    pub gh_username: Option<String>,
    pub t3_available: bool,
    pub t3_version: Option<String>,
    pub machine_id: String,
    pub display_name: String,
    pub os: String,
}

#[tauri::command]
pub async fn check_environment_status() -> Result<EnvironmentStatus, String> {
    let git_ver = detect_git_version().await;
    let gh = check_gh_status().await.unwrap_or(GhStatus {
        installed: false,
        authenticated: false,
        username: None,
    });
    let t3 = detect_t3_status().await;
    let cfg = load_config().unwrap_or_default();

    Ok(EnvironmentStatus {
        git_installed: git_ver.is_some(),
        git_version: git_ver.map(|(_, _, _, s)| s),
        gh_installed: gh.installed,
        gh_authenticated: gh.authenticated,
        gh_username: gh.username,
        t3_available: t3.available,
        t3_version: t3.version,
        machine_id: cfg.machine_id,
        display_name: cfg.display_name,
        os: std::env::consts::OS.to_string(),
    })
}

#[derive(serde::Serialize, serde::Deserialize)]
pub struct GitHubRepo {
    pub name: String,
    pub full_name: String,
    pub html_url: String,
    pub clone_url: String,
    pub ssh_url: String,
    pub default_branch: String,
    pub language: Option<String>,
    pub description: Option<String>,
}

#[derive(serde::Serialize)]
pub struct GhStatus {
    pub installed: bool,
    pub authenticated: bool,
    pub username: Option<String>,
}

#[tauri::command]
pub async fn check_gh_status() -> Result<GhStatus, String> {
    // Check if gh is installed
    let installed = hidden_command("gh").arg("--version").output().await.is_ok();
    if !installed {
        return Ok(GhStatus {
            installed: false,
            authenticated: false,
            username: None,
        });
    }

    // Check auth status
    let output = hidden_command("gh")
        .args(["auth", "status", "--active"])
        .output()
        .await
        .map_err(|e| e.to_string())?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let combined = format!("{}{}", stdout, stderr);

    let authenticated = output.status.success();
    let username = extract_gh_username(&combined);

    Ok(GhStatus {
        installed: true,
        authenticated,
        username,
    })
}

#[tauri::command]
pub async fn fetch_github_repos(app: tauri::AppHandle) -> Result<Vec<GitHubRepo>, String> {
    let _ = app.emit(
        "scan:github_progress",
        "Fetching GitHub repos...",
    );

    let output = timeout(
        GH_TIMEOUT,
        hidden_command("gh")
            .args([
                "api",
                "/user/repos",
                "--paginate",
                "-q",
                ".[] | {name, full_name, html_url, clone_url, ssh_url, default_branch, language, description}",
            ])
            .output(),
    )
    .await
    .map_err(|_| "GitHub API request timed out".to_string())?
    .map_err(|e| e.to_string())?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(format!("gh api failed: {}", err));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);

    // gh api --paginate with jq outputs one JSON object per line (NDJSON)
    let mut repos = Vec::new();
    for line in stdout.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        match serde_json::from_str::<GitHubRepo>(trimmed) {
            Ok(repo) => repos.push(repo),
            Err(e) => {
                log::warn!("Failed to parse GitHub repo: {}", e);
            }
        }
    }

    Ok(repos)
}

fn extract_gh_username(output: &str) -> Option<String> {
    // gh auth status prints lines like:
    //   "✓ Logged in to github.com account wellforce-brandon (keyring)"
    //   "✓ Logged in to github.com as wellforce-brandon"
    for line in output.lines() {
        let tokens: Vec<&str> = line.split_whitespace().collect();
        for keyword in ["account", "as"] {
            if let Some(pos) = tokens.iter().position(|t| *t == keyword) {
                if let Some(user) = tokens.get(pos + 1) {
                    let clean = user.trim_matches(|c: char| !c.is_ascii_alphanumeric() && c != '-' && c != '_');
                    if !clean.is_empty() {
                        return Some(clean.to_string());
                    }
                }
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::extract_gh_username;

    #[test]
    fn extracts_username_when_keyring_suffix_is_present() {
        let sample = "github.com\n  ✓ Logged in to github.com account wellforce-brandon (keyring)\n  - Active account: true\n";
        assert_eq!(extract_gh_username(sample).as_deref(), Some("wellforce-brandon"));
    }

    #[test]
    fn extracts_username_for_legacy_as_format() {
        let sample = "  ✓ Logged in to github.com as wellforce-brandon\n";
        assert_eq!(extract_gh_username(sample).as_deref(), Some("wellforce-brandon"));
    }
}
