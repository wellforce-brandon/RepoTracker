use std::time::Duration;

use repotracker_core::config::load_config;
use repotracker_core::job_executor::execute_claimed_job_with_heartbeat;
use repotracker_core::self_update::trigger_systemd_user_restart_if_requested;
use repotracker_core::worker_admin::ensure_managed_worker_token;
use repotracker_core::worker_jobs::{
    cancel_remote_job, claim_next_remote_job, complete_remote_job, create_remote_job,
    list_remote_jobs, CreateRemoteJobRequest, RemoteJob, RemoteJobPayload,
};

use crate::{AgentAction, AgentArgs, JobsAction, JobsArgs};

async fn require_worker_creds() -> Result<(String, String), String> {
    let cfg = load_config().map_err(|e| format!("failed to load config: {e}"))?;
    let server_url = cfg.server_url.ok_or_else(|| {
        "server_url is not configured; run `repotracker pair` or `repotracker config set --server-url`"
            .to_string()
    })?;
    let (token, notice) = ensure_managed_worker_token(&server_url).await?;
    if let Some(msg) = notice {
        eprintln!("{msg}");
    }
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
            let (token, notice) = match ensure_managed_worker_token(&server_url).await {
                Ok(pair) => pair,
                Err(e) => {
                    eprintln!("error: {e}");
                    return 1;
                }
            };
            if let Some(msg) = notice {
                eprintln!("{msg}");
            }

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
                let active_token = match ensure_managed_worker_token(&active_url).await {
                    Ok((tok, notice)) => {
                        if let Some(msg) = notice {
                            eprintln!("{msg}");
                        }
                        tok
                    }
                    Err(e) => {
                        eprintln!("agent auth error: {e}");
                        token.clone()
                    }
                };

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
    let completion = execute_claimed_job_with_heartbeat(cfg, server_url, token, &job).await;
    let saved = complete_remote_job(server_url, token, &job.job_id, &completion).await?;
    eprintln!(
        "agent completed job {} -> {}",
        job.job_id, saved.job.status
    );
    if job.action == "self_update" && completion.status == "succeeded" {
        trigger_systemd_user_restart_if_requested(&completion.result);
    }
    Ok(true)
}

pub async fn run_jobs_cmd(args: JobsArgs) -> u8 {
    let (url, token) = match require_worker_creds().await {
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
            rel_path,
            source_worktree,
            fetch,
            check_only,
            ttl_minutes,
            json,
        } => {
            let norm_action = match action.trim().to_ascii_lowercase().as_str() {
                "pull-safe" | "pull_safe" => "pull_safe".to_string(),
                "rescan" => "rescan".to_string(),
                "self-update" | "self_update" => "self_update".to_string(),
                "read-plan-file" | "read_plan_file" => "read_plan_file".to_string(),
                other => {
                    eprintln!(
                        "error: unsupported action '{other}' (expected pull-safe, rescan, self-update, or read-plan-file)"
                    );
                    return 1;
                }
            };
            let payload = if norm_action == "read_plan_file" {
                let Some(repo_key) = repo_keys.into_iter().next() else {
                    eprintln!("error: read-plan-file requires --repo-key <REPO_KEY>");
                    return 1;
                };
                let Some(rel_path) = rel_path.filter(|s| !s.trim().is_empty()) else {
                    eprintln!("error: read-plan-file requires --rel-path <PATH.md>");
                    return 1;
                };
                RemoteJobPayload {
                    repo_key: Some(repo_key),
                    rel_path: Some(rel_path),
                    source_worktree: source_worktree.filter(|s| !s.trim().is_empty()),
                    ..Default::default()
                }
            } else {
                RemoteJobPayload {
                    repo_keys: if norm_action == "pull_safe" && !repo_keys.is_empty() {
                        Some(repo_keys)
                    } else {
                        None
                    },
                    fetch: if fetch { Some(true) } else { None },
                    check_only: if norm_action == "self_update" && check_only {
                        Some(true)
                    } else {
                        None
                    },
                    ..Default::default()
                }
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
