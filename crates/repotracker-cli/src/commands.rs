use std::io::{Read, Write};
use std::path::PathBuf;

use repotracker_core::config::{
    default_config_path, default_outbox_dir, load_config, save_config, set_repo_redaction,
};
use repotracker_core::outbox::{list_pending, read_snapshot, write_snapshot};
use repotracker_core::probe::ProbeOptions;
use repotracker_core::remote::slugify_machine_id;
use repotracker_core::scanner::{run_scan, ScanRequest};
use repotracker_core::schema::Snapshot;
use repotracker_core::token::{
    delete_worker_token, resolve_worker_token_hash, store_worker_token, token_source,
};
use repotracker_core::worker_admin::ensure_managed_worker_token;
use repotracker_core::worker_client::flush_outbox;

use crate::{ConfigAction, ConfigArgs, OutboxAction, OutboxArgs, ScanArgs, TokenAction, TokenArgs};

pub async fn run_scan_cmd(args: ScanArgs) -> u8 {
    let cfg = match load_config() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("error: {e}");
            return 1;
        }
    };

    if let Some(ref single) = args.repo {
        if !single.exists() {
            eprintln!("error: repository path does not exist: {}", single.display());
            return 1;
        }
    }

    let roots: Vec<PathBuf> = if !args.roots.is_empty() {
        for r in &args.roots {
            if !r.exists() {
                eprintln!("error: scan root does not exist: {}", r.display());
                return 1;
            }
        }
        args.roots
    } else if args.repo.is_some() {
        Vec::new()
    } else {
        if cfg.scan_roots.is_empty() {
            eprintln!(
                "error: no scan roots configured; pass --root <PATH> or run `repotracker config add-root <PATH>`"
            );
            return 1;
        }
        cfg.scan_roots
    };

    let mut excluded = cfg.excluded_paths;
    excluded.extend(args.excludes);

    let machine_id = args
        .machine
        .map(|m| slugify_machine_id(&m))
        .unwrap_or(cfg.machine_id);
    let display_name = args.display_name.unwrap_or(cfg.display_name);

    let probe = ProbeOptions {
        fetch: args.fetch,
        auto_fetch_repos: cfg.auto_fetch_repos.clone(),
        auto_fetch_interval_secs: u64::from(cfg.auto_fetch_interval_hours.max(1)) * 3600,
        redact_subjects: args.redact_subjects || cfg.redact_subjects,
        redacted_repos: cfg.redacted_repos.clone(),
        allow_safe_directory: args.safe_directory,
        plan_max_per_repo: cfg.plan_max_per_repo,
        plan_globs: cfg.plan_globs.clone(),
        repo_plan_globs: cfg.repo_plan_globs.clone(),
        repo_overrides: cfg.repo_overrides.clone(),
        repo_aliases: cfg.repo_aliases.clone(),
        personal_owners: cfg.personal_owners.clone(),
        ..ProbeOptions::default()
    };

    let req = ScanRequest {
        roots,
        single_repo: args.repo,
        excluded,
        max_depth: cfg.max_depth,
        machine_id,
        display_name,
        probe,
        concurrency: 8,
    };

    let snapshot = run_scan(req).await;

    if args.push {
        let outbox_dir = match default_outbox_dir() {
            Ok(dir) => match write_snapshot(&dir, &snapshot) {
                Ok(path) => {
                    eprintln!("queued snapshot in outbox: {}", path.display());
                    dir
                }
                Err(e) => {
                    eprintln!("error: failed to write outbox: {e}");
                    return 1;
                }
            },
            Err(e) => {
                eprintln!("error: {e}");
                return 1;
            }
        };

        let Some(ref server_url) = cfg.server_url else {
            eprintln!("error: server_url is not configured; snapshot remains queued in outbox");
            return 1;
        };
        let (token, notice) = match ensure_managed_worker_token(server_url).await {
            Ok(v) => v,
            Err(e) => {
                eprintln!("error: {e}; snapshot remains queued in outbox");
                return 1;
            }
        };
        if let Some(msg) = notice {
            eprintln!("{msg}");
        }

        match flush_outbox(&outbox_dir, server_url, &token).await {
            Ok(count) => {
                eprintln!("pushed {count} queued snapshot(s) to {server_url}");
            }
            Err(e) => {
                eprintln!("error: push failed (snapshot retained in outbox): {e}");
                return 1;
            }
        }
    }

    if args.json {
        let serialized = if args.compact {
            serde_json::to_string(&snapshot)
        } else {
            serde_json::to_string_pretty(&snapshot)
        };
        match serialized {
            Ok(json) => {
                let mut stdout = std::io::stdout().lock();
                if let Err(e) = writeln!(stdout, "{json}") {
                    eprintln!("error writing stdout: {e}");
                    return 1;
                }
                let _ = stdout.flush();
            }
            Err(e) => {
                eprintln!("error serializing snapshot: {e}");
                return 1;
            }
        }
    } else if !args.push {
        print_human_summary(&snapshot);
    }

    if snapshot.error_count > 0 {
        2
    } else {
        0
    }
}

