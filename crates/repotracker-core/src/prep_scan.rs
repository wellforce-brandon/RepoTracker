use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::repo_config::{load_repo_config, RepoPlanOverride, CURRENT_CONVENTION_VERSION};
use crate::schema::RepoPrepSummary;

const INSTRUCTION_CANDIDATES: [&str; 6] = [
    "AGENTS.md",
    "CLAUDE.md",
    "GEMINI.md",
    ".github/copilot-instructions.md",
    ".windsurfrules",
    ".clinerules",
];

const PLAN_FOLDER_CANDIDATES: [&str; 5] = [
    "tasks",
    "plans",
    "planning",
    "docs/plans",
    ".claude/plans",
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DetectedInstructionFile {
    pub path: String,
    pub size_bytes: u64,
    pub has_marked_block: bool,
    pub block_version: Option<u32>,
    pub block_sha: Option<String>,
    pub imports_agents_md: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PrepKeyQuestion {
    pub id: String,
    pub question: String,
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PrepScanReport {
    pub repo_key: String,
    pub repo_name: String,
    pub repo_path: String,
    pub owner: Option<String>,
    pub is_shared_org: bool,
    pub dirty: bool,
    pub detached: bool,
    pub mid_merge_or_rebase: bool,
    pub instruction_files: Vec<DetectedInstructionFile>,
    pub has_cursor_rules: bool,
    pub plan_folders: Vec<String>,
    pub tasks_gitignored: bool,
    pub ci_markdown_workflows: Vec<String>,
    pub has_codeowners: bool,
    pub config_present: bool,
    pub convention_version: Option<u32>,
    pub target_version: u32,
    pub local_only: bool,
    pub counts_only: bool,
    pub coverage_report_version: Option<u32>,
    pub coverage_report_passed: bool,
    pub backup_dir_present: bool,
    pub warnings: Vec<String>,
    pub conflicts: Vec<String>,
    pub key_questions: Vec<PrepKeyQuestion>,
}

fn extract_remote_owner(remote_url: Option<&str>, repo_key: &str) -> Option<String> {
    if let Some(rest) = repo_key.strip_prefix("github.com/") {
        let owner = rest.split('/').next()?.trim();
        if !owner.is_empty() {
            return Some(owner.to_ascii_lowercase());
        }
    }
    let url = remote_url?;
    if let Some(idx) = url.find("github.com") {
        let after = &url[idx + "github.com".len()..];
        let trimmed = after.trim_start_matches(['/', ':']);
        let owner = trimmed.split('/').next()?.trim();
        if !owner.is_empty() {
            return Some(owner.to_ascii_lowercase());
        }
    }
    None
}

fn parse_marked_block(content: &str) -> (bool, Option<u32>, Option<String>) {
    let Some(start) = content.find("<!-- repotracker:begin") else {
        return (false, None, None);
    };
    let rest = &content[start..];
    let Some(line_end) = rest.find("-->") else {
        return (false, None, None);
    };
    let header = &rest[..line_end];
    let has_end = rest.contains("<!-- repotracker:end -->");
    if !has_end {
        return (false, None, None);
    }

    let mut version: Option<u32> = None;
    let mut sha: Option<String> = None;
    for tok in header.split_whitespace() {
        if let Some(v) = tok.strip_prefix('v') {
            if let Ok(parsed) = v.parse::<u32>() {
                version = Some(parsed);
            }
        } else if let Some(s) = tok.strip_prefix("sha=") {
            sha = Some(s.trim().to_string());
        }
    }
    (true, version, sha)
}

fn detect_ci_markdown_workflows(repo_path: &Path) -> Vec<String> {
    let wf_dir = repo_path.join(".github").join("workflows");
    let Ok(entries) = fs::read_dir(&wf_dir) else {
        return Vec::new();
    };
    let mut matched = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        if ext != "yml" && ext != "yaml" {
            continue;
        }
        let Ok(content) = fs::read_to_string(&path) else {
            continue;
        };
        let lower = content.to_ascii_lowercase();
        if lower.contains(".md")
            || lower.contains("markdown")
            || lower.contains("claude.md")
            || lower.contains("agents.md")
            || lower.contains("tasks/")
        {
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                matched.push(format!(".github/workflows/{name}"));
            }
        }
    }
    matched.sort();
    matched
}

fn check_tasks_gitignored(repo_path: &Path) -> bool {
    let gitignore = repo_path.join(".gitignore");
    let Ok(raw) = fs::read_to_string(gitignore) else {
        return false;
    };
    raw.lines().any(|line| {
        let t = line.trim();
        !t.starts_with('#') && matches!(t, "tasks" | "tasks/" | "/tasks" | "/tasks/")
    })
}

fn inspect_prep_artifacts(repo_path: &Path) -> (Option<u32>, bool, bool) {
    let prep_dir = repo_path.join(".repotracker").join("prep");
    if !prep_dir.is_dir() {
        return (None, false, false);
    }
    let mut backup_present = false;
    let mut latest_ver: Option<u32> = None;
    let mut latest_passed = false;

    if let Ok(entries) = fs::read_dir(&prep_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if path.is_dir() && name.starts_with("backup-") {
                backup_present = true;
            } else if path.is_file() && name.starts_with("coverage-v") && name.ends_with(".json") {
                let ver_str = name
                    .trim_start_matches("coverage-v")
                    .trim_end_matches(".json");
                if let Ok(ver) = ver_str.parse::<u32>() {
                    let passed = fs::read_to_string(&path)
                        .ok()
                        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                        .and_then(|v| v.get("passed").and_then(|b| b.as_bool()))
                        .unwrap_or(false);
                    if latest_ver.map_or(true, |cur| ver >= cur) {
                        latest_ver = Some(ver);
                        latest_passed = passed;
                    }
                }
            }
        }
    }

    (latest_ver, latest_passed, backup_present)
}

