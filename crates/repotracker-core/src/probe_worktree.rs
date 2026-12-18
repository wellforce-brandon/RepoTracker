use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::Semaphore;
use tokio::task::JoinSet;

use crate::probe::ProbeOptions;
use crate::probe_parse::{
    parse_worktree_list_porcelain, parse_worktree_status_v1_z, RawWorktree,
};
use crate::process::{run_git, run_git_bytes, GitCommandOptions};
use crate::schema::{BranchState, WorkingTree, WorktreeState};

pub async fn probe_worktrees(
    repo_path: &Path,
    main_wt_tree: &WorkingTree,
    branches: &[BranchState],
    opts: &ProbeOptions,
    git_opts: &GitCommandOptions,
) -> Vec<WorktreeState> {
    let Ok(output) = run_git(repo_path, &["worktree", "list", "--porcelain"], git_opts).await
    else {
        return Vec::new();
    };

    let raw_wts = parse_worktree_list_porcelain(&output);
    if raw_wts.is_empty() {
        return Vec::new();
    }

    let branch_map: HashMap<&str, &BranchState> =
        branches.iter().map(|b| (b.name.as_str(), b)).collect();

    let detached_shas: Vec<String> = raw_wts
        .iter()
        .filter(|w| w.branch.is_none())
        .filter_map(|w| w.head.clone())
        .collect();
    let detached_times = batch_commit_timestamps(repo_path, &detached_shas, git_opts).await;

    let mut states: Vec<WorktreeState> = raw_wts
        .into_iter()
        .enumerate()
        .map(|(idx, raw)| {
            build_initial_wt_state(idx, raw, main_wt_tree, &branch_map, &detached_times)
        })
        .collect();

    probe_secondary_worktree_statuses(&mut states, opts, git_opts).await;
    states
}

fn build_initial_wt_state(
    idx: usize,
    raw: RawWorktree,
    main_wt_tree: &WorkingTree,
    branch_map: &HashMap<&str, &BranchState>,
    detached_times: &HashMap<String, i64>,
) -> WorktreeState {
    let is_main = idx == 0;
    let branch_info = raw.branch.as_deref().and_then(|b| branch_map.get(b).copied());
    let last_commit_at = branch_info
        .map(|b| b.last_commit_at)
        .or_else(|| raw.head.as_ref().and_then(|h| detached_times.get(h).copied()));
    let merged_into_default = branch_info.map(|b| b.merged);
    let ahead_of_default = branch_info.map(|b| b.ahead_default);
    let agent_kind = if is_main {
        None
    } else {
        detect_agent_kind(raw.branch.as_deref(), &raw.path)
    };

    if is_main {
        WorktreeState {
            path: raw.path,
            branch: raw.branch,
            head: raw.head,
            is_main: true,
            locked: raw.locked,
            prunable: raw.prunable,
            staged: main_wt_tree.staged,
            unstaged: main_wt_tree.unstaged,
            untracked: main_wt_tree.untracked,
            conflicted: main_wt_tree.conflicted,
            status_skipped: false,
            last_commit_at,
            merged_into_default,
            ahead_of_default,
            agent_kind,
        }
    } else {
        WorktreeState {
            path: raw.path,
            branch: raw.branch,
            head: raw.head,
            is_main: false,
            locked: raw.locked,
            prunable: raw.prunable,
            staged: 0,
            unstaged: 0,
            untracked: 0,
            conflicted: 0,
            status_skipped: raw.prunable || raw.bare,
            last_commit_at,
            merged_into_default,
            ahead_of_default,
            agent_kind,
        }
    }
}

pub fn detect_agent_kind(branch: Option<&str>, path: &str) -> Option<String> {
    if let Some(b) = branch {
        let lower = b.trim().to_ascii_lowercase();
        if lower.starts_with("claude/") || lower.starts_with("claude-") {
            return Some("claude".to_string());
        }
        if lower.starts_with("codex/") || lower.starts_with("codex-") {
            return Some("codex".to_string());
        }
        if lower.starts_with("agent/") || lower.starts_with("agent-") {
            return Some("agent".to_string());
        }
    }
    let norm = path.replace('\\', "/").to_ascii_lowercase();
    if norm.contains("/.claude/worktrees/") || norm.contains("/claude-") {
        return Some("claude".to_string());
    }
    if norm.contains("/.codex/") || norm.contains("/codex-") {
        return Some("codex".to_string());
    }
    if norm.contains("/agent-") {
        return Some("agent".to_string());
    }
    None
}

