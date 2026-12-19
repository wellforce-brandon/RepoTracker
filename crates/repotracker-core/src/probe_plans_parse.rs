use std::collections::HashSet;

const MAX_OPEN_TASK_ITEMS: usize = 50;
const MAX_TASK_TEXT_CHARS: usize = 160;
const MAX_CHANGELOG_VERSIONS: usize = 80;
const MAX_CHANGELOG_TITLES: usize = 100;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ParsedPlanDoc {
    pub title: Option<String>,
    pub open_tasks: u32,
    pub done_tasks: u32,
    pub partial_tasks: u32,
    pub frontmatter_status: Option<String>,
    pub body_status: Option<String>,
    pub frontmatter_branch: Option<String>,
    pub plan_id: Option<String>,
    pub open_task_items: Vec<String>,
}

pub fn normalize_plan_status(raw: &str) -> Option<String> {
    let cleaned = raw
        .trim()
        .trim_matches(|c: char| matches!(c, '"' | '\'' | '`' | '*' | '_' | '[' | ']' | '(' | ')'))
        .trim()
        .to_ascii_lowercase();
    if cleaned.is_empty() {
        return None;
    }

    // Take first meaningful token/phrase before punctuation or parenthetical notes
    let head = cleaned
        .split(['#', '(', '|', ';', ','])
        .next()
        .unwrap_or(&cleaned)
        .trim();

    match head {
        "active" | "open" | "in progress" | "in-progress" | "in_progress" | "wip" | "draft"
        | "planned" | "ready" | "started" => Some("active".to_string()),
        "done" | "complete" | "completed" | "shipped" | "merged" | "finished" | "closed"
        | "verified" | "complete & verified" | "completed & verified" => Some("done".to_string()),
        "dropped" | "abandoned" | "cancelled" | "canceled" | "wontdo" | "won't do"
        | "rejected" | "obsolete" => Some("dropped".to_string()),
        "parked" | "paused" | "on hold" | "on-hold" | "on_hold" | "deferred" | "backlog"
        | "later" | "frozen" => Some("parked".to_string()),
        "superseded" | "replaced" => Some("superseded".to_string()),
        "reference" | "ref" | "research" | "notes" | "archive" | "archived" => {
            Some("reference".to_string())
        }
        _ => {
            if head.starts_with("done")
                || head.starts_with("complete")
                || head.starts_with("shipped")
            {
                Some("done".to_string())
            } else if head.starts_with("in progress") || head.starts_with("active") {
                Some("active".to_string())
            } else if head.starts_with("dropped")
                || head.starts_with("abandoned")
                || head.starts_with("cancel")
            {
                Some("dropped".to_string())
            } else if head.starts_with("parked")
                || head.starts_with("paused")
                || head.starts_with("deferred")
                || head.starts_with("on hold")
            {
                Some("parked".to_string())
            } else if head.starts_with("superseded") {
                Some("superseded".to_string())
            } else {
                None
            }
        }
    }
}

fn strip_yaml_comment(raw: &str) -> &str {
    let mut in_single = false;
    let mut in_double = false;
    let bytes = raw.as_bytes();
    for (idx, &b) in bytes.iter().enumerate() {
        match b {
            b'\'' if !in_double => in_single = !in_single,
            b'"' if !in_single => in_double = !in_double,
            b'#' if !in_single
                && !in_double
                && (idx == 0 || bytes[idx - 1].is_ascii_whitespace()) =>
            {
                return raw[..idx].trim();
            }
            _ => {}
        }
    }
    raw.trim()
}

fn clean_yaml_scalar(raw: &str) -> Option<String> {
    let val = strip_yaml_comment(raw)
        .trim()
        .trim_matches(|c: char| c == '"' || c == '\'')
        .trim();
    if val.is_empty() || val.eq_ignore_ascii_case("null") || val == "~" {
        None
    } else {
        Some(val.chars().take(160).collect())
    }
}

