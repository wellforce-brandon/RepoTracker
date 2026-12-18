use std::time::Duration;

use repotracker_core::config::load_config;
use repotracker_core::job_executor::execute_claimed_job;
use repotracker_core::token::resolve_worker_token;
use repotracker_core::worker_jobs::{
    cancel_remote_job, claim_next_remote_job, complete_remote_job, create_remote_job,
    list_remote_jobs, CreateRemoteJobRequest, RemoteJob, RemoteJobPayload,
};

use crate::{AgentAction, AgentArgs, JobsAction, JobsArgs};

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

fn print_job_line(j: &RemoteJob) {
    let err = j
        .error_message
        .as_deref()
        .map(|s| format!(" err=\"{s}\""))
        .unwrap_or_default();
    let repos = j
        .payload
        .repo_keys
        .as_ref()
        .filter(|v| !v.is_empty())
        .map(|v| format!(" repos={}", v.len()))
        .unwrap_or_default();
    println!(
        "{} [{}] machine={} action={} by={}{}{}",
        j.job_id, j.status, j.machine_id, j.action, j.requested_by, repos, err
    );
}

pub async fn run_agent_cmd(args: AgentArgs) -> u8 {
    match args.action {
        AgentAction::Run {
            interval_secs,
            once,
        } => {
            let base_interval = interval_secs.clamp(10, 3600);
            let cfg = match load_config() {
                Ok(c) => c,
                Err(e) => {
                    eprintln!("error: failed to load config: {e}");
                    return 1;
                }
            };
            let Some(server_url) = cfg.server_url.clone() else {
                eprintln!(
                    "error: server_url is not configured; run `repotracker pair` or `repotracker config set --server-url`"
                );
                return 1;
            };
            let Some(token) = resolve_worker_token() else {
                eprintln!(
                    "error: worker bearer token not configured (set REPOTRACKER_TOKEN or run `repotracker pair`)"
                );
                return 1;
            };

            if once {
                return match run_single_poll(&cfg, &server_url, &token).await {
                    Ok(_) => 0,
                    Err(e) => {
                        eprintln!("error: {e}");
                        1
                    }
                };
            }

            eprintln!(
                "repotracker agent started (machine={}, allow_remote_actions={}, interval={}s)",
                cfg.machine_id, cfg.allow_remote_actions, base_interval
            );
            let mut backoff_secs = base_interval;
            loop {
                let latest_cfg = load_config().unwrap_or_else(|_| cfg.clone());
                let active_url = latest_cfg
                    .server_url
                    .clone()
                    .unwrap_or_else(|| server_url.clone());
                let active_token = resolve_worker_token().unwrap_or_else(|| token.clone());

                let sleep_secs = match run_single_poll(&latest_cfg, &active_url, &active_token).await
                {
                    Ok(true) => {
                        backoff_secs = base_interval;
                        // Check immediately in case another job is waiting in the queue
                        0
                    }
                    Ok(false) => {
                        backoff_secs = base_interval;
                        base_interval
                    }
                    Err(err) => {
                        eprintln!("agent poll error: {err} (retrying in {backoff_secs}s)");
                        let wait = backoff_secs;
                        backoff_secs = (backoff_secs.saturating_mul(2)).min(300);
                        wait
                    }
                };

                if sleep_secs == 0 {
                    continue;
                }

                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_secs(sleep_secs)) => {}
                    _ = tokio::signal::ctrl_c() => {
                        eprintln!("repotracker agent shutting down");
                        return 0;
                    }
                }
            }
        }
    }
}

async fn run_single_poll(
    cfg: &repotracker_core::config::AppScannerConfig,
    server_url: &str,
    token: &str,
) -> Result<bool, String> {
    let claim = claim_next_remote_job(server_url, token, cfg.allow_remote_actions).await?;
    let Some(job) = claim.job else {
        return Ok(false);
    };
    eprintln!(
        "agent claimed job {} (action={}, requested_by={})",
        job.job_id, job.action, job.requested_by
    );
    let completion = execute_claimed_job(cfg, token, &job).await;
    let status_label = completion.status.clone();
    complete_remote_job(server_url, token, &job.job_id, &completion).await?;
    eprintln!("agent completed job {} -> {}", job.job_id, status_label);
    Ok(true)
}

pub async fn run_jobs_cmd(args: JobsArgs) -> u8 {
    let (url, token) = match require_worker_creds() {
        Ok(v) => v,
        Err(e) => {
            eprintln!("error: {e}");
            return 1;
        }
    };

    match args.action {
        JobsAction::List {
            machine,
            status,
            limit,
            json,
        } => match list_remote_jobs(
            &url,
            &token,
            machine.as_deref(),
            status.as_deref(),
            Some(limit),
            None,
        )
        .await
        {
            Ok(res) => {
                if json {
                    match serde_json::to_string_pretty(&res) {
                        Ok(s) => println!("{s}"),
                        Err(e) => {
                            eprintln!("error: failed to serialize JSON: {e}");
                            return 1;
                        }
                    }
                } else if res.jobs.is_empty() {
                    println!("No remote jobs found.");
                } else {
                    for job in &res.jobs {
                        print_job_line(job);
                    }
                }
                0
            }
            Err(e) => {
                eprintln!("error: {e}");
                1
            }
        },
        JobsAction::Trigger {
            machine,
            action,
            repo_keys,
            fetch,
            ttl_minutes,
            json,
        } => {
            let norm_action = match action.trim().to_ascii_lowercase().as_str() {
                "pull-safe" | "pull_safe" => "pull_safe".to_string(),
                "rescan" => "rescan".to_string(),
                other => {
                    eprintln!("error: unsupported action '{other}' (expected pull-safe or rescan)");
                    return 1;
                }
            };
            let payload = RemoteJobPayload {
                repo_keys: if norm_action == "pull_safe" && !repo_keys.is_empty() {
                    Some(repo_keys)
                } else {
                    None
                },
                fetch: if fetch { Some(true) } else { None },
            };
            let req = CreateRemoteJobRequest {
                action: norm_action,
                payload: Some(payload),
                ttl_minutes,
            };
            match create_remote_job(&url, &token, &machine, &req).await {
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
                        print_job_line(&res.job);
                        if let Some(w) = res.warning {
                            eprintln!("warning: {w}");
                        }
                    }
                    0
                }
                Err(e) => {
                    eprintln!("error: {e}");
                    1
                }
            }
        }
        JobsAction::Cancel { job_id, json } => match cancel_remote_job(&url, &token, &job_id).await
        {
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
                    print_job_line(&res.job);
                }
                0
            }
            Err(e) => {
                eprintln!("error: {e}");
                1
            }
        },
    }
}
