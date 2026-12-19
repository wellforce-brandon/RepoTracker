use serde::{Deserialize, Serialize};

use crate::prep_scan::PrepScanReport;
use crate::repo_config::CURRENT_CONVENTION_VERSION;

pub const CONVENTIONS_V1_MD: &str = include_str!("../../../conventions/v1/CONVENTIONS.md");
pub const PLAN_TEMPLATE_V1_MD: &str = include_str!("../../../conventions/v1/templates/plan.md");
pub const INSTRUCTION_BLOCK_V1_MD: &str =
    include_str!("../../../conventions/v1/instruction-block.md");
pub const CURSOR_RULE_V1_MDC: &str = include_str!("../../../conventions/v1/cursor-rule.mdc");

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PrepHandoffMode {
    Initial,
    Upgrade,
    Remove,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PrepHandoffBundle {
    pub repo_key: String,
    pub repo_name: String,
    pub repo_path: String,
    pub mode: PrepHandoffMode,
    pub branch_name: String,
    pub target_version: u32,
    pub warnings: Vec<String>,
    pub prompt: String,
}

pub fn build_prep_handoff(
    report: &PrepScanReport,
    mode: PrepHandoffMode,
    from_version: Option<u32>,
) -> PrepHandoffBundle {
    let target = CURRENT_CONVENTION_VERSION;
    let branch_name = match mode {
        PrepHandoffMode::Remove => "chore/remove-repotracker-conventions".to_string(),
        _ => format!("chore/repotracker-conventions-v{target}"),
    };

    let prompt = match mode {
        PrepHandoffMode::Remove => build_remove_prompt(report, &branch_name),
        PrepHandoffMode::Upgrade => {
            build_upgrade_prompt(report, &branch_name, from_version.unwrap_or(0), target)
        }
        PrepHandoffMode::Initial => build_initial_prompt(report, &branch_name, target),
    };

    PrepHandoffBundle {
        repo_key: report.repo_key.clone(),
        repo_name: report.repo_name.clone(),
        repo_path: report.repo_path.clone(),
        mode,
        branch_name,
        target_version: target,
        warnings: report.warnings.clone(),
        prompt,
    }
}

fn format_scan_facts(report: &PrepScanReport) -> String {
    let mut lines = Vec::new();
    lines.push(format!("- **Repository:** `{}` (`{}`)", report.repo_name, report.repo_key));
    lines.push(format!("- **Local path:** `{}`", report.repo_path));
    lines.push(format!(
        "- **Ownership:** {}",
        if report.is_shared_org {
            format!(
                "Shared org (`{}`) -> PR mode required; note in PR description that no build/test/runtime behavior changes.",
                report.owner.as_deref().unwrap_or("org")
            )
        } else {
            format!("Personal (`{}`)", report.owner.as_deref().unwrap_or("local"))
        }
    ));
    let inst = if report.instruction_files.is_empty() {
        "none".to_string()
    } else {
        report
            .instruction_files
            .iter()
            .map(|f| format!("`{}` ({} B)", f.path, f.size_bytes))
            .collect::<Vec<_>>()
            .join(", ")
    };
    lines.push(format!("- **Instruction files detected:** {inst}"));
    let folders = if report.plan_folders.is_empty() {
        "none (create `tasks/.gitkeep` unless config uses another folder)".to_string()
    } else {
        report.plan_folders.join(", ")
    };
    lines.push(format!("- **Plan folders detected:** {folders}"));
    if !report.ci_markdown_workflows.is_empty() {
        lines.push(format!(
            "- **CI workflows reading Markdown (DO NOT break):** {}",
            report.ci_markdown_workflows.join(", ")
        ));
    }
    if report.has_codeowners {
        lines.push("- **CODEOWNERS:** present (keep untouched).".to_string());
    }
    if report.tasks_gitignored {
        lines.push(
            "- **tasks/ gitignored:** yes -> set `local_only: true` in `.repotracker/config.yml`; do NOT edit `.gitignore`."
                .to_string(),
        );
    }
    if !report.conflicts.is_empty() {
        for c in &report.conflicts {
            lines.push(format!("- **Detected conflict:** {c}"));
        }
    }
    lines.join("\n")
}

fn build_initial_prompt(report: &PrepScanReport, branch: &str, version: u32) -> String {
    let facts = format_scan_facts(report);
    let cursor_note = if report.has_cursor_rules {
        "- Add `.cursor/rules/repotracker.mdc` (do NOT edit existing Cursor rule files).\n"
    } else {
        ""
    };
    let local_only_flag = if report.tasks_gitignored { "true" } else { "false" };

    format!(
        "\
# RepoTracker Prep Handoff: {name} (Convention Pack v{version})

Prepare this repository for RepoTracker without losing a single rule, fact, or lesson.

## Scan Facts
{facts}

## Branch & Safety Rules
1. Work in a temporary git worktree created from the up-to-date default branch on branch `{branch}` so the main checkout and any dirty files are never touched.
2. **Never touch:** source code, tests, package files, lockfiles, CI workflows, linter/formatter configs, `.gitignore`, hooks, `CODEOWNERS`, `CLAUDE.local.md`, `.claude/settings.json`, `.claude/skills/`, `.claude/commands/`, `.agents/skills/`, or any existing plan files.
3. Preserve each file's line endings (CRLF vs LF), encoding, and UTF-8 BOM.

## Target Layout (One Source of Truth)
1. Back up every original instruction file untouched into `.repotracker/prep/backup-<YYYY-MM-DD>/` on `{branch}`.
2. Consolidate all shared rules, facts, lessons, and repo-local agent memory into `AGENTS.md` (single source of truth). Move lessons into `## Lessons` (or `docs/agents/lessons.md` imported from `AGENTS.md` if over 200 lines).
3. Turn `CLAUDE.md` (if present) into a clean pointer:
   - Plain text line: `Project rules live in AGENTS.md.`
   - Import line: `@AGENTS.md`
   - Keep only Claude-specific hook/skill notes that do not belong in `AGENTS.md`.
4. Add `.repotracker/config.yml` with `convention_version: {version}` and `local_only: {local_only_flag}`.
5. Add `.repotracker/CONVENTIONS.md` and `.repotracker/templates/plan.md` using the Convention Pack v{version} contents below.
6. Insert the marked RepoTracker block into `AGENTS.md` (and any existing non-Claude agent file that points to `AGENTS.md`).
7. (Optional) If the user asks to write confirmed topic tags into plan files, add `tags: [category, subtopic]` only to each plan's YAML frontmatter without altering the plan body.
{cursor_note}
## Lossless Restructure & Conflict Stop Rule
- Move existing rules word for word; only headings and order may change.
- Before committing, post in this thread:
  1. Units in, units out, merged duplicates, and open contradictions.
  2. Any duplicate rules (default: keep `AGENTS.md` copy) and every contradiction side by side.
- **STOP and wait for the user's answers** if ANY contradiction is open or any unit is unmapped. Never pick a winner on contradictions.

## Required Verification Command
Run this fixed command and confirm it exits `0` before committing:
```bash
repotracker prep verify --repo \"{path}\" --version {version}
```
This writes `.repotracker/prep/coverage-v{version}.json` and `.repotracker/prep/mapping-<date>.md`. Do NOT commit if `verify` fails.

## Finish
- Commit on `{branch}` (open a pull request if this is a shared org repo).
- Call MCP tool `mark_repo_prepped(repo_key=\"{key}\", branch=\"{branch}\", convention_version={version})`.

## Convention Pack v{version} Reference
### Marked Block (`instruction-block.md`)
```markdown
{block}```

### `.repotracker/CONVENTIONS.md`
```markdown
{conventions}```

### `.repotracker/templates/plan.md`
```markdown
{template}```
",
        name = report.repo_name,
        version = version,
        facts = facts,
        branch = branch,
        cursor_note = cursor_note,
        local_only_flag = local_only_flag,
        path = report.repo_path,
        key = report.repo_key,
        block = INSTRUCTION_BLOCK_V1_MD,
        conventions = CONVENTIONS_V1_MD,
        template = PLAN_TEMPLATE_V1_MD,
    )
}

fn build_upgrade_prompt(
    report: &PrepScanReport,
    branch: &str,
    from_version: u32,
    to_version: u32,
) -> String {
    let facts = format_scan_facts(report);
    format!(
        "\
# RepoTracker Convention Upgrade Handoff: {name} (v{from_version} -> v{to_version})

Upgrade only the RepoTracker convention files that changed between v{from_version} and v{to_version}.

## Scan Facts
{facts}

## Upgrade Steps
1. Create branch `{branch}` from the up-to-date default branch.
2. Replace `.repotracker/CONVENTIONS.md` and `.repotracker/templates/plan.md` with v{to_version}.
3. Update `convention_version: {to_version}` in `.repotracker/config.yml`.
4. Replace ONLY the text between `<!-- repotracker:begin ... -->` and `<!-- repotracker:end -->` in existing instruction files (if someone edited inside the marked block, show the diff and ask the user before overwriting).
5. Run `repotracker prep verify --repo \"{path}\" --version {to_version}` and confirm exit `0`.
6. Commit on `{branch}` and call `mark_repo_prepped(repo_key=\"{key}\", branch=\"{branch}\", convention_version={to_version})`.

### v{to_version} Marked Block
```markdown
{block}```
",
        name = report.repo_name,
        from_version = from_version,
        to_version = to_version,
        facts = facts,
        branch = branch,
        path = report.repo_path,
        key = report.repo_key,
        block = INSTRUCTION_BLOCK_V1_MD,
    )
}

fn build_remove_prompt(report: &PrepScanReport, branch: &str) -> String {
    let facts = format_scan_facts(report);
    format!(
        "\
# RepoTracker Remove Conventions Handoff: {name}

Cleanly remove RepoTracker convention files and restore backed-up instruction files.

## Scan Facts
{facts}

## Removal Steps
1. Create branch `{branch}` from the up-to-date default branch.
2. Restore the original instruction files from the latest `.repotracker/prep/backup-<date>/` directory if present; otherwise strip only the `<!-- repotracker:begin ... -->` .. `<!-- repotracker:end -->` block from each instruction file.
3. Remove `.repotracker/` (and `.cursor/rules/repotracker.mdc` if created by RepoTracker).
4. Do NOT touch source code, tests, CI workflows, or existing plan files in `tasks/`.
5. Show the `git diff --stat` and commit on `{branch}` (open a PR for org repos).
",
        name = report.repo_name,
        facts = facts,
        branch = branch,
    )
}
