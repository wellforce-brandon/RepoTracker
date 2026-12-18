use std::path::PathBuf;

use repotracker_core::config::{load_config, save_config};
use repotracker_core::probe::ProbeOptions;
use repotracker_core::process::detect_git_version;
use repotracker_core::pull_safety::review_repo_pull_safety;
use repotracker_core::remote::slugify_machine_id;
use repotracker_core::scanner::{run_scan, ScanRequest};
use repotracker_core::schema::PullSafetyReport;
use repotracker_core::token::store_machine_token_for_platform;
use repotracker_core::worker_admin::{
    create_pairing_code, ensure_managed_worker_token, redeem_pairing_code, remove_machine,
    revoke_machine_tokens, RedeemPairingRequest,
};
use repotracker_core::worker_client::{fetch_machines, normalize_server_url};

use crate::{MachinesAction, MachinesArgs, PairArgs, ReviewPullArgs};

async fn require_worker_creds() -> Result<(String, String), String> {
    let cfg = load_config().map_err(|e| format!("failed to load config: {e}"))?;
    let server_url = cfg
        .server_url
        .ok_or_else(|| "server_url is not configured; run `repotracker pair` or `repotracker config set --server-url`".to_string())?;
    let (token, notice) = ensure_managed_worker_token(&server_url).await?;
    if let Some(msg) = notice {
        eprintln!("{msg}");
    }
    Ok((server_url, token))
}

pub async fn run_pair_cmd(args: PairArgs) -> u8 {
    let base_url = match normalize_server_url(&args.server_url) {
        Ok(u) => u,
        Err(e) => {
            eprintln!("error: {e}");
            return 1;
        }
    };

    let mut cfg = match load_config() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("error: failed to load config: {e}");
            return 1;
        }
    };

    let raw_machine = args.machine.unwrap_or_else(|| cfg.machine_id.clone());
    let machine_id = slugify_machine_id(&raw_machine);
    if machine_id.is_empty() {
        eprintln!("error: machine_id must not be empty");
        return 1;
    }

    let display_name = args
        .display_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| cfg.display_name.clone());

    let git_version = detect_git_version().await.map(|(_, _, _, v)| v);
    let req = RedeemPairingRequest {
        code: args.code,
        machine_id: machine_id.clone(),
        display_name: Some(display_name.clone()),
        os: Some(std::env::consts::OS.to_string()),
        git_version,
        app_version: Some(env!("CARGO_PKG_VERSION").to_string()),
    };

    let redeemed = match redeem_pairing_code(&base_url, &req).await {
        Ok(r) => r,
        Err(e) => {
            eprintln!("error: {e}");
            return 1;
        }
    };

    let store_location = match store_machine_token_for_platform(&redeemed.token) {
        Ok(loc) => loc,
        Err(e) => {
            eprintln!("error: failed to save issued bearer token: {e}");
            return 1;
        }
    };

    cfg.server_url = Some(base_url.clone());
    cfg.machine_id = redeemed.machine_id.clone();
    cfg.display_name = redeemed.display_name.clone();
    if let Err(e) = save_config(&cfg) {
        eprintln!("error: token saved to {store_location}, but failed to save config: {e}");
        return 1;
    }

    println!(
        "Paired '{}' ({}) with {} (token stored in {})",
        redeemed.machine_id, redeemed.display_name, base_url, store_location
    );
    #[cfg(not(windows))]
    println!("Note: credentials saved with mode 0600 at ~/.config/repotracker/credentials (auto-loaded by repotracker; no EnvironmentFile needed).");
    0
}

pub async fn run_machines_cmd(args: MachinesArgs) -> u8 {
    let (url, token) = match require_worker_creds().await {
        Ok(v) => v,
        Err(e) => {
            eprintln!("error: {e}");
            return 1;
        }
    };

    match args.action {
        MachinesAction::List => match fetch_machines(&url, &token).await {
            Ok(res) => {
                if res.machines.is_empty() {
                    println!("No machines registered.");
                    return 0;
                }
                for m in &res.machines {
                    let status = if m.stale { "stale" } else { "online" };
                    let auth = m.auth_source.as_deref().unwrap_or("unknown");
                    let agent = if !m.agent_online {
                        "offline"
                    } else if m.allow_remote_actions {
                        "ready"
                    } else {
                        "read-only"
                    };
                    println!(
                        "{} ({}) [{}] os={} app={} git={} repos={} dirty={} auth={} tokens={} agent={}",
                        m.machine_id,
                        m.display_name,
                        status,
                        m.os,
                        m.app_version,
                        m.git_version.as_deref().unwrap_or("-"),
                        m.repo_count,
                        m.dirty_count,
                        auth,
                        m.active_token_count,
                        agent,
                    );
                }
                0
            }
            Err(e) => {
                eprintln!("error: {e}");
                1
            }
        },
        MachinesAction::PairCode {
            machine,
            display_name,
            minutes,
        } => {
            match create_pairing_code(
                &url,
                &token,
                machine.as_deref(),
                display_name.as_deref(),
                minutes,
            )
            .await
            {
                Ok(created) => {
                    println!("code_id:   {}", created.code_id);
                    println!("code:      {}", created.code);
                    println!("expires:   {}s", created.expires_in_secs);
                    println!(
                        "cli_cmd:   repotracker pair {} {}",
                        url, created.code
                    );
                    0
                }
                Err(e) => {
                    eprintln!("error: {e}");
                    1
                }
            }
        }
        MachinesAction::Revoke { machine_id } => {
            match revoke_machine_tokens(&url, &token, &machine_id).await {
                Ok(res) => {
                    println!(
                        "Revoked {} D1 token(s) for '{}' (has_static_env_token={})",
                        res.revoked_count, res.machine_id, res.has_static_env_token
                    );
                    if let Some(note) = res.note {
                        println!("Note: {note}");
                    }
                    0
                }
                Err(e) => {
                    eprintln!("error: {e}");
                    1
                }
            }
        }
        MachinesAction::Remove { machine_id } => {
            match remove_machine(&url, &token, &machine_id).await {
                Ok(res) => {
                    println!(
                        "Removed '{}': removed={} deleted_snapshots={} revoked_tokens={}",
                        res.machine_id, res.removed, res.deleted_snapshots, res.revoked_tokens
                    );
                    0
                }
                Err(e) => {
                    eprintln!("error: {e}");
                    1
                }
            }
        }
    }
}

