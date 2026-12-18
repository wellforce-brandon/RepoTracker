use repotracker_core::config::load_config;
use repotracker_core::token::resolve_worker_token;
use repotracker_core::worker_pins::{fetch_pinned_repos, pin_repos_remote, unpin_repos_remote};

use crate::{PinsAction, PinsArgs};

fn require_worker_creds() -> Result<(String, String), String> {
    let cfg = load_config().map_err(|e| format!("failed to load config: {e}"))?;
    let server_url = cfg.server_url.ok_or_else(|| {
        "server_url is not configured; run `repotracker pair` or `repotracker config set --server-url`"
            .to_string()
    })?;
    let token = resolve_worker_token().ok_or_else(|| {
        "worker bearer token not configured (set REPOTRACKER_TOKEN or run `repotracker pair`)"
            .to_string()
    })?;
    Ok((server_url, token))
}

pub async fn run_pins_cmd(args: PinsArgs) -> u8 {
    let (url, token) = match require_worker_creds() {
        Ok(v) => v,
        Err(e) => {
            eprintln!("error: {e}");
            return 1;
        }
    };

    match args.action {
        PinsAction::List { json } => match fetch_pinned_repos(&url, &token).await {
            Ok(res) => {
                if json {
                    match serde_json::to_string_pretty(&res) {
                        Ok(s) => println!("{s}"),
                        Err(e) => {
                            eprintln!("error: failed to serialize JSON: {e}");
                            return 1;
                        }
                    }
                } else if res.pinned_repos.is_empty() {
                    println!("No pinned repositories.");
                } else {
                    for p in &res.pinned_repos {
                        println!("{} (by {} at {})", p.repo_key, p.pinned_by, p.pinned_at);
                    }
                }
                0
            }
            Err(e) => {
                eprintln!("error: {e}");
                1
            }
        },
        PinsAction::Add { repo_keys, json } => {
            match pin_repos_remote(&url, &token, &repo_keys).await {
                Ok(res) => {
                    if json {
                        match serde_json::to_string_pretty(&res) {
                            Ok(s) => println!("{s}"),
                            Err(e) => {
                                eprintln!("error: failed to serialize JSON: {e}");
                                return 1;
                            }
                        }
                    } else {
                        println!(
                            "Pinned {} repo(s) (total_pinned={}): {}",
                            res.count,
                            res.total_pinned,
                            res.pinned.join(", ")
                        );
                    }
                    0
                }
                Err(e) => {
                    eprintln!("error: {e}");
                    1
                }
            }
        }
        PinsAction::Remove { repo_keys, json } => {
            match unpin_repos_remote(&url, &token, &repo_keys).await {
                Ok(res) => {
                    if json {
                        match serde_json::to_string_pretty(&res) {
                            Ok(s) => println!("{s}"),
                            Err(e) => {
                                eprintln!("error: failed to serialize JSON: {e}");
                                return 1;
                            }
                        }
                    } else {
                        println!(
                            "Unpinned {} repo(s) (total_pinned={}): {}",
                            res.removed_count,
                            res.total_pinned,
                            res.unpinned.join(", ")
                        );
                    }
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