fn parse_frontmatter(
    content: &str,
) -> (Option<String>, Option<String>, Option<String>, &str) {
    let stripped = content.strip_prefix('\u{feff}').unwrap_or(content);
    let mut lines = stripped.split_inclusive('\n');
    let Some(first) = lines.next() else {
        return (None, None, None, stripped);
    };
    if first.trim() != "---" {
        return (None, None, None, stripped);
    }

    let mut status: Option<String> = None;
    let mut branch: Option<String> = None;
    let mut plan_id: Option<String> = None;
    let mut offset = first.len();
    let mut found_end = false;

    for line in lines {
        offset += line.len();
        let trimmed = line.trim();
        if trimmed == "---" || trimmed == "..." {
            found_end = true;
            break;
        }
        if trimmed.is_empty() || trimmed.starts_with('#') || line.starts_with(' ') || line.starts_with('\t') {
            continue;
        }
        if let Some((key, value)) = trimmed.split_once(':') {
            let key_lower = key.trim().to_ascii_lowercase();
            match key_lower.as_str() {
                "status" => {
                    if let Some(v) = clean_yaml_scalar(value) {
                        status = normalize_plan_status(&v);
                    }
                }
                "branch" => {
                    branch = clean_yaml_scalar(value);
                }
                "id" => {
                    plan_id = clean_yaml_scalar(value);
                }
                _ => {}
            }
        }
    }

    if found_end {
        (status, branch, plan_id, &stripped[offset..])
    } else {
        (None, None, None, stripped)
    }
}

