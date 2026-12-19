use std::fmt::Write as _;

use crate::handoff_fs::{
    build_handoff_filename, sanitize_handoff_dir, DEFAULT_HANDOFF_DIR,
};
pub use crate::handoff_fs::{
    save_repo_handoff_file, utc_today_ymd, SavedHandoffFile,
};
use crate::schema::{BranchState, PullSafetyVerdict, RepoState, WorktreeState};

pub struct HandoffContext<'a> {
    pub machine_id: &'a str,
    pub machine_name: &'a str,
    pub machine_os: &'a str,
    pub is_remote: bool,
    pub handoff_dir: &'a str,
    pub date_ymd: &'a str,
}

fn verdict_label(verdict: PullSafetyVerdict) -> &'static str {
    match verdict {
        PullSafetyVerdict::UpToDate => "Up to date",
        PullSafetyVerdict::SafeFastForward => "Safe to fast-forward",
        PullSafetyVerdict::NeedsStashNonOverlapping => "Needs stash before pull",
        PullSafetyVerdict::BlockedCollision => "Blocked: local file collision",
        PullSafetyVerdict::BlockedConflict => "Blocked: merge conflict",
        PullSafetyVerdict::DivergedUnpushed => "Diverged: unpushed commits",
        PullSafetyVerdict::NotOnDefaultBranch => "On feature branch",
        PullSafetyVerdict::NoRemoteTarget => "No remote target",
        PullSafetyVerdict::Unknown => "Pull safety unknown",
    }
}

fn push_capped_list(out: &mut String, heading: &str, items: &[String], cap: usize) {
    if items.is_empty() {
        return;
    }
    let _ = writeln!(out, "\n### {heading} ({})\n", items.len());
    for item in items.iter().take(cap) {
        let _ = writeln!(out, "- `{item}`");
    }
    if items.len() > cap {
        let _ = writeln!(out, "- ...and {} more", items.len() - cap);
    }
}

fn playbook_steps(verdict: PullSafetyVerdict, default_branch: &str) -> Vec<String> {
    match verdict {
        PullSafetyVerdict::BlockedCollision => vec![
            format!("Run `git status` and inspect each colliding file against `origin/{default_branch}` (`git diff origin/{default_branch} -- <path>` or compare file contents for untracked files)."),
            "Categorize every colliding file as: identical to remote, stale duplicate, or unique local work that must be kept.".to_string(),
            format!("Present the categorization and ask the user before moving, backing up, merging, or deleting any file; only pull `origin/{default_branch}` once collisions are cleared."),
        ],
        PullSafetyVerdict::BlockedConflict => vec![
            "Inspect each simulated merge conflict file and check local uncommitted changes with `git status` and `git diff`.".to_string(),
            "Propose a safety branch or labeled stash before attempting any merge or rebase.".to_string(),
            "Explain the conflict plan and wait for confirmation before editing files or finalizing the merge.".to_string(),
        ],
        PullSafetyVerdict::NeedsStashNonOverlapping => vec![
            "Run `git status` and `git diff` to inspect every modified tracked file and review any loose plan files or untracked files.".to_string(),
            "Ask the user whether to commit the tracked edits on a branch, keep them aside, or run a labeled `git stash push --include-untracked -m \"pre-pull-review\"`.".to_string(),
            format!("After confirmation and clean status, run `git fetch origin && git merge --ff-only origin/{default_branch}`. Keep all stashes intact until the user reviews them."),
        ],
        PullSafetyVerdict::DivergedUnpushed => vec![
            format!("Inspect unpushed local commits (`git log --oneline origin/{default_branch}..HEAD`) and incoming remote commits (`git log --oneline HEAD..origin/{default_branch}`)."),
            "Check whether local commits belong on a backup/feature branch or PR rather than directly on the default branch.".to_string(),
            "Present options (backup branch, rebase, merge, or push to PR) and wait for approval before rewriting history.".to_string(),
        ],
        PullSafetyVerdict::NotOnDefaultBranch => vec![
            "Inspect uncommitted changes and unpushed commits on the currently checked-out branch.".to_string(),
            format!("Note that `origin/{default_branch}` can be fetched safely without switching branches (`git fetch origin {default_branch}:{default_branch}` only when clean/fast-forwardable)."),
            format!("Confirm with the user whether to stay on this branch or finish/stash work before switching to `{default_branch}`."),
        ],
        PullSafetyVerdict::SafeFastForward => vec![
            "Confirm `git status` is still clean (non-overlapping untracked files remain untouched).".to_string(),
            format!("Run `git fetch origin && git merge --ff-only origin/{default_branch}`."),
            "If loose plan files, stashes, or idle worktrees are listed below, offer a read-only triage plan without running cleanup commands.".to_string(),
        ],
        PullSafetyVerdict::UpToDate
        | PullSafetyVerdict::NoRemoteTarget
        | PullSafetyVerdict::Unknown => vec![
            "Audit uncommitted changes, loose plan files, stashes, unmerged branches, and idle/prunable worktrees read-only.".to_string(),
            "Group findings into safe-to-keep, needs-review, and cleanup candidates with exact commands for the user to approve.".to_string(),
            "Do not delete branches, drop stashes, or prune worktrees until explicitly approved.".to_string(),
        ],
    }
}

