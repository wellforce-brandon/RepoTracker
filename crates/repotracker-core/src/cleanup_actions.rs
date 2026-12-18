use std::path::Path;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::probe::{detect_default_branch, probe_branches_for_cleanup, probe_stashes, ProbeOptions};
use crate::probe_parse::{parse_stash_numstat, parse_status_v2_z};
use crate::probe_worktree::{classify_worktree_bucket, probe_worktrees};
use crate::process::{run_git, run_git_bytes, GitCommandOptions};
use crate::schema::WorkingTree;

const MAX_INSPECT_DIFF_BYTES: usize = 64 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct StashInspection {
    pub ref_name: String,
    pub sha: String,
    pub subject: String,
    pub stat: String,
    pub diff: String,
    pub diff_truncated: bool,
    pub files_changed: u32,
    pub insertions: u32,
    pub deletions: u32,
    pub files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DropStashOutcome {
    pub dropped: bool,
    pub ref_name: String,
    pub sha: String,
    pub remaining_stashes: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RemoveWorktreeOutcome {
    pub removed: bool,
    pub worktree_path: String,
    pub pruned_only: bool,
    pub branch_deleted: Option<String>,
    pub branch_delete_note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BatchWorktreeItemResult {
    pub worktree_path: String,
    pub status: String,
    pub branch_deleted: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BatchCleanupWorktreesOutcome {
    pub total: usize,
    pub removed_count: usize,
    pub skipped_count: usize,
    pub error_count: usize,
    pub results: Vec<BatchWorktreeItemResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DeleteBranchOutcome {
    pub deleted: bool,
    pub branch_name: String,
    pub message: String,
}

fn cleanup_git_opts(allow_safe_directory: bool) -> GitCommandOptions {
    GitCommandOptions {
        timeout: Duration::from_secs(30),
        allow_safe_directory,
    }
}

pub fn validate_stash_ref(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    let Some(rest) = trimmed.strip_prefix("stash@{") else {
        return Err(format!("Invalid stash ref '{trimmed}': expected stash@{{N}}."));
    };
    let Some(num) = rest.strip_suffix('}') else {
        return Err(format!("Invalid stash ref '{trimmed}': expected stash@{{N}}."));
    };
    if num.is_empty() || !num.chars().all(|c| c.is_ascii_digit()) {
        return Err(format!("Invalid stash ref '{trimmed}': expected numeric index."));
    }
    Ok(trimmed.to_string())
}

fn validate_expected_sha(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().to_ascii_lowercase();
    if trimmed.len() < 7
        || trimmed.len() > 64
        || !trimmed.chars().all(|c| c.is_ascii_hexdigit())
    {
        return Err("expected_sha must be a valid hex commit SHA (at least 7 characters).".to_string());
    }
    Ok(trimmed)
}

fn normalize_path_key(raw: &str) -> String {
    let normalized = raw.trim().replace('\\', "/");
    let trimmed = normalized.trim_end_matches('/');
    if cfg!(windows) {
        trimmed.to_ascii_lowercase()
    } else {
        trimmed.to_string()
    }
}

async fn run_stash_show(
    repo_path: &Path,
    stash_ref: &str,
    extra_args: &[&str],
    git_opts: &GitCommandOptions,
) -> Result<String, String> {
    let mut with_untracked = vec!["stash", "show", "--include-untracked"];
    with_untracked.extend_from_slice(extra_args);
    with_untracked.push(stash_ref);
    if let Ok(out) = run_git(repo_path, &with_untracked, git_opts).await {
        return Ok(out);
    }

    let mut fallback = vec!["stash", "show"];
    fallback.extend_from_slice(extra_args);
    fallback.push(stash_ref);
    run_git(repo_path, &fallback, git_opts).await
}

pub async fn inspect_stash(
    repo_path: &Path,
    stash_ref: &str,
    allow_safe_directory: bool,
) -> Result<StashInspection, String> {
    let valid_ref = validate_stash_ref(stash_ref)?;
    let git_opts = cleanup_git_opts(allow_safe_directory);

    let sha = run_git(
        repo_path,
        &["rev-parse", "--verify", &format!("{valid_ref}^{{commit}}")],
        &git_opts,
    )
    .await?
    .trim()
    .to_string();

    let subject = run_git(repo_path, &["log", "-1", "--format=%s", &valid_ref], &git_opts)
        .await
        .unwrap_or_default()
        .trim()
        .to_string();

    let numstat_raw = run_stash_show(repo_path, &valid_ref, &["--numstat"], &git_opts)
        .await
        .unwrap_or_default();
    let (files_changed, insertions, deletions, files) = parse_stash_numstat(&numstat_raw, 50);

    let stat = run_stash_show(repo_path, &valid_ref, &["--stat"], &git_opts)
        .await
        .unwrap_or_default();

    let diff_raw = run_stash_show(repo_path, &valid_ref, &["-p"], &git_opts)
        .await
        .unwrap_or_default();
    let (diff, diff_truncated) = truncate_utf8(&diff_raw, MAX_INSPECT_DIFF_BYTES);

    Ok(StashInspection {
        ref_name: valid_ref,
        sha,
        subject,
        stat,
        diff,
        diff_truncated,
        files_changed,
        insertions,
        deletions,
        files,
    })
}

pub async fn drop_stash(
    repo_path: &Path,
    stash_ref: &str,
    expected_sha: &str,
    allow_safe_directory: bool,
) -> Result<DropStashOutcome, String> {
    let valid_ref = validate_stash_ref(stash_ref)?;
    let expected = validate_expected_sha(expected_sha)?;
    let git_opts = cleanup_git_opts(allow_safe_directory);

    let actual = run_git(
        repo_path,
        &["rev-parse", "--verify", &format!("{valid_ref}^{{commit}}")],
        &git_opts,
    )
    .await?
    .trim()
    .to_ascii_lowercase();

    if !actual.starts_with(&expected) {
        return Err(format!(
            "Refusing to drop {valid_ref}: live commit SHA ({actual}) does not match expected ({expected}). Refresh stashes and try again."
        ));
    }

    run_git(repo_path, &["stash", "drop", &valid_ref], &git_opts).await?;
    let remaining = probe_stashes(repo_path, true, &git_opts).await.len();

    Ok(DropStashOutcome {
        dropped: true,
        ref_name: valid_ref,
        sha: actual,
        remaining_stashes: u32::try_from(remaining).unwrap_or(u32::MAX),
    })
}

async fn load_live_worktrees_and_default(
    repo_path: &Path,
    git_opts: &GitCommandOptions,
) -> Result<(String, Vec<crate::schema::BranchState>, Vec<crate::schema::WorktreeState>), String> {
    let status_bytes = run_git_bytes(
        repo_path,
        &["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all"],
        git_opts,
    )
    .await?;
    let status = parse_status_v2_z(&status_bytes);
    let wt_tree = WorkingTree {
        staged: status.staged,
        unstaged: status.unstaged,
        untracked: status.untracked,
        conflicted: status.conflicted,
        latest_dirty_mtime: None,
        plan_files: status.plan_files,
    };

    let default_branch = detect_default_branch(repo_path, git_opts).await;
    let branches = probe_branches_for_cleanup(repo_path, &default_branch, git_opts).await;
    let probe_opts = ProbeOptions {
        allow_safe_directory: git_opts.allow_safe_directory,
        ..ProbeOptions::default()
    };
    let worktrees = probe_worktrees(repo_path, &wt_tree, &branches, &probe_opts, git_opts).await;
    Ok((default_branch, branches, worktrees))
}

pub async fn remove_safe_worktree(
    repo_path: &Path,
    worktree_path: &str,
    delete_merged_branch_flag: bool,
    allow_safe_directory: bool,
) -> Result<RemoveWorktreeOutcome, String> {
    let target_key = normalize_path_key(worktree_path);
    if target_key.is_empty() {
        return Err("worktree_path must not be empty.".to_string());
    }
    let git_opts = cleanup_git_opts(allow_safe_directory);
    let (default_branch, _branches, worktrees) =
        load_live_worktrees_and_default(repo_path, &git_opts).await?;

    let Some(wt) = worktrees
        .iter()
        .find(|w| normalize_path_key(&w.path) == target_key)
    else {
        return Err(format!("Worktree not found in live git state: {worktree_path}"));
    };

    if wt.is_main {
        return Err("Refusing to remove the main worktree.".to_string());
    }
    if wt.locked {
        return Err("Refusing to remove a locked worktree.".to_string());
    }
    let dirty = wt.staged + wt.unstaged + wt.untracked + wt.conflicted;
    if dirty > 0 {
        return Err(format!(
            "Refusing to remove dirty worktree ({dirty} uncommitted or untracked item(s))."
        ));
    }

    let bucket = classify_worktree_bucket(wt);
    if bucket != "safe_to_remove" {
        return Err(format!(
            "Refusing to remove worktree: bucket is '{bucket}' (must be clean and merged into '{default_branch}', or prunable)."
        ));
    }

    let pruned_only = wt.prunable;
    if pruned_only {
        run_git(repo_path, &["worktree", "prune"], &git_opts).await?;
    } else {
        run_git(repo_path, &["worktree", "remove", &wt.path], &git_opts).await?;
    }

    let mut branch_deleted = None;
    let mut branch_delete_note = None;
    if delete_merged_branch_flag {
        if let Some(ref branch_name) = wt.branch {
            if branch_name != &default_branch {
                match run_git(repo_path, &["branch", "-d", branch_name], &git_opts).await {
                    Ok(_) => branch_deleted = Some(branch_name.clone()),
                    Err(err) => {
                        branch_delete_note = Some(format!(
                            "Worktree removed, but safe branch delete (-d) skipped for '{branch_name}': {err}"
                        ));
                    }
                }
            }
        }
    }

    Ok(RemoveWorktreeOutcome {
        removed: true,
        worktree_path: wt.path.clone(),
        pruned_only,
        branch_deleted,
        branch_delete_note,
    })
}

pub async fn batch_remove_safe_worktrees(
    repo_path: &Path,
    worktree_paths: &[String],
    delete_merged_branches: bool,
    allow_safe_directory: bool,
) -> BatchCleanupWorktreesOutcome {
    let mut results = Vec::with_capacity(worktree_paths.len());
    let mut removed_count = 0usize;
    let mut skipped_count = 0usize;
    let mut error_count = 0usize;

    for wt_path in worktree_paths {
        match remove_safe_worktree(
            repo_path,
            wt_path,
            delete_merged_branches,
            allow_safe_directory,
        )
        .await
        {
            Ok(outcome) => {
                removed_count += 1;
                let msg = if outcome.pruned_only {
                    "Pruned stale worktree".to_string()
                } else if let Some(ref b) = outcome.branch_deleted {
                    format!("Removed worktree and deleted merged branch '{b}'")
                } else {
                    outcome
                        .branch_delete_note
                        .unwrap_or_else(|| "Removed clean merged worktree".to_string())
                };
                results.push(BatchWorktreeItemResult {
                    worktree_path: outcome.worktree_path,
                    status: "removed".to_string(),
                    branch_deleted: outcome.branch_deleted,
                    message: msg,
                });
            }
            Err(err) => {
                if err.starts_with("Refusing to remove") {
                    skipped_count += 1;
                    results.push(BatchWorktreeItemResult {
                        worktree_path: wt_path.clone(),
                        status: "skipped".to_string(),
                        branch_deleted: None,
                        message: err,
                    });
                } else {
                    error_count += 1;
                    results.push(BatchWorktreeItemResult {
                        worktree_path: wt_path.clone(),
                        status: "error".to_string(),
                        branch_deleted: None,
                        message: err,
                    });
                }
            }
        }
    }

    BatchCleanupWorktreesOutcome {
        total: worktree_paths.len(),
        removed_count,
        skipped_count,
        error_count,
        results,
    }
}

pub async fn delete_merged_branch(
    repo_path: &Path,
    branch_name: &str,
    allow_safe_directory: bool,
) -> Result<DeleteBranchOutcome, String> {
    let clean = branch_name.trim();
    if clean.is_empty() || clean.starts_with('-') {
        return Err("Invalid branch name.".to_string());
    }
    let git_opts = cleanup_git_opts(allow_safe_directory);
    let (default_branch, branches, worktrees) =
        load_live_worktrees_and_default(repo_path, &git_opts).await?;

    if clean == default_branch {
        return Err(format!("Refusing to delete default branch '{default_branch}'."));
    }
    if worktrees
        .iter()
        .any(|w| w.branch.as_deref() == Some(clean))
    {
        return Err(format!(
            "Refusing to delete branch '{clean}': it is currently checked out in a worktree."
        ));
    }
    let Some(branch) = branches.iter().find(|b| b.name == clean) else {
        return Err(format!("Branch '{clean}' not found."));
    };
    if !branch.merged {
        return Err(format!(
            "Refusing to delete branch '{clean}': not verified as merged into '{default_branch}'."
        ));
    }

    run_git(repo_path, &["branch", "-d", clean], &git_opts).await?;
    Ok(DeleteBranchOutcome {
        deleted: true,
        branch_name: clean.to_string(),
        message: format!("Deleted merged branch '{clean}'"),
    })
}

fn truncate_utf8(input: &str, max_bytes: usize) -> (String, bool) {
    if input.len() <= max_bytes {
        return (input.to_string(), false);
    }
    let mut end = max_bytes;
    while end > 0 && !input.is_char_boundary(end) {
        end -= 1;
    }
    (input[..end].to_string(), true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_stash_ref_and_sha() {
        assert_eq!(validate_stash_ref("stash@{0}").unwrap(), "stash@{0}");
        assert_eq!(validate_stash_ref("stash@{12}").unwrap(), "stash@{12}");
        assert!(validate_stash_ref("HEAD").is_err());
        assert!(validate_stash_ref("stash@{0}; rm -rf").is_err());
        assert!(validate_expected_sha("abcdef1").is_ok());
        assert!(validate_expected_sha("abc").is_err());
        assert!(validate_expected_sha("not-hex!").is_err());
    }
}
