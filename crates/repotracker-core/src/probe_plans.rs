use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use crate::process::{run_git, GitCommandOptions};
use crate::schema::PlanEntry;

const PLAN_DIRS: [&str; 2] = ["tasks", "plans"];
const MAX_PLAN_DEPTH: usize = 3;
const MAX_PLANS_PER_REPO: usize = 100;
const MAX_PLAN_FILE_BYTES: u64 = 64 * 1024;

pub async fn probe_plans(
    repo_path: &Path,
    redact_subjects: bool,
    git_opts: &GitCommandOptions,
) -> Vec<PlanEntry> {
    let repo_owned = repo_path.to_path_buf();
    let discovered = tokio::task::spawn_blocking(move || discover_plan_files(&repo_owned))
        .await
        .unwrap_or_default();

    if discovered.is_empty() {
        return Vec::new();
    }

    let committed_set = list_committed_plan_paths(repo_path, git_opts).await;
    let mut entries = Vec::with_capacity(discovered.len());

    for (rel_path, full_path, modified_at) in discovered {
        let lower = rel_path.to_ascii_lowercase();
        let is_handoff =
            lower.starts_with("tasks/handoffs/") || lower.starts_with("plans/handoffs/");
        let committed = committed_set.contains(&rel_path);

        let full_owned = full_path.clone();
        let (title, open_tasks, done_tasks) =
            tokio::task::spawn_blocking(move || parse_plan_file(&full_owned))
                .await
                .unwrap_or((None, 0, 0));

        let final_title = if redact_subjects {
            None
        } else {
            title.or_else(|| fallback_title_from_path(&rel_path))
        };

        entries.push(PlanEntry {
            path: rel_path,
            title: final_title,
            open_tasks,
            done_tasks,
            modified_at,
            committed,
            is_handoff,
        });
    }

    entries.sort_by(|a, b| {
        b.modified_at
            .cmp(&a.modified_at)
            .then_with(|| a.path.cmp(&b.path))
    });
    entries
}

async fn list_committed_plan_paths(
    repo_path: &Path,
    git_opts: &GitCommandOptions,
) -> HashSet<String> {
    let mut out = HashSet::new();
    let Ok(text) = run_git(
        repo_path,
        &["ls-tree", "-r", "--name-only", "HEAD", "--", "tasks", "plans"],
        git_opts,
    )
    .await
    else {
        return out;
    };

    for line in text.lines() {
        let norm = line.trim().replace('\\', "/");
        if norm.to_ascii_lowercase().ends_with(".md") {
            out.insert(norm);
        }
    }
    out
}

fn discover_plan_files(repo_path: &Path) -> Vec<(String, PathBuf, i64)> {
    let mut out = Vec::new();
    for dir_name in PLAN_DIRS {
        let root = repo_path.join(dir_name);
        if !root.is_dir() {
            continue;
        }
        walk_plan_dir(repo_path, &root, 0, &mut out);
        if out.len() >= MAX_PLANS_PER_REPO {
            break;
        }
    }
    out
}

fn walk_plan_dir(
    repo_root: &Path,
    current: &Path,
    depth: usize,
    out: &mut Vec<(String, PathBuf, i64)>,
) {
    if depth > MAX_PLAN_DEPTH || out.len() >= MAX_PLANS_PER_REPO {
        return;
    }
    let Ok(entries) = fs::read_dir(current) else {
        return;
    };

    let mut children: Vec<PathBuf> = entries.filter_map(|e| e.ok().map(|d| d.path())).collect();
    children.sort();

    for path in children {
        if out.len() >= MAX_PLANS_PER_REPO {
            break;
        }
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_dir() {
            walk_plan_dir(repo_root, &path, depth + 1, out);
            continue;
        }
        if !meta.is_file() {
            continue;
        }
        let is_md = path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("md"));
        if !is_md {
            continue;
        }
        let Ok(rel) = path.strip_prefix(repo_root) else {
            continue;
        };
        let rel_str = rel.to_string_lossy().replace('\\', "/");
        let modified_at = meta
            .modified()
            .ok()
            .and_then(|m| m.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        out.push((rel_str, path, modified_at));
    }
}

fn parse_plan_file(path: &Path) -> (Option<String>, u32, u32) {
    let Ok(meta) = fs::metadata(path) else {
        return (None, 0, 0);
    };
    if meta.len() > MAX_PLAN_FILE_BYTES {
        let Ok(bytes) = fs::read(path) else {
            return (None, 0, 0);
        };
        let slice = &bytes[..bytes.len().min(MAX_PLAN_FILE_BYTES as usize)];
        return parse_plan_markdown(&String::from_utf8_lossy(slice));
    }
    let Ok(content) = fs::read_to_string(path) else {
        return (None, 0, 0);
    };
    parse_plan_markdown(&content)
}

pub fn parse_plan_markdown(content: &str) -> (Option<String>, u32, u32) {
    let mut title: Option<String> = None;
    let mut open_tasks = 0u32;
    let mut done_tasks = 0u32;
    let mut in_fence = false;

    for raw_line in content.lines() {
        let trimmed = raw_line.trim();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        if title.is_none() {
            if let Some(rest) = trimmed.strip_prefix("# ") {
                let clean = rest.trim();
                if !clean.is_empty() {
                    title = Some(clean.chars().take(200).collect());
                }
            }
        }
        if trimmed.starts_with("- [ ] ") || trimmed.starts_with("* [ ] ") || trimmed == "- [ ]" {
            open_tasks = open_tasks.saturating_add(1);
        } else if trimmed.starts_with("- [x] ")
            || trimmed.starts_with("- [X] ")
            || trimmed.starts_with("* [x] ")
            || trimmed.starts_with("* [X] ")
            || trimmed == "- [x]"
            || trimmed == "- [X]"
        {
            done_tasks = done_tasks.saturating_add(1);
        }
    }

    (title, open_tasks, done_tasks)
}

fn fallback_title_from_path(rel_path: &str) -> Option<String> {
    let file = rel_path.rsplit('/').next()?;
    let stem = file.strip_suffix(".md").or_else(|| file.strip_suffix(".MD")).unwrap_or(file);
    let clean = stem.replace(['-', '_'], " ").trim().to_string();
    if clean.is_empty() {
        None
    } else {
        Some(clean)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_title_and_checkboxes_ignoring_code_fences() {
        let md = "\
# Build Cleanup Workbench

- [ ] Add stash preview
- [x] Ship v1.15.0
* [ ] Add snooze
* [X] Verify D1

```markdown
- [ ] Not a real task
```
";
        let (title, open, done) = parse_plan_markdown(md);
        assert_eq!(title.as_deref(), Some("Build Cleanup Workbench"));
        assert_eq!(open, 2);
        assert_eq!(done, 2);
    }
}