fn format_worktrees_section(out: &mut String, worktrees: &[WorktreeState]) {
    if worktrees.is_empty() {
        return;
    }
    let dirty = worktrees
        .iter()
        .filter(|w| w.staged + w.unstaged + w.untracked + w.conflicted > 0)
        .count();
    let prunable = worktrees.iter().filter(|w| w.prunable).count();
    let merged = worktrees
        .iter()
        .filter(|w| w.merged_into_default == Some(true))
        .count();
    let locked = worktrees.iter().filter(|w| w.locked).count();
    let _ = writeln!(
        out,
        "\n### Worktrees ({} total: {dirty} dirty, {prunable} prunable, {merged} merged, {locked} locked)\n",
        worktrees.len()
    );

    let notable: Vec<&WorktreeState> = worktrees
        .iter()
        .filter(|w| {
            !w.is_main
                && (w.staged + w.unstaged + w.untracked + w.conflicted > 0
                    || w.prunable
                    || w.locked
                    || w.merged_into_default == Some(true))
        })
        .collect();
    for wt in notable.iter().take(8) {
        let mut flags = Vec::new();
        let d = wt.staged + wt.unstaged + wt.untracked + wt.conflicted;
        if d > 0 {
            flags.push(format!("{d} dirty"));
        }
        if wt.prunable {
            flags.push("prunable".to_string());
        }
        if wt.locked {
            flags.push("locked".to_string());
        }
        if wt.merged_into_default == Some(true) {
            flags.push("merged".to_string());
        }
        let branch = wt.branch.as_deref().unwrap_or("(detached)");
        let _ = writeln!(out, "- `{branch}` at `{}` [{}]", wt.path, flags.join(", "));
    }
    if notable.len() > 8 {
        let _ = writeln!(out, "- ...and {} more notable worktree(s)", notable.len() - 8);
    }
}

fn format_branches_section(out: &mut String, branches: &[BranchState]) {
    if branches.is_empty() {
        return;
    }
    let attention: Vec<&BranchState> = branches
        .iter()
        .filter(|b| b.ahead_upstream > 0 || b.upstream.is_none() || b.upstream_gone)
        .collect();
    if attention.is_empty() {
        return;
    }
    let _ = writeln!(
        out,
        "\n### Unpushed or Local-Only Branches ({} of {} local branches)\n",
        attention.len(),
        branches.len()
    );
    for b in attention.iter().take(10) {
        let state = if b.upstream_gone {
            "upstream gone".to_string()
        } else if b.upstream.is_none() {
            "no upstream".to_string()
        } else {
            format!("+{} ahead of upstream", b.ahead_upstream)
        };
        let _ = writeln!(out, "- `{}` ({state})", b.name);
    }
    if attention.len() > 10 {
        let _ = writeln!(out, "- ...and {} more branch(es)", attention.len() - 10);
    }
}