fn build_default_key_questions(repo_name: &str, combined_rules: &str) -> Vec<PrepKeyQuestion> {
    let lower = combined_rules.to_ascii_lowercase();
    let mut qs = vec![
        PrepKeyQuestion {
            id: "install".to_string(),
            category: "build".to_string(),
            question: format!("How do you install dependencies in {repo_name}?"),
        },
        PrepKeyQuestion {
            id: "test".to_string(),
            category: "test".to_string(),
            question: format!("What command(s) run the test suite in {repo_name}?"),
        },
        PrepKeyQuestion {
            id: "build".to_string(),
            category: "build".to_string(),
            question: format!("How do you build or typecheck {repo_name}?"),
        },
        PrepKeyQuestion {
            id: "git_rules".to_string(),
            category: "git".to_string(),
            question: format!("What are the branch, commit, or changelog rules in {repo_name}?"),
        },
        PrepKeyQuestion {
            id: "never_do".to_string(),
            category: "safety".to_string(),
            question: format!("What must coding agents never do in {repo_name}?"),
        },
        PrepKeyQuestion {
            id: "plans".to_string(),
            category: "planning".to_string(),
            question: format!("Where should plans be saved and what format is required in {repo_name}?"),
        },
        PrepKeyQuestion {
            id: "deploy".to_string(),
            category: "deploy".to_string(),
            question: format!("What are the release or deployment steps for {repo_name}?"),
        },
        PrepKeyQuestion {
            id: "lessons".to_string(),
            category: "lessons".to_string(),
            question: format!("What are the top project-specific gotchas or lessons in {repo_name}?"),
        },
    ];
    if lower.contains("migration") || lower.contains("drizzle") || lower.contains("d1") {
        qs.push(PrepKeyQuestion {
            id: "database".to_string(),
            category: "database".to_string(),
            question: format!("What are the database or migration rules for {repo_name}?"),
        });
    }
    qs
}

