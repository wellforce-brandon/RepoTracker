use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, UNIX_EPOCH};

use crate::config::DEFAULT_PLAN_MAX_PER_REPO;
use crate::probe_plans_parse::{
    glob_matches, parse_changelog_metadata, parse_plan_document, ParsedPlanDoc,
};
use crate::probe_plans_phases::{parse_plan_phases, ParsedPhaseTree};
use crate::probe_plans_tags::{extract_plan_tag_metadata, PlanTagMetadata};
use crate::process::{run_git, GitCommandOptions};
use crate::schema::{PlanEntry, WorktreeState};

pub const DEFAULT_PLAN_DIRS: [&str; 5] = [
    "tasks",
    "plans",
    "planning",
    "docs/plans",
    ".claude/plans",
];

pub const DEFAULT_ROOT_PLAN_FILES: [&str; 5] = [
    "TODO.md",
    "ROADMAP.md",
    "BACKLOG.md",
    "IDEAS.md",
    "NEXT.md",
];

const MAX_PLAN_DEPTH: usize = 5;
const MAX_RAW_CANDIDATES: usize = 10_000;
const MAX_PLAN_FILE_BYTES: u64 = 64 * 1024;
const MAX_CHANGELOG_BYTES: u64 = 48 * 1024;
const MAX_WORKTREE_PLAN_PROBES: usize = 40;
const WORKTREE_PLAN_BUDGET: Duration = Duration::from_secs(5);

const SKIP_DIRS: [&str; 10] = [
    ".git",
    "node_modules",
    "target",
    "dist",
    "build",
    ".next",
    ".turbo",
    ".venv",
    "__pycache__",
    "archive",
];

#[derive(Debug, Clone)]
pub struct PlanProbeConfig {
    pub max_plans_per_repo: usize,
    pub plan_globs: Vec<String>,
    pub plan_ignores: Vec<String>,
    pub counts_only: bool,
}

impl Default for PlanProbeConfig {
    fn default() -> Self {
        Self {
            max_plans_per_repo: DEFAULT_PLAN_MAX_PER_REPO,
            plan_globs: Vec::new(),
            plan_ignores: Vec::new(),
            counts_only: false,
        }
    }
}

#[derive(Debug, Clone)]
struct DiscoveredPlan {
    rel_path: String,
    full_path: PathBuf,
    modified_at: i64,
    file_len: u64,
    source_branch: Option<String>,
    source_worktree: Option<String>,
}

