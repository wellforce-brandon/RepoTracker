use super::process::hidden_command;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::Emitter;
use tokio::sync::Semaphore;
use tokio::task::JoinSet;
use tokio::time::{timeout, Duration};

const GIT_TIMEOUT: Duration = Duration::from_secs(15);
const SCAN_CONCURRENCY: usize = 8;

fn normalize_path_key(raw: &str) -> String {
    raw.trim()
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_lowercase()
}

fn is_windows_style_path(raw: &str) -> bool {
    let trimmed = raw.trim();
    let bytes = trimmed.as_bytes();
    let has_drive = bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && (bytes[2] == b'\\' || bytes[2] == b'/');
    has_drive || trimmed.starts_with("\\\\") || trimmed.contains('\\')
}

fn normalize_dedup_key(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let forward = trimmed.replace('\\', "/");
    let stripped = if forward.len() > 1
        && !(forward.len() == 3 && forward.as_bytes()[1] == b':' && forward.ends_with('/'))
    {
        forward.trim_end_matches('/')
    } else {
        forward.as_str()
    };
    if cfg!(windows) || is_windows_style_path(trimmed) {
        stripped.to_lowercase()
    } else {
        stripped.to_string()
    }
}

fn deduplicate_and_filter_paths(paths: Vec<PathBuf>, excluded: &[String]) -> Vec<PathBuf> {
    let excluded_set: HashSet<String> = excluded
        .iter()
        .map(|item| normalize_dedup_key(item))
        .filter(|item| !item.is_empty())
        .collect();
    let mut seen_paths: HashSet<String> = HashSet::new();
    let mut filtered = Vec::with_capacity(paths.len());
    for path in paths {
        let key = normalize_dedup_key(&path.display().to_string());
        if excluded_set.contains(&key) {
            continue;
        }
        if seen_paths.insert(key) {
            filtered.push(path);
        }
    }
    filtered
}

fn emit_repo_status(
    app: &tauri::AppHandle,
    path_str: &str,
    name: &str,
    status: &str,
    error_message: Option<String>,
    index: usize,
    total: usize,
) {
    let _ = app.emit(
        "sync:repo_status",
        &SyncRepoStatusPayload {
            path: path_str.to_string(),
            name: name.to_string(),
            status: status.to_string(),
            error_message,
            index,
            total,
        },
    );
}

async fn process_discovered_repo(
    app: tauri::AppHandle,
    path: PathBuf,
    index: usize,
    total: usize,
    skip_fetch: bool,
) -> (usize, Option<LocalRepoInfo>, bool) {
    let path_str = path.display().to_string();
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();

    if skip_fetch {
        emit_repo_status(&app, &path_str, &name, "checking", None, index, total);
        return match scan_single_local_repo(&path, false).await {
            Ok(info) => {
                emit_repo_status(&app, &path_str, &name, "skipped", None, index, total);
                (index, Some(info), true)
            }
            Err(e) => {
                emit_repo_status(&app, &path_str, &name, "error", Some(e), index, total);
                (index, None, false)
            }
        };
    }

    emit_repo_status(&app, &path_str, &name, "fetching", None, index, total);
    // A failed fetch (offline, auth, no remote) still leaves usable local state,
    // so keep the repo and report the fetch error instead of dropping it.
    let fetch_error = run_git(&path_str, &["fetch", "--quiet"]).await.err();

    emit_repo_status(&app, &path_str, &name, "checking", None, index, total);
    match scan_single_local_repo(&path, false).await {
        Ok(info) => match fetch_error {
            Some(e) => {
                emit_repo_status(
                    &app,
                    &path_str,
                    &name,
                    "error",
                    Some(format!("fetch failed, showing local status: {}", e)),
                    index,
                    total,
                );
                (index, Some(info), false)
            }
            None => {
                emit_repo_status(&app, &path_str, &name, "complete", None, index, total);
                (index, Some(info), true)
            }
        },
        Err(e) => {
            emit_repo_status(&app, &path_str, &name, "error", Some(e), index, total);
            (index, None, false)
        }
    }
}

#[derive(serde::Serialize, Clone)]
struct RepoEntry {
    path: String,
    name: String,
}

#[derive(serde::Serialize, Clone)]
struct SyncDiscoveredPayload {
    repos: Vec<RepoEntry>,
    total: usize,
}

#[derive(serde::Serialize, Clone)]
struct SyncRepoStatusPayload {
    path: String,
    name: String,
    status: String,
    error_message: Option<String>,
    index: usize,
    total: usize,
}

