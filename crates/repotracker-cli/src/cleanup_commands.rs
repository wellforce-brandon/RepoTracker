use std::path::PathBuf;

use repotracker_core::cleanup_actions::{
    batch_remove_safe_worktrees, delete_merged_branch, drop_stash, inspect_stash,
};
use repotracker_core::config::load_config;
use repotracker_core::probe::ProbeOptions;
use repotracker_core::probe_worktree::classify_worktree_bucket;
use repotracker_core::scanner::{run_scan, ScanRequest};

use crate::{CleanupAction, CleanupArgs, PlansArgs};

pub async fn run_plans_cmd(args: PlansArgs) -> u8 {
    let cfg = match load_config() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("error: {e}");
            return 1;
        }
    };

    let roots: Vec<PathBuf> = if !args.roots.is_empty() {
        args.roots
    } else if args.repo.is_some() {
        Vec::new()
    } else {
        cfg.scan_roots
    };
    if roots.is_empty() && args.repo.is_none() {
        eprintln!("error: no scan roots configured; pass --repo <PATH> or --root <PATH>");
        return 1;
    }

    let snapshot = run_scan(ScanRequest {
        roots,
        single_repo: args.repo,
        excluded: cfg.excluded_paths,
        max_depth: cfg.max_depth,
        machine_id: cfg.machine_id,
        display_name: cfg.display_name,
        probe: ProbeOptions {
            redact_subjects: cfg.redact_subjects,
            redacted_repos: cfg.redacted_repos,
            allow_safe_directory: args.safe_directory,
            ..ProbeOptions::default()
        },
        concurrency: 8,
    })
    .await;

    let mut rows = Vec::new();
    for repo in &snapshot.repos {
        for plan in &repo.plans {
            if plan.is_handoff && !args.include_handoffs {
                continue;
            }
            if args.open_only && plan.open_tasks == 0 {
                continue;
            }
            if args.uncommitted_only && plan.committed {
                continue;
            }
            rows.push(serde_json::json!({
                "repo_key": repo.repo_key,
                "repo_name": repo.name,
                "path": plan.path,
                "title": plan.title,
                "open_tasks": plan.open_tasks,
                "done_tasks": plan.done_tasks,
                "committed": plan.committed,
                "is_handoff": plan.is_handoff,
                "modified_at": plan.modified_at,
            }));
        }
    }

    if args.json {
        println!("{}", serde_json::to_string_pretty(&rows).unwrap_or_default());
        return 0;
    }

    if rows.is_empty() {
        println!("No matching plan files found.");
        return 0;
    }

    println!("Found {} plan file(s):", rows.len());
    for row in &rows {
        let repo = row["repo_name"].as_str().unwrap_or("");
        let path = row["path"].as_str().unwrap_or("");
        let title = row["title"].as_str().unwrap_or("(redacted)");
        let open = row["open_tasks"].as_u64().unwrap_or(0);
        let done = row["done_tasks"].as_u64().unwrap_or(0);
        let state = if row["committed"].as_bool().unwrap_or(false) {
            "committed"
        } else {
            "uncommitted"
        };
        println!("  [{repo}] {title} ({path}) | open:{open} done:{done} | {state}");
    }
    0
}