pub async fn probe_plans(
    repo_path: &Path,
    worktrees: &[WorktreeState],
    redact_subjects: bool,
    config: &PlanProbeConfig,
    git_opts: &GitCommandOptions,
) -> (Vec<PlanEntry>, bool) {
    let repo_owned = repo_path.to_path_buf();
    let globs_owned = config.plan_globs.clone();
    let main_discovered =
        tokio::task::spawn_blocking(move || discover_plan_files(&repo_owned, &globs_owned, None, None))
            .await
            .unwrap_or_default();

    let mut main_index: HashMap<String, (PathBuf, u64)> = HashMap::with_capacity(main_discovered.len());
    for item in &main_discovered {
        main_index.insert(
            item.rel_path.to_ascii_lowercase(),
            (item.full_path.clone(), item.file_len),
        );
    }

    let mut all_discovered = main_discovered;

    // Step 3: Probe secondary non-prunable worktrees for unique or modified plan files
    let wt_targets: Vec<(PathBuf, Option<String>, String)> = worktrees
        .iter()
        .filter(|wt| !wt.is_main && !wt.prunable && !wt.status_skipped)
        .take(MAX_WORKTREE_PLAN_PROBES)
        .map(|wt| (PathBuf::from(&wt.path), wt.branch.clone(), wt.path.clone()))
        .collect();

    if !wt_targets.is_empty() {
        let globs_wt = config.plan_globs.clone();
        let wt_plans = tokio::task::spawn_blocking(move || {
            let started = Instant::now();
            let mut found = Vec::new();
            for (wt_path, wt_branch, wt_path_str) in wt_targets {
                if started.elapsed() >= WORKTREE_PLAN_BUDGET {
                    break;
                }
                if !wt_path.is_dir() {
                    continue;
                }
                let discovered =
                    discover_plan_files(&wt_path, &globs_wt, wt_branch, Some(wt_path_str));
                for item in discovered {
                    let key = item.rel_path.to_ascii_lowercase();
                    let matches_main = main_index.get(&key).is_some_and(|(main_path, _)| {
                        files_content_equal_normalized(main_path, &item.full_path)
                    });
                    if !matches_main {
                        found.push(item);
                    }
                }
            }
            found
        })
        .await
        .unwrap_or_default();

        all_discovered.extend(wt_plans);
    }

    // Step 17: Honor plan_ignores from .repotracker/config.yml or per-repo app overrides
    if !config.plan_ignores.is_empty() {
        all_discovered.retain(|item| {
            !config
                .plan_ignores
                .iter()
                .any(|ig| glob_matches(ig, &item.rel_path))
        });
    }

    if all_discovered.is_empty() {
        return (Vec::new(), false);
    }

    // Step 1: Sort newest-first BEFORE capping
    all_discovered.sort_by(|a, b| {
        b.modified_at
            .cmp(&a.modified_at)
            .then_with(|| a.rel_path.cmp(&b.rel_path))
            .then_with(|| a.source_worktree.cmp(&b.source_worktree))
    });

    let limit = config.max_plans_per_repo.max(1);
    let truncated = all_discovered.len() > limit;
    all_discovered.truncate(limit);

    let main_committed = list_committed_plan_paths(repo_path, git_opts).await;
    let mut wt_committed_cache: HashMap<String, HashSet<String>> = HashMap::new();
    for item in &all_discovered {
        if let Some(ref wt_path) = item.source_worktree {
            if !wt_committed_cache.contains_key(wt_path) {
                let set = list_committed_plan_paths(Path::new(wt_path), git_opts).await;
                wt_committed_cache.insert(wt_path.clone(), set);
            }
        }
    }

    let strip_text = redact_subjects || config.counts_only;
    let mut entries = Vec::with_capacity(all_discovered.len());
    for item in all_discovered {
        let lower = item.rel_path.to_ascii_lowercase();
        let is_handoff = is_handoff_path(&lower);
        let committed = match &item.source_worktree {
            Some(wt_path) => wt_committed_cache
                .get(wt_path)
                .is_some_and(|set| set.contains(&item.rel_path)),
            None => main_committed.contains(&item.rel_path),
        };

        let full_owned = item.full_path.clone();
        let rel_owned = item.rel_path.clone();
        let root_for_hints = item
            .source_worktree
            .as_deref()
            .map(PathBuf::from)
            .unwrap_or_else(|| repo_path.to_path_buf());
        let (parsed, phase_tree, tag_meta) = tokio::task::spawn_blocking(move || {
            parse_plan_file(&full_owned, &rel_owned, &root_for_hints, strip_text)
        })
        .await
        .unwrap_or_default();

        let final_title = if strip_text {
            None
        } else {
            parsed.title.or_else(|| fallback_title_from_path(&item.rel_path))
        };

        entries.push(PlanEntry {
            path: item.rel_path,
            title: final_title,
            open_tasks: parsed.open_tasks,
            done_tasks: parsed.done_tasks,
            partial_tasks: parsed.partial_tasks,
            modified_at: item.modified_at,
            committed,
            is_handoff,
            frontmatter_status: parsed.frontmatter_status,
            body_status: parsed.body_status,
            frontmatter_branch: parsed.frontmatter_branch,
            plan_id: parsed.plan_id,
            source_branch: item.source_branch,
            source_worktree: item.source_worktree,
            open_task_items: parsed.open_task_items,
            phases: phase_tree.phases,
            phase_items_truncated: phase_tree.truncated,
            frontmatter_tags: tag_meta.frontmatter_tags,
            keyword_tags: tag_meta.keyword_tags,
            content_hash: tag_meta.content_hash,
            excerpt: tag_meta.excerpt,
        });
    }

    (entries, truncated)
}

