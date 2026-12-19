use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Arc;
use std::time::{Duration, UNIX_EPOCH};
use tokio::sync::Semaphore;
use tokio::task::JoinSet;

use crate::config::DEFAULT_PLAN_MAX_PER_REPO;
use crate::prep_scan::{scan_repo_for_prep, to_prep_summary};
use crate::probe_parse::{
    parse_for_each_ref_basic, parse_for_each_ref_with_ab, parse_last_commit, parse_space_pair,
    parse_stash_list, parse_stash_numstat, parse_status_v2_z,
};
use crate::probe_plans::{probe_changelog, probe_plans, PlanProbeConfig};
use crate::probe_worktree::probe_worktrees;
use crate::process::{run_git, run_git_bytes, GitCommandOptions};
use crate::pull_safety::analyze_pull_safety;
use crate::remote::build_repo_key_with_aliases;
use crate::repo_config::{
    load_repo_config, resolve_effective_plan_settings, RepoPlanOverride, PLAN_PARSER_VERSION,
};
use crate::schema::{BranchState, CommitInfo, RepoState, StashEntry, WorkingTree};

const MAX_DIRTY_MTIME_CHECKS: usize = 200;
const MAX_STASH_STAT_PROBES: usize = 20;
const MAX_STASH_FILES_PREVIEW: usize = 15;

#[derive(Debug, Clone)]
pub struct ProbeOptions {
    pub fetch: bool,
    pub auto_fetch_repos: Vec<String>,
    pub auto_fetch_interval_secs: u64,
    pub redact_subjects: bool,
    pub redacted_repos: Vec<String>,
    pub allow_safe_directory: bool,
    pub git_supports_ahead_behind: bool,
    pub force_rev_list_fallback: bool,
    pub worktree_concurrency: usize,
    pub worktree_budget: Duration,
    pub max_worktree_probes: usize,
    pub plan_max_per_repo: usize,
    pub plan_globs: Vec<String>,
    pub repo_plan_globs: BTreeMap<String, Vec<String>>,
    pub repo_overrides: BTreeMap<String, RepoPlanOverride>,
    pub repo_aliases: BTreeMap<String, String>,
    pub personal_owners: Vec<String>,
}

impl Default for ProbeOptions {
    fn default() -> Self {
        Self {
            fetch: false,
            auto_fetch_repos: Vec::new(),
            auto_fetch_interval_secs: 24 * 3600,
            redact_subjects: false,
            redacted_repos: Vec::new(),
            allow_safe_directory: false,
            git_supports_ahead_behind: true,
            force_rev_list_fallback: false,
            worktree_concurrency: 8,
            worktree_budget: Duration::from_secs(25),
            max_worktree_probes: 250,
            plan_max_per_repo: DEFAULT_PLAN_MAX_PER_REPO,
            plan_globs: Vec::new(),
            repo_plan_globs: BTreeMap::new(),
            repo_overrides: BTreeMap::new(),
            repo_aliases: BTreeMap::new(),
            personal_owners: Vec::new(),
        }
    }
}

