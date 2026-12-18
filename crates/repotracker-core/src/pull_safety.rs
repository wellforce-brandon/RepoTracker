use std::collections::HashSet;
use std::path::Path;
use std::time::Duration;

use crate::probe::{detect_default_branch, probe_default_vs_origin, probe_stashes};
use crate::probe_parse::{parse_last_commit, parse_status_v2_z, ParsedStatus};
use crate::process::{run_git, run_git_bytes, run_git_output, GitCommandOptions};
use crate::schema::{CommitInfo, PullSafetyReport, PullSafetyVerdict};

pub const MAX_REPORT_FILES: usize = 50;
pub const MAX_INCOMING_COMMITS: usize = 10;

fn normalize_rel_path(path: &str) -> String {
    let slash = path.replace('\\', "/");
    let clean = slash.trim_start_matches("./");
    if cfg!(windows) {
        clean.to_ascii_lowercase()
    } else {
        clean.to_string()
    }
}

pub fn parse_nul_paths(bytes: &[u8]) -> Vec<String> {
    let mut paths: Vec<String> = bytes
        .split(|&b| b == b'\0')
        .filter(|tok| !tok.is_empty())
        .map(|tok| String::from_utf8_lossy(tok).replace('\\', "/"))
        .collect();
    paths.sort();
    paths.dedup();
    paths
}

pub fn parse_merge_tree_conflicts(stdout: &[u8]) -> Vec<String> {
    let mut tokens = stdout.split(|&b| b == b'\0');
    // Token 0 is the write-tree OID; conflict filenames follow until the first empty NUL token.
    if tokens.next().is_none() {
        return Vec::new();
    }
    let mut conflicts = Vec::new();
    for tok in tokens {
        if tok.is_empty() {
            break;
        }
        conflicts.push(String::from_utf8_lossy(tok).replace('\\', "/"));
    }
    conflicts.sort();
    conflicts.dedup();
    conflicts
}

pub fn find_overlapping_paths(local_paths: &[String], incoming_paths: &[String]) -> Vec<String> {
    if local_paths.is_empty() || incoming_paths.is_empty() {
        return Vec::new();
    }
    let incoming_set: HashSet<String> = incoming_paths
        .iter()
        .map(|p| normalize_rel_path(p))
        .collect();
    let mut overlaps = Vec::new();
    for local in local_paths {
        if incoming_set.contains(&normalize_rel_path(local)) {
            overlaps.push(local.clone());
        }
    }
    overlaps.sort();
    overlaps.dedup();
    overlaps
}

pub fn truncate_paths(paths: &[String], max: usize) -> (Vec<String>, bool) {
    if paths.len() <= max {
        (paths.to_vec(), false)
    } else {
        (paths[..max].to_vec(), true)
    }
}

#[allow(clippy::too_many_arguments)]
pub fn evaluate_pull_safety_verdict(
    target_ref: Option<&str>,
    default_branch: &str,
    current_branch: Option<&str>,
    detached: bool,
    behind: u32,
    ahead: u32,
    staged_paths: &[String],
    unstaged_paths: &[String],
    untracked_paths: &[String],
    conflicted_paths: &[String],
    overlapping_local_files: &[String],
    merge_tree_conflicts: &[String],
) -> (PullSafetyVerdict, bool, String) {
    let Some(target) = target_ref else {
        return (
            PullSafetyVerdict::NoRemoteTarget,
            false,
            format!("Remote tracking ref origin/{default_branch} was not found locally."),
        );
    };

    if detached || current_branch != Some(default_branch) {
        let active = if detached {
            "detached HEAD".to_string()
        } else {
            current_branch.unwrap_or("unknown").to_string()
        };
        return (
            PullSafetyVerdict::NotOnDefaultBranch,
            false,
            format!("Checked out on '{active}' instead of default branch '{default_branch}'."),
        );
    }

    if behind == 0 && ahead == 0 {
        return (
            PullSafetyVerdict::UpToDate,
            false,
            format!("{default_branch} is up to date with {target}."),
        );
    }

    if ahead > 0 {
        return (
            PullSafetyVerdict::DivergedUnpushed,
            false,
            format!("{default_branch} has {ahead} unpushed local commit(s) ahead of {target}."),
        );
    }

    if !conflicted_paths.is_empty() || !merge_tree_conflicts.is_empty() {
        let n = conflicted_paths.len().max(merge_tree_conflicts.len());
        return (
            PullSafetyVerdict::BlockedConflict,
            false,
            format!("In-memory merge against {target} detected {n} conflict(s)."),
        );
    }

    if !overlapping_local_files.is_empty() {
        return (
            PullSafetyVerdict::BlockedCollision,
            false,
            format!(
                "{} local file(s) collide with incoming changes from {target}.",
                overlapping_local_files.len()
            ),
        );
    }

    if !staged_paths.is_empty() || !unstaged_paths.is_empty() {
        let dirty_tracked = staged_paths.len() + unstaged_paths.len();
        return (
            PullSafetyVerdict::NeedsStashNonOverlapping,
            false,
            format!(
                "{dirty_tracked} modified tracked file(s) exist cleanly outside incoming {target} changes; review or stash before pulling."
            ),
        );
    }

    let reason = if untracked_paths.is_empty() {
        format!("{default_branch} is {behind} commit(s) behind {target} with a clean working tree; safe to fast-forward.")
    } else {
        format!(
            "{default_branch} is {behind} commit(s) behind {target}; {} untracked local file(s) do not collide with incoming changes, safe to fast-forward.",
            untracked_paths.len()
        )
    };
    (PullSafetyVerdict::SafeFastForward, true, reason)
}

