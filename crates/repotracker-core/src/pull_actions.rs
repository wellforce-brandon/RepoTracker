use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::process::{run_git, run_git_bytes, GitCommandOptions};
use crate::pull_safety::review_repo_pull_safety;
use crate::schema::{PullSafetyReport, PullSafetyVerdict};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SafePullOutcome {
    pub pulled: bool,
    pub action: String,
    pub target_ref: String,
    pub target_sha: String,
    pub stash_label: Option<String>,
    pub before_verdict: PullSafetyVerdict,
    pub after_report: PullSafetyReport,
}

fn unix_now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn action_git_opts(allow_safe_directory: bool) -> GitCommandOptions {
    GitCommandOptions {
        timeout: Duration::from_secs(30),
        allow_safe_directory,
    }
}

async fn resolve_target_sha(
    repo_path: &Path,
    target_ref: &str,
    git_opts: &GitCommandOptions,
) -> Result<String, String> {
    let spec = format!("{target_ref}^{{commit}}");
    let sha = run_git(repo_path, &["rev-parse", "--verify", &spec], git_opts)
        .await?
        .trim()
        .to_string();
    if sha.is_empty() {
        return Err(format!("Failed to resolve commit SHA for {target_ref}."));
    }
    Ok(sha)
}

async fn latest_stash_top(
    repo_path: &Path,
    git_opts: &GitCommandOptions,
) -> Result<Option<(String, String)>, String> {
    let bytes = run_git_bytes(
        repo_path,
        &["stash", "list", "-n", "1", "--format=%H%x00%s"],
        git_opts,
    )
    .await?;
    let trimmed = String::from_utf8_lossy(&bytes);
    let line = trimmed.trim();
    if line.is_empty() {
        return Ok(None);
    }
    let mut parts = line.splitn(2, '\0');
    let sha = parts.next().unwrap_or("").trim().to_string();
    let subject = parts.next().unwrap_or("").trim().to_string();
    if sha.is_empty() {
        Ok(None)
    } else {
        Ok(Some((sha, subject)))
    }
}

fn validate_clean_ff_preconditions(before: &PullSafetyReport) -> Result<String, String> {
    if before.verdict != PullSafetyVerdict::SafeFastForward || !before.safe_to_ff {
        return Err(format!(
            "Refusing fast-forward pull: verdict is {:?} ({})",
            before.verdict, before.reason
        ));
    }
    if before.ahead_count != 0
        || before.behind_count == 0
        || !before.overlapping_local_files.is_empty()
        || !before.merge_tree_conflicts.is_empty()
    {
        return Err(
            "Refusing fast-forward pull: repository preconditions no longer match a clean fast-forward."
                .to_string(),
        );
    }
    before
        .target_ref
        .clone()
        .ok_or_else(|| "No remote tracking target available for fast-forward.".to_string())
}

fn validate_stash_ff_preconditions(before: &PullSafetyReport) -> Result<String, String> {
    if before.verdict != PullSafetyVerdict::NeedsStashNonOverlapping {
        return Err(format!(
            "Refusing stash-and-pull: verdict is {:?} ({})",
            before.verdict, before.reason
        ));
    }
    if before.ahead_count != 0
        || before.behind_count == 0
        || !before.overlapping_local_files.is_empty()
        || !before.merge_tree_conflicts.is_empty()
    {
        return Err(
            "Refusing stash-and-pull: repository preconditions no longer allow a clean stash fast-forward."
                .to_string(),
        );
    }
    before
        .target_ref
        .clone()
        .ok_or_else(|| "No remote tracking target available for fast-forward.".to_string())
}

/// Fast-forwards the checked-out default branch strictly to the reviewed remote ref.
/// Re-runs pull safety analysis immediately beforehand and refuses any dirty tracked state,
/// unpushed commits, collisions, or conflicts.
pub async fn safe_fast_forward_repo(
    repo_path: &Path,
    redact_subjects: bool,
    allow_safe_directory: bool,
) -> Result<SafePullOutcome, String> {
    let before = review_repo_pull_safety(repo_path, false, false, allow_safe_directory).await?;
    let target_ref = validate_clean_ff_preconditions(&before)?;

    let git_opts = action_git_opts(allow_safe_directory);
    let target_sha = resolve_target_sha(repo_path, &target_ref, &git_opts).await?;
    run_git(repo_path, &["merge", "--ff-only", &target_sha], &git_opts).await?;

    let after_report =
        review_repo_pull_safety(repo_path, false, redact_subjects, allow_safe_directory).await?;

    Ok(SafePullOutcome {
        pulled: true,
        action: "fast_forward".to_string(),
        target_ref,
        target_sha,
        stash_label: None,
        before_verdict: before.verdict,
        after_report,
    })
}