pub async fn probe_repo(repo_path: &Path, machine_id: &str, opts: &ProbeOptions) -> RepoState {
    let name = repo_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| repo_path.display().to_string());
    let path_str = repo_path.display().to_string();

    let git_opts = GitCommandOptions {
        timeout: Duration::from_secs(10),
        allow_safe_directory: opts.allow_safe_directory,
    };

    let remote_url = run_git(repo_path, &["remote", "get-url", "origin"], &git_opts)
        .await
        .ok()
        .map(|u| u.trim().to_string())
        .filter(|u| !u.is_empty());
    let repo_key =
        build_repo_key_with_aliases(remote_url.as_deref(), machine_id, repo_path, &opts.repo_aliases);
    let should_redact = opts.redact_subjects
        || opts.redacted_repos.iter().any(|entry| {
            let trimmed = entry.trim();
            !trimmed.is_empty()
                && (trimmed.eq_ignore_ascii_case(&repo_key) || trimmed.eq_ignore_ascii_case(&name))
        });

    let should_auto_fetch = !opts.fetch
        && remote_url.is_some()
        && opts.auto_fetch_interval_secs > 0
        && opts.auto_fetch_repos.iter().any(|entry| {
            let trimmed = entry.trim();
            !trimmed.is_empty()
                && (trimmed.eq_ignore_ascii_case(&repo_key) || trimmed.eq_ignore_ascii_case(&name))
        })
        && is_auto_fetch_due(repo_path, opts.auto_fetch_interval_secs).await;

    if opts.fetch || should_auto_fetch {
        let fetch_opts = GitCommandOptions {
            timeout: Duration::from_secs(30),
            allow_safe_directory: opts.allow_safe_directory,
        };
        let _ = run_git(repo_path, &["fetch", "--quiet"], &fetch_opts).await;
    }

    let status_bytes = match run_git_bytes(
        repo_path,
        &[
            "status",
            "--porcelain=v2",
            "--branch",
            "-z",
            "--untracked-files=all",
        ],
        &git_opts,
    )
    .await
    {
        Ok(bytes) => bytes,
        Err(err) => {
            return error_repo_state(repo_key, name, path_str, remote_url, err);
        }
    };

    let status = parse_status_v2_z(&status_bytes);
    let latest_dirty_mtime = compute_latest_dirty_mtime(repo_path, &status.dirty_paths).await;
    let working_tree = WorkingTree {
        staged: status.staged,
        unstaged: status.unstaged,
        untracked: status.untracked,
        conflicted: status.conflicted,
        latest_dirty_mtime,
        plan_files: status.plan_files.clone(),
    };

    let default_branch = detect_default_branch(repo_path, &git_opts).await;
    let (default_ahead_origin, default_behind_origin) =
        probe_default_vs_origin(repo_path, &default_branch, &git_opts).await;

    let last_commit = probe_last_commit(repo_path, should_redact, &git_opts).await;
    let last_fetch_at = read_fetch_head_mtime(repo_path).await;
    let stashes = probe_stashes(repo_path, should_redact, &git_opts).await;

    let use_ahead_behind_format =
        opts.git_supports_ahead_behind && !opts.force_rev_list_fallback;
    let branches = probe_branches(
        repo_path,
        &default_branch,
        use_ahead_behind_format,
        &git_opts,
    )
    .await;

    let worktrees =
        probe_worktrees(repo_path, &working_tree, &branches, opts, &git_opts).await;
    let legacy_globs = opts
        .repo_plan_globs
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(&repo_key) || k.eq_ignore_ascii_case(&name))
        .map(|(_, v)| v.as_slice());
    let app_ov = opts
        .repo_overrides
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(&repo_key) || k.eq_ignore_ascii_case(&name))
        .map(|(_, v)| v);
    let repo_cfg = load_repo_config(repo_path);
    let eff = resolve_effective_plan_settings(
        repo_cfg.as_ref(),
        app_ov,
        legacy_globs,
        &opts.plan_globs,
    );
    let plan_cfg = PlanProbeConfig {
        max_plans_per_repo: opts.plan_max_per_repo,
        plan_globs: eff.plan_globs,
        plan_ignores: eff.plan_ignores,
        counts_only: eff.counts_only || eff.local_only,
    };
    let (plans, plans_truncated) =
        probe_plans(repo_path, &worktrees, should_redact, &plan_cfg, &git_opts).await;
    let (changelog_versions, changelog_titles) = probe_changelog(repo_path, should_redact).await;
    let recent_commits = probe_recent_commits(repo_path, should_redact, &git_opts).await;
    let is_dirty = working_tree.staged + working_tree.unstaged + working_tree.untracked + working_tree.conflicted > 0;
    let prep_report = scan_repo_for_prep(
        repo_path,
        &repo_key,
        &name,
        remote_url.as_deref(),
        is_dirty,
        status.detached,
        app_ov,
        &opts.personal_owners,
    );
    let prep_summary = Some(to_prep_summary(&prep_report));
    let pull_safety = analyze_pull_safety(
        repo_path,
        &status,
        &default_branch,
        remote_url.as_deref(),
        default_ahead_origin,
        default_behind_origin,
        u32::try_from(stashes.len()).unwrap_or(u32::MAX),
        should_redact,
        &git_opts,
    )
    .await;

    RepoState {
        repo_key,
        name,
        path: path_str,
        remote_url,
        current_branch: status.current_branch,
        detached: status.detached,
        default_branch,
        upstream: status.upstream,
        ahead: status.ahead,
        behind: status.behind,
        default_behind_origin,
        default_ahead_origin,
        last_commit,
        last_fetch_at,
        working_tree,
        worktrees,
        stashes,
        branches,
        plans,
        plans_truncated,
        changelog_versions,
        changelog_titles,
        recent_commits,
        prep_summary,
        plan_parser_version: PLAN_PARSER_VERSION,
        pull_safety: Some(pull_safety),
        error: None,
    }
}