pub async fn probe_changelog(repo_path: &Path, redact_subjects: bool) -> (Vec<String>, Vec<String>) {
    let repo_owned = repo_path.to_path_buf();
    tokio::task::spawn_blocking(move || {
        for name in ["CHANGELOG.md", "changelog.md", "Changelog.md"] {
            let path = repo_owned.join(name);
            let Ok(meta) = fs::metadata(&path) else {
                continue;
            };
            if !meta.is_file() {
                continue;
            }
            let Ok(bytes) = fs::read(&path) else {
                continue;
            };
            let slice = &bytes[..bytes.len().min(MAX_CHANGELOG_BYTES as usize)];
            let content = String::from_utf8_lossy(slice);
            return parse_changelog_metadata(&content, redact_subjects);
        }
        (Vec::new(), Vec::new())
    })
    .await
    .unwrap_or_default()
}

fn is_handoff_path(lower: &str) -> bool {
    lower.starts_with("tasks/handoffs/")
        || lower.starts_with("plans/handoffs/")
        || lower.starts_with("planning/handoffs/")
        || lower.ends_with("/handoff.md")
        || lower.ends_with("-handoff.md")
}

async fn list_committed_plan_paths(
    repo_path: &Path,
    git_opts: &GitCommandOptions,
) -> HashSet<String> {
    let mut out = HashSet::new();
    let Ok(text) = run_git(repo_path, &["ls-tree", "-r", "--name-only", "HEAD"], git_opts).await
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

fn discover_plan_files(
    repo_path: &Path,
    custom_globs: &[String],
    source_branch: Option<String>,
    source_worktree: Option<String>,
) -> Vec<DiscoveredPlan> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();

    if custom_globs.is_empty() {
        for dir_name in DEFAULT_PLAN_DIRS {
            let root = repo_path.join(dir_name);
            if root.is_dir() {
                walk_plan_dir(
                    repo_path,
                    &root,
                    0,
                    None,
                    &source_branch,
                    &source_worktree,
                    &mut seen,
                    &mut out,
                );
            }
        }
        discover_root_plan_files(
            repo_path,
            &DEFAULT_ROOT_PLAN_FILES,
            &source_branch,
            &source_worktree,
            &mut seen,
            &mut out,
        );
    } else {
        // Walk explicit directory roots or fallback to repo root when globs contain wildcards
        let mut walk_roots: Vec<PathBuf> = Vec::new();
        let mut need_repo_root = false;

        for glob in custom_globs {
            let trimmed = glob.trim().replace('\\', "/");
            if trimmed.is_empty() {
                continue;
            }
            if !trimmed.contains('*') && !trimmed.contains('?') {
                let candidate = repo_path.join(trimmed.trim_end_matches('/'));
                if candidate.is_file() {
                    record_file_if_md(
                        repo_path,
                        &candidate,
                        Some(custom_globs),
                        &source_branch,
                        &source_worktree,
                        &mut seen,
                        &mut out,
                    );
                } else if candidate.is_dir() {
                    walk_roots.push(candidate);
                }
            } else {
                let prefix = trimmed.split(['*', '?']).next().unwrap_or("");
                let dir_prefix = prefix.trim_end_matches('/');
                if !dir_prefix.is_empty() && !dir_prefix.contains('.') {
                    let candidate = repo_path.join(dir_prefix);
                    if candidate.is_dir() {
                        walk_roots.push(candidate);
                        continue;
                    }
                }
                need_repo_root = true;
            }
        }

        if need_repo_root {
            walk_plan_dir(
                repo_path,
                repo_path,
                0,
                Some(custom_globs),
                &source_branch,
                &source_worktree,
                &mut seen,
                &mut out,
            );
        } else {
            for root in walk_roots {
                walk_plan_dir(
                    repo_path,
                    &root,
                    0,
                    Some(custom_globs),
                    &source_branch,
                    &source_worktree,
                    &mut seen,
                    &mut out,
                );
            }
        }
    }

    out
}