pub fn classify_worktree_bucket(wt: &WorktreeState) -> &'static str {
    if wt.is_main {
        return "main";
    }
    let dirty = wt.staged + wt.unstaged + wt.untracked + wt.conflicted;
    if dirty > 0 {
        return "dirty";
    }
    if wt.prunable || (wt.merged_into_default == Some(true) && !wt.locked && !wt.status_skipped) {
        return "safe_to_remove";
    }
    if wt.ahead_of_default.unwrap_or(0) > 0 || wt.merged_into_default == Some(false) {
        return "unique_commits";
    }
    "other"
}

async fn batch_commit_timestamps(
    repo_path: &Path,
    shas: &[String],
    opts: &GitCommandOptions,
) -> HashMap<String, i64> {
    let mut out = HashMap::new();
    if shas.is_empty() {
        return out;
    }

    for chunk in shas.chunks(100) {
        let mut args = vec!["log", "--no-walk", "--format=%H%x00%ct"];
        for sha in chunk {
            args.push(sha.as_str());
        }
        if let Ok(text) = run_git(repo_path, &args, opts).await {
            for line in text.lines() {
                if let Some((sha, ts_str)) = line.trim().split_once('\0') {
                    if let Ok(ts) = ts_str.parse::<i64>() {
                        out.insert(sha.to_string(), ts);
                    }
                }
            }
        }
    }
    out
}

async fn probe_secondary_worktree_statuses(
    states: &mut [WorktreeState],
    opts: &ProbeOptions,
    git_opts: &GitCommandOptions,
) {
    let start = Instant::now();
    let sem = Arc::new(Semaphore::new(opts.worktree_concurrency.max(1)));
    let mut set = JoinSet::new();
    let mut scheduled = 0usize;

    for (idx, wt) in states.iter_mut().enumerate() {
        if wt.is_main || wt.status_skipped {
            continue;
        }
        if scheduled >= opts.max_worktree_probes || start.elapsed() >= opts.worktree_budget {
            wt.status_skipped = true;
            continue;
        }
        let wt_path = PathBuf::from(&wt.path);
        if !tokio::fs::try_exists(&wt_path).await.unwrap_or(false) {
            wt.status_skipped = true;
            continue;
        }

        scheduled += 1;
        let permit = sem.clone().acquire_owned().await;
        let opts_owned = git_opts.clone();
        set.spawn(async move {
            let _permit = permit;
            let bytes = run_git_bytes(
                &wt_path,
                &["status", "--porcelain=v1", "-z", "--untracked-files=normal"],
                &opts_owned,
            )
            .await;
            (idx, bytes)
        });
    }

    let remaining = opts.worktree_budget.saturating_sub(start.elapsed());
    let collect_fut = async {
        while let Some(res) = set.join_next().await {
            if let Ok((idx, outcome)) = res {
                match outcome {
                    Ok(bytes) => {
                        let (s, u, un, c) = parse_worktree_status_v1_z(&bytes);
                        if let Some(wt) = states.get_mut(idx) {
                            wt.staged = s;
                            wt.unstaged = u;
                            wt.untracked = un;
                            wt.conflicted = c;
                            wt.status_skipped = false;
                        }
                    }
                    Err(_) => {
                        if let Some(wt) = states.get_mut(idx) {
                            wt.status_skipped = true;
                        }
                    }
                }
            }
        }
    };

    if tokio::time::timeout(remaining, collect_fut).await.is_err() {
        set.abort_all();
        for wt in states.iter_mut().filter(|w| !w.is_main) {
            if wt.staged == 0 && wt.unstaged == 0 && wt.untracked == 0 && wt.conflicted == 0 {
                wt.status_skipped = true;
            }
        }
    }
}
