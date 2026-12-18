use std::path::PathBuf;

use repotracker_core::config::load_config;
use repotracker_core::handoff::{build_repo_handoff_markdown, HandoffContext};
use repotracker_core::handoff_fs::{
    sanitize_handoff_dir, save_repo_handoff_file, utc_today_ymd,
};
use repotracker_core::probe::{probe_repo, ProbeOptions};
use repotracker_core::pull_actions::batch_safe_fast_forward_repos;
use repotracker_core::scanner::{run_scan, ScanRequest};
use repotracker_core::schema::PullSafetyVerdict;

use crate::{HandoffArgs, PullSafeArgs};

struct CandidateEntry {
    name: String,
    repo_key: String,
    path: String,
    verdict: PullSafetyVerdict,
    behind_count: u32,
    reason: String,
}

fn to_json_entry(entry: &CandidateEntry) -> serde_json::Value {
    serde_json::json!({
        "name": entry.name,
        "repo_key": entry.repo_key,
        "path": entry.path,
        "verdict": entry.verdict,
        "behind_count": entry.behind_count,
        "reason": entry.reason,
    })
}

pub async fn run_pull_safe_cmd(args: PullSafeArgs) -> u8 {
    let cfg = match load_config() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("error: {e}");
            return 1;
        }
    };

    let roots: Vec<PathBuf> = if !args.roots.is_empty() {
        args.roots
    } else if !cfg.scan_roots.is_empty() {
        cfg.scan_roots
    } else {
        eprintln!("error: pass --root <PATH> or configure scan roots first");
        return 1;
    };

    let snapshot = run_scan(ScanRequest {
        roots,
        single_repo: None,
        excluded: cfg.excluded_paths,
        max_depth: cfg.max_depth,
        machine_id: cfg.machine_id,
        display_name: cfg.display_name,
        probe: ProbeOptions {
            fetch: args.fetch,
            redact_subjects: cfg.redact_subjects,
            redacted_repos: cfg.redacted_repos,
            allow_safe_directory: args.safe_directory,
            ..ProbeOptions::default()
        },
        concurrency: 8,
    })
    .await;

    let mut eligible = Vec::new();
    let mut safe_paths = Vec::new();
    let mut skipped = Vec::new();

    for repo in snapshot.repos {
        let Some(ps) = repo.pull_safety else {
            continue;
        };
        if ps.behind_count == 0 {
            continue;
        }
        let is_safe = ps.verdict == PullSafetyVerdict::SafeFastForward
            && ps.safe_to_ff
            && ps.ahead_count == 0
            && ps.overlapping_local_files.is_empty()
            && ps.merge_tree_conflicts.is_empty();
        let entry = CandidateEntry {
            name: repo.name,
            repo_key: repo.repo_key,
            path: repo.path.clone(),
            verdict: ps.verdict,
            behind_count: ps.behind_count,
            reason: ps.reason,
        };
        if is_safe {
            safe_paths.push(PathBuf::from(repo.path));
            eligible.push(entry);
        } else {
            skipped.push(entry);
        }
    }

    if !args.apply {
        if args.json {
            let payload = serde_json::json!({
                "dry_run": true,
                "eligible_count": eligible.len(),
                "skipped_count": skipped.len(),
                "eligible": eligible.iter().map(to_json_entry).collect::<Vec<_>>(),
                "skipped": skipped.iter().map(to_json_entry).collect::<Vec<_>>(),
            });
            match serde_json::to_string_pretty(&payload) {
                Ok(s) => println!("{s}"),
                Err(e) => {
                    eprintln!("error: failed to serialize JSON: {e}");
                    return 1;
                }
            }
        } else {
            println!(
                "Dry run: {} eligible for safe fast-forward, {} behind repo(s) skipped.",
                eligible.len(),
                skipped.len()
            );
            for item in &eligible {
                println!(
                    "  [safe] {} ({}) -{} behind",
                    item.name, item.path, item.behind_count
                );
            }
            for item in &skipped {
                println!(
                    "  [skip] {} ({}) {:?}: {}",
                    item.name, item.path, item.verdict, item.reason
                );
            }
            if !eligible.is_empty() {
                println!("Pass --apply to run strict --ff-only on eligible repositories.");
            }
        }
        return if snapshot.error_count > 0 { 2 } else { 0 };
    }

    let summary =
        batch_safe_fast_forward_repos(&safe_paths, cfg.redact_subjects, args.safe_directory).await;

    if args.json {
        let payload = serde_json::json!({
            "dry_run": false,
            "summary": summary,
            "skipped_behind": skipped.iter().map(to_json_entry).collect::<Vec<_>>(),
        });
        match serde_json::to_string_pretty(&payload) {
            Ok(s) => println!("{s}"),
            Err(e) => {
                eprintln!("error: failed to serialize JSON: {e}");
                return 1;
            }
        }
    } else {
        println!(
            "Batch fast-forward complete: {} pulled, {} skipped during re-check, {} error(s); {} other behind repo(s) left untouched.",
            summary.pulled_count,
            summary.skipped_count,
            summary.error_count,
            skipped.len()
        );
        for item in &summary.results {
            println!("  [{}] {} ({}): {}", item.status, item.name, item.path, item.message);
        }
    }

    if summary.error_count > 0 || snapshot.error_count > 0 {
        2
    } else {
        0
    }
}