async fn probe_incoming_commits(
    repo_path: &Path,
    range: &str,
    redact_subjects: bool,
    git_opts: &GitCommandOptions,
) -> Vec<CommitInfo> {
    let limit = MAX_INCOMING_COMMITS.to_string();
    let Ok(bytes) = run_git_bytes(
        repo_path,
        &["log", "-n", &limit, "--format=%H%x00%ct%x00%s%x1e", range],
        git_opts,
    )
    .await
    else {
        return Vec::new();
    };

    bytes
        .split(|&b| b == 0x1e)
        .filter(|rec| !rec.is_empty())
        .filter_map(|rec| {
            let trimmed = String::from_utf8_lossy(rec);
            let clean = trimmed.trim_start_matches(['\r', '\n']);
            parse_last_commit(clean.as_bytes(), redact_subjects)
        })
        .collect()
}

async fn probe_merge_tree_conflicts(
    repo_path: &Path,
    remote_ref: &str,
    git_opts: &GitCommandOptions,
) -> Vec<String> {
    let Ok(output) = run_git_output(
        repo_path,
        &["merge-tree", "--write-tree", "--name-only", "-z", "HEAD", remote_ref],
        git_opts,
    )
    .await
    else {
        return Vec::new();
    };

    if output.status.code() == Some(1) {
        parse_merge_tree_conflicts(&output.stdout)
    } else {
        Vec::new()
    }
}

#[allow(clippy::too_many_arguments)]
pub async fn analyze_pull_safety(
    repo_path: &Path,
    status: &ParsedStatus,
    default_branch: &str,
    remote_url: Option<&str>,
    default_ahead_origin: Option<u32>,
    default_behind_origin: Option<u32>,
    stash_count: u32,
    redact_subjects: bool,
    git_opts: &GitCommandOptions,
) -> PullSafetyReport {
    let remote_ref = format!("origin/{default_branch}");
    let target_exists = remote_url.is_some()
        && default_ahead_origin.is_some()
        && default_behind_origin.is_some();
    let target_ref = target_exists.then_some(remote_ref.as_str());

    let ahead = default_ahead_origin.unwrap_or(status.ahead);
    let behind = default_behind_origin.unwrap_or(status.behind);
    let on_default = !status.detached && status.current_branch.as_deref() == Some(default_branch);

    let (incoming_all, incoming_commits, merge_tree_conflicts) =
        if target_exists && on_default && behind > 0 {
            let range = format!("HEAD..{remote_ref}");
            let diff_args = ["diff", "--name-only", "-z", &range];
            let (diff_bytes, commits, conflicts) = tokio::join!(
                run_git_bytes(repo_path, &diff_args, git_opts),
                probe_incoming_commits(repo_path, &range, redact_subjects, git_opts),
                probe_merge_tree_conflicts(repo_path, &remote_ref, git_opts),
            );
            let paths = diff_bytes.map(|b| parse_nul_paths(&b)).unwrap_or_default();
            (paths, commits, conflicts)
        } else {
            (Vec::new(), Vec::new(), Vec::new())
        };

    // Intersect across all local dirty + untracked paths before truncating display lists.
    let mut all_local_paths = Vec::with_capacity(
        status.staged_paths.len()
            + status.unstaged_paths.len()
            + status.untracked_paths.len()
            + status.conflicted_paths.len(),
    );
    all_local_paths.extend(status.staged_paths.iter().cloned());
    all_local_paths.extend(status.unstaged_paths.iter().cloned());
    all_local_paths.extend(status.untracked_paths.iter().cloned());
    all_local_paths.extend(status.conflicted_paths.iter().cloned());
    let all_overlaps = find_overlapping_paths(&all_local_paths, &incoming_all);

    let (verdict, safe_to_ff, reason) = evaluate_pull_safety_verdict(
        target_ref,
        default_branch,
        status.current_branch.as_deref(),
        status.detached,
        behind,
        ahead,
        &status.staged_paths,
        &status.unstaged_paths,
        &status.untracked_paths,
        &status.conflicted_paths,
        &all_overlaps,
        &merge_tree_conflicts,
    );

    let (local_staged_files, staged_trunc) = truncate_paths(&status.staged_paths, MAX_REPORT_FILES);
    let (local_modified_files, mod_trunc) =
        truncate_paths(&status.unstaged_paths, MAX_REPORT_FILES);
    let (local_untracked_files, untrack_trunc) =
        truncate_paths(&status.untracked_paths, MAX_REPORT_FILES);
    let (incoming_files, incoming_files_truncated) =
        truncate_paths(&incoming_all, MAX_REPORT_FILES);
    let (overlapping_local_files, _) = truncate_paths(&all_overlaps, MAX_REPORT_FILES);
    let (capped_conflicts, _) = truncate_paths(&merge_tree_conflicts, MAX_REPORT_FILES);

    PullSafetyReport {
        target_ref: target_ref.map(str::to_string),
        verdict,
        safe_to_ff,
        reason,
        behind_count: behind,
        ahead_count: ahead,
        local_staged_files,
        local_modified_files,
        local_untracked_files,
        local_files_truncated: staged_trunc || mod_trunc || untrack_trunc,
        incoming_files,
        incoming_files_truncated,
        incoming_commits,
        overlapping_local_files,
        merge_tree_conflicts: capped_conflicts,
        stash_count,
    }
}

