use std::path::PathBuf;

use serde_json::json;

use crate::config::AppScannerConfig;
use crate::plan_actions::{read_local_plan_file_with_limit, MAX_REMOTE_READ_PLAN_BYTES};
use crate::scanner::{run_scan, ScanRequest};
use crate::worker_jobs::{CompleteJobRequest, RemoteJob};

fn failed(message: impl Into<String>) -> CompleteJobRequest {
    CompleteJobRequest {
        status: "failed".to_string(),
        result: None,
        error_message: Some(message.into()),
    }
}

fn is_repo_redacted(cfg: &AppScannerConfig, repo_key: &str, repo_name: Option<&str>) -> bool {
    cfg.redacted_repos.iter().any(|entry| {
        let trimmed = entry.trim();
        !trimmed.is_empty()
            && (trimmed.eq_ignore_ascii_case(repo_key)
                || repo_name.is_some_and(|name| trimmed.eq_ignore_ascii_case(name)))
    })
}

fn worktree_basename(raw_path: &str) -> Option<&str> {
    raw_path
        .trim_end_matches(['/', '\\'])
        .rsplit(['/', '\\'])
        .next()
        .filter(|s| !s.is_empty())
}

fn plan_path_matches(plan_path: &str, wanted_rel: &str) -> bool {
    let norm = plan_path.trim().replace('\\', "/");
    #[cfg(windows)]
    {
        norm.eq_ignore_ascii_case(wanted_rel)
    }
    #[cfg(not(windows))]
    {
        norm == wanted_rel
    }
}

pub(crate) async fn run_read_plan_file_job(
    cfg: &AppScannerConfig,
    job: &RemoteJob,
    scan_request: ScanRequest,
) -> CompleteJobRequest {
    let Some(raw_key) = job
        .payload
        .repo_key
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return failed("read_plan_file requires payload.repo_key.");
    };
    let Some(raw_rel) = job
        .payload
        .rel_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return failed("read_plan_file requires payload.rel_path.");
    };
    let wanted_key = raw_key.to_ascii_lowercase();
    let wanted_rel = raw_rel.replace('\\', "/");
    let wt_hint = job
        .payload
        .source_worktree
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    if is_repo_redacted(cfg, &wanted_key, None) {
        return failed(format!(
            "Repository '{wanted_key}' is redacted on '{}' and cannot be fetched remotely.",
            cfg.display_name
        ));
    }

    let snapshot = run_scan(scan_request).await;
    let Some(repo) = snapshot
        .repos
        .iter()
        .find(|r| r.repo_key.eq_ignore_ascii_case(&wanted_key))
    else {
        return failed(format!(
            "Repository '{wanted_key}' was not found in configured scan roots."
        ));
    };

    if is_repo_redacted(cfg, &repo.repo_key, Some(&repo.name)) {
        return failed(format!(
            "Repository '{}' is redacted on '{}' and cannot be fetched remotely.",
            repo.name, cfg.display_name
        ));
    }
    if repo.prep_summary.as_ref().is_some_and(|p| p.counts_only) {
        return failed(format!(
            "Repository '{}' is configured as counts-only on '{}' and cannot be fetched remotely.",
            repo.name, cfg.display_name
        ));
    }

    let matched_plan = if let Some(hint) = wt_hint {
        repo.plans.iter().find(|p| {
            plan_path_matches(&p.path, &wanted_rel)
                && p.source_worktree
                    .as_deref()
                    .and_then(worktree_basename)
                    .is_some_and(|base| base.eq_ignore_ascii_case(hint))
        })
    } else {
        repo.plans
            .iter()
            .find(|p| plan_path_matches(&p.path, &wanted_rel) && p.source_worktree.is_none())
            .or_else(|| {
                repo.plans
                    .iter()
                    .find(|p| plan_path_matches(&p.path, &wanted_rel))
            })
    };

    let Some(plan) = matched_plan else {
        return failed(format!(
            "Plan file '{wanted_rel}' was not found among discovered plans in '{}'.",
            repo.name
        ));
    };

    let root_dir = if let Some(ref wt_path) = plan.source_worktree {
        let valid_wt = repo.worktrees.iter().any(|w| w.path == *wt_path);
        if !valid_wt {
            return failed("Plan source worktree is not a registered worktree of this repository.");
        }
        PathBuf::from(wt_path)
    } else {
        PathBuf::from(&repo.path)
    };

    let rel_for_read = plan.path.clone();
    let read_res = tokio::task::spawn_blocking(move || {
        read_local_plan_file_with_limit(&root_dir, &rel_for_read, MAX_REMOTE_READ_PLAN_BYTES)
    })
    .await
    .map_err(|e| format!("Plan read worker failed: {e}"))
    .and_then(|r| r);

    match read_res {
        Ok(file) => CompleteJobRequest {
            status: "succeeded".to_string(),
            result: Some(json!({
                "action": "read_plan_file",
                "repo_key": repo.repo_key,
                "repo_name": repo.name,
                "path": file.path,
                "content": file.content,
                "size_bytes": file.size_bytes,
                "truncated": file.truncated,
                "modified_at": plan.modified_at,
                "machine_id": cfg.machine_id,
            })),
            error_message: None,
        },
        Err(err) => failed(err),
    }
}