pub async fn run_cleanup_cmd(args: CleanupArgs) -> u8 {
    match args.action {
        CleanupAction::InspectStash {
            repo,
            stash_ref,
            json,
            safe_directory,
        } => match inspect_stash(&repo, &stash_ref, safe_directory).await {
            Ok(info) => {
                if json {
                    println!("{}", serde_json::to_string_pretty(&info).unwrap_or_default());
                } else {
                    println!(
                        "{} ({}) | {} file(s) +{} -{}\n{}\n",
                        info.ref_name,
                        &info.sha[..7.min(info.sha.len())],
                        info.files_changed,
                        info.insertions,
                        info.deletions,
                        info.subject
                    );
                    println!("{}", info.stat);
                    if !info.diff.is_empty() {
                        println!("{}", info.diff);
                    }
                    if info.diff_truncated {
                        eprintln!("(diff truncated at 64 KiB)");
                    }
                }
                0
            }
            Err(err) => {
                eprintln!("error: {err}");
                1
            }
        },
        CleanupAction::DropStash {
            repo,
            stash_ref,
            sha,
            apply,
            json,
            safe_directory,
        } => {
            if !apply {
                println!(
                    "Dry run: would drop {stash_ref} (expected SHA {sha}) in {}. Pass --apply to execute.",
                    repo.display()
                );
                return 0;
            }
            match drop_stash(&repo, &stash_ref, &sha, safe_directory).await {
                Ok(out) => {
                    if json {
                        println!("{}", serde_json::to_string_pretty(&out).unwrap_or_default());
                    } else {
                        println!(
                            "Dropped {} ({}); {} stash(es) remaining.",
                            out.ref_name,
                            &out.sha[..7.min(out.sha.len())],
                            out.remaining_stashes
                        );
                    }
                    0
                }
                Err(err) => {
                    eprintln!("error: {err}");
                    1
                }
            }
        }
        CleanupAction::Worktrees {
            repo,
            agent_only,
            delete_branches,
            apply,
            json,
            safe_directory,
        } => {
            let snapshot = run_scan(ScanRequest {
                roots: Vec::new(),
                single_repo: Some(repo.clone()),
                excluded: Vec::new(),
                max_depth: 1,
                machine_id: "local".to_string(),
                display_name: "local".to_string(),
                probe: ProbeOptions {
                    allow_safe_directory: safe_directory,
                    ..ProbeOptions::default()
                },
                concurrency: 1,
            })
            .await;

            let Some(state) = snapshot.repos.first() else {
                eprintln!("error: could not probe repository {}", repo.display());
                return 1;
            };
            if let Some(ref err) = state.error {
                eprintln!("error: {err}");
                return 1;
            }

            let safe_paths: Vec<String> = state
                .worktrees
                .iter()
                .filter(|wt| classify_worktree_bucket(wt) == "safe_to_remove")
                .filter(|wt| !agent_only || wt.agent_kind.is_some())
                .map(|wt| wt.path.clone())
                .collect();

            if !apply {
                if json {
                    println!(
                        "{}",
                        serde_json::to_string_pretty(&serde_json::json!({
                            "dry_run": true,
                            "safe_to_remove": safe_paths,
                            "delete_branches": delete_branches,
                        }))
                        .unwrap_or_default()
                    );
                } else if safe_paths.is_empty() {
                    println!("No clean merged or prunable worktrees found.");
                } else {
                    println!(
                        "Dry run: {} safe worktree(s) eligible for removal (pass --apply to remove):",
                        safe_paths.len()
                    );
                    for p in &safe_paths {
                        println!("  {p}");
                    }
                }
                return 0;
            }

            let outcome =
                batch_remove_safe_worktrees(&repo, &safe_paths, delete_branches, safe_directory)
                    .await;
            if json {
                println!(
                    "{}",
                    serde_json::to_string_pretty(&outcome).unwrap_or_default()
                );
            } else {
                println!(
                    "Removed {}, skipped {}, errors {} (total {}).",
                    outcome.removed_count, outcome.skipped_count, outcome.error_count, outcome.total
                );
                for item in &outcome.results {
                    println!("  [{}] {} | {}", item.status, item.worktree_path, item.message);
                }
            }
            if outcome.error_count > 0 { 1 } else { 0 }
        }
        CleanupAction::DeleteBranch {
            repo,
            branch,
            apply,
            json,
            safe_directory,
        } => {
            if !apply {
                println!(
                    "Dry run: would run `git branch -d {branch}` in {} after verifying merged status. Pass --apply to execute.",
                    repo.display()
                );
                return 0;
            }
            match delete_merged_branch(&repo, &branch, safe_directory).await {
                Ok(out) => {
                    if json {
                        println!("{}", serde_json::to_string_pretty(&out).unwrap_or_default());
                    } else {
                        println!("{}", out.message);
                    }
                    0
                }
                Err(err) => {
                    eprintln!("error: {err}");
                    1
                }
            }
        }
    }
}