fn discover_root_plan_files(
    repo_root: &Path,
    allowed_names: &[&str],
    source_branch: &Option<String>,
    source_worktree: &Option<String>,
    seen: &mut HashSet<String>,
    out: &mut Vec<DiscoveredPlan>,
) {
    let Ok(entries) = fs::read_dir(repo_root) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !allowed_names.iter().any(|allowed| name.eq_ignore_ascii_case(allowed)) {
            continue;
        }
        record_file_if_md(
            repo_root,
            &path,
            None,
            source_branch,
            source_worktree,
            seen,
            out,
        );
    }
}

#[allow(clippy::too_many_arguments)]
fn walk_plan_dir(
    repo_root: &Path,
    current: &Path,
    depth: usize,
    custom_globs: Option<&[String]>,
    source_branch: &Option<String>,
    source_worktree: &Option<String>,
    seen: &mut HashSet<String>,
    out: &mut Vec<DiscoveredPlan>,
) {
    if depth > MAX_PLAN_DEPTH || out.len() >= MAX_RAW_CANDIDATES {
        return;
    }
    let Ok(entries) = fs::read_dir(current) else {
        return;
    };

    for entry in entries.flatten() {
        if out.len() >= MAX_RAW_CANDIDATES {
            break;
        }
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        if meta.is_dir() {
            let dir_name = path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or_default();
            if SKIP_DIRS.iter().any(|skip| dir_name.eq_ignore_ascii_case(skip)) {
                continue;
            }
            walk_plan_dir(
                repo_root,
                &path,
                depth + 1,
                custom_globs,
                source_branch,
                source_worktree,
                seen,
                out,
            );
            continue;
        }
        if meta.is_file() {
            record_file_if_md(
                repo_root,
                &path,
                custom_globs,
                source_branch,
                source_worktree,
                seen,
                out,
            );
        }
    }
}

fn record_file_if_md(
    repo_root: &Path,
    path: &Path,
    custom_globs: Option<&[String]>,
    source_branch: &Option<String>,
    source_worktree: &Option<String>,
    seen: &mut HashSet<String>,
    out: &mut Vec<DiscoveredPlan>,
) {
    let is_md = path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("md"));
    if !is_md {
        return;
    }
    let Ok(meta) = fs::symlink_metadata(path) else {
        return;
    };
    if meta.file_type().is_symlink() || !meta.is_file() {
        return;
    }
    let Ok(rel) = path.strip_prefix(repo_root) else {
        return;
    };
    let rel_str = rel.to_string_lossy().replace('\\', "/");
    if let Some(globs) = custom_globs {
        if !globs.iter().any(|g| glob_matches(g, &rel_str)) {
            return;
        }
    }
    if !seen.insert(rel_str.to_ascii_lowercase()) {
        return;
    }
    let modified_at = meta
        .modified()
        .ok()
        .and_then(|m| m.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    out.push(DiscoveredPlan {
        rel_path: rel_str,
        full_path: path.to_path_buf(),
        modified_at,
        file_len: meta.len(),
        source_branch: source_branch.clone(),
        source_worktree: source_worktree.clone(),
    });
}

fn normalize_crlf(bytes: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\r' && i + 1 < bytes.len() && bytes[i + 1] == b'\n' {
            out.push(b'\n');
            i += 2;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    out
}

fn files_content_equal_normalized(a: &Path, b: &Path) -> bool {
    match (fs::read(a), fs::read(b)) {
        (Ok(ba), Ok(bb)) => ba == bb || normalize_crlf(&ba) == normalize_crlf(&bb),
        _ => false,
    }
}