fn print_human_summary(snapshot: &Snapshot) {
    println!(
        "Machine: {} ({}, {}) | {} repos | {} errors | {}ms",
        snapshot.machine.display_name,
        snapshot.machine.machine_id,
        snapshot.machine.os,
        snapshot.repo_count,
        snapshot.error_count,
        snapshot.duration_ms
    );
    for repo in &snapshot.repos {
        if let Some(ref err) = repo.error {
            println!("  [ERROR] {} ({}) - {}", repo.name, repo.path, err);
            continue;
        }
        let dirty = repo.working_tree.staged
            + repo.working_tree.unstaged
            + repo.working_tree.untracked
            + repo.working_tree.conflicted;
        let branch = repo.current_branch.as_deref().unwrap_or("(detached)");
        println!(
            "  {} [{}] +{} -{} | dirty:{} wt:{} stash:{} plans:{}",
            repo.name,
            branch,
            repo.ahead,
            repo.behind,
            dirty,
            repo.worktrees.len(),
            repo.stashes.len(),
            repo.working_tree.plan_files.len()
        );
    }
}

pub async fn run_outbox_cmd(args: OutboxArgs) -> u8 {
    let dir = match default_outbox_dir() {
        Ok(d) => d,
        Err(e) => {
            eprintln!("error: {e}");
            return 1;
        }
    };

    match args.action {
        OutboxAction::List => {
            let files = match list_pending(&dir) {
                Ok(f) => f,
                Err(e) => {
                    eprintln!("error: {e}");
                    return 1;
                }
            };
            if files.is_empty() {
                println!("Outbox is empty ({})", dir.display());
            } else {
                for path in files {
                    let info = read_snapshot(&path)
                        .map(|s| format!("{} ({} repos)", s.snapshot_id, s.repo_count))
                        .unwrap_or_else(|e| format!("unreadable ({e})"));
                    println!("{}  {}", path.display(), info);
                }
            }
            0
        }
        OutboxAction::Flush => {
            let files = match list_pending(&dir) {
                Ok(f) => f,
                Err(e) => {
                    eprintln!("error: {e}");
                    return 1;
                }
            };
            if files.is_empty() {
                println!("Outbox is empty");
                return 0;
            }
            let cfg = match load_config() {
                Ok(c) => c,
                Err(e) => {
                    eprintln!("error: {e}");
                    return 1;
                }
            };
            let Some(ref server_url) = cfg.server_url else {
                eprintln!("error: server_url is not configured");
                return 1;
            };
            let (token, notice) = match ensure_managed_worker_token(server_url).await {
                Ok(v) => v,
                Err(e) => {
                    eprintln!("error: {e}");
                    return 1;
                }
            };
            if let Some(msg) = notice {
                eprintln!("{msg}");
            }
            match flush_outbox(&dir, server_url, &token).await {
                Ok(count) => {
                    println!("Flushed {count} snapshot(s) to {server_url}");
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

pub fn run_config_cmd(args: ConfigArgs) -> u8 {
    let mut cfg = match load_config() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("error: {e}");
            return 1;
        }
    };

    match args.action {
        ConfigAction::Show => {
            let path = default_config_path()
                .map(|p| p.display().to_string())
                .unwrap_or_else(|_| "(unknown)".to_string());
            match serde_json::to_string_pretty(&cfg) {
                Ok(json) => {
                    eprintln!("# Config path: {path}");
                    println!("{json}");
                    0
                }
                Err(e) => {
                    eprintln!("error: {e}");
                    1
                }
            }
        }
        ConfigAction::Set(set) => {
            if let Some(m) = set.machine {
                cfg.machine_id = slugify_machine_id(&m);
            }
            if let Some(dn) = set.display_name {
                cfg.display_name = dn;
            }
            if set.clear_server_url {
                cfg.server_url = None;
            } else if let Some(url) = set.server_url {
                cfg.server_url = Some(url);
            }
            if let Some(depth) = set.max_depth {
                cfg.max_depth = depth;
            }
            if let Some(redact) = set.redact_subjects {
                cfg.redact_subjects = redact;
            }
            if let Some(allow) = set.allow_remote_actions {
                cfg.allow_remote_actions = allow;
            }
            if let Some(hours) = set.auto_fetch_interval_hours {
                cfg.auto_fetch_interval_hours = hours.clamp(1, 168);
            }
            save_and_report(&cfg)
        }
        ConfigAction::AddRoot { path } => {
            if !cfg.scan_roots.contains(&path) {
                cfg.scan_roots.push(path);
            }
            save_and_report(&cfg)
        }
        ConfigAction::RemoveRoot { path } => {
            cfg.scan_roots.retain(|p| p != &path);
            save_and_report(&cfg)
        }
        ConfigAction::AddExclude { pattern } => {
            if !cfg.excluded_paths.contains(&pattern) {
                cfg.excluded_paths.push(pattern);
            }
            save_and_report(&cfg)
        }
        ConfigAction::RemoveExclude { pattern } => {
            cfg.excluded_paths.retain(|p| p != &pattern);
            save_and_report(&cfg)
        }
        ConfigAction::AddRedactRepo { repo } => {
            set_repo_redaction(&mut cfg.redacted_repos, &repo, true);
            save_and_report(&cfg)
        }
        ConfigAction::RemoveRedactRepo { repo } => {
            set_repo_redaction(&mut cfg.redacted_repos, &repo, false);
            save_and_report(&cfg)
        }
        ConfigAction::AddAutoFetch { repo } => {
            set_repo_redaction(&mut cfg.auto_fetch_repos, &repo, true);
            save_and_report(&cfg)
        }
        ConfigAction::RemoveAutoFetch { repo } => {
            set_repo_redaction(&mut cfg.auto_fetch_repos, &repo, false);
            save_and_report(&cfg)
        }
    }
}

pub fn run_token_cmd(args: TokenArgs) -> u8 {
    match args.action {
        TokenAction::Status => {
            println!("token_source={}", token_source());
            0
        }
        TokenAction::Set => {
            let mut buf = String::new();
            if let Err(e) = std::io::stdin().read_to_string(&mut buf) {
                eprintln!("error reading token from stdin: {e}");
                return 1;
            }
            match store_worker_token(&buf) {
                Ok(()) => {
                    println!("Saved worker token to OS keychain");
                    0
                }
                Err(e) => {
                    eprintln!("error: {e}");
                    1
                }
            }
        }
        TokenAction::Hash => match resolve_worker_token_hash() {
            Some(hash) => {
                println!("{hash}");
                0
            }
            None => {
                eprintln!("error: worker token not configured");
                1
            }
        },
        TokenAction::Clear => match delete_worker_token() {
            Ok(()) => {
                println!("Cleared worker token from OS keychain");
                0
            }
            Err(e) => {
                eprintln!("error: {e}");
                1
            }
        },
    }
}

fn save_and_report(cfg: &repotracker_core::config::AppScannerConfig) -> u8 {
    match save_config(cfg) {
        Ok(path) => {
            println!("Saved configuration to {}", path.display());
            0
        }
        Err(e) => {
            eprintln!("error: {e}");
            1
        }
    }
}
