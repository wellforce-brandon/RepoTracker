use std::fs;
use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use repotracker_core::config::AppScannerConfig;
use repotracker_core::job_executor::execute_claimed_job_with_outbox;
use repotracker_core::worker_jobs::{RemoteJob, RemoteJobPayload};
use tempfile::TempDir;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

fn git(cwd: &Path, args: &[&str]) -> String {
    let out = Command::new("git")
        .current_dir(cwd)
        .args(args)
        .output()
        .expect("git command should run");
    assert!(
        out.status.success(),
        "git {:?} failed in {}: {}",
        args,
        cwd.display(),
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

fn configure_git_user(repo: &Path) {
    git(repo, &["config", "user.email", "test@example.com"]);
    git(repo, &["config", "user.name", "Test User"]);
    git(repo, &["config", "commit.gpgsign", "false"]);
}

async fn spawn_ok_ingest_server(completed_count: Arc<AtomicUsize>) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();

    tokio::spawn(async move {
        loop {
            let Ok((mut sock, _)) = listener.accept().await else {
                break;
            };
            let count = completed_count.clone();
            tokio::spawn(async move {
                let mut buf = Vec::new();
                let mut tmp = [0u8; 4096];
                let header_end;
                loop {
                    let n = sock.read(&mut tmp).await.unwrap_or(0);
                    if n == 0 {
                        return;
                    }
                    buf.extend_from_slice(&tmp[..n]);
                    if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                        header_end = pos + 4;
                        break;
                    }
                }
                let header_str = String::from_utf8_lossy(&buf[..header_end]);
                let first_line = header_str.lines().next().unwrap_or("");
                let path = first_line.split_whitespace().nth(1).unwrap_or("").to_string();
                let content_len: usize = header_str
                    .lines()
                    .find_map(|l| {
                        let (k, v) = l.split_once(':')?;
                        if k.eq_ignore_ascii_case("content-length") {
                            v.trim().parse().ok()
                        } else {
                            None
                        }
                    })
                    .unwrap_or(0);
                while buf.len() < header_end + content_len {
                    let n = sock.read(&mut tmp).await.unwrap_or(0);
                    if n == 0 {
                        break;
                    }
                    buf.extend_from_slice(&tmp[..n]);
                }
                if path.ends_with("/complete") {
                    count.fetch_add(1, Ordering::SeqCst);
                }
                let body = "{\"ok\":true}";
                let reply = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
                let _ = sock.write_all(reply.as_bytes()).await;
            });
        }
    });

    format!("http://127.0.0.1:{}", addr.port())
}

fn sample_job(action: &str, payload: RemoteJobPayload) -> RemoteJob {
    RemoteJob {
        job_id: "job-test-1".to_string(),
        machine_id: "test-host".to_string(),
        action: action.to_string(),
        payload,
        status: "running".to_string(),
        requested_by: "mcp".to_string(),
        created_at: 100,
        expires_at: 1000,
        started_at: Some(101),
        completed_at: None,
        result: None,
        error_message: None,
    }
}

