use std::fs;
use std::path::Path;
use std::process::Command;

use repotracker_core::probe::{probe_repo, ProbeOptions};
use repotracker_core::pull_actions::{
    batch_safe_fast_forward_repos, safe_fast_forward_repo, safe_stash_and_fast_forward_repo,
};
use repotracker_core::schema::PullSafetyVerdict;
use tempfile::TempDir;

fn git(dir: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .env("GIT_TERMINAL_PROMPT", "0")
        .arg("-C")
        .arg(dir)
        .args(args)
        .output()
        .expect("failed to run git");
    assert!(
        out.status.success(),
        "git {:?} failed in {}: {}",
        args,
        dir.display(),
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

fn setup_behind_pair(tmp: &TempDir) -> (std::path::PathBuf, std::path::PathBuf) {
    let bare = tmp.path().join("origin.git");
    fs::create_dir_all(&bare).unwrap();
    git(&bare, &["init", "--bare", "-b", "main"]);

    let seed = tmp.path().join("seed");
    fs::create_dir_all(&seed).unwrap();
    git(&seed, &["init", "-b", "main"]);
    git(&seed, &["config", "user.name", "Test"]);
    git(&seed, &["config", "user.email", "test@example.com"]);
    fs::write(seed.join("README.md"), "base\n").unwrap();
    git(&seed, &["add", "README.md"]);
    git(&seed, &["commit", "-m", "base commit"]);
    git(&seed, &["remote", "add", "origin", bare.to_str().unwrap()]);
    git(&seed, &["push", "-u", "origin", "main"]);

    let local = tmp.path().join("local");
    Command::new("git")
        .args(["clone", bare.to_str().unwrap(), local.to_str().unwrap()])
        .status()
        .expect("clone failed");
    git(&local, &["config", "user.name", "Test"]);
    git(&local, &["config", "user.email", "test@example.com"]);

    // Advance remote without pulling local
    fs::write(seed.join("incoming.txt"), "remote version\n").unwrap();
    git(&seed, &["add", "incoming.txt"]);
    git(&seed, &["commit", "-m", "remote adds incoming.txt"]);
    git(&seed, &["push", "origin", "main"]);

    // Fetch only into local tracking ref so local main is behind origin/main
    git(&local, &["fetch", "origin"]);
    (seed, local)
}

#[tokio::test]
async fn pull_safety_classifies_clean_untracked_collision_modified_diverged_and_redacted() {
    let tmp = TempDir::new().unwrap();
    let (seed, local) = setup_behind_pair(&tmp);

    // 1. Clean behind repo -> SafeFastForward
    let clean = probe_repo(&local, "colt-shine", &ProbeOptions::default()).await;
    let ps_clean = clean.pull_safety.expect("pull_safety populated");
    assert_eq!(ps_clean.verdict, PullSafetyVerdict::SafeFastForward);
    assert!(ps_clean.safe_to_ff);
    assert_eq!(ps_clean.behind_count, 1);
    assert_eq!(ps_clean.incoming_files, vec!["incoming.txt".to_string()]);
    assert_eq!(
        ps_clean.incoming_commits[0].subject.as_deref(),
        Some("remote adds incoming.txt")
    );

    // 2. Redaction strips incoming commit subject
    let redacted = probe_repo(
        &local,
        "colt-shine",
        &ProbeOptions {
            redact_subjects: true,
            ..ProbeOptions::default()
        },
    )
    .await;
    assert_eq!(
        redacted.pull_safety.unwrap().incoming_commits[0].subject,
        None
    );

    // 3. Non-overlapping untracked file -> still SafeFastForward and preserves untracked list
    fs::write(local.join("local-notes.md"), "keep me\n").unwrap();
    let non_collide = probe_repo(&local, "colt-shine", &ProbeOptions::default()).await;
    let ps_nc = non_collide.pull_safety.unwrap();
    assert_eq!(ps_nc.verdict, PullSafetyVerdict::SafeFastForward);
    assert!(ps_nc.safe_to_ff);
    assert_eq!(ps_nc.local_untracked_files, vec!["local-notes.md".to_string()]);
    assert!(ps_nc.overlapping_local_files.is_empty());

    // 4. Colliding untracked file -> BlockedCollision
    fs::write(local.join("incoming.txt"), "precious local work\n").unwrap();
    let collide = probe_repo(&local, "colt-shine", &ProbeOptions::default()).await;
    let ps_col = collide.pull_safety.unwrap();
    assert_eq!(ps_col.verdict, PullSafetyVerdict::BlockedCollision);
    assert!(!ps_col.safe_to_ff);
    assert_eq!(ps_col.overlapping_local_files, vec!["incoming.txt".to_string()]);

    // 5. Non-overlapping modified tracked file -> NeedsStashNonOverlapping
    fs::remove_file(local.join("incoming.txt")).unwrap();
    fs::write(local.join("README.md"), "local edit\n").unwrap();
    let mod_only = probe_repo(&local, "colt-shine", &ProbeOptions::default()).await;
    let ps_mod = mod_only.pull_safety.unwrap();
    assert_eq!(ps_mod.verdict, PullSafetyVerdict::NeedsStashNonOverlapping);
    assert!(!ps_mod.safe_to_ff);
    assert_eq!(ps_mod.local_modified_files, vec!["README.md".to_string()]);

    // 6. Diverged commit on local main (modifying incoming.txt too -> diverged catches unpushed first)
    git(&local, &["checkout", "--", "README.md"]);
    fs::write(local.join("local-feature.txt"), "unpushed\n").unwrap();
    git(&local, &["add", "local-feature.txt"]);
    git(&local, &["commit", "-m", "local unpushed work"]);
    let diverged = probe_repo(&local, "colt-shine", &ProbeOptions::default()).await;
    let ps_div = diverged.pull_safety.unwrap();
    assert_eq!(ps_div.verdict, PullSafetyVerdict::DivergedUnpushed);
    assert!(!ps_div.safe_to_ff);
    assert_eq!(ps_div.ahead_count, 1);

    let _ = seed;
}

#[tokio::test]
async fn safe_fast_forward_advances_clean_behind_and_preserves_non_overlapping_untracked() {
    let tmp = TempDir::new().unwrap();
    let (_seed, local) = setup_behind_pair(&tmp);

    let untracked = local.join("scratch-notes.md");
    fs::write(&untracked, "do not overwrite me\n").unwrap();

    let outcome = safe_fast_forward_repo(&local, false, false)
        .await
        .expect("safe fast-forward should succeed");

    assert!(outcome.pulled);
    assert_eq!(outcome.action, "fast_forward");
    assert_eq!(outcome.before_verdict, PullSafetyVerdict::SafeFastForward);
    assert_eq!(outcome.stash_label, None);
    assert_eq!(outcome.after_report.verdict, PullSafetyVerdict::UpToDate);
    assert_eq!(outcome.after_report.behind_count, 0);
    assert_eq!(
        fs::read_to_string(local.join("incoming.txt"))
            .unwrap()
            .replace("\r\n", "\n"),
        "remote version\n"
    );
    assert_eq!(fs::read_to_string(&untracked).unwrap(), "do not overwrite me\n");
}

#[tokio::test]
async fn safe_fast_forward_refuses_dirty_colliding_and_diverged_repos() {
    let tmp = TempDir::new().unwrap();
    let (_seed, local) = setup_behind_pair(&tmp);
    let initial_head = git(&local, &["rev-parse", "HEAD"]);

    // 1. Colliding untracked file -> refused without overwriting
    fs::write(local.join("incoming.txt"), "local untracked work\n").unwrap();
    let err_col = safe_fast_forward_repo(&local, false, false)
        .await
        .expect_err("colliding untracked file must be refused");
    assert!(err_col.contains("BlockedCollision"));
    assert_eq!(
        fs::read_to_string(local.join("incoming.txt")).unwrap(),
        "local untracked work\n"
    );
    assert_eq!(git(&local, &["rev-parse", "HEAD"]), initial_head);

    // 2. Modified tracked file (non-overlapping) -> refused for plain fast-forward
    fs::remove_file(local.join("incoming.txt")).unwrap();
    fs::write(local.join("README.md"), "unsaved edit\n").unwrap();
    let err_dirty = safe_fast_forward_repo(&local, false, false)
        .await
        .expect_err("dirty tracked repo must be refused for plain ff");
    assert!(err_dirty.contains("NeedsStashNonOverlapping"));
    assert_eq!(fs::read_to_string(local.join("README.md")).unwrap(), "unsaved edit\n");
    assert_eq!(git(&local, &["rev-parse", "HEAD"]), initial_head);

    // 3. Diverged commit -> refused
    git(&local, &["checkout", "--", "README.md"]);
    fs::write(local.join("ahead.txt"), "unpushed commit\n").unwrap();
    git(&local, &["add", "ahead.txt"]);
    git(&local, &["commit", "-m", "local ahead commit"]);
    let ahead_head = git(&local, &["rev-parse", "HEAD"]);
    let err_div = safe_fast_forward_repo(&local, false, false)
        .await
        .expect_err("diverged repo must be refused");
    assert!(err_div.contains("DivergedUnpushed"));
    assert_eq!(git(&local, &["rev-parse", "HEAD"]), ahead_head);
}

#[tokio::test]
async fn safe_stash_and_fast_forward_stashes_edits_and_refuses_collisions() {
    let tmp = TempDir::new().unwrap();
    let (_seed, local) = setup_behind_pair(&tmp);

    // Refuses colliding untracked file without creating a stash
    fs::write(local.join("incoming.txt"), "colliding\n").unwrap();
    fs::write(local.join("README.md"), "local readme edit\n").unwrap();
    let err_col = safe_stash_and_fast_forward_repo(&local, false, false)
        .await
        .expect_err("colliding state must be refused even with stash-and-pull");
    assert!(err_col.contains("BlockedCollision"));
    assert_eq!(git(&local, &["stash", "list"]), "");

    // Removing colliding untracked file while leaving tracked edit + non-overlapping untracked -> allowed
    fs::remove_file(local.join("incoming.txt")).unwrap();
    fs::write(local.join("extra-note.md"), "keep in stash\n").unwrap();

    let outcome = safe_stash_and_fast_forward_repo(&local, false, false)
        .await
        .expect("stash-and-ff should succeed for non-overlapping edits");

    assert!(outcome.pulled);
    assert_eq!(outcome.action, "stash_and_fast_forward");
    assert_eq!(
        outcome.before_verdict,
        PullSafetyVerdict::NeedsStashNonOverlapping
    );
    let label = outcome
        .stash_label
        .expect("stash label must be populated");
    assert!(label.starts_with("repotracker-pre-pull-"));
    assert_eq!(outcome.after_report.verdict, PullSafetyVerdict::UpToDate);
    assert_eq!(outcome.after_report.behind_count, 0);
    assert_eq!(outcome.after_report.stash_count, 1);

    let stash_list = git(&local, &["stash", "list"]);
    assert!(stash_list.contains(&label), "stash list was: {stash_list}");
    assert_eq!(
        fs::read_to_string(local.join("incoming.txt"))
            .unwrap()
            .replace("\r\n", "\n"),
        "remote version\n"
    );
    // Cleanly reset tracked file from remote HEAD before user pops stash later
    assert_eq!(
        fs::read_to_string(local.join("README.md"))
            .unwrap()
            .replace("\r\n", "\n"),
        "base\n"
    );
}

#[tokio::test]
async fn batch_safe_fast_forward_pulls_only_clean_and_skips_dirty_and_colliding() {
    let tmp_clean = TempDir::new().unwrap();
    let (_seed_c, clean) = setup_behind_pair(&tmp_clean);
    fs::write(clean.join("keep.md"), "stay safe\n").unwrap();

    let tmp_col = TempDir::new().unwrap();
    let (_seed_x, colliding) = setup_behind_pair(&tmp_col);
    fs::write(colliding.join("incoming.txt"), "local collision\n").unwrap();

    let tmp_dirty = TempDir::new().unwrap();
    let (_seed_d, dirty) = setup_behind_pair(&tmp_dirty);
    fs::write(dirty.join("README.md"), "local dirty edit\n").unwrap();

    let summary = batch_safe_fast_forward_repos(
        &[clean.clone(), colliding.clone(), dirty.clone()],
        false,
        false,
    )
    .await;

    assert_eq!(summary.total, 3);
    assert_eq!(summary.pulled_count, 1);
    assert_eq!(summary.skipped_count, 2);
    assert_eq!(summary.error_count, 0);

    assert_eq!(summary.results[0].status, "pulled");
    assert_eq!(
        fs::read_to_string(clean.join("incoming.txt"))
            .unwrap()
            .replace("\r\n", "\n"),
        "remote version\n"
    );
    assert_eq!(
        fs::read_to_string(clean.join("keep.md")).unwrap(),
        "stay safe\n"
    );

    assert_eq!(summary.results[1].status, "skipped");
    assert_eq!(
        summary.results[1].verdict,
        Some(PullSafetyVerdict::BlockedCollision)
    );
    assert_eq!(
        fs::read_to_string(colliding.join("incoming.txt")).unwrap(),
        "local collision\n"
    );

    assert_eq!(summary.results[2].status, "skipped");
    assert_eq!(
        summary.results[2].verdict,
        Some(PullSafetyVerdict::NeedsStashNonOverlapping)
    );
    assert_eq!(
        fs::read_to_string(dirty.join("README.md")).unwrap(),
        "local dirty edit\n"
    );
    assert_eq!(git(&dirty, &["stash", "list"]), "");
}
