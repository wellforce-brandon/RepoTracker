use std::collections::HashSet;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use repotracker_core::outbox::{list_pending, write_snapshot};
use repotracker_core::schema::{MachineInfo, RepoState, Snapshot, WorkingTree, SNAPSHOT_SCHEMA_VERSION};
use repotracker_core::worker_client::flush_outbox;
use tempfile::TempDir;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

fn make_sample_snapshot(repo_count: usize) -> Snapshot {
    let repos = (0..repo_count)
        .map(|i| RepoState {
            repo_key: format!("github.com/wellforce-brandon/repo-{i}"),
            name: format!("repo-{i}"),
            path: format!("C:\\Github\\repo-{i}"),
            remote_url: Some(format!("https://github.com/wellforce-brandon/repo-{i}.git")),
            current_branch: Some("main".to_string()),
            detached: false,
            default_branch: "main".to_string(),
            upstream: Some("origin/main".to_string()),
            ahead: 0,
            behind: 0,
            default_behind_origin: Some(0),
            default_ahead_origin: Some(0),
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
            plan_parser_version: 2,
            pull_safety: None,
            error: None,
        })
        .collect();

    Snapshot {
        schema_version: SNAPSHOT_SCHEMA_VERSION,
        snapshot_id: "11111111-2222-4333-8444-555555555555".to_string(),
        machine: MachineInfo {
            machine_id: "colt-shine".to_string(),
            display_name: "Colt-Shine".to_string(),
            os: "windows".to_string(),
            git_version: Some("2.56.1".to_string()),
            app_version: "1.6.0".to_string(),
        },
        scanned_at: 1_800_000_000,
        duration_ms: 42,
        repo_count,
        error_count: 0,
        repos,
    }
}

async fn spawn_mock_ingest_server(
    fail_second_batch: Arc<AtomicBool>,
    stored_keys: Arc<Mutex<HashSet<(String, String)>>>,
    completed_ids: Arc<Mutex<Vec<String>>>,
    batch_calls: Arc<AtomicUsize>,
) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();

    tokio::spawn(async move {
        loop {
            let Ok((mut sock, _)) = listener.accept().await else {
                break;
            };
            let fail_flag = fail_second_batch.clone();
            let stored = stored_keys.clone();
            let completed = completed_ids.clone();
            let calls = batch_calls.clone();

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
                let (path, content_len) = {
                    let header_str = String::from_utf8_lossy(&buf[..header_end]);
                    let first_line = header_str.lines().next().unwrap_or("");
                    let path = first_line
                        .split_whitespace()
                        .nth(1)
                        .unwrap_or("")
                        .to_string();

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
                    (path, content_len)
                };

                while buf.len() < header_end + content_len {
                    let n = sock.read(&mut tmp).await.unwrap_or(0);
                    if n == 0 {
                        break;
                    }
                    buf.extend_from_slice(&tmp[..n]);
                }

                let body_bytes = &buf[header_end..(header_end + content_len).min(buf.len())];
                let (status, resp_json) = if path.ends_with("/repos") {
                    let call_num = calls.fetch_add(1, Ordering::SeqCst) + 1;
                    if call_num == 2 && fail_flag.load(Ordering::SeqCst) {
                        // Drop socket mid-push on second batch to simulate network kill
                        drop(sock);
                        return;
                    }
                    let snap_id = path
                        .split('/')
                        .nth(3)
                        .unwrap_or_default()
                        .to_string();
                    let val: serde_json::Value = serde_json::from_slice(body_bytes).unwrap();
                    if let Some(arr) = val.get("repos").and_then(|v| v.as_array()) {
                        let mut guard = stored.lock().unwrap();
                        for r in arr {
                            if let Some(rk) = r.get("repo_key").and_then(|k| k.as_str()) {
                                // Idempotent composite primary key simulation
                                guard.insert((snap_id.clone(), rk.to_string()));
                            }
                        }
                    }
                    ("200 OK", "{\"ok\":true}")
                } else if path.ends_with("/complete") {
                    let snap_id = path
                        .split('/')
                        .nth(3)
                        .unwrap_or_default()
                        .to_string();
                    completed.lock().unwrap().push(snap_id);
                    ("200 OK", "{\"ok\":true,\"completed\":true}")
                } else {
                    ("404 Not Found", "{\"error\":\"not found\"}")
                };

                let reply = format!(
                    "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{resp_json}",
                    resp_json.len()
                );
                let _ = sock.write_all(reply.as_bytes()).await;
            });
        }
    });

    format!("http://127.0.0.1:{}", addr.port())
}

#[tokio::test]
async fn outbox_retains_on_mid_push_failure_and_deduplicates_on_retry() {
    let tmp = TempDir::new().unwrap();
    let outbox_dir = tmp.path().join("outbox");
    let snap = make_sample_snapshot(15); // 2 batches (10 + 5)
    write_snapshot(&outbox_dir, &snap).unwrap();

    let fail_second = Arc::new(AtomicBool::new(true));
    let stored_keys = Arc::new(Mutex::new(HashSet::new()));
    let completed_ids = Arc::new(Mutex::new(Vec::new()));
    let batch_calls = Arc::new(AtomicUsize::new(0));

    let url = spawn_mock_ingest_server(
        fail_second.clone(),
        stored_keys.clone(),
        completed_ids.clone(),
        batch_calls.clone(),
    )
    .await;

    // 1. Mid-push network failure: snapshot stays in outbox, complete is not called
    let first_err = flush_outbox(&outbox_dir, &url, "tok-123").await;
    assert!(first_err.is_err());
    assert_eq!(list_pending(&outbox_dir).unwrap().len(), 1);
    assert!(completed_ids.lock().unwrap().is_empty());

    // 2. Network restored: flush succeeds, outbox empties, no duplicate rows stored
    fail_second.store(false, Ordering::SeqCst);
    let flushed = flush_outbox(&outbox_dir, &url, "tok-123").await.unwrap();
    assert_eq!(flushed, 1);
    assert!(list_pending(&outbox_dir).unwrap().is_empty());
    assert_eq!(stored_keys.lock().unwrap().len(), 15);
    assert_eq!(
        completed_ids.lock().unwrap().as_slice(),
        &["11111111-2222-4333-8444-555555555555".to_string()]
    );
}
