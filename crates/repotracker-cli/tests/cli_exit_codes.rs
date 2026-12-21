use std::fs;
use std::path::Path;
use std::process::Command;

use repotracker_core::schema::Snapshot;
use tempfile::TempDir;

fn git(dir: &Path, args: &[&str]) {
    let out = Command::new("git")
        .env("GIT_TERMINAL_PROMPT", "0")
        .arg("-C")
        .arg(dir)
        .args(args)
        .output()
        .expect("git execution failed");
    assert!(out.status.success());
}

#[test]
fn cli_exit_codes_0_2_and_1() {
    let bin = env!("CARGO_BIN_EXE_repotracker");
    let tmp = TempDir::new().unwrap();
    let root = tmp.path();

    let clean = root.join("clean-repo");
    fs::create_dir_all(&clean).unwrap();
    git(&clean, &["init", "-b", "main"]);
    git(&clean, &["config", "user.name", "Test"]);
    git(&clean, &["config", "user.email", "test@example.com"]);
    fs::write(clean.join("README.md"), "ok\n").unwrap();
    git(&clean, &["add", "README.md"]);
    git(&clean, &["commit", "-m", "init"]);

    // 1. Clean scan -> exit 0, valid Snapshot JSON
    let ok_out = Command::new(bin)
        .args(["scan", "--json", "--root", root.to_str().unwrap()])
        .output()
        .unwrap();
    assert_eq!(ok_out.status.code(), Some(0));
    let ok_snap: Snapshot = serde_json::from_slice(&ok_out.stdout).unwrap();
    assert_eq!(ok_snap.repo_count, 1);
    assert_eq!(ok_snap.error_count, 0);

    // 2. Broken .git alongside valid repo -> exit 2, valid Snapshot JSON
    let broken = root.join("broken-repo");
    fs::create_dir_all(broken.join(".git")).unwrap();
    fs::write(broken.join(".git").join("HEAD"), "invalid\n").unwrap();

    let partial_out = Command::new(bin)
        .args(["scan", "--json", "--root", root.to_str().unwrap()])
        .output()
        .unwrap();
    assert_eq!(partial_out.status.code(), Some(2));
    let partial_snap: Snapshot = serde_json::from_slice(&partial_out.stdout).unwrap();
    assert_eq!(partial_snap.repo_count, 2);
    assert_eq!(partial_snap.error_count, 1);

    // 3. Missing --repo path -> exit 1
    let missing_repo = root.join("does-not-exist");
    let fatal_out = Command::new(bin)
        .args(["scan", "--json", "--repo", missing_repo.to_str().unwrap()])
        .output()
        .unwrap();
    assert_eq!(fatal_out.status.code(), Some(1));

    // 4. Silent GUI-subsystem binary (repotrackerw) shares the same CLI behavior
    let silent_bin = env!("CARGO_BIN_EXE_repotrackerw");
    let silent_out = Command::new(silent_bin)
        .args(["scan", "--json", "--repo", clean.to_str().unwrap()])
        .output()
        .unwrap();
    assert_eq!(silent_out.status.code(), Some(0));
    let silent_snap: Snapshot = serde_json::from_slice(&silent_out.stdout).unwrap();
    assert_eq!(silent_snap.repo_count, 1);
    assert_eq!(silent_snap.error_count, 0);
}