fn parse_body_status_line(trimmed: &str) -> Option<String> {
    let stripped = trimmed
        .trim_start_matches(['>', '-', '*', ' '])
        .trim();
    let lower = stripped.to_ascii_lowercase();
    let rest = if let Some(r) = lower.strip_prefix("**status:**") {
        let idx = stripped.len() - r.len();
        &stripped[idx..]
    } else if let Some(r) = lower.strip_prefix("**status**:") {
        let idx = stripped.len() - r.len();
        &stripped[idx..]
    } else {
        let r = lower.strip_prefix("status:")?;
        let idx = stripped.len() - r.len();
        &stripped[idx..]
    };
    normalize_plan_status(rest)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CheckboxKind {
    Open,
    Done,
    Partial,
}

fn parse_checkbox_line(trimmed: &str) -> Option<(CheckboxKind, &str)> {
    let after_marker = if let Some(rest) = trimmed.strip_prefix("- ") {
        rest
    } else if let Some(rest) = trimmed.strip_prefix("* ") {
        rest
    } else if let Some(rest) = trimmed.strip_prefix("+ ") {
        rest
    } else {
        // Numbered list: `1. [ ] ...` or `12) [x] ...`
        let bytes = trimmed.as_bytes();
        let mut i = 0;
        while i < bytes.len() && bytes[i].is_ascii_digit() {
            i += 1;
        }
        if i == 0 || i + 1 >= bytes.len() {
            return None;
        }
        if (bytes[i] == b'.' || bytes[i] == b')') && bytes[i + 1] == b' ' {
            &trimmed[i + 2..]
        } else {
            return None;
        }
    };

    let rest = after_marker.trim_start();
    if let Some(tail) = rest.strip_prefix("[ ]") {
        if tail.is_empty() || tail.starts_with(' ') || tail.starts_with('\t') {
            return Some((CheckboxKind::Open, tail.trim()));
        }
    } else if let Some(tail) = rest.strip_prefix("[x]").or_else(|| rest.strip_prefix("[X]")) {
        if tail.is_empty() || tail.starts_with(' ') || tail.starts_with('\t') {
            return Some((CheckboxKind::Done, tail.trim()));
        }
    } else if let Some(tail) = rest.strip_prefix("[~]").or_else(|| rest.strip_prefix("[/]")) {
        if tail.is_empty() || tail.starts_with(' ') || tail.starts_with('\t') {
            return Some((CheckboxKind::Partial, tail.trim()));
        }
    }
    None
}

pub fn parse_plan_document(content: &str, redact_subjects: bool) -> ParsedPlanDoc {
    let (frontmatter_status, frontmatter_branch, plan_id, body) = parse_frontmatter(content);
    let mut doc = ParsedPlanDoc {
        frontmatter_status,
        frontmatter_branch,
        plan_id,
        ..ParsedPlanDoc::default()
    };

    let mut in_fence = false;
    let mut body_line_idx = 0usize;

    for raw_line in body.lines() {
        let trimmed = raw_line.trim();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        body_line_idx += 1;

        if doc.title.is_none() {
            if let Some(rest) = trimmed.strip_prefix("# ") {
                let clean = rest.trim();
                if !clean.is_empty() {
                    doc.title = Some(clean.chars().take(200).collect());
                }
            }
        }

        if doc.body_status.is_none() && body_line_idx <= 35 {
            if let Some(st) = parse_body_status_line(trimmed) {
                doc.body_status = Some(st);
            }
        }

        if let Some((kind, text)) = parse_checkbox_line(trimmed) {
            match kind {
                CheckboxKind::Open => {
                    doc.open_tasks = doc.open_tasks.saturating_add(1);
                    if !redact_subjects && doc.open_task_items.len() < MAX_OPEN_TASK_ITEMS && !text.is_empty() {
                        doc.open_task_items
                            .push(text.chars().take(MAX_TASK_TEXT_CHARS).collect());
                    }
                }
                CheckboxKind::Done => {
                    doc.done_tasks = doc.done_tasks.saturating_add(1);
                }
                CheckboxKind::Partial => {
                    doc.partial_tasks = doc.partial_tasks.saturating_add(1);
                    if !redact_subjects && doc.open_task_items.len() < MAX_OPEN_TASK_ITEMS && !text.is_empty() {
                        doc.open_task_items
                            .push(format!("[~] {}", text.chars().take(MAX_TASK_TEXT_CHARS - 4).collect::<String>()));
                    }
                }
            }
        }
    }

    if redact_subjects {
        doc.title = None;
        doc.open_task_items.clear();
    }

    doc
}

/// Extract shipped versions (like `1.17.2`, `1.16.0`) and short bold feature titles from CHANGELOG.md.
pub fn parse_changelog_metadata(content: &str, redact_subjects: bool) -> (Vec<String>, Vec<String>) {
    let mut versions = Vec::new();
    let mut seen_versions = HashSet::new();
    let mut titles = Vec::new();
    let mut seen_titles = HashSet::new();
    let mut in_unreleased = false;

    for raw_line in content.lines() {
        let trimmed = raw_line.trim();
        if let Some(heading) = trimmed.strip_prefix("## ") {
            let h_lower = heading.trim().to_ascii_lowercase();
            if h_lower.contains("unreleased") {
                in_unreleased = true;
                continue;
            }
            in_unreleased = false;
            if let Some(ver) = extract_version_token(heading) {
                if seen_versions.insert(ver.clone()) && versions.len() < MAX_CHANGELOG_VERSIONS {
                    versions.push(ver);
                }
            }
            continue;
        }
        if in_unreleased || redact_subjects || titles.len() >= MAX_CHANGELOG_TITLES {
            continue;
        }
        // Extract bold bullet titles: `- **Title Here**: ...` or `- **Title Here** ...`
        if let Some(rest) = trimmed
            .strip_prefix("- **")
            .or_else(|| trimmed.strip_prefix("* **"))
        {
            if let Some(end) = rest.find("**") {
                let candidate = rest[..end].trim();
                if candidate.len() >= 4 {
                    let norm: String = candidate.chars().take(120).collect();
                    let key = norm.to_ascii_lowercase();
                    if seen_titles.insert(key) {
                        titles.push(norm);
                    }
                }
            }
        }
    }

    (versions, titles)
}

fn extract_version_token(heading: &str) -> Option<String> {
    let cleaned = heading
        .trim()
        .trim_start_matches('[')
        .trim_start_matches('v')
        .trim_start_matches('V');
    let token: String = cleaned
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    let trimmed = token.trim_matches('.');
    let dot_count = trimmed.chars().filter(|&c| c == '.').count();
    if dot_count >= 1 && trimmed.chars().next().is_some_and(|c| c.is_ascii_digit()) {
        Some(trimmed.to_string())
    } else {
        None
    }
}

/// Lightweight case-insensitive glob matcher supporting `*`, `**`, and `?` over forward-slash paths.
pub fn glob_matches(pattern: &str, rel_path: &str) -> bool {
    let norm_pat = pattern.trim().replace('\\', "/").trim_matches('/').to_ascii_lowercase();
    let norm_path = rel_path.trim().replace('\\', "/").trim_matches('/').to_ascii_lowercase();
    if norm_pat.is_empty() || norm_path.is_empty() {
        return false;
    }

    // Convenience: a plain directory prefix like "tasks" or "docs/plans" matches everything inside it
    if !norm_pat.contains('*') && !norm_pat.contains('?') && !norm_pat.ends_with(".md") {
        return norm_path == norm_pat || norm_path.starts_with(&format!("{norm_pat}/"));
    }

    let pat_segs: Vec<&str> = norm_pat.split('/').collect();
    let path_segs: Vec<&str> = norm_path.split('/').collect();
    match_segments(&pat_segs, &path_segs)
}

fn match_segments(pat: &[&str], path: &[&str]) -> bool {
    if pat.is_empty() {
        return path.is_empty();
    }
    if pat[0] == "**" {
        // Match zero or more path segments
        if match_segments(&pat[1..], path) {
            return true;
        }
        return !path.is_empty() && match_segments(pat, &path[1..]);
    }
    if path.is_empty() {
        return false;
    }
    segment_matches(pat[0], path[0]) && match_segments(&pat[1..], &path[1..])
}

fn segment_matches(pat: &str, text: &str) -> bool {
    let p: Vec<char> = pat.chars().collect();
    let t: Vec<char> = text.chars().collect();
    let (mut pi, mut ti) = (0usize, 0usize);
    let mut star_idx: Option<usize> = None;
    let mut match_idx = 0usize;

    while ti < t.len() {
        if pi < p.len() && (p[pi] == '?' || p[pi] == t[ti]) {
            pi += 1;
            ti += 1;
        } else if pi < p.len() && p[pi] == '*' {
            star_idx = Some(pi);
            match_idx = ti;
            pi += 1;
        } else if let Some(si) = star_idx {
            pi = si + 1;
            match_idx += 1;
            ti = match_idx;
        } else {
            return false;
        }
    }
    while pi < p.len() && p[pi] == '*' {
        pi += 1;
    }
    pi == p.len()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_yaml_frontmatter_and_expanded_checkboxes() {
        let md = "\u{feff}---\r\nstatus: active # live work\r\nbranch: feat/plan-tracking\r\nid: plan-123\r\n---\r\n# Plan Tracking v1.18\r\n\r\n- [ ] Open dash\r\n* [ ] Open star\r\n+ [ ] Open plus\r\n1. [ ] Open numbered\r\n2) [x] Done numbered\r\n- [~] Partial tilde\r\n+ [/] Partial slash\r\n```md\r\n- [ ] Ignored in code fence\r\n```\r\n";
        let doc = parse_plan_document(md, false);
        assert_eq!(doc.frontmatter_status.as_deref(), Some("active"));
        assert_eq!(doc.frontmatter_branch.as_deref(), Some("feat/plan-tracking"));
        assert_eq!(doc.plan_id.as_deref(), Some("plan-123"));
        assert_eq!(doc.title.as_deref(), Some("Plan Tracking v1.18"));
        assert_eq!(doc.open_tasks, 4);
        assert_eq!(doc.done_tasks, 1);
        assert_eq!(doc.partial_tasks, 2);
        assert_eq!(doc.open_task_items.len(), 6);
        assert_eq!(doc.open_task_items[0], "Open dash");
        assert_eq!(doc.open_task_items[4], "[~] Partial tilde");
    }

    #[test]
    fn parses_body_status_fallback_variants() {
        let md1 = "# Old Plan\n\n**Status:** Shipped (v1.15)\n";
        assert_eq!(parse_plan_document(md1, false).body_status.as_deref(), Some("done"));

        let md2 = "# Abandoned Idea\n> Status: dropped\n";
        assert_eq!(parse_plan_document(md2, false).body_status.as_deref(), Some("dropped"));

        let md3 = "# Paused\nStatus: parked\n";
        assert_eq!(parse_plan_document(md3, false).body_status.as_deref(), Some("parked"));
    }

    #[test]
    fn parses_changelog_versions_and_titles_skipping_unreleased() {
        let cl = "\
# Changelog

## [Unreleased]
- **Unshipped Feature**: not done yet

## [1.17.2.0] - 2026-12-18
### Fixed
- **T3 Code Auto-Project Registration Matcher**: fixed

## [1.16.0.0] - 2026-12-18
### Added
- **Plans View & `list_plans` MCP Tool**: added
";
        let (versions, titles) = parse_changelog_metadata(cl, false);
        assert_eq!(versions, vec!["1.17.2.0", "1.16.0.0"]);
        assert_eq!(
            titles,
            vec![
                "T3 Code Auto-Project Registration Matcher",
                "Plans View & `list_plans` MCP Tool"
            ]
        );
    }

    #[test]
    fn matches_plan_globs_correctly() {
        assert!(glob_matches("planning/**", "planning/supportforge-mcp-buildout.md"));
        assert!(glob_matches("planning/", "planning/nested/spec.md"));
        assert!(glob_matches("TODO.md", "todo.md"));
        assert!(!glob_matches("TODO.md", "docs/TODO.md"));
        assert!(glob_matches("docs/plans/**/*.md", "docs/plans/2026/a.md"));
        assert!(glob_matches(".claude/plans/**", ".claude/plans/gleaming.md"));
    }
}