pub async fn run_handoff_cmd(args: HandoffArgs) -> u8 {
    if !args.repo.is_dir() {
        eprintln!(
            "error: repository directory does not exist: {}",
            args.repo.display()
        );
        return 1;
    }

    let cfg = match load_config() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("error: {e}");
            return 1;
        }
    };

    let repo = probe_repo(
        &args.repo,
        &cfg.machine_id,
        &ProbeOptions {
            fetch: args.fetch,
            redact_subjects: cfg.redact_subjects || args.redact_subjects,
            redacted_repos: cfg.redacted_repos,
            allow_safe_directory: args.safe_directory,
            ..ProbeOptions::default()
        },
    )
    .await;

    let raw_dir = args
        .handoff_dir
        .as_deref()
        .unwrap_or(cfg.handoff_dir.as_str());
    let handoff_dir = match sanitize_handoff_dir(raw_dir) {
        Ok(dir) => dir,
        Err(e) => {
            eprintln!("error: {e}");
            return 1;
        }
    };
    let date_ymd = utc_today_ymd();

    let ctx = HandoffContext {
        machine_id: &cfg.machine_id,
        machine_name: &cfg.display_name,
        machine_os: std::env::consts::OS,
        is_remote: false,
        handoff_dir: &handoff_dir,
        date_ymd: &date_ymd,
    };
    let markdown = build_repo_handoff_markdown(&ctx, &repo);
    let saved = if args.write {
        match save_repo_handoff_file(&args.repo, &handoff_dir, &repo.name, &markdown) {
            Ok(info) => Some(info),
            Err(e) => {
                eprintln!("error: {e}");
                return 1;
            }
        }
    } else {
        None
    };

    if args.json {
        let verdict = repo
            .pull_safety
            .as_ref()
            .map(|r| r.verdict)
            .unwrap_or(PullSafetyVerdict::Unknown);
        let payload = serde_json::json!({
            "repo_key": repo.repo_key,
            "name": repo.name,
            "path": repo.path,
            "verdict": verdict,
            "handoff_dir": handoff_dir,
            "saved": saved,
            "markdown": markdown,
        });
        match serde_json::to_string_pretty(&payload) {
            Ok(s) => println!("{s}"),
            Err(e) => {
                eprintln!("error: failed to serialize JSON: {e}");
                return 1;
            }
        }
    } else {
        if let Some(info) = saved {
            eprintln!(
                "saved handoff to {} (created_dir={})",
                info.saved_path, info.created_dir
            );
        }
        print!("{markdown}");
    }

    if repo.error.is_some() { 2 } else { 0 }
}