fn error_repo_state(
    repo_key: String,
    name: String,
    path: String,
    remote_url: Option<String>,
    err: String,
) -> RepoState {
    RepoState {
        repo_key,
        name,
        path,
        remote_url,
        current_branch: None,
        detached: false,
        default_branch: "main".to_string(),
        upstream: None,
        ahead: 0,
        behind: 0,
        default_behind_origin: None,
        default_ahead_origin: None,
        last_commit: None,
        last_fetch_at: None,
        working_tree: WorkingTree::default(),
        worktrees: Vec::new(),
        stashes: Vec::new(),
        branches: Vec::new(),
        plans: Vec::new(),
        plans_truncated: false,
        changelog_versions: Vec::new(),
        changelog_titles: Vec::new(),
        recent_commits: Vec::new(),
        prep_summary: None,
        plan_parser_version: PLAN_PARSER_VERSION,
        pull_safety: None,
        error: Some(err),
    }
}

async fn compute_latest_dirty_mtime(repo_path: &Path, dirty_paths: &[String]) -> Option<i64> {
    let mut max_ts: Option<i64> = None;
    for rel in dirty_paths.iter().take(MAX_DIRTY_MTIME_CHECKS) {
        let full = repo_path.join(rel);
        let Ok(meta) = tokio::fs::symlink_metadata(&full).await else {
            continue;
        };
        let Ok(modified) = meta.modified() else {
            continue;
        };
        if let Ok(dur) = modified.duration_since(UNIX_EPOCH) {
            let secs = dur.as_secs() as i64;
            max_ts = Some(max_ts.map_or(secs, |cur| cur.max(secs)));
        }
    }
    max_ts
}

pub(crate) async fn detect_default_branch(repo_path: &Path, opts: &GitCommandOptions) -> String {
    if let Ok(head) = run_git(
        repo_path,
        &["symbolic-ref", "refs/remotes/origin/HEAD", "--short"],
        opts,
    )
    .await
    {
        let trimmed = head.trim();
        let short = trimmed.strip_prefix("origin/").unwrap_or(trimmed);
        if !short.is_empty() {
            return short.to_string();
        }
    }

    for candidate in [
        "refs/remotes/origin/main",
        "refs/remotes/origin/master",
        "refs/heads/main",
        "refs/heads/master",
    ] {
        if run_git(repo_path, &["rev-parse", "--verify", "--quiet", candidate], opts)
            .await
            .is_ok()
        {
            return candidate
                .rsplit('/')
                .next()
                .unwrap_or("main")
                .to_string();
        }
    }

    "main".to_string()
}

