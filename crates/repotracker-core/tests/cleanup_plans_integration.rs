use std::fs;
use std::path::Path;
use std::process::Command;

use repotracker_core::cleanup_actions::{
    delete_merged_branch, drop_stash, inspect_stash, remove_safe_worktree,
};
use repotracker_core::probe::{probe_repo, ProbeOptions};
use repotracker_core::probe_worktree::classify_worktree_bucket;
use tempfile::TempDir;

fn git(dir: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .current_dir(dir)
        .args(args)
        .output()
        .expect("git command failed");
    assert!(
        out.status.success(),
        "git {:?} failed: {}",
        args,
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

fn init_repo() -> TempDir {
    let tmp = TempDir::new().unwrap();
    git(tmp.path(), &["init", "-b", "main"]);
    git(tmp.path(), &["config", "user.email", "test@example.com"]);
    git(tmp.path(), &["config", "user.name", "Test User"]);
    fs::write(tmp.path().join("README.md"), "# Demo\n").unwrap();
    git(tmp.path(), &["add", "."]);
    git(tmp.path(), &["commit", "-m", "initial"]);
    tmp
}

#[tokio::test]
async fn probes_plans_stashes_and_cleanup_actions() {
    let tmp = init_repo();
    let repo = tmp.path();

    // 1. Committed and uncommitted plans
    fs::create_dir_all(repo.join("tasks/handoffs")).unwrap();
    fs::write(
        repo.join("tasks/committed-plan.md"),
        "# Committed Feature\n\n- [ ] Step 1\n- [x] Done\n",
    )
    .unwrap();
    git(repo, &["add", "tasks/committed-plan.md"]);
    git(repo, &["commit", "-m", "add plan"]);

    fs::write(
        repo.join("tasks/loose-idea.md"),
        "# Loose Idea\n\n- [ ] Prototype\n- [ ] Ship\n",
    )
    .unwrap();
    fs::write(
        repo.join("tasks/handoffs/2026-12-18-demo.md"),
        "# Handoff Record\n",
    )
    .unwrap();

    // 2. Stash with file/line stats + SHA-guarded drop
    fs::write(repo.join("README.md"), "# Demo\nline two\nline three\n").unwrap();
    git(repo, &["stash", "push", "-m", "preview-me"]);

    // 3. Secondary agent worktrees: one clean merged, one dirty merged, one unmerged
    let wt_root = TempDir::new().unwrap();
    let wt_clean = wt_root.path().join("wt-clean");
    let wt_dirty = wt_root.path().join("wt-dirty");
    let wt_ahead = wt_root.path().join("wt-ahead");

    git(
        repo,
        &[
            "worktree",
            "add",
            "-b",
            "claude/merged-clean",
            wt_clean.to_str().unwrap(),
        ],
    );
    git(
        repo,
        &[
            "worktree",
            "add",
            "-b",
            "codex/merged-dirty",
            wt_dirty.to_str().unwrap(),
        ],
    );
    fs::write(wt_dirty.join("dirty.txt"), "unsaved\n").unwrap();

    git(
        repo,
        &[
            "worktree",
            "add",
            "-b",
            "claude/has-commits",
            wt_ahead.to_str().unwrap(),
        ],
    );
    fs::write(wt_ahead.join("unique.txt"), "work\n").unwrap();
    git(&wt_ahead, &["add", "."]);
    git(&wt_ahead, &["commit", "-m", "unique work"]);

    // 4. Extra standalone merged branch
    git(repo, &["branch", "feature/already-merged"]);

    let state = probe_repo(repo, "test-machine", &ProbeOptions::default()).await;

    // Plans verified
    assert_eq!(state.plans.len(), 3);
    let committed = state
        .plans
        .iter()
        .find(|p| p.path == "tasks/committed-plan.md")
        .unwrap();
    assert!(committed.committed);
    assert!(!committed.is_handoff);
    assert_eq!(committed.title.as_deref(), Some("Committed Feature"));
    assert_eq!(committed.open_tasks, 1);
    assert_eq!(committed.done_tasks, 1);

    let loose = state
        .plans
        .iter()
        .find(|p| p.path == "tasks/loose-idea.md")
        .unwrap();
    assert!(!loose.committed);
    assert_eq!(loose.open_tasks, 2);

    let handoff = state
        .plans
        .iter()
        .find(|p| p.path == "tasks/handoffs/2026-12-18-demo.md")
        .unwrap();
    assert!(handoff.is_handoff);

    // Stash preview verified
    assert_eq!(state.stashes.len(), 1);
    let stash = &state.stashes[0];
    assert_eq!(stash.ref_name, "stash@{0}");
    assert!(stash.sha.as_deref().is_some_and(|s| s.len() >= 7));
    assert_eq!(stash.files_changed, Some(1));
    assert_eq!(stash.insertions, Some(2));
    assert_eq!(stash.files, vec!["README.md".to_string()]);

    let inspected = inspect_stash(repo, "stash@{0}", false).await.unwrap();
    assert!(inspected.diff.contains("line two"));

    // Wrong SHA must be refused
    assert!(drop_stash(repo, "stash@{0}", "0000000", false).await.is_err());
    // Exact SHA succeeds
    let dropped = drop_stash(repo, "stash@{0}", stash.sha.as_deref().unwrap(), false)
        .await
        .unwrap();
    assert!(dropped.dropped);
    assert_eq!(dropped.remaining_stashes, 0);

    // Worktree triage buckets + agent_kind
    let clean_wt = state
        .worktrees
        .iter()
        .find(|w| w.branch.as_deref() == Some("claude/merged-clean"))
        .unwrap();
    assert_eq!(clean_wt.agent_kind.as_deref(), Some("claude"));
    assert_eq!(classify_worktree_bucket(clean_wt), "safe_to_remove");

    let dirty_wt = state
        .worktrees
        .iter()
        .find(|w| w.branch.as_deref() == Some("codex/merged-dirty"))
        .unwrap();
    assert_eq!(dirty_wt.agent_kind.as_deref(), Some("codex"));
    assert_eq!(classify_worktree_bucket(dirty_wt), "dirty");

    let ahead_wt = state
        .worktrees
        .iter()
        .find(|w| w.branch.as_deref() == Some("claude/has-commits"))
        .unwrap();
    assert_eq!(classify_worktree_bucket(ahead_wt), "unique_commits");

    // Refuses dirty and unmerged worktrees
    assert!(remove_safe_worktree(repo, &dirty_wt.path, true, false).await.is_err());
    assert!(remove_safe_worktree(repo, &ahead_wt.path, true, false).await.is_err());

    // Removes clean merged worktree and deletes merged branch
    let removed = remove_safe_worktree(repo, &clean_wt.path, true, false)
        .await
        .unwrap();
    assert!(removed.removed);
    assert_eq!(removed.branch_deleted.as_deref(), Some("claude/merged-clean"));

    // Standalone merged branch deletion
    assert!(delete_merged_branch(repo, "main", false).await.is_err());
    assert!(delete_merged_branch(repo, "claude/has-commits", false).await.is_err());
    let del_br = delete_merged_branch(repo, "feature/already-merged", false)
        .await
        .unwrap();
    assert!(del_br.deleted);
}
