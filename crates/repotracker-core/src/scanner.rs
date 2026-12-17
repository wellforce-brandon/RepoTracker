use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tokio::sync::Semaphore;
use tokio::task::JoinSet;
use uuid::Uuid;

use crate::discovery::{discover_repos, DEFAULT_MAX_DEPTH};
use crate::probe::{probe_repo, ProbeOptions};
use crate::process::detect_git_version;
use crate::remote::slugify_machine_id;
use crate::schema::{MachineInfo, RepoState, Snapshot, SNAPSHOT_SCHEMA_VERSION};

#[derive(Debug, Clone)]
pub struct ScanRequest {
    pub roots: Vec<PathBuf>,
    pub single_repo: Option<PathBuf>,
    pub excluded: Vec<String>,
    pub max_depth: usize,
    pub machine_id: String,
    pub display_name: String,
    pub probe: ProbeOptions,
    pub concurrency: usize,
}

impl Default for ScanRequest {
    fn default() -> Self {
        let host = hostname::get()
            .ok()
            .and_then(|s| s.into_string().ok())
            .unwrap_or_else(|| "unknown-machine".to_string());
        let machine_id = slugify_machine_id(&host);
        Self {
            roots: Vec::new(),
            single_repo: None,
            excluded: Vec::new(),
            max_depth: DEFAULT_MAX_DEPTH,
            machine_id,
            display_name: host,
            probe: ProbeOptions::default(),
            concurrency: 8,
        }
    }
}

pub async fn run_scan(mut req: ScanRequest) -> Snapshot {
    let started = Instant::now();
    let scanned_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    let git_ver_info = detect_git_version().await;
    let git_version = git_ver_info.as_ref().map(|(_, _, _, s)| s.clone());
    let supports_ab = git_ver_info
        .as_ref()
        .is_some_and(|(maj, min, _, _)| (*maj, *min) >= (2, 41));
    req.probe.git_supports_ahead_behind = supports_ab;

    let repo_paths = if let Some(single) = req.single_repo.take() {
        vec![single]
    } else {
        discover_repos(&req.roots, &req.excluded, req.max_depth).await
    };

    let sem = Arc::new(Semaphore::new(req.concurrency.max(1)));
    let mut set = JoinSet::new();

    for path in repo_paths {
        let permit = sem.clone().acquire_owned().await;
        let machine_id = req.machine_id.clone();
        let probe_opts = req.probe.clone();
        set.spawn(async move {
            let _permit = permit;
            probe_repo(&path, &machine_id, &probe_opts).await
        });
    }

    let mut repos: Vec<RepoState> = Vec::new();
    while let Some(res) = set.join_next().await {
        if let Ok(state) = res {
            repos.push(state);
        }
    }

    repos.sort_by(|a, b| {
        a.name
            .to_ascii_lowercase()
            .cmp(&b.name.to_ascii_lowercase())
            .then_with(|| a.path.cmp(&b.path))
    });

    let repo_count = repos.len();
    let error_count = repos.iter().filter(|r| r.error.is_some()).count();
    let duration_ms = started.elapsed().as_millis() as u64;

    Snapshot {
        schema_version: SNAPSHOT_SCHEMA_VERSION,
        snapshot_id: Uuid::new_v4().to_string(),
        machine: MachineInfo {
            machine_id: req.machine_id,
            display_name: req.display_name,
            os: std::env::consts::OS.to_string(),
            git_version,
            app_version: env!("CARGO_PKG_VERSION").to_string(),
        },
        scanned_at,
        duration_ms,
        repo_count,
        error_count,
        repos,
    }
}