fn parse_plan_file(
    path: &Path,
    rel_path: &str,
    repo_root: &Path,
    redact_subjects: bool,
) -> (ParsedPlanDoc, ParsedPhaseTree, PlanTagMetadata) {
    let Ok(meta) = fs::metadata(path) else {
        return (
            ParsedPlanDoc::default(),
            ParsedPhaseTree::default(),
            PlanTagMetadata::default(),
        );
    };
    let text = if meta.len() > MAX_PLAN_FILE_BYTES {
        let Ok(bytes) = fs::read(path) else {
            return (
                ParsedPlanDoc::default(),
                ParsedPhaseTree::default(),
                PlanTagMetadata::default(),
            );
        };
        let slice = &bytes[..bytes.len().min(MAX_PLAN_FILE_BYTES as usize)];
        String::from_utf8_lossy(slice).into_owned()
    } else {
        match fs::read_to_string(path) {
            Ok(s) => s,
            Err(_) => {
                return (
                    ParsedPlanDoc::default(),
                    ParsedPhaseTree::default(),
                    PlanTagMetadata::default(),
                )
            }
        }
    };
    let doc = parse_plan_document(&text, redact_subjects);
    let phases = parse_plan_phases(&text, Some(repo_root), redact_subjects);
    let tags = extract_plan_tag_metadata(rel_path, doc.title.as_deref(), &text, redact_subjects);
    (doc, phases, tags)
}

pub fn parse_plan_markdown(content: &str) -> (Option<String>, u32, u32) {
    let doc = parse_plan_document(content, false);
    (doc.title, doc.open_tasks, doc.done_tasks)
}

fn fallback_title_from_path(rel_path: &str) -> Option<String> {
    let file = rel_path.rsplit('/').next()?;
    let stem = file
        .strip_suffix(".md")
        .or_else(|| file.strip_suffix(".MD"))
        .unwrap_or(file);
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

    #[tokio::test]
    async fn discovers_new_locations_sorts_newest_before_cap_and_flags_truncated() {
        let dir = std::env::temp_dir().join(format!(
            "repotracker-plan-probe-test-{}",
            uuid::Uuid::new_v4()
        ));
        fs::create_dir_all(dir.join("tasks")).unwrap();
        fs::create_dir_all(dir.join("tasks/archive")).unwrap();
        fs::create_dir_all(dir.join("planning")).unwrap();
        fs::create_dir_all(dir.join("docs/plans")).unwrap();
        fs::create_dir_all(dir.join(".claude/plans")).unwrap();

        fs::write(dir.join("tasks/2025-01-01-old.md"), "# Old\n- [ ] a").unwrap();
        fs::write(dir.join("tasks/archive/2024-01-01-archived.md"), "# Archived\n- [ ] x").unwrap();
        fs::write(dir.join("planning/mcp-buildout.md"), "# MCP Buildout").unwrap();
        fs::write(dir.join("docs/plans/2026-12-19-new.md"), "# New Plan").unwrap();
        fs::write(dir.join(".claude/plans/gleaming-token.md"), "# Gleaming").unwrap();
        fs::write(dir.join("TODO.md"), "# Root Todo\n1. [ ] First").unwrap();

        let cfg = PlanProbeConfig {
            max_plans_per_repo: 3,
            ..PlanProbeConfig::default()
        };
        let (plans, truncated) = probe_plans(&dir, &[], false, &cfg, &GitCommandOptions::default()).await;
        assert!(truncated);
        assert_eq!(plans.len(), 3);

        let full_cfg = PlanProbeConfig {
            max_plans_per_repo: 20,
            ..PlanProbeConfig::default()
        };
        let (all_plans, not_trunc) =
            probe_plans(&dir, &[], false, &full_cfg, &GitCommandOptions::default()).await;
        assert!(!not_trunc);
        let paths: HashSet<String> = all_plans.into_iter().map(|p| p.path).collect();
        assert!(paths.contains("planning/mcp-buildout.md"));
        assert!(paths.contains("docs/plans/2026-12-19-new.md"));
        assert!(paths.contains(".claude/plans/gleaming-token.md"));
        assert!(paths.contains("TODO.md"));
        assert!(!paths.contains("tasks/archive/2024-01-01-archived.md"));

        let _ = fs::remove_dir_all(&dir);
    }
}