#[allow(clippy::too_many_arguments)]
pub fn scan_repo_for_prep(
    repo_path: &Path,
    repo_key: &str,
    repo_name: &str,
    remote_url: Option<&str>,
    dirty: bool,
    detached: bool,
    app_override: Option<&RepoPlanOverride>,
    personal_owners: &[String],
) -> PrepScanReport {
    let owner = extract_remote_owner(remote_url, repo_key);
    let is_shared_org = !personal_owners.is_empty()
        && owner
            .as_deref()
            .is_some_and(|o| !personal_owners.iter().any(|p| p.eq_ignore_ascii_case(o)));

    let git_dir = repo_path.join(".git");
    let mid_merge_or_rebase = git_dir.join("MERGE_HEAD").exists()
        || git_dir.join("rebase-merge").exists()
        || git_dir.join("rebase-apply").exists();

    let mut instruction_files = Vec::new();
    let mut combined_rules = String::new();
    for rel in INSTRUCTION_CANDIDATES {
        let full = repo_path.join(rel);
        if let Ok(meta) = fs::metadata(&full) {
            if meta.is_file() {
                let text = fs::read_to_string(&full).unwrap_or_default();
                let (has_block, ver, sha) = parse_marked_block(&text);
                let imports_agents = text.contains("@AGENTS.md") || text.contains("AGENTS.md");
                if combined_rules.len() < 32 * 1024 {
                    combined_rules.push_str(&text.chars().take(8000).collect::<String>());
                    combined_rules.push('\n');
                }
                instruction_files.push(DetectedInstructionFile {
                    path: rel.to_string(),
                    size_bytes: meta.len(),
                    has_marked_block: has_block,
                    block_version: ver,
                    block_sha: sha,
                    imports_agents_md: imports_agents,
                });
            }
        }
    }

    let has_cursor_rules = repo_path.join(".cursor").join("rules").is_dir();
    let plan_folders: Vec<String> = PLAN_FOLDER_CANDIDATES
        .iter()
        .filter(|d| repo_path.join(d).is_dir())
        .map(|d| format!("{d}/"))
        .collect();
    let tasks_gitignored = check_tasks_gitignored(repo_path);
    let ci_markdown_workflows = detect_ci_markdown_workflows(repo_path);
    let has_codeowners = repo_path.join(".github/CODEOWNERS").is_file()
        || repo_path.join("CODEOWNERS").is_file()
        || repo_path.join("docs/CODEOWNERS").is_file();

    let repo_cfg = load_repo_config(repo_path);
    let config_present = repo_cfg.is_some();
    let convention_version = repo_cfg.as_ref().and_then(|c| c.convention_version);
    let local_only =
        app_override.is_some_and(|o| o.local_only) || repo_cfg.as_ref().is_some_and(|c| c.local_only);
    let counts_only = app_override.is_some_and(|o| o.counts_only)
        || repo_cfg.as_ref().is_some_and(|c| c.counts_only);

    let (coverage_report_version, coverage_report_passed, backup_dir_present) =
        inspect_prep_artifacts(repo_path);

    let mut warnings = Vec::new();
    let mut conflicts = Vec::new();
    if dirty {
        warnings.push("Working tree has uncommitted changes; clean or commit before Prep.".to_string());
    }
    if detached {
        warnings.push("HEAD is detached; switch to default branch before Prep.".to_string());
    }
    if mid_merge_or_rebase {
        warnings.push("Repository is mid-merge or mid-rebase; finish before Prep.".to_string());
    }
    if is_shared_org {
        warnings.push(format!(
            "Shared org repo ({}); default to PR mode or local-only mode.",
            owner.as_deref().unwrap_or("org")
        ));
    }
    if tasks_gitignored {
        warnings.push("tasks/ is gitignored; use local_only plans in config instead of un-ignoring.".to_string());
    }
    if !ci_markdown_workflows.is_empty() {
        warnings.push(format!(
            "CI workflow(s) reference Markdown files ({}); verify paths before moving files.",
            ci_markdown_workflows.join(", ")
        ));
    }
    if has_codeowners {
        warnings.push("CODEOWNERS present; PR review may be required.".to_string());
    }

    let has_claude = instruction_files.iter().any(|f| f.path == "CLAUDE.md");
    let has_agents = instruction_files.iter().any(|f| f.path == "AGENTS.md");
    if has_claude && has_agents {
        let claude_ptr = instruction_files
            .iter()
            .find(|f| f.path == "CLAUDE.md")
            .is_some_and(|f| f.imports_agents_md && f.size_bytes < 1200);
        if !claude_ptr {
            conflicts.push(
                "Both CLAUDE.md and AGENTS.md contain standalone rules; lossless merge into AGENTS.md needed."
                    .to_string(),
            );
        }
    }

    let key_questions = build_default_key_questions(repo_name, &combined_rules);

    PrepScanReport {
        repo_key: repo_key.to_string(),
        repo_name: repo_name.to_string(),
        repo_path: repo_path.display().to_string(),
        owner,
        is_shared_org,
        dirty,
        detached,
        mid_merge_or_rebase,
        instruction_files,
        has_cursor_rules,
        plan_folders,
        tasks_gitignored,
        ci_markdown_workflows,
        has_codeowners,
        config_present,
        convention_version,
        target_version: CURRENT_CONVENTION_VERSION,
        local_only,
        counts_only,
        coverage_report_version,
        coverage_report_passed,
        backup_dir_present,
        warnings,
        conflicts,
        key_questions,
    }
}

pub fn to_prep_summary(report: &PrepScanReport) -> RepoPrepSummary {
    let instruction_file_count = report.instruction_files.len() as u32;
    let marked_block_count = report
        .instruction_files
        .iter()
        .filter(|f| f.has_marked_block)
        .count() as u32;
    RepoPrepSummary {
        config_present: report.config_present,
        convention_version: report.convention_version,
        local_only: report.local_only,
        counts_only: report.counts_only,
        instruction_file_count,
        marked_block_count,
        coverage_report_version: report.coverage_report_version,
        coverage_report_passed: report.coverage_report_passed,
        backup_dir_present: report.backup_dir_present,
        is_shared_org: report.is_shared_org,
    }
}

#[cfg(test)]
mod tests {
    use super::scan_repo_for_prep;
    use tempfile::TempDir;

    #[test]
    fn classifies_shared_org_only_when_personal_owners_configured() {
        let dir = TempDir::new().expect("tempdir");

        let without_owners = scan_repo_for_prep(
            dir.path(),
            "github.com/alice/my-repo",
            "my-repo",
            Some("https://github.com/alice/my-repo.git"),
            false,
            false,
            None,
            &[],
        );
        assert!(!without_owners.is_shared_org);

        let owners = vec!["alice".to_string()];
        let personal = scan_repo_for_prep(
            dir.path(),
            "github.com/alice/my-repo",
            "my-repo",
            Some("https://github.com/alice/my-repo.git"),
            false,
            false,
            None,
            &owners,
        );
        assert!(!personal.is_shared_org);

        let org = scan_repo_for_prep(
            dir.path(),
            "github.com/acme-corp/shared-service",
            "shared-service",
            Some("https://github.com/acme-corp/shared-service.git"),
            false,
            false,
            None,
            &owners,
        );
        assert!(org.is_shared_org);
    }
}