struct CliPullReviewEntry {
    name: String,
    repo_key: String,
    path: String,
    pull_safety: PullSafetyReport,
}

fn print_pull_report(label: &str, r: &PullSafetyReport) {
    println!(
        "{label}: {:?} | safe_to_ff={} | behind={} ahead={} | {}",
        r.verdict, r.safe_to_ff, r.behind_count, r.ahead_count, r.reason
    );
    if !r.overlapping_local_files.is_empty() {
        println!("  colliding_local_files: {}", r.overlapping_local_files.join(", "));
    }
    if !r.merge_tree_conflicts.is_empty() {
        println!("  merge_tree_conflicts: {}", r.merge_tree_conflicts.join(", "));
    }
    if !r.local_staged_files.is_empty() {
        println!("  local_staged_files: {}", r.local_staged_files.join(", "));
    }
    if !r.local_modified_files.is_empty() {
        println!("  local_modified_files: {}", r.local_modified_files.join(", "));
    }
    if !r.local_untracked_files.is_empty() {
        println!("  local_untracked_files: {}", r.local_untracked_files.join(", "));
    }
    if !r.incoming_files.is_empty() {
        println!("  incoming_files: {}", r.incoming_files.join(", "));
    }
}

pub async fn run_review_pull_cmd(args: ReviewPullArgs) -> u8 {
    let cfg = match load_config() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("error: {e}");
            return 1;
        }
    };
    let redact = cfg.redact_subjects || args.redact_subjects;

    if let Some(repo_path) = args.repo {
        if !repo_path.exists() {
            eprintln!("error: repository path does not exist: {}", repo_path.display());
            return 1;
        }
        return match review_repo_pull_safety(&repo_path, args.fetch, redact, args.safe_directory).await
        {
            Ok(report) => {
                if args.json {
                    match serde_json::to_string_pretty(&report) {
                        Ok(s) => println!("{s}"),
                        Err(e) => {
                            eprintln!("error: failed to serialize JSON: {e}");
                            return 1;
                        }
                    }
                } else {
                    print_pull_report(&repo_path.display().to_string(), &report);
                }
                0
            }
            Err(e) => {
                eprintln!("error: {e}");
                1
            }
        };
    }

    let roots: Vec<PathBuf> = if !args.roots.is_empty() {
        args.roots
    } else if !cfg.scan_roots.is_empty() {
        cfg.scan_roots
    } else {
        eprintln!("error: pass --repo <PATH>, --root <PATH>, or configure scan roots");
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
            redact_subjects: redact,
            redacted_repos: cfg.redacted_repos,
            allow_safe_directory: args.safe_directory,
            ..ProbeOptions::default()
        },
        concurrency: 8,
    })
    .await;

    let entries: Vec<CliPullReviewEntry> = snapshot
        .repos
        .into_iter()
        .filter_map(|r| {
            let ps = r.pull_safety?;
            if args.only_behind && ps.behind_count == 0 {
                return None;
            }
            Some(CliPullReviewEntry {
                name: r.name,
                repo_key: r.repo_key,
                path: r.path,
                pull_safety: ps,
            })
        })
        .collect();

    if args.json {
        let json_entries: Vec<serde_json::Value> = entries
            .iter()
            .map(|e| {
                serde_json::json!({
                    "name": e.name,
                    "repo_key": e.repo_key,
                    "path": e.path,
                    "pull_safety": e.pull_safety,
                })
            })
            .collect();
        match serde_json::to_string_pretty(&json_entries) {
            Ok(s) => println!("{s}"),
            Err(e) => {
                eprintln!("error: failed to serialize JSON: {e}");
                return 1;
            }
        }
    } else if entries.is_empty() {
        println!("No matching repositories.");
    } else {
        for entry in &entries {
            print_pull_report(&format!("{} ({})", entry.name, entry.path), &entry.pull_safety);
        }
    }

    if snapshot.error_count > 0 { 2 } else { 0 }
}