#[tokio::test]
async fn executor_refuses_when_disabled_and_fast_forwards_only_safe_repos() {
    let tmp = TempDir::new().unwrap();
    let root = tmp.path().join("repos");
    let outbox = tmp.path().join("outbox");
    fs::create_dir_all(&root).unwrap();

    // Set up a bare remote + seed commit
    let remote = tmp.path().join("origin.git");
    git(tmp.path(), &["init", "--bare", "-b", "main", remote.to_str().unwrap()]);

    let seed = tmp.path().join("seed");
    git(tmp.path(), &["clone", remote.to_str().unwrap(), seed.to_str().unwrap()]);
    configure_git_user(&seed);
    fs::write(seed.join("app.txt"), "v1\n").unwrap();
    git(&seed, &["add", "app.txt"]);
    git(&seed, &["commit", "-m", "initial"]);
    git(&seed, &["push", "-u", "origin", "main"]);

    // Clone 1: clean behind clone
    let clean_repo = root.join("clean-repo");
    git(tmp.path(), &["clone", remote.to_str().unwrap(), clean_repo.to_str().unwrap()]);
    configure_git_user(&clean_repo);

    // Clone 2: dirty colliding clone
    let dirty_repo = root.join("dirty-repo");
    git(tmp.path(), &["clone", remote.to_str().unwrap(), dirty_repo.to_str().unwrap()]);
    configure_git_user(&dirty_repo);

    // Advance remote by 1 commit touching app.txt
    fs::write(seed.join("app.txt"), "v2\n").unwrap();
    git(&seed, &["add", "app.txt"]);
    git(&seed, &["commit", "-m", "upstream v2"]);
    git(&seed, &["push", "origin", "main"]);
    let upstream_head = git(&seed, &["rev-parse", "HEAD"]);

    // Fetch both clones so they know origin/main is ahead
    git(&clean_repo, &["fetch", "origin"]);
    git(&dirty_repo, &["fetch", "origin"]);

    // Dirty app.txt in dirty-repo so pull would collide
    fs::write(dirty_repo.join("app.txt"), "local-unsaved\n").unwrap();

    let completed = Arc::new(AtomicUsize::new(0));
    let url = spawn_ok_ingest_server(completed.clone()).await;

    // 1. Refuses when allow_remote_actions is false
    let mut cfg = AppScannerConfig {
        machine_id: "test-host".to_string(),
        display_name: "Test Host".to_string(),
        scan_roots: vec![root.clone()],
        excluded_paths: vec![],
        server_url: Some(url),
        max_depth: 3,
        redact_subjects: false,
        redacted_repos: vec![],
        handoff_dir: "tasks/handoffs".to_string(),
        allow_remote_actions: false,
        auto_fetch_repos: Vec::new(),
        auto_fetch_interval_hours: 24,
        ..AppScannerConfig::default()
    };

    let refused = execute_claimed_job_with_outbox(
        &cfg,
        "tok",
        &sample_job("pull_safe", RemoteJobPayload::default()),
        Some(&outbox),
    )
    .await;
    assert_eq!(refused.status, "failed");
    assert!(refused.error_message.unwrap_or_default().contains("disabled"));

    // 2. When enabled, fast-forwards clean-repo and leaves dirty-repo untouched
    cfg.allow_remote_actions = true;
    let res = execute_claimed_job_with_outbox(
        &cfg,
        "tok",
        &sample_job("pull_safe", RemoteJobPayload::default()),
        Some(&outbox),
    )
    .await;
    assert_eq!(res.status, "succeeded");
    let body = res.result.unwrap();
    assert_eq!(body["summary"]["pulled_count"].as_u64(), Some(1));
    assert_eq!(body["summary"]["error_count"].as_u64(), Some(0));
    assert_eq!(body["snapshot_pushed"].as_bool(), Some(true));
    assert_eq!(git(&clean_repo, &["rev-parse", "HEAD"]), upstream_head);
    assert_eq!(
        fs::read_to_string(dirty_repo.join("app.txt"))
            .unwrap()
            .replace("\r\n", "\n"),
        "local-unsaved\n"
    );
    assert!(completed.load(Ordering::SeqCst) >= 1);
}

#[test]
fn classify_pull_safe_status_reports_failed_partial_and_succeeded() {
    use repotracker_core::job_executor::classify_pull_safe_status;
    let (s_ok, e_ok) = classify_pull_safe_status(2, 1, 0);
    assert_eq!(s_ok, "succeeded");
    assert!(e_ok.is_none());

    let (s_partial, e_partial) = classify_pull_safe_status(1, 0, 2);
    assert_eq!(s_partial, "partial");
    assert!(e_partial.unwrap_or_default().contains("2"));

    let (s_fail, e_fail) = classify_pull_safe_status(0, 0, 3);
    assert_eq!(s_fail, "failed");
    assert!(e_fail.unwrap_or_default().contains("All 3"));
}