pub(crate) async fn probe_default_vs_origin(
    repo_path: &Path,
    default_branch: &str,
    opts: &GitCommandOptions,
) -> (Option<u32>, Option<u32>) {
    let local_ref = format!("refs/heads/{default_branch}");
    let remote_ref = format!("refs/remotes/origin/{default_branch}");
    let local_ok = run_git(repo_path, &["rev-parse", "--verify", "--quiet", &local_ref], opts)
        .await
        .is_ok();
    let remote_ok = run_git(repo_path, &["rev-parse", "--verify", "--quiet", &remote_ref], opts)
        .await
        .is_ok();

    if !local_ok || !remote_ok {
        return (None, None);
    }

    let range = format!("{local_ref}...{remote_ref}");
    if let Ok(out) = run_git(repo_path, &["rev-list", "--left-right", "--count", &range], opts).await
    {
        let (ahead, behind) = parse_space_pair(&out);
        (Some(ahead), Some(behind))
    } else {
        (None, None)
    }
}

async fn probe_last_commit(
    repo_path: &Path,
    redact_subjects: bool,
    opts: &GitCommandOptions,
) -> Option<CommitInfo> {
    let bytes = run_git_bytes(repo_path, &["log", "-1", "--format=%H%x00%ct%x00%s"], opts)
        .await
        .ok()?;
    parse_last_commit(&bytes, redact_subjects)
}

async fn probe_recent_commits(
    repo_path: &Path,
    redact_subjects: bool,
    opts: &GitCommandOptions,
) -> Vec<CommitInfo> {
    if redact_subjects {
        return Vec::new();
    }
    let Ok(bytes) = run_git_bytes(
        repo_path,
        &["log", "-n", "40", "--format=%H%x00%ct%x00%s%x1e"],
        opts,
    )
    .await
    else {
        return Vec::new();
    };
    let text = String::from_utf8_lossy(&bytes);
    let mut out = Vec::new();
    for rec in text.split('\x1e') {
        let trimmed = rec.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.splitn(3, '\0');
        let Some(sha) = parts.next().map(str::trim).filter(|s| !s.is_empty()) else {
            continue;
        };
        let committed_at = parts
            .next()
            .and_then(|s| s.trim().parse::<i64>().ok())
            .unwrap_or(0);
        let subject = parts
            .next()
            .map(|s| s.trim().chars().take(160).collect::<String>())
            .filter(|s| !s.is_empty());
        out.push(CommitInfo {
            sha: sha.to_string(),
            committed_at,
            subject,
        });
    }
    out
}

async fn read_fetch_head_mtime(repo_path: &Path) -> Option<i64> {
    let fetch_head = repo_path.join(".git").join("FETCH_HEAD");
    let meta = tokio::fs::metadata(fetch_head).await.ok()?;
    let modified = meta.modified().ok()?;
    let dur = modified.duration_since(UNIX_EPOCH).ok()?;
    Some(dur.as_secs() as i64)
}

async fn is_auto_fetch_due(repo_path: &Path, interval_secs: u64) -> bool {
    let now_secs = std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    match read_fetch_head_mtime(repo_path).await {
        Some(last_ts) if last_ts > 0 => now_secs.saturating_sub(last_ts) as u64 >= interval_secs,
        _ => true,
    }
}

pub(crate) async fn probe_stashes(
    repo_path: &Path,
    redact_subjects: bool,
    opts: &GitCommandOptions,
) -> Vec<StashEntry> {
    let mut entries = match run_git_bytes(
        repo_path,
        &["stash", "list", "--format=%gd%x00%ct%x00%H%x00%s"],
        opts,
    )
    .await
    {
        Ok(bytes) => parse_stash_list(&bytes, redact_subjects),
        Err(_) => return Vec::new(),
    };

    for entry in entries.iter_mut().take(MAX_STASH_STAT_PROBES) {
        let numstat = match run_git(
            repo_path,
            &["stash", "show", "--numstat", "--include-untracked", &entry.ref_name],
            opts,
        )
        .await
        {
            Ok(out) => Some(out),
            Err(_) => run_git(repo_path, &["stash", "show", "--numstat", &entry.ref_name], opts)
                .await
                .ok(),
        };
        if let Some(raw) = numstat {
            let (files_changed, insertions, deletions, files) =
                parse_stash_numstat(&raw, MAX_STASH_FILES_PREVIEW);
            entry.files_changed = Some(files_changed);
            entry.insertions = Some(insertions);
            entry.deletions = Some(deletions);
            entry.files = if redact_subjects { Vec::new() } else { files };
        }
    }

    entries
}

