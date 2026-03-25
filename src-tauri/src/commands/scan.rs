use std::path::Path;
use std::path::PathBuf;
use tauri::Emitter;
use tokio::process::Command;
use tokio::time::{timeout, Duration};

const GIT_TIMEOUT: Duration = Duration::from_secs(15);
const SCAN_BATCH_SIZE: usize = 5;

#[derive(serde::Serialize)]
pub struct LocalRepoInfo {
    pub path: String,
    pub name: String,
    pub current_branch: Option<String>,
    pub local_commit_hash: Option<String>,
    pub local_commit_message: Option<String>,
    pub local_commit_date: Option<String>,
    pub remote_commit_hash: Option<String>,
    pub ahead_count: i32,
    pub behind_count: i32,
    pub has_uncommitted: bool,
    pub remote_url: Option<String>,
    pub default_branch: String,
}

#[tauri::command]
pub async fn scan_directories(
    app: tauri::AppHandle,
    directories: Vec<String>,
) -> Result<Vec<LocalRepoInfo>, String> {
    // Phase 1: discover all repo paths (no network, fast)
    let mut repo_paths: Vec<PathBuf> = Vec::new();

    for dir in &directories {
        let path = PathBuf::from(dir);
        if !tokio::fs::try_exists(&path).await.unwrap_or(false) {
            continue;
        }

        let mut entries = tokio::fs::read_dir(&path)
            .await
            .map_err(|e| e.to_string())?;

        while let Some(entry) = entries.next_entry().await.map_err(|e| e.to_string())? {
            let entry_path = entry.path();
            if tokio::fs::try_exists(entry_path.join(".git"))
                .await
                .unwrap_or(false)
            {
                repo_paths.push(entry_path);
            }
        }
    }

    // Phase 2: scan repos in batches of SCAN_BATCH_SIZE
    let mut repos = Vec::new();

    for chunk in repo_paths.chunks(SCAN_BATCH_SIZE) {
        let handles: Vec<_> = chunk
            .iter()
            .map(|path| {
                let p = path.clone();
                tokio::spawn(async move { scan_single_local_repo(&p, true).await })
            })
            .collect();

        for (i, handle) in handles.into_iter().enumerate() {
            let entry_path = &chunk[i];
            let _ = app.emit("scan:progress", &entry_path.display().to_string());

            match handle.await {
                Ok(Ok(info)) => repos.push(info),
                Ok(Err(e)) => {
                    let _ =
                        app.emit("scan:error", &format!("{}: {}", entry_path.display(), e));
                }
                Err(e) => {
                    let _ = app.emit(
                        "scan:error",
                        &format!("{}: task panicked: {}", entry_path.display(), e),
                    );
                }
            }
        }
    }

    Ok(repos)
}

#[tauri::command]
pub async fn scan_single_repo(path: String) -> Result<LocalRepoInfo, String> {
    let path_buf = PathBuf::from(&path);
    scan_single_local_repo(&path_buf, true).await
}

async fn scan_single_local_repo(path: &Path, fetch: bool) -> Result<LocalRepoInfo, String> {
    let path_str = path.display().to_string();
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();

    if fetch {
        let _ = run_git(&path_str, &["fetch", "--quiet"]).await;
    }

    // Get current branch
    let branch = run_git(&path_str, &["rev-parse", "--abbrev-ref", "HEAD"])
        .await
        .ok();

    // Get latest local commit
    let log = run_git(&path_str, &["log", "-1", "--format=%H|%s|%aI"])
        .await
        .ok();
    let (hash, message, date) = parse_log_line(&log.unwrap_or_default());

    // Get remote URL
    let remote_url = run_git(&path_str, &["remote", "get-url", "origin"])
        .await
        .ok()
        .map(|u| u.trim().to_string());

    // Get default branch
    let default_branch = detect_default_branch(&path_str).await;

    // Get ahead/behind counts
    let (ahead, behind) = get_ahead_behind(&path_str, &default_branch).await;

    // Get remote commit hash
    let remote_hash = run_git(
        &path_str,
        &["rev-parse", &format!("origin/{}", default_branch)],
    )
    .await
    .ok()
    .map(|h| h.trim().to_string());

    // Check uncommitted changes
    let status = run_git(&path_str, &["status", "--porcelain"])
        .await
        .unwrap_or_default();
    let has_uncommitted = !status.trim().is_empty();

    Ok(LocalRepoInfo {
        path: path_str,
        name,
        current_branch: branch,
        local_commit_hash: hash,
        local_commit_message: message,
        local_commit_date: date,
        remote_commit_hash: remote_hash,
        ahead_count: ahead,
        behind_count: behind,
        has_uncommitted,
        remote_url,
        default_branch,
    })
}

async fn run_git(repo_path: &str, args: &[&str]) -> Result<String, String> {
    let result = timeout(
        GIT_TIMEOUT,
        Command::new("git")
            .args([&["-C", repo_path], args].concat())
            .output(),
    )
    .await
    .map_err(|_| {
        format!(
            "git {:?} timed out after {}s",
            args.first(),
            GIT_TIMEOUT.as_secs()
        )
    })?
    .map_err(|e| e.to_string())?;

    if result.status.success() {
        Ok(String::from_utf8_lossy(&result.stdout).trim().to_string())
    } else {
        Err(String::from_utf8_lossy(&result.stderr).trim().to_string())
    }
}

async fn get_ahead_behind(path: &str, default_branch: &str) -> (i32, i32) {
    let output = run_git(
        path,
        &[
            "rev-list",
            "--left-right",
            "--count",
            &format!("HEAD...origin/{}", default_branch),
        ],
    )
    .await
    .unwrap_or_default();

    let parts: Vec<&str> = output.split('\t').collect();
    let ahead = parts.first().and_then(|s| s.parse().ok()).unwrap_or(0);
    let behind = parts.get(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    (ahead, behind)
}

async fn detect_default_branch(path: &str) -> String {
    if let Ok(head) = run_git(
        path,
        &["symbolic-ref", "refs/remotes/origin/HEAD", "--short"],
    )
    .await
    {
        return head.replace("origin/", "");
    }
    for branch in &["main", "master"] {
        if run_git(
            path,
            &["rev-parse", "--verify", &format!("origin/{}", branch)],
        )
        .await
        .is_ok()
        {
            return branch.to_string();
        }
    }
    "main".to_string()
}

fn parse_log_line(line: &str) -> (Option<String>, Option<String>, Option<String>) {
    if line.is_empty() {
        return (None, None, None);
    }
    let parts: Vec<&str> = line.splitn(3, '|').collect();
    (
        parts.first().map(|s| s.to_string()),
        parts.get(1).map(|s| s.to_string()),
        parts.get(2).map(|s| s.to_string()),
    )
}

#[tauri::command]
pub async fn count_repos_in_directory(path: String) -> Result<usize, String> {
    let dir = PathBuf::from(&path);
    if !tokio::fs::try_exists(&dir).await.unwrap_or(false) {
        return Err("Directory does not exist".into());
    }

    let mut count = 0;
    let mut entries = tokio::fs::read_dir(&dir).await.map_err(|e| e.to_string())?;
    while let Some(entry) = entries.next_entry().await.map_err(|e| e.to_string())? {
        if tokio::fs::try_exists(entry.path().join(".git"))
            .await
            .unwrap_or(false)
        {
            count += 1;
        }
    }
    Ok(count)
}