#[derive(serde::Serialize, Clone)]
struct SyncCompletePayload {
    total: usize,
    success_count: usize,
    error_count: usize,
}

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
pub async fn scan_directories_sequential(
    app: tauri::AppHandle,
    directories: Vec<String>,
    excluded: Option<Vec<String>>,
    skip_fetch_paths: Option<Vec<String>>,
) -> Result<Vec<LocalRepoInfo>, String> {
    let excluded_list = excluded.unwrap_or_default();
    // Phase 1: discover all repo paths
    let mut discovered_paths: Vec<PathBuf> = Vec::new();
    let mut seen_dirs: HashSet<String> = HashSet::new();

    for dir in &directories {
        let dir_key = normalize_dedup_key(dir);
        if dir_key.is_empty() || !seen_dirs.insert(dir_key) {
            continue;
        }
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
                discovered_paths.push(entry_path);
            }
        }
    }

    let mut repo_paths = deduplicate_and_filter_paths(discovered_paths, &excluded_list);

    repo_paths.sort_by_key(|p| {
        p.file_name()
            .map(|n| n.to_string_lossy().to_lowercase())
            .unwrap_or_default()
    });

    // Emit discovered list
    let total = repo_paths.len();
    let entries: Vec<RepoEntry> = repo_paths
        .iter()
        .map(|p| RepoEntry {
            path: p.display().to_string(),
            name: p
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default(),
        })
        .collect();
    let _ = app.emit(
        "sync:discovered",
        &SyncDiscoveredPayload {
            repos: entries,
            total,
        },
    );

    // Phase 2: scan repos concurrently (up to SCAN_CONCURRENCY)
    let skip_fetch_set: Arc<HashSet<String>> = Arc::new(
        skip_fetch_paths
            .unwrap_or_default()
            .into_iter()
            .map(|p| normalize_path_key(&p))
            .collect(),
    );

    let semaphore = Arc::new(Semaphore::new(SCAN_CONCURRENCY));
    let mut join_set = JoinSet::new();

    for (index, path) in repo_paths.into_iter().enumerate() {
        let app_handle = app.clone();
        let sem = Arc::clone(&semaphore);
        let skip_set = Arc::clone(&skip_fetch_set);
        let skip_fetch = skip_set.contains(&normalize_path_key(&path.display().to_string()));

        join_set.spawn(async move {
            let Ok(_permit) = sem.acquire_owned().await else {
                return (index, None, false);
            };
            process_discovered_repo(app_handle, path, index, total, skip_fetch).await
        });
    }

    let mut ordered_results: Vec<(usize, LocalRepoInfo)> = Vec::with_capacity(total);
    let mut success_count: usize = 0;
    let mut error_count: usize = 0;

    while let Some(joined) = join_set.join_next().await {
        match joined {
            Ok((index, maybe_info, ok)) => {
                if let Some(info) = maybe_info {
                    ordered_results.push((index, info));
                }
                if ok {
                    success_count += 1;
                } else {
                    error_count += 1;
                }
            }
            Err(_) => {
                error_count += 1;
            }
        }
    }

    ordered_results.sort_by_key(|(idx, _)| *idx);
    let repos: Vec<LocalRepoInfo> = ordered_results.into_iter().map(|(_, info)| info).collect();

    let _ = app.emit(
        "sync:complete",
        &SyncCompletePayload {
            total,
            success_count,
            error_count,
        },
    );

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
        hidden_command("git")
            .env("GIT_TERMINAL_PROMPT", "0")
            .env("GIT_OPTIONAL_LOCKS", "0")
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

#[derive(serde::Serialize)]
pub struct LocalRepoEntry {
    pub name: String,
    pub remote_url: Option<String>,
}

#[tauri::command]
pub async fn list_repos_with_remotes(path: String) -> Result<Vec<LocalRepoEntry>, String> {
    let dir = PathBuf::from(&path);
    if !tokio::fs::try_exists(&dir).await.unwrap_or(false) {
        return Err("Directory does not exist".into());
    }

    let mut repos = Vec::new();
    let mut entries = tokio::fs::read_dir(&dir).await.map_err(|e| e.to_string())?;
    while let Some(entry) = entries.next_entry().await.map_err(|e| e.to_string())? {
        let entry_path = entry.path();
        if tokio::fs::try_exists(entry_path.join(".git"))
            .await
            .unwrap_or(false)
        {
            let name = entry_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            let path_str = entry_path.display().to_string();
            let remote_url = run_git(&path_str, &["remote", "get-url", "origin"])
                .await
                .ok()
                .map(|u| u.trim().to_string());
            repos.push(LocalRepoEntry { name, remote_url });
        }
    }
    repos.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(repos)
}

#[cfg(test)]
mod tests {
    use super::{deduplicate_and_filter_paths, normalize_dedup_key, normalize_path_key};
    use std::path::PathBuf;

    #[test]
    fn normalize_path_key_normalizes_separators_trailing_slashes_and_case() {
        assert_eq!(
            normalize_path_key(r"  C:\Github\RepoTracker\\ "),
            "c:/github/repotracker"
        );
        assert_eq!(
            normalize_path_key("/home/Brandon/Repos/RepoTracker/"),
            "/home/brandon/repos/repotracker"
        );
    }

    #[test]
    fn deduplicate_and_filter_paths_handles_windows_casing_and_exclusions() {
        let input = vec![
            PathBuf::from(r"C:\Github\ll-g"),
            PathBuf::from(r"C:\Github\LL-G"),
            PathBuf::from(r"c:/github/ll-g/"),
            PathBuf::from(r"C:\Github\ExcludedRepo"),
            PathBuf::from(r"C:\Github\RepoTracker"),
        ];
        let excluded = vec![r"c:\github\excludedrepo\".to_string()];
        let out = deduplicate_and_filter_paths(input, &excluded);
        assert_eq!(
            out,
            vec![
                PathBuf::from(r"C:\Github\ll-g"),
                PathBuf::from(r"C:\Github\RepoTracker"),
            ]
        );
    }

    #[test]
    fn normalize_dedup_key_preserves_posix_case_on_unix() {
        #[cfg(not(windows))]
        {
            assert_eq!(normalize_dedup_key("/home/brandon/Repos/ll-g/"), "/home/brandon/Repos/ll-g");
            assert_ne!(
                normalize_dedup_key("/home/brandon/Repos/ll-g"),
                normalize_dedup_key("/home/brandon/Repos/LL-G")
            );
        }
        assert_eq!(normalize_dedup_key(r"C:\Github\LL-G\"), "c:/github/ll-g");
    }
}