pub(crate) async fn probe_branches_for_cleanup(
    repo_path: &Path,
    default_branch: &str,
    opts: &GitCommandOptions,
) -> Vec<BranchState> {
    probe_branches(repo_path, default_branch, false, opts).await
}

async fn resolve_comparison_base(
    repo_path: &Path,
    default_branch: &str,
    opts: &GitCommandOptions,
) -> Option<String> {
    let remote_ref = format!("refs/remotes/origin/{default_branch}");
    if run_git(repo_path, &["rev-parse", "--verify", "--quiet", &remote_ref], opts)
        .await
        .is_ok()
    {
        return Some(format!("origin/{default_branch}"));
    }
    let local_ref = format!("refs/heads/{default_branch}");
    if run_git(repo_path, &["rev-parse", "--verify", "--quiet", &local_ref], opts)
        .await
        .is_ok()
    {
        return Some(default_branch.to_string());
    }
    None
}

async fn probe_branches(
    repo_path: &Path,
    default_branch: &str,
    use_ahead_behind_format: bool,
    opts: &GitCommandOptions,
) -> Vec<BranchState> {
    let base_ref = resolve_comparison_base(repo_path, default_branch, opts).await;
    let has_base = base_ref.is_some();

    if use_ahead_behind_format {
        if let Some(ref base) = base_ref {
            let fmt = format!(
                "%(refname:short)%00%(upstream:short)%00%(upstream:track)%00%(ahead-behind:{base})%00%(committerdate:unix)"
            );
            if let Ok(bytes) =
                run_git_bytes(repo_path, &["for-each-ref", "refs/heads", "--format", &fmt], opts)
                    .await
            {
                return parse_for_each_ref_with_ab(&bytes, default_branch, true);
            }
        }
    }

    let Ok(bytes) = run_git_bytes(
        repo_path,
        &[
            "for-each-ref",
            "refs/heads",
            "--format",
            "%(refname:short)%00%(upstream:short)%00%(upstream:track)%00%(committerdate:unix)",
        ],
        opts,
    )
    .await
    else {
        return Vec::new();
    };

    let mut branches = parse_for_each_ref_basic(&bytes);
    if !has_base {
        return branches;
    }

    let base = base_ref.unwrap_or_default();
    let sem = Arc::new(Semaphore::new(8));
    let mut set = JoinSet::new();

    for (idx, branch) in branches.iter().enumerate() {
        let permit = sem.clone().acquire_owned().await;
        let path_owned = repo_path.to_path_buf();
        let branch_ref = format!("refs/heads/{}", branch.name);
        let range = format!("{branch_ref}...{base}");
        let opts_owned = opts.clone();
        set.spawn(async move {
            let _permit = permit;
            let res = run_git(
                &path_owned,
                &["rev-list", "--left-right", "--count", &range],
                &opts_owned,
            )
            .await
            .ok()
            .map(|out| parse_space_pair(&out));
            (idx, res)
        });
    }

    while let Some(res) = set.join_next().await {
        if let Ok((idx, Some((ahead, behind)))) = res {
            if let Some(b) = branches.get_mut(idx) {
                b.ahead_default = ahead;
                b.behind_default = behind;
                b.merged = b.name != default_branch && ahead == 0;
            }
        }
    }

    branches
}