/// Saves non-overlapping local tracked and untracked changes into a labeled git stash
/// (without dropping or auto-popping it), then fast-forwards to the reviewed remote ref.
pub async fn safe_stash_and_fast_forward_repo(
    repo_path: &Path,
    redact_subjects: bool,
    allow_safe_directory: bool,
) -> Result<SafePullOutcome, String> {
    let before = review_repo_pull_safety(repo_path, false, false, allow_safe_directory).await?;
    let target_ref = validate_stash_ff_preconditions(&before)?;

    let git_opts = action_git_opts(allow_safe_directory);
    let target_sha = resolve_target_sha(repo_path, &target_ref, &git_opts).await?;
    let label = format!("repotracker-pre-pull-{}", unix_now_secs());
    let before_top_sha = latest_stash_top(repo_path, &git_opts)
        .await?
        .map(|(sha, _)| sha);

    run_git(
        repo_path,
        &["stash", "push", "--include-untracked", "-m", &label],
        &git_opts,
    )
    .await?;

    let after_top = latest_stash_top(repo_path, &git_opts).await?;
    let Some((after_sha, after_subject)) = after_top else {
        return Err(
            "Safety stash did not create a stash entry; fast-forward pull aborted.".to_string(),
        );
    };
    if before_top_sha.as_deref() == Some(after_sha.as_str()) || !after_subject.contains(&label) {
        return Err(
            "Safety stash did not produce the expected stash@{0} entry; pull aborted without changing HEAD."
                .to_string(),
        );
    }

    if let Err(err) = run_git(repo_path, &["merge", "--ff-only", &target_sha], &git_opts).await {
        return Err(format!(
            "Fast-forward after stashing failed ({err}). Your local changes are safely preserved in stash@{{0}} ({label})."
        ));
    }

    let after_report =
        review_repo_pull_safety(repo_path, false, redact_subjects, allow_safe_directory).await?;

    Ok(SafePullOutcome {
        pulled: true,
        action: "stash_and_fast_forward".to_string(),
        target_ref,
        target_sha,
        stash_label: Some(label),
        before_verdict: before.verdict,
        after_report,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BatchPullItemResult {
    pub path: String,
    pub name: String,
    pub status: String,
    pub verdict: Option<PullSafetyVerdict>,
    pub target_ref: Option<String>,
    pub target_sha: Option<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BatchSafePullSummary {
    pub total: usize,
    pub pulled_count: usize,
    pub skipped_count: usize,
    pub error_count: usize,
    pub results: Vec<BatchPullItemResult>,
}

/// Re-checks a single repo and runs strict `--ff-only` only when it is cleanly fast-forwardable.
/// Never stashes, resets, cleans, or alters any dirty, colliding, conflicted, or diverged repo.
pub async fn process_single_batch_ff_repo(
    repo_path: &Path,
    redact_subjects: bool,
    allow_safe_directory: bool,
) -> BatchPullItemResult {
    let path = repo_path.display().to_string();
    let name = repo_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| path.clone());

    let before = match review_repo_pull_safety(repo_path, false, false, allow_safe_directory).await {
        Ok(report) => report,
        Err(err) => {
            return BatchPullItemResult {
                path,
                name,
                status: "error".to_string(),
                verdict: None,
                target_ref: None,
                target_sha: None,
                message: err,
            };
        }
    };

    let eligible = before.verdict == PullSafetyVerdict::SafeFastForward
        && before.safe_to_ff
        && before.ahead_count == 0
        && before.behind_count > 0
        && before.overlapping_local_files.is_empty()
        && before.merge_tree_conflicts.is_empty();

    if !eligible {
        return BatchPullItemResult {
            path,
            name,
            status: "skipped".to_string(),
            verdict: Some(before.verdict),
            target_ref: before.target_ref,
            target_sha: None,
            message: before.reason,
        };
    }

    match safe_fast_forward_repo(repo_path, redact_subjects, allow_safe_directory).await {
        Ok(outcome) => {
            let short_sha = &outcome.target_sha[..7.min(outcome.target_sha.len())];
            let message = format!("Fast-forwarded to {} ({short_sha})", outcome.target_ref);
            BatchPullItemResult {
                path,
                name,
                status: "pulled".to_string(),
                verdict: Some(outcome.after_report.verdict),
                target_ref: Some(outcome.target_ref),
                target_sha: Some(outcome.target_sha),
                message,
            }
        }
        Err(err) => BatchPullItemResult {
            path,
            name,
            status: "error".to_string(),
            verdict: Some(before.verdict),
            target_ref: before.target_ref,
            target_sha: None,
            message: err,
        },
    }
}

pub async fn batch_safe_fast_forward_repos(
    repo_paths: &[PathBuf],
    redact_subjects: bool,
    allow_safe_directory: bool,
) -> BatchSafePullSummary {
    let mut results = Vec::with_capacity(repo_paths.len());
    let mut pulled_count = 0usize;
    let mut skipped_count = 0usize;
    let mut error_count = 0usize;

    for path in repo_paths {
        let item = process_single_batch_ff_repo(path, redact_subjects, allow_safe_directory).await;
        match item.status.as_str() {
            "pulled" => pulled_count += 1,
            "skipped" => skipped_count += 1,
            _ => error_count += 1,
        }
        results.push(item);
    }

    BatchSafePullSummary {
        total: repo_paths.len(),
        pulled_count,
        skipped_count,
        error_count,
        results,
    }
}
