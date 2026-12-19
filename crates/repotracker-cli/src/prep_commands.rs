use std::path::PathBuf;

use clap::{Args, Subcommand};

use repotracker_core::config::load_config;
use repotracker_core::prep_handoff::{build_prep_handoff, PrepHandoffMode};
use repotracker_core::prep_scan::scan_repo_for_prep;
use repotracker_core::prep_verify::verify_repo_prep;
use repotracker_core::process::{run_git, GitCommandOptions};
use repotracker_core::remote::build_repo_key_with_aliases;
use repotracker_core::repo_config::CURRENT_CONVENTION_VERSION;

#[derive(Args)]
pub struct PrepArgs {
    #[command(subcommand)]
    pub action: PrepAction,
}

#[derive(Subcommand)]
pub enum PrepAction {
    /// Inspect one repository read-only for Prep facts, warnings, and conflicts
    Scan {
        #[arg(long)]
        repo: PathBuf,
        #[arg(long)]
        json: bool,
    },
    /// Generate a tailored Prep handoff prompt for one repository
    Handoff {
        #[arg(long)]
        repo: PathBuf,
        /// Mode: initial | upgrade | remove
        #[arg(long, default_value = "initial")]
        mode: String,
        #[arg(long)]
        json: bool,
    },
    /// Verify lossless unit coverage between backed-up originals and restructured instruction files
    Verify {
        #[arg(long)]
        repo: PathBuf,
        #[arg(long, default_value_t = CURRENT_CONVENTION_VERSION)]
        version: u32,
        #[arg(long)]
        json: bool,
    },
}

pub async fn run_prep_cmd(args: PrepArgs) -> u8 {
    match args.action {
        PrepAction::Scan { repo, json } => {
            let report = build_scan_report(&repo).await;
            if json {
                match serde_json::to_string_pretty(&report) {
                    Ok(s) => {
                        println!("{s}");
                        0
                    }
                    Err(e) => {
                        eprintln!("error: {e}");
                        1
                    }
                }
            } else {
                println!(
                    "Prep scan: {} ({}) | shared_org={} | dirty={} | config_v={:?}",
                    report.repo_name,
                    report.repo_key,
                    report.is_shared_org,
                    report.dirty,
                    report.convention_version
                );
                for f in &report.instruction_files {
                    println!(
                        "  instruction: {} ({} B, marked_block={})",
                        f.path, f.size_bytes, f.has_marked_block
                    );
                }
                for w in &report.warnings {
                    println!("  [WARN] {w}");
                }
                for c in &report.conflicts {
                    println!("  [CONFLICT] {c}");
                }
                0
            }
        }
        PrepAction::Handoff { repo, mode, json } => {
            let report = build_scan_report(&repo).await;
            let parsed_mode = match mode.trim().to_ascii_lowercase().as_str() {
                "upgrade" => PrepHandoffMode::Upgrade,
                "remove" => PrepHandoffMode::Remove,
                _ => PrepHandoffMode::Initial,
            };
            let bundle = build_prep_handoff(&report, parsed_mode, report.convention_version);
            if json {
                match serde_json::to_string_pretty(&bundle) {
                    Ok(s) => {
                        println!("{s}");
                        0
                    }
                    Err(e) => {
                        eprintln!("error: {e}");
                        1
                    }
                }
            } else {
                println!("{}", bundle.prompt);
                0
            }
        }
        PrepAction::Verify {
            repo,
            version,
            json,
        } => match verify_repo_prep(&repo, version) {
            Ok(report) => {
                if json {
                    if let Ok(s) = serde_json::to_string_pretty(&report) {
                        println!("{s}");
                    }
                } else {
                    println!(
                        "Prep verify v{}: {} (units_in={}, units_out={}, merged_duplicates={}, contradictions={})",
                        report.convention_version,
                        if report.passed { "PASSED" } else { "FAILED" },
                        report.units_in,
                        report.units_out,
                        report.merged_duplicates.len(),
                        report.contradictions.len()
                    );
                    for u in &report.unmapped_units {
                        eprintln!("  [UNMAPPED] {} ({}): {}", u.file, u.heading, u.text);
                    }
                    for u in &report.unsourced_units {
                        eprintln!("  [UNSOURCED] {} ({}): {}", u.file, u.heading, u.text);
                    }
                    for c in &report.contradictions {
                        eprintln!(
                            "  [CONTRADICTION: {}] {} ('{}') vs {} ('{}')",
                            c.subject, c.first_file, c.first_text, c.second_file, c.second_text
                        );
                    }
                    println!("Wrote {} and {}", report.coverage_file, report.mapping_file);
                }
                if report.passed { 0 } else { 1 }
            }
            Err(e) => {
                eprintln!("error: {e}");
                1
            }
        },
    }
}

async fn build_scan_report(repo: &std::path::Path) -> repotracker_core::prep_scan::PrepScanReport {
    let cfg = load_config().unwrap_or_default();
    let git_opts = GitCommandOptions::default();
    let remote_url = run_git(repo, &["remote", "get-url", "origin"], &git_opts)
        .await
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let repo_key =
        build_repo_key_with_aliases(remote_url.as_deref(), &cfg.machine_id, repo, &cfg.repo_aliases);
    let name = repo
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| repo.display().to_string());
    let dirty = run_git(repo, &["status", "--porcelain"], &git_opts)
        .await
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    let detached = run_git(repo, &["symbolic-ref", "--quiet", "HEAD"], &git_opts)
        .await
        .is_err();
    let ov = cfg
        .repo_overrides
        .iter()
        .find(|(k, _)| k.eq_ignore_ascii_case(&repo_key) || k.eq_ignore_ascii_case(&name))
        .map(|(_, v)| v);
    scan_repo_for_prep(
        repo,
        &repo_key,
        &name,
        remote_url.as_deref(),
        dirty,
        detached,
        ov,
        &cfg.personal_owners,
    )
}