/// Builds a deterministic, paste-ready Markdown handoff brief from RepoTracker snapshot data.
/// Performs zero network or LLM calls and never mutates the repository.
pub fn build_repo_handoff_markdown(ctx: &HandoffContext<'_>, repo: &RepoState) -> String {
    let ps = repo.pull_safety.as_ref();
    let verdict = ps.map(|r| r.verdict).unwrap_or(PullSafetyVerdict::Unknown);
    let reason = ps
        .map(|r| r.reason.as_str())
        .unwrap_or("No Pull Safety report available yet; start with a read-only git inspection.");
    let target_ref = ps
        .and_then(|r| r.target_ref.as_deref())
        .unwrap_or("none");
    let behind = ps
        .map(|r| r.behind_count)
        .unwrap_or(repo.default_behind_origin.unwrap_or(repo.behind));
    let ahead = ps
        .map(|r| r.ahead_count)
        .unwrap_or(repo.default_ahead_origin.unwrap_or(repo.ahead));
    let current_branch = if repo.detached {
        "detached HEAD".to_string()
    } else {
        repo.current_branch.clone().unwrap_or_else(|| "unknown".to_string())
    };

    let mut out = String::new();
    let _ = writeln!(out, "# AI Resolution Handoff: {}\n", repo.name);
    let _ = writeln!(
        out,
        "Goal: Resolve pull safety blockers for `{}` (`{}`), bring `{}` cleanly up to date if safe, and triage local state without losing forgotten work.\n",
        repo.name,
        verdict_label(verdict),
        repo.default_branch
    );

    let _ = writeln!(out, "## Repository & Environment\n");
    let _ = writeln!(out, "- **Repo:** `{}` (`{}`)", repo.name, repo.repo_key);
    if let Some(remote) = repo.remote_url.as_deref() {
        let _ = writeln!(out, "- **Remote:** `{remote}`");
    }
    let _ = writeln!(
        out,
        "- **Machine:** {} (`{}`, `{}`)",
        ctx.machine_name, ctx.machine_id, ctx.machine_os
    );
    if ctx.is_remote {
        if ctx.machine_os.eq_ignore_ascii_case("linux") {
            let _ = writeln!(
                out,
                "- **Access Note:** Remote Linux host (wrap compound SSH commands in `bash -lc \"...\"` if the default shell is `fish`)."
            );
        } else {
            let _ = writeln!(
                out,
                "- **Access Note:** Remote host; run inspection commands on `{}` directly.",
                ctx.machine_id
            );
        }
    }
    let _ = writeln!(out, "- **Path:** `{}`", repo.path);
    let _ = writeln!(
        out,
        "- **Branch State:** current `{current_branch}` | default `{}` | target `{target_ref}` | behind `{behind}` | ahead `{ahead}`",
        repo.default_branch
    );
    if let Some(last) = repo.last_commit.as_ref() {
        let short_sha = &last.sha[..7.min(last.sha.len())];
        let subject = last.subject.as_deref().unwrap_or("(subject redacted)");
        let _ = writeln!(out, "- **Last Commit:** `{short_sha}` {subject}");
    }

    let _ = writeln!(out, "\n## Why This Repo Needs Attention\n");
    let _ = writeln!(out, "- **Verdict:** {}", verdict_label(verdict));
    let _ = writeln!(out, "- **Details:** {reason}\n");
    let _ = writeln!(out, "### Recommended Safe Playbook\n");
    for (idx, step) in playbook_steps(verdict, &repo.default_branch)
        .iter()
        .enumerate()
    {
        let _ = writeln!(out, "{}. {step}", idx + 1);
    }

    let _ = writeln!(out, "\n## Exact Evidence From RepoTracker Snapshot");
    let wt = &repo.working_tree;
    let _ = writeln!(
        out,
        "\n- **Working tree counts:** staged `{}` | unstaged `{}` | untracked `{}` | conflicted `{}` | stashes `{}` | worktrees `{}` | local branches `{}`",
        wt.staged,
        wt.unstaged,
        wt.untracked,
        wt.conflicted,
        repo.stashes.len(),
        repo.worktrees.len(),
        repo.branches.len()
    );

    if let Some(report) = ps {
        push_capped_list(&mut out, "Colliding Local Files", &report.overlapping_local_files, 30);
        push_capped_list(&mut out, "Simulated Merge Conflicts", &report.merge_tree_conflicts, 30);
        push_capped_list(&mut out, "Local Staged Files", &report.local_staged_files, 25);
        push_capped_list(&mut out, "Local Modified Files", &report.local_modified_files, 25);
        push_capped_list(&mut out, "Local Untracked Files", &report.local_untracked_files, 25);
        if report.local_files_truncated {
            let _ = writeln!(out, "\n*Note: local file lists were capped at 50 paths by the scanner.*");
        }
        if !report.incoming_commits.is_empty() {
            let _ = writeln!(out, "\n### Incoming Remote Commits ({})\n", report.incoming_commits.len());
            for commit in report.incoming_commits.iter().take(10) {
                let short_sha = &commit.sha[..7.min(commit.sha.len())];
                let subject = commit.subject.as_deref().unwrap_or("(subject redacted)");
                let _ = writeln!(out, "- `{short_sha}` {subject}");
            }
        }
        push_capped_list(&mut out, "Incoming Remote Files", &report.incoming_files, 25);
        if report.incoming_files_truncated {
            let _ = writeln!(out, "\n*Note: incoming file list was capped at 50 paths by the scanner.*");
        }
    }

    push_capped_list(&mut out, "Loose Plan Files", &wt.plan_files, 25);

    if !repo.stashes.is_empty() {
        let _ = writeln!(out, "\n### Stashes ({})\n", repo.stashes.len());
        for stash in repo.stashes.iter().take(10) {
            let branch = stash.branch.as_deref().unwrap_or("unknown");
            let subject = stash.subject.as_deref().unwrap_or("(subject redacted)");
            let _ = writeln!(out, "- `{}` ({branch}): {subject}", stash.ref_name);
        }
        if repo.stashes.len() > 10 {
            let _ = writeln!(out, "- ...and {} more stash(es)", repo.stashes.len() - 10);
        }
    }

    format_worktrees_section(&mut out, &repo.worktrees);
    format_branches_section(&mut out, &repo.branches);

    let effective_dir = sanitize_handoff_dir(ctx.handoff_dir)
        .unwrap_or_else(|_| DEFAULT_HANDOFF_DIR.to_string());
    let target_file = format!(
        "{effective_dir}/{}",
        build_handoff_filename(&repo.name, ctx.date_ymd)
    );
    let _ = writeln!(out, "\n## Handoff Tracking & Designated Folder\n");
    let _ = writeln!(out, "- **Designated Folder:** `{effective_dir}/`");
    let _ = writeln!(out, "- **Target Handoff File:** `{target_file}`");
    let _ = writeln!(
        out,
        "1. Create `{effective_dir}/` if it does not already exist (`mkdir -p {effective_dir}` on Linux/macOS or `New-Item -ItemType Directory -Force {effective_dir}` on Windows)."
    );
    let _ = writeln!(
        out,
        "2. Check the repository's `CLAUDE.md` and `AGENTS.md` for repo-specific rules, then record your read-only audit, proposed resolution plan, and final outcome in `{target_file}` so any AI tool can resume cleanly."
    );
    let _ = writeln!(
        out,
        "3. Before finishing, ask the user whether to commit, archive, or remove `{target_file}` once the repo is cleanly synced."
    );

    let _ = writeln!(out, "\n## Hard Safety Guardrails\n");
    let _ = writeln!(
        out,
        "1. Start strictly read-only (`git status`, `git diff`, `git log`, `git stash show`). Present your findings and proposed plan before changing files or Git state."
    );
    let _ = writeln!(
        out,
        "2. Do NOT run `git reset --hard`, `git checkout --`, `git clean -fd`, stash drop, branch delete, worktree prune, or force-push without explicit user confirmation."
    );
    let _ = writeln!(
        out,
        "3. Preserve all forgotten local work and loose plan files, then report the final `git status` and every item preserved."
    );

    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::schema::{CommitInfo, PullSafetyReport, StashEntry, WorkingTree};

    fn sample_repo(verdict: PullSafetyVerdict, redacted: bool) -> RepoState {
        RepoState {
            repo_key: "github.com/boardpandas/tcg".to_string(),
            name: "tcg".to_string(),
            path: "/home/brandon/Repos/tcg".to_string(),
            remote_url: Some("https://github.com/BoardPandas/tcg.git".to_string()),
            current_branch: Some("main".to_string()),
            detached: false,
            default_branch: "main".to_string(),
            upstream: Some("origin/main".to_string()),
            ahead: if verdict == PullSafetyVerdict::DivergedUnpushed { 2 } else { 0 },
            behind: 125,
            default_behind_origin: Some(125),
            default_ahead_origin: Some(if verdict == PullSafetyVerdict::DivergedUnpushed { 2 } else { 0 }),
            last_commit: Some(CommitInfo {
                sha: "abcdef1234567890".to_string(),
                committed_at: 1797500000,
                subject: if redacted { None } else { Some("feat: keep history".to_string()) },
            }),
            last_fetch_at: None,
            working_tree: WorkingTree {
                staged: 0,
                unstaged: 1,
                untracked: 2,
                conflicted: 0,
                latest_dirty_mtime: None,
                plan_files: vec!["tasks/idea-1.md".to_string()],
            },
            worktrees: Vec::new(),
            stashes: vec![StashEntry {
                index: 0,
                ref_name: "stash@{0}".to_string(),
                created_at: 1797400000,
                subject: if redacted { None } else { Some("WIP".to_string()) },
                branch: Some("main".to_string()),
                sha: Some("1234567890abcdef".to_string()),
                files_changed: Some(2),
                insertions: Some(10),
                deletions: Some(3),
                files: if redacted { Vec::new() } else { vec!["README.md".to_string()] },
            }],
            branches: Vec::new(),
            plans: Vec::new(),
            plans_truncated: false,
            changelog_versions: Vec::new(),
            changelog_titles: Vec::new(),
            recent_commits: Vec::new(),
            prep_summary: None,
            plan_parser_version: 2,
            pull_safety: Some(PullSafetyReport {
                target_ref: Some("origin/main".to_string()),
                verdict,
                safe_to_ff: false,
                reason: "Test pull safety reason.".to_string(),
                behind_count: 125,
                ahead_count: if verdict == PullSafetyVerdict::DivergedUnpushed { 2 } else { 0 },
                local_staged_files: Vec::new(),
                local_modified_files: vec!["deck-reviews/README.md".to_string()],
                local_untracked_files: (0..30).map(|i| format!("file-{i}.txt")).collect(),
                local_files_truncated: false,
                incoming_files: vec!["README.md".to_string()],
                incoming_files_truncated: false,
                incoming_commits: vec![CommitInfo {
                    sha: "4830436abcdef".to_string(),
                    committed_at: 1797540000,
                    subject: if redacted { None } else { Some("fix(tests): update".to_string()) },
                }],
                overlapping_local_files: if verdict == PullSafetyVerdict::BlockedCollision {
                    vec!["AGENTS.md".to_string()]
                } else {
                    Vec::new()
                },
                merge_tree_conflicts: Vec::new(),
                stash_count: 1,
            }),
            error: None,
        }
    }

    #[test]
    fn generates_collision_stash_and_diverged_handoffs_with_redaction_and_caps() {
        let ctx = HandoffContext {
            machine_id: "pendragon",
            machine_name: "Pendragon",
            machine_os: "linux",
            is_remote: true,
            handoff_dir: DEFAULT_HANDOFF_DIR,
            date_ymd: "2026-12-18",
        };
        let stash_md = build_repo_handoff_markdown(&ctx, &sample_repo(PullSafetyVerdict::NeedsStashNonOverlapping, true));
        assert!(stash_md.contains("Needs stash before pull"));
        assert!(stash_md.contains("bash -lc"));
        assert!(stash_md.contains("deck-reviews/README.md"));
        assert!(stash_md.contains("tasks/idea-1.md"));
        assert!(stash_md.contains("...and 5 more"));
        assert!(stash_md.contains("(subject redacted)"));
        assert!(stash_md.contains("## Handoff Tracking & Designated Folder"));
        assert!(stash_md.contains("tasks/handoffs/2026-12-18-tcg-resolution.md"));
        assert!(!stash_md.contains('—'));

        let col_md = build_repo_handoff_markdown(&ctx, &sample_repo(PullSafetyVerdict::BlockedCollision, false));
        assert!(col_md.contains("Colliding Local Files (1)"));
        assert!(col_md.contains("AGENTS.md"));
        assert!(col_md.contains("Hard Safety Guardrails"));

        let div_md = build_repo_handoff_markdown(&ctx, &sample_repo(PullSafetyVerdict::DivergedUnpushed, false));
        assert!(div_md.contains("Diverged: unpushed commits"));
        assert!(div_md.contains("origin/main..HEAD"));
    }
}