pub async fn review_repo_pull_safety(
    repo_path: &Path,
    fetch: bool,
    redact_subjects: bool,
    allow_safe_directory: bool,
) -> Result<PullSafetyReport, String> {
    let git_opts = GitCommandOptions {
        timeout: Duration::from_secs(10),
        allow_safe_directory,
    };
    if fetch {
        let fetch_opts = GitCommandOptions {
            timeout: Duration::from_secs(30),
            allow_safe_directory,
        };
        let _ = run_git(repo_path, &["fetch", "--quiet"], &fetch_opts).await;
    }

    let remote_url = run_git(repo_path, &["remote", "get-url", "origin"], &git_opts)
        .await
        .ok()
        .map(|u| u.trim().to_string())
        .filter(|u| !u.is_empty());

    let status_bytes = run_git_bytes(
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
    .await?;
    let status = parse_status_v2_z(&status_bytes);
    let default_branch = detect_default_branch(repo_path, &git_opts).await;
    let (default_ahead_origin, default_behind_origin) =
        probe_default_vs_origin(repo_path, &default_branch, &git_opts).await;
    let stashes = probe_stashes(repo_path, redact_subjects, &git_opts).await;

    Ok(analyze_pull_safety(
        repo_path,
        &status,
        &default_branch,
        remote_url.as_deref(),
        default_ahead_origin,
        default_behind_origin,
        u32::try_from(stashes.len()).unwrap_or(u32::MAX),
        redact_subjects,
        &git_opts,
    )
    .await)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_merge_tree_conflicts_until_double_nul() {
        let raw = b"0123456789abcdef\0src/app.ts\0README.md\0\0CONFLICT (content): Merge conflict in src/app.ts\0";
        assert_eq!(
            parse_merge_tree_conflicts(raw),
            vec!["README.md".to_string(), "src/app.ts".to_string()]
        );
    }

    #[test]
    fn finds_overlapping_paths_across_slashes() {
        let local = vec![r"src\main.rs".to_string(), "notes.md".to_string()];
        let incoming = vec!["src/main.rs".to_string(), "Cargo.toml".to_string()];
        assert_eq!(
            find_overlapping_paths(&local, &incoming),
            vec![r"src\main.rs".to_string()]
        );
    }

    #[test]
    fn verdict_precedence_protects_local_work() {
        let (v, ok, _) = evaluate_pull_safety_verdict(
            Some("origin/main"),
            "main",
            Some("main"),
            false,
            3,
            0,
            &[],
            &[],
            &["scratch.md".to_string()],
            &[],
            &[],
            &[],
        );
        assert_eq!(v, PullSafetyVerdict::SafeFastForward);
        assert!(ok);

        let (v, ok, _) = evaluate_pull_safety_verdict(
            Some("origin/main"),
            "main",
            Some("main"),
            false,
            3,
            0,
            &[],
            &[],
            &["scratch.md".to_string()],
            &[],
            &["scratch.md".to_string()],
            &[],
        );
        assert_eq!(v, PullSafetyVerdict::BlockedCollision);
        assert!(!ok);

        let (v, ok, _) = evaluate_pull_safety_verdict(
            Some("origin/main"),
            "main",
            Some("main"),
            false,
            3,
            0,
            &[],
            &["src/lib.rs".to_string()],
            &[],
            &[],
            &[],
            &[],
        );
        assert_eq!(v, PullSafetyVerdict::NeedsStashNonOverlapping);
        assert!(!ok);

        let (v, ok, _) = evaluate_pull_safety_verdict(
            Some("origin/main"),
            "main",
            Some("main"),
            false,
            2,
            1,
            &[],
            &[],
            &[],
            &[],
            &[],
            &[],
        );
        assert_eq!(v, PullSafetyVerdict::DivergedUnpushed);
        assert!(!ok);
    }
}
