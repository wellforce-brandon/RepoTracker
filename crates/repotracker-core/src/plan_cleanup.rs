use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::plan_actions::validate_plan_rel_path;
use crate::process::{run_git_output, GitCommandOptions};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PlanCleanupInspection {
    pub path: String,
    pub git_state: String,
    pub recoverable_from_git: bool,
    pub archive_target_path: String,
    pub already_archived: bool,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PlanArchiveOutcome {
    pub source_path: String,
    pub archive_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PlanDeleteOutcome {
    pub path: String,
    pub deleted: bool,
    pub git_state: String,
    pub recoverable_from_git: bool,
}

fn cleanup_git_opts(allow_safe_directory: bool) -> GitCommandOptions {
    GitCommandOptions {
        timeout: Duration::from_secs(15),
        allow_safe_directory,
    }
}

fn is_already_archived(norm_rel: &str) -> bool {
    let parts: Vec<&str> = norm_rel.split('/').collect();
    if parts.len() <= 1 {
        return false;
    }
    parts[..parts.len() - 1]
        .iter()
        .any(|seg| seg.eq_ignore_ascii_case("archive"))
}

fn compute_archive_target_rel(repo_path: &Path, norm_rel: &str) -> Result<String, String> {
    let rel = Path::new(norm_rel);
    let file_name = rel
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| format!("Invalid plan filename in '{norm_rel}'."))?;
    let stem = rel
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(file_name);
    let ext = rel
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("md");

    let archive_dir_rel = match rel.parent().and_then(|p| p.to_str()) {
        Some(parent) if !parent.is_empty() => format!("{parent}/archive"),
        _ => {
            if repo_path.join("tasks").is_dir() {
                "tasks/archive".to_string()
            } else {
                "archive".to_string()
            }
        }
    };

    let base_candidate = format!("{archive_dir_rel}/{file_name}");
    if fs::symlink_metadata(repo_path.join(&base_candidate)).is_err() {
        return Ok(base_candidate);
    }

    for n in 2..=99 {
        let candidate = format!("{archive_dir_rel}/{stem}-{n}.{ext}");
        if fs::symlink_metadata(repo_path.join(&candidate)).is_err() {
            return Ok(candidate);
        }
    }

    Err(format!(
        "Could not find an available archive filename for '{norm_rel}'."
    ))
}

async fn detect_plan_git_state(
    repo_path: &Path,
    norm_rel: &str,
    allow_safe_directory: bool,
) -> (String, bool) {
    let git_opts = cleanup_git_opts(allow_safe_directory);

    let inside = match run_git_output(
        repo_path,
        &["rev-parse", "--is-inside-work-tree"],
        &git_opts,
    )
    .await
    {
        Ok(out) if out.status.success() => {
            String::from_utf8_lossy(&out.stdout).trim() == "true"
        }
        _ => false,
    };

    if !inside {
        return ("not_git".to_string(), false);
    }

    let head_spec = format!("HEAD:{norm_rel}");
    let in_head = run_git_output(repo_path, &["cat-file", "-e", &head_spec], &git_opts)
        .await
        .is_ok_and(|out| out.status.success());

    let porcelain = run_git_output(
        repo_path,
        &["status", "--porcelain", "--untracked-files=all", "--", norm_rel],
        &git_opts,
    )
    .await
    .ok()
    .filter(|out| out.status.success())
    .map(|out| String::from_utf8_lossy(&out.stdout).to_string())
    .unwrap_or_default();

    let trimmed = porcelain.trim();
    if in_head {
        if trimmed.is_empty() {
            ("committed_clean".to_string(), true)
        } else {
            ("committed_modified".to_string(), false)
        }
    } else if porcelain.starts_with('A') {
        ("staged_new".to_string(), false)
    } else {
        ("untracked".to_string(), false)
    }
}

pub async fn inspect_local_plan_cleanup(
    repo_path: &Path,
    rel_path: &str,
    allow_safe_directory: bool,
) -> Result<PlanCleanupInspection, String> {
    let norm_rel = rel_path.trim().replace('\\', "/");
    let target = validate_plan_rel_path(repo_path, &norm_rel)?;
    let size_bytes = fs::metadata(&target)
        .map_err(|e| format!("Failed to inspect plan file '{}': {e}", target.display()))?
        .len();

    let already_archived = is_already_archived(&norm_rel);
    let archive_target_path = if already_archived {
        norm_rel.clone()
    } else {
        compute_archive_target_rel(repo_path, &norm_rel)?
    };

    let (git_state, recoverable_from_git) =
        detect_plan_git_state(repo_path, &norm_rel, allow_safe_directory).await;

    Ok(PlanCleanupInspection {
        path: norm_rel,
        git_state,
        recoverable_from_git,
        archive_target_path,
        already_archived,
        size_bytes,
    })
}

pub fn archive_local_plan_file(
    repo_path: &Path,
    rel_path: &str,
) -> Result<PlanArchiveOutcome, String> {
    let norm_rel = rel_path.trim().replace('\\', "/");
    if is_already_archived(&norm_rel) {
        return Err("Plan file is already inside an archive directory.".to_string());
    }
    let source = validate_plan_rel_path(repo_path, &norm_rel)?;
    let canon_repo = fs::canonicalize(repo_path)
        .map_err(|e| format!("Failed to resolve repository directory: {e}"))?;

    let target_rel = compute_archive_target_rel(repo_path, &norm_rel)?;
    let target_full = repo_path.join(&target_rel);
    let target_parent = target_full
        .parent()
        .ok_or_else(|| "Archive destination has no parent directory.".to_string())?;

    fs::create_dir_all(target_parent)
        .map_err(|e| format!("Failed to create archive directory: {e}"))?;

    let canon_parent = fs::canonicalize(target_parent)
        .map_err(|e| format!("Failed to resolve archive directory: {e}"))?;
    if !canon_parent.starts_with(&canon_repo) {
        return Err("Archive directory resolves outside the repository.".to_string());
    }

    let file_name = target_full
        .file_name()
        .ok_or_else(|| "Archive destination filename is missing.".to_string())?;
    let safe_target: PathBuf = canon_parent.join(file_name);
    if fs::symlink_metadata(&safe_target).is_ok() {
        return Err(format!("Archive destination already exists: {target_rel}"));
    }

    if let Err(rename_err) = fs::rename(&source, &safe_target) {
        fs::copy(&source, &safe_target)
            .map_err(|copy_err| format!("Failed to move plan file ({rename_err}; copy fallback: {copy_err})"))?;
        fs::remove_file(&source)
            .map_err(|rm_err| format!("Copied plan to archive, but failed to remove original: {rm_err}"))?;
    }

    Ok(PlanArchiveOutcome {
        source_path: norm_rel,
        archive_path: target_rel,
    })
}

pub async fn delete_local_plan_file(
    repo_path: &Path,
    rel_path: &str,
    allow_safe_directory: bool,
) -> Result<PlanDeleteOutcome, String> {
    let norm_rel = rel_path.trim().replace('\\', "/");
    let target = validate_plan_rel_path(repo_path, &norm_rel)?;
    let (git_state, recoverable_from_git) =
        detect_plan_git_state(repo_path, &norm_rel, allow_safe_directory).await;

    fs::remove_file(&target)
        .map_err(|e| format!("Failed to delete plan file '{}': {e}", norm_rel))?;

    Ok(PlanDeleteOutcome {
        path: norm_rel,
        deleted: true,
        git_state,
        recoverable_from_git,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn run_git_sync(dir: &Path, args: &[&str]) {
        let status = Command::new("git")
            .current_dir(dir)
            .args(args)
            .status()
            .expect("git must be installed for tests");
        assert!(status.success(), "git {:?} failed", args);
    }

    fn init_git_repo(dir: &Path) {
        run_git_sync(dir, &["init"]);
        run_git_sync(dir, &["config", "user.email", "test@example.com"]);
        run_git_sync(dir, &["config", "user.name", "Test User"]);
    }

    #[tokio::test]
    async fn inspects_git_states_for_committed_modified_and_untracked_plans() {
        let dir = tempfile::tempdir().unwrap();
        init_git_repo(dir.path());
        fs::create_dir_all(dir.path().join("tasks")).unwrap();

        let committed = dir.path().join("tasks/committed.md");
        fs::write(&committed, "# Committed\n").unwrap();
        run_git_sync(dir.path(), &["add", "tasks/committed.md"]);
        run_git_sync(dir.path(), &["commit", "-m", "add plan"]);

        let clean = inspect_local_plan_cleanup(dir.path(), "tasks/committed.md", true)
            .await
            .unwrap();
        assert_eq!(clean.git_state, "committed_clean");
        assert!(clean.recoverable_from_git);
        assert_eq!(clean.archive_target_path, "tasks/archive/committed.md");
        assert!(!clean.already_archived);

        fs::write(&committed, "# Committed\n- [ ] Unsaved edit\n").unwrap();
        let modified = inspect_local_plan_cleanup(dir.path(), "tasks/committed.md", true)
            .await
            .unwrap();
        assert_eq!(modified.git_state, "committed_modified");
        assert!(!modified.recoverable_from_git);

        let untracked = dir.path().join("tasks/scratch.md");
        fs::write(&untracked, "# Scratch\n").unwrap();
        let untracked_info = inspect_local_plan_cleanup(dir.path(), "tasks/scratch.md", true)
            .await
            .unwrap();
        assert_eq!(untracked_info.git_state, "untracked");
        assert!(!untracked_info.recoverable_from_git);
    }

    #[test]
    fn archives_plan_into_archive_subdir_and_handles_collisions() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join("tasks")).unwrap();
        fs::write(dir.path().join("tasks/old-plan.md"), "# Old 1\n").unwrap();

        let first = archive_local_plan_file(dir.path(), "tasks/old-plan.md").unwrap();
        assert_eq!(first.source_path, "tasks/old-plan.md");
        assert_eq!(first.archive_path, "tasks/archive/old-plan.md");
        assert!(!dir.path().join("tasks/old-plan.md").exists());
        assert!(dir.path().join("tasks/archive/old-plan.md").exists());

        // Second file with same name gets suffixed instead of overwriting
        fs::write(dir.path().join("tasks/old-plan.md"), "# Old 2\n").unwrap();
        let second = archive_local_plan_file(dir.path(), "tasks/old-plan.md").unwrap();
        assert_eq!(second.archive_path, "tasks/archive/old-plan-2.md");
        assert!(dir.path().join("tasks/archive/old-plan-2.md").exists());

        // Refuses archiving an already archived plan
        assert!(archive_local_plan_file(dir.path(), "tasks/archive/old-plan.md").is_err());
    }

    #[tokio::test]
    async fn deletes_local_plan_file_and_rejects_traversal() {
        let dir = tempfile::tempdir().unwrap();
        init_git_repo(dir.path());
        fs::create_dir_all(dir.path().join("tasks")).unwrap();
        fs::write(dir.path().join("tasks/drop-me.md"), "# Drop\n").unwrap();
        run_git_sync(dir.path(), &["add", "tasks/drop-me.md"]);
        run_git_sync(dir.path(), &["commit", "-m", "add drop-me"]);

        let outcome = delete_local_plan_file(dir.path(), "tasks/drop-me.md", true)
            .await
            .unwrap();
        assert!(outcome.deleted);
        assert_eq!(outcome.git_state, "committed_clean");
        assert!(outcome.recoverable_from_git);
        assert!(!dir.path().join("tasks/drop-me.md").exists());

        assert!(delete_local_plan_file(dir.path(), "../outside.md", true)
            .await
            .is_err());
    }
}