#[tokio::test]
async fn read_plan_file_job_reads_discovered_plans_enforces_redaction_and_caps_size() {
    let tmp = TempDir::new().unwrap();
    let root = tmp.path().join("repos");
    fs::create_dir_all(&root).unwrap();

    let repo = root.join("caravail");
    fs::create_dir_all(repo.join("tasks")).unwrap();
    git(&repo, &["init", "-b", "main"]);
    configure_git_user(&repo);
    git(
        &repo,
        &[
            "remote",
            "add",
            "origin",
            "https://github.com/acme/caravail.git",
        ],
    );

    let plan_content = "---\nstatus: active\n---\n# Caravail v1\n- [ ] Build remote fetch\n";
    fs::write(repo.join("tasks").join("plan.md"), plan_content).unwrap();
    let big_content = format!("# Big Plan\n{}\n", "x".repeat(300 * 1024));
    fs::write(repo.join("tasks").join("big-plan.md"), &big_content).unwrap();
    fs::write(repo.join("notes.txt"), "not markdown\n").unwrap();
    git(&repo, &["add", "tasks/plan.md", "notes.txt"]);
    git(&repo, &["commit", "-m", "add plan"]);

    let mut cfg = AppScannerConfig {
        machine_id: "pendragon".to_string(),
        display_name: "Pendragon".to_string(),
        scan_roots: vec![root.clone()],
        excluded_paths: vec![],
        server_url: Some("http://127.0.0.1:9".to_string()),
        max_depth: 3,
        redact_subjects: false,
        redacted_repos: vec![],
        allow_remote_actions: true,
        ..AppScannerConfig::default()
    };

    // 1. Reads discovered committed plan file
    let ok_res = execute_claimed_job_with_outbox(
        &cfg,
        "tok",
        &sample_job(
            "read_plan_file",
            RemoteJobPayload {
                repo_key: Some("github.com/acme/caravail".to_string()),
                rel_path: Some("tasks/plan.md".to_string()),
                ..Default::default()
            },
        ),
        None,
    )
    .await;
    assert_eq!(ok_res.status, "succeeded", "err={:?}", ok_res.error_message);
    let ok_body = ok_res.result.unwrap();
    assert_eq!(ok_body["action"].as_str(), Some("read_plan_file"));
    assert_eq!(ok_body["repo_name"].as_str(), Some("caravail"));
    assert_eq!(ok_body["path"].as_str(), Some("tasks/plan.md"));
    assert_eq!(ok_body["truncated"].as_bool(), Some(false));
    assert!(ok_body["content"]
        .as_str()
        .unwrap_or("")
        .contains("# Caravail v1"));

    // 2. Caps large >256 KB uncommitted plan with truncated = true
    let big_res = execute_claimed_job_with_outbox(
        &cfg,
        "tok",
        &sample_job(
            "read_plan_file",
            RemoteJobPayload {
                repo_key: Some("github.com/acme/caravail".to_string()),
                rel_path: Some("tasks/big-plan.md".to_string()),
                ..Default::default()
            },
        ),
        None,
    )
    .await;
    assert_eq!(big_res.status, "succeeded");
    let big_body = big_res.result.unwrap();
    assert_eq!(big_body["truncated"].as_bool(), Some(true));
    assert_eq!(
        big_body["content"].as_str().map(str::len),
        Some(256 * 1024)
    );

    // 3. Refuses traversal and non-plan files
    let bad_path = execute_claimed_job_with_outbox(
        &cfg,
        "tok",
        &sample_job(
            "read_plan_file",
            RemoteJobPayload {
                repo_key: Some("github.com/acme/caravail".to_string()),
                rel_path: Some("../escape.md".to_string()),
                ..Default::default()
            },
        ),
        None,
    )
    .await;
    assert_eq!(bad_path.status, "failed");

    let missing_repo = execute_claimed_job_with_outbox(
        &cfg,
        "tok",
        &sample_job(
            "read_plan_file",
            RemoteJobPayload {
                repo_key: Some("github.com/acme/missing".to_string()),
                rel_path: Some("tasks/plan.md".to_string()),
                ..Default::default()
            },
        ),
        None,
    )
    .await;
    assert_eq!(missing_repo.status, "failed");
    assert!(missing_repo
        .error_message
        .unwrap_or_default()
        .contains("not found"));

    // 4. Refuses redacted repos
    cfg.redacted_repos = vec!["caravail".to_string()];
    let redacted = execute_claimed_job_with_outbox(
        &cfg,
        "tok",
        &sample_job(
            "read_plan_file",
            RemoteJobPayload {
                repo_key: Some("github.com/acme/caravail".to_string()),
                rel_path: Some("tasks/plan.md".to_string()),
                ..Default::default()
            },
        ),
        None,
    )
    .await;
    assert_eq!(redacted.status, "failed");
    assert!(redacted
        .error_message
        .unwrap_or_default()
        .contains("redacted"));
}
