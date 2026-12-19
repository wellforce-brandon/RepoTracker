use std::fs;
use std::path::Path;
use std::process::Command;

use repotracker_core::config::{load_config_from, save_config_to, AppScannerConfig};
use repotracker_core::discovery::discover_repos;
use repotracker_core::outbox::{list_pending, read_snapshot, remove_snapshot, write_snapshot};
use repotracker_core::probe::{probe_repo, ProbeOptions};
use repotracker_core::remote::normalize_remote_to_key;
use repotracker_core::scanner::{run_scan, ScanRequest};
use repotracker_core::schema::{MachineInfo, Snapshot, SNAPSHOT_SCHEMA_VERSION};
use repotracker_core::ssh_pull::validate_ssh_host;
use tempfile::TempDir;

fn git(dir: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .env("GIT_TERMINAL_PROMPT", "0")
        .arg("-C")
        .arg(dir)
        .args(args)
        .output()
        .expect("failed to execute git");
    assert!(
        out.status.success(),
        "git {:?} failed in {}: {}",
        args,
        dir.display(),
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

fn init_test_repo(dir: &Path) {
    fs::create_dir_all(dir).unwrap();
    git(dir, &["init", "-b", "main"]);
    git(dir, &["config", "user.name", "Test User"]);
    git(dir, &["config", "user.email", "test@example.com"]);
}

#[tokio::test]
async fn discovers_repos_and_skips_worktrees_and_excluded_dirs() {
    let tmp = TempDir::new().unwrap();
    let root = tmp.path().join("scan-root");
    fs::create_dir_all(&root).unwrap();

    // Valid repo A
    let repo_a = root.join("repo-a");
    init_test_repo(&repo_a);
    fs::write(repo_a.join("README.md"), "hello\n").unwrap();
    git(&repo_a, &["add", "README.md"]);
    git(&repo_a, &["commit", "-m", "initial commit"]);

    // Worktree under the same scan root (should NOT be discovered as a separate repo)
    let wt_dir = root.join("repo-a-wt");
    git(&repo_a, &["worktree", "add", "-b", "feat/wt", wt_dir.to_str().unwrap()]);

    // Excluded directories
    let onedrive_repo = root.join("OneDrive").join("Documents").join("ignored-repo");
    init_test_repo(&onedrive_repo);
    let node_mod_repo = root.join("repo-a").join("node_modules").join("nested");
    init_test_repo(&node_mod_repo);
    let venv_repo = root.join(".venv").join("nested");
    init_test_repo(&venv_repo);

    // Symlink / Windows junction pointing outside scan root (must not be followed)
    let outside_target = tmp.path().join("outside-target");
    init_test_repo(&outside_target);
    let symlink_path = root.join("linked-repo");
    #[cfg(unix)]
    let _ = std::os::unix::fs::symlink(&outside_target, &symlink_path);
    #[cfg(windows)]
    let _ = Command::new("cmd")
        .args([
            "/C",
            "mklink",
            "/J",
            symlink_path.to_str().unwrap(),
            outside_target.to_str().unwrap(),
        ])
        .output();

    let discovered = discover_repos(std::slice::from_ref(&root), &[], 4).await;
    assert_eq!(discovered, vec![repo_a]);
}

#[tokio::test]
async fn probes_dirty_plans_stashes_worktrees_branches_and_fallback() {
    let tmp = TempDir::new().unwrap();
    let repo = tmp.path().join("alpha");
    init_test_repo(&repo);
    git(
        &repo,
        &["remote", "add", "origin", "git@github.com:wellforce-brandon/Alpha.git"],
    );

    fs::write(repo.join("file.txt"), "v1\n").unwrap();
    git(&repo, &["add", "file.txt"]);
    git(&repo, &["commit", "-m", "initial commit"]);

    // Merged branch (points at main)
    git(&repo, &["branch", "merged-branch"]);

    // Unmerged ahead branch with worktree
    let wt_path = tmp.path().join("alpha-wt-feature");
    git(
        &repo,
        &["worktree", "add", "-b", "feat/work", wt_path.to_str().unwrap()],
    );
    fs::write(wt_path.join("wt.txt"), "worktree change\n").unwrap();
    git(&wt_path, &["add", "wt.txt"]);
    git(&wt_path, &["commit", "-m", "worktree commit"]);
    // Also leave worktree dirty
    fs::write(wt_path.join("wt_untracked.txt"), "dirty wt\n").unwrap();

    // Create a stash on main (should only be counted once on repo, not per worktree)
    fs::write(repo.join("file.txt"), "stashed edit\n").unwrap();
    git(&repo, &["stash", "push", "-m", "wip stash note"]);

    // Create staged, unstaged, untracked, and loose plan files in main working tree
    fs::write(repo.join("staged.txt"), "staged\n").unwrap();
    git(&repo, &["add", "staged.txt"]);
    fs::write(repo.join("file.txt"), "unstaged edit\n").unwrap();
    fs::create_dir_all(repo.join("tasks")).unwrap();
    fs::write(repo.join("tasks").join("plan-a.md"), "# Plan\n").unwrap();
    fs::create_dir_all(repo.join("plans").join("sub")).unwrap();
    fs::write(repo.join("plans").join("sub").join("idea.md"), "# Idea\n").unwrap();

    let state = probe_repo(&repo, "colt-shine", &ProbeOptions::default()).await;
    assert!(state.error.is_none(), "unexpected error: {:?}", state.error);
    assert_eq!(state.repo_key, "github.com/wellforce-brandon/alpha");
    assert_eq!(state.current_branch.as_deref(), Some("main"));
    assert_eq!(state.working_tree.staged, 1);
    assert_eq!(state.working_tree.unstaged, 1);
    assert_eq!(state.working_tree.untracked, 2);
    assert_eq!(
        state.working_tree.plan_files,
        vec![
            "plans/sub/idea.md".to_string(),
            "tasks/plan-a.md".to_string()
        ]
    );
    assert!(state.working_tree.latest_dirty_mtime.is_some());

    assert_eq!(state.stashes.len(), 1);
    assert_eq!(state.stashes[0].index, 0);
    assert_eq!(state.stashes[0].branch.as_deref(), Some("main"));
    assert!(state.stashes[0]
        .subject
        .as_deref()
        .unwrap()
        .contains("wip stash note"));

    assert_eq!(state.worktrees.len(), 2);
    let wt_feature = state
        .worktrees
        .iter()
        .find(|w| !w.is_main)
        .expect("secondary worktree missing");
    assert_eq!(wt_feature.branch.as_deref(), Some("feat/work"));
    assert_eq!(wt_feature.untracked, 1);
    assert_eq!(wt_feature.merged_into_default, Some(false));

    assert_eq!(state.branches.len(), 3);
    let feat_branch = state
        .branches
        .iter()
        .find(|b| b.name == "feat/work")
        .expect("feat/work branch missing");
    assert_eq!(feat_branch.ahead_default, 1);
    assert!(!feat_branch.merged);
    let merged_branch = state
        .branches
        .iter()
        .find(|b| b.name == "merged-branch")
        .expect("merged-branch missing");
    assert_eq!(merged_branch.ahead_default, 0);
    assert!(merged_branch.merged);

    // Verify rev-list fallback matches for-each-ref %(ahead-behind:...)
    let fallback_opts = ProbeOptions {
        force_rev_list_fallback: true,
        ..ProbeOptions::default()
    };
    let fallback_state = probe_repo(&repo, "colt-shine", &fallback_opts).await;
    assert_eq!(state.branches.len(), fallback_state.branches.len());
    for b in &state.branches {
        let fb = fallback_state
            .branches
            .iter()
            .find(|x| x.name == b.name)
            .expect("branch missing in fallback");
        assert_eq!(b.ahead_default, fb.ahead_default);
        assert_eq!(b.behind_default, fb.behind_default);
        assert_eq!(b.merged, fb.merged);
    }

    // Verify subject redaction
    let redacted_opts = ProbeOptions {
        redact_subjects: true,
        ..ProbeOptions::default()
    };
    let redacted = probe_repo(&repo, "colt-shine", &redacted_opts).await;
    assert_eq!(redacted.last_commit.unwrap().subject, None);
    assert_eq!(redacted.stashes[0].subject, None);
}

#[tokio::test]
async fn broken_git_repo_reports_error_without_stopping_scan() {
    let tmp = TempDir::new().unwrap();
    let root = tmp.path();

    let good = root.join("good-repo");
    init_test_repo(&good);
    fs::write(good.join("a.txt"), "ok\n").unwrap();
    git(&good, &["add", "a.txt"]);
    git(&good, &["commit", "-m", "good commit"]);

    let broken = root.join("broken-repo");
    fs::create_dir_all(broken.join(".git")).unwrap();
    fs::write(broken.join(".git").join("HEAD"), "corrupted-head\n").unwrap();

    let req = ScanRequest {
        roots: vec![root.to_path_buf()],
        machine_id: "colt-shine".to_string(),
        display_name: "Colt-Shine".to_string(),
        ..ScanRequest::default()
    };

    let snap = run_scan(req).await;
    assert_eq!(snap.repo_count, 2);
    assert_eq!(snap.error_count, 1);

    let broken_entry = snap.repos.iter().find(|r| r.name == "broken-repo").unwrap();
    assert!(broken_entry.error.is_some());
    let good_entry = snap.repos.iter().find(|r| r.name == "good-repo").unwrap();
    assert!(good_entry.error.is_none());
}

#[test]
fn config_never_serializes_token_and_outbox_orders_oldest_first() {
    let tmp = TempDir::new().unwrap();
    let cfg_path = tmp.path().join("config.json");
    let cfg = AppScannerConfig {
        machine_id: "colt-shine".to_string(),
        display_name: "Colt-Shine".to_string(),
        scan_roots: vec![tmp.path().to_path_buf()],
        excluded_paths: vec!["OneDrive".to_string()],
        server_url: None,
        max_depth: 4,
        redact_subjects: false,
        redacted_repos: vec!["github.com/org/secret".to_string()],
        handoff_dir: "tasks/handoffs".to_string(),
        allow_remote_actions: false,
        auto_fetch_repos: Vec::new(),
        auto_fetch_interval_hours: 24,
        ..AppScannerConfig::default()
    };
    save_config_to(&cfg_path, &cfg).unwrap();
    let raw = fs::read_to_string(&cfg_path).unwrap();
    assert!(!raw.contains("token"));
    assert_eq!(load_config_from(&cfg_path).unwrap(), cfg);

    let outbox_dir = tmp.path().join("outbox");
    let make_snap = |id: &str, ts: i64| Snapshot {
        schema_version: SNAPSHOT_SCHEMA_VERSION,
        snapshot_id: id.to_string(),
        machine: MachineInfo {
            machine_id: "colt-shine".to_string(),
            display_name: "Colt-Shine".to_string(),
            os: "windows".to_string(),
            git_version: Some("2.56.1".to_string()),
            app_version: "1.5.1".to_string(),
        },
        scanned_at: ts,
        duration_ms: 10,
        repo_count: 0,
        error_count: 0,
        repos: Vec::new(),
    };

    let p2 = write_snapshot(&outbox_dir, &make_snap("newer", 200)).unwrap();
    let p1 = write_snapshot(&outbox_dir, &make_snap("older", 100)).unwrap();
    let pending = list_pending(&outbox_dir).unwrap();
    assert_eq!(pending, vec![p1.clone(), p2.clone()]);
    assert_eq!(read_snapshot(&pending[0]).unwrap().snapshot_id, "older");
    remove_snapshot(&p1).unwrap();
    assert_eq!(list_pending(&outbox_dir).unwrap(), vec![p2]);
}

#[test]
fn validates_ssh_hosts_and_remote_normalization() {
    assert!(validate_ssh_host("pendragon").is_ok());
    assert!(validate_ssh_host("brandon@pendragon.local").is_ok());
    assert!(validate_ssh_host("-oProxyCommand=calc").is_err());
    assert!(validate_ssh_host("pendragon;rm -rf /").is_err());
    assert!(validate_ssh_host("host with space").is_err());
    assert!(validate_ssh_host("").is_err());

    assert_eq!(
        normalize_remote_to_key("https://github.com/wellforce-brandon/RepoTracker.git"),
        normalize_remote_to_key("git@github.com:wellforce-brandon/RepoTracker.git")
    );
}

#[tokio::test]
async fn per_repo_redaction_strips_subjects_only_for_listed_repos() {
    let tmp = TempDir::new().unwrap();
    let root = tmp.path();

    let secret_repo = root.join("client-secret");
    init_test_repo(&secret_repo);
    git(&secret_repo, &["remote", "add", "origin", "https://github.com/client/client-secret.git"]);
    fs::write(secret_repo.join("a.txt"), "one\n").unwrap();
    git(&secret_repo, &["add", "a.txt"]);
    git(&secret_repo, &["commit", "-m", "CONFIDENTIAL_COMMIT_SUBJECT"]);
    fs::write(secret_repo.join("a.txt"), "two\n").unwrap();
    git(&secret_repo, &["stash", "push", "-m", "CONFIDENTIAL_STASH_SUBJECT"]);

    let normal_repo = root.join("open-repo");
    init_test_repo(&normal_repo);
    git(&normal_repo, &["remote", "add", "origin", "https://github.com/client/open-repo.git"]);
    fs::write(normal_repo.join("b.txt"), "ok\n").unwrap();
    git(&normal_repo, &["add", "b.txt"]);
    git(&normal_repo, &["commit", "-m", "PUBLIC_COMMIT_SUBJECT"]);

    let req = ScanRequest {
        roots: vec![root.to_path_buf()],
        machine_id: "colt-shine".to_string(),
        display_name: "Colt-Shine".to_string(),
        probe: ProbeOptions {
            redact_subjects: false,
            redacted_repos: vec!["github.com/client/client-secret".to_string()],
            ..ProbeOptions::default()
        },
        ..ScanRequest::default()
    };

    let snap = run_scan(req).await;
    let json = serde_json::to_string(&snap).unwrap();
    assert!(!json.contains("CONFIDENTIAL_COMMIT_SUBJECT"));
    assert!(!json.contains("CONFIDENTIAL_STASH_SUBJECT"));
    assert!(json.contains("PUBLIC_COMMIT_SUBJECT"));

    let redacted = snap
        .repos
        .iter()
        .find(|r| r.repo_key == "github.com/client/client-secret")
        .unwrap();
    assert_eq!(redacted.last_commit.as_ref().unwrap().subject, None);
    assert_eq!(redacted.stashes[0].subject, None);

    let unredacted = snap
        .repos
        .iter()
        .find(|r| r.repo_key == "github.com/client/open-repo")
        .unwrap();
    assert_eq!(
        unredacted.last_commit.as_ref().unwrap().subject.as_deref(),
        Some("PUBLIC_COMMIT_SUBJECT")
    );
}

#[tokio::test]
async fn probes_worktree_only_plans_and_changelog_versions() {
    let tmp = TempDir::new().unwrap();
    let repo = tmp.path().join("demo");
    let wt_dir = tmp.path().join("demo-wt");
    init_test_repo(&repo);
    fs::create_dir_all(repo.join("tasks")).unwrap();
    fs::write(repo.join("tasks/2026-12-01-main.md"), "# Main Plan\n- [x] Done\n").unwrap();
    fs::write(
        repo.join("CHANGELOG.md"),
        "# Changelog\n\n## [1.16.0] - 2026-12-18\n- **Plans View**: shipped\n",
    )
    .unwrap();
    git(&repo, &["add", "."]);
    git(&repo, &["commit", "-m", "initial"]);

    git(
        &repo,
        &[
            "worktree",
            "add",
            "-b",
            "feat/wt-plan",
            wt_dir.to_str().unwrap(),
        ],
    );
    fs::create_dir_all(wt_dir.join("planning")).unwrap();
    fs::write(
        wt_dir.join("planning/2026-12-19-branch-only.md"),
        "---\nstatus: active\nbranch: feat/wt-plan\n---\n# Worktree Only Plan\n1. [ ] Wire worktree scan\n",
    )
    .unwrap();

    let state = probe_repo(&repo, "colt-shine", &ProbeOptions::default()).await;
    assert_eq!(state.changelog_versions, vec!["1.16.0"]);
    let wt_plan = state
        .plans
        .iter()
        .find(|p| p.path == "planning/2026-12-19-branch-only.md")
        .expect("worktree-only plan should be discovered");
    assert_eq!(wt_plan.source_branch.as_deref(), Some("feat/wt-plan"));
    assert!(wt_plan.source_worktree.is_some());
    assert_eq!(wt_plan.frontmatter_status.as_deref(), Some("active"));
    assert_eq!(wt_plan.open_tasks, 1);
    assert_eq!(wt_plan.open_task_items, vec!["Wire worktree scan"]);
}
