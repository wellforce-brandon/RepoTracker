use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::probe_plans_tags::normalize_tag_slug;

const VALID_PLAN_STATUSES: [&str; 5] = ["active", "done", "dropped", "parked", "superseded"];
const MAX_READ_PLAN_BYTES: usize = 512 * 1024;
pub const MAX_REMOTE_READ_PLAN_BYTES: usize = 256 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PlanFileContent {
    pub path: String,
    pub full_path: String,
    pub content: String,
    pub size_bytes: u64,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PlanStatusUpdateOutcome {
    pub path: String,
    pub previous_status: Option<String>,
    pub new_status: String,
    pub added_frontmatter: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PlanTagsWriteOutcome {
    pub path: String,
    pub tags: Vec<String>,
    pub added_frontmatter: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PlanMergeOutcome {
    pub source_path: String,
    pub target_path: String,
    pub appended_count: usize,
    pub marked_source_superseded: bool,
}

pub fn validate_writable_plan_status(raw: &str) -> Result<String, String> {
    let norm = raw.trim().to_ascii_lowercase();
    if VALID_PLAN_STATUSES.contains(&norm.as_str()) {
        Ok(norm)
    } else {
        Err(format!(
            "Invalid plan status '{raw}'. Allowed values: active, done, dropped, parked, superseded."
        ))
    }
}

pub(crate) fn validate_plan_rel_path(repo_path: &Path, rel_path: &str) -> Result<PathBuf, String> {
    let norm = rel_path.trim().replace('\\', "/");
    if norm.is_empty() {
        return Err("Plan path must not be empty.".to_string());
    }
    if !norm.to_ascii_lowercase().ends_with(".md") {
        return Err("Only Markdown (.md) plan files can be updated.".to_string());
    }
    let rel = Path::new(&norm);
    if rel.is_absolute() {
        return Err("Plan path must be relative to the repository root.".to_string());
    }
    for comp in rel.components() {
        match comp {
            Component::Normal(_) => {}
            _ => return Err("Plan path must not contain '..' or root prefixes.".to_string()),
        }
    }

    let canon_repo = fs::canonicalize(repo_path)
        .map_err(|e| format!("Failed to resolve repository directory: {e}"))?;
    let target = repo_path.join(rel);
    let meta = fs::symlink_metadata(&target)
        .map_err(|e| format!("Plan file not found at '{}': {e}", norm))?;
    if meta.file_type().is_symlink() {
        return Err("Refusing to edit symlinked plan file.".to_string());
    }
    if !meta.is_file() {
        return Err("Target plan path is not a regular file.".to_string());
    }
    let canon_target =
        fs::canonicalize(&target).map_err(|e| format!("Failed to resolve plan file path: {e}"))?;
    if !canon_target.starts_with(&canon_repo) {
        return Err("Plan file resolves outside the repository directory.".to_string());
    }
    Ok(canon_target)
}

fn strip_windows_verbatim_prefix(path: &Path) -> String {
    let raw = path.to_string_lossy().to_string();
    #[cfg(windows)]
    {
        if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
            return format!(r"\\{rest}");
        }
        if let Some(rest) = raw.strip_prefix(r"\\?\") {
            return rest.to_string();
        }
    }
    raw
}

pub fn resolve_local_plan_file_path(repo_path: &Path, rel_path: &str) -> Result<PathBuf, String> {
    validate_plan_rel_path(repo_path, rel_path)
}

pub fn format_local_plan_file_path(path: &Path) -> String {
    strip_windows_verbatim_prefix(path)
}

pub fn read_local_plan_file(repo_path: &Path, rel_path: &str) -> Result<PlanFileContent, String> {
    read_local_plan_file_with_limit(repo_path, rel_path, MAX_READ_PLAN_BYTES)
}

pub fn read_local_plan_file_with_limit(
    repo_path: &Path,
    rel_path: &str,
    max_bytes: usize,
) -> Result<PlanFileContent, String> {
    let cap = max_bytes.max(1);
    let target = validate_plan_rel_path(repo_path, rel_path)?;
    let meta = fs::metadata(&target)
        .map_err(|e| format!("Failed to inspect plan file '{}': {e}", target.display()))?;
    let size_bytes = meta.len();

    let file = fs::File::open(&target)
        .map_err(|e| format!("Failed to open plan file '{}': {e}", target.display()))?;
    let mut buf = Vec::with_capacity((size_bytes as usize).min(cap + 1));
    file.take((cap + 1) as u64)
        .read_to_end(&mut buf)
        .map_err(|e| format!("Failed to read plan file '{}': {e}", target.display()))?;

    let truncated = buf.len() > cap;
    if truncated {
        buf.truncate(cap);
    }
    let content = String::from_utf8_lossy(&buf).into_owned();

    Ok(PlanFileContent {
        path: rel_path.trim().replace('\\', "/"),
        full_path: strip_windows_verbatim_prefix(&target),
        content,
        size_bytes,
        truncated,
    })
}

/// Updates or inserts the YAML frontmatter `status:` line while keeping all other lines,
/// line endings (CRLF or LF), and any UTF-8 BOM untouched.
pub fn apply_plan_status_update(
    content: &str,
    new_status: &str,
) -> Result<(String, Option<String>, bool), String> {
    let status = validate_writable_plan_status(new_status)?;
    let (bom, body) = if let Some(rest) = content.strip_prefix('\u{feff}') {
        ("\u{feff}", rest)
    } else {
        ("", content)
    };
    let eol = if body.contains("\r\n") { "\r\n" } else { "\n" };

    let mut lines: Vec<&str> = body.split_inclusive('\n').collect();
    if lines.is_empty() {
        let out = format!("{bom}---{eol}status: {status}{eol}---{eol}");
        return Ok((out, None, true));
    }

    let first_trimmed = lines[0].trim();
    if first_trimmed == "---" {
        let mut closing_idx: Option<usize> = None;
        let mut status_idx: Option<usize> = None;
        let mut prev_status: Option<String> = None;

        for (i, line) in lines.iter().enumerate().skip(1) {
            let trimmed = line.trim();
            if trimmed == "---" || trimmed == "..." {
                closing_idx = Some(i);
                break;
            }
            if !line.starts_with(' ') && !line.starts_with('\t') {
                if let Some((k, v)) = trimmed.split_once(':') {
                    if k.trim().eq_ignore_ascii_case("status") {
                        status_idx = Some(i);
                        let cleaned = v.split('#').next().unwrap_or(v).trim();
                        if !cleaned.is_empty() {
                            prev_status = Some(cleaned.to_string());
                        }
                    }
                }
            }
        }

        if let Some(close_i) = closing_idx {
            let line_ending = if lines[0].ends_with("\r\n") {
                "\r\n"
            } else {
                "\n"
            };
            let replacement = format!("status: {status}{line_ending}");
            let mut out = String::with_capacity(content.len() + 32);
            out.push_str(bom);

            if let Some(si) = status_idx {
                for (i, line) in lines.iter().enumerate() {
                    if i == si {
                        out.push_str(&replacement);
                    } else {
                        out.push_str(line);
                    }
                }
            } else {
                // Insert right after opening `---`
                out.push_str(lines[0]);
                out.push_str(&replacement);
                for line in &lines[1..] {
                    out.push_str(line);
                }
                let _ = close_i;
            }
            return Ok((out, prev_status, false));
        }
    }

    // No valid frontmatter block: prepend minimal frontmatter block
    let _ = &mut lines;
    let mut out = String::with_capacity(content.len() + 40);
    out.push_str(bom);
    out.push_str("---");
    out.push_str(eol);
    out.push_str("status: ");
    out.push_str(&status);
    out.push_str(eol);
    out.push_str("---");
    out.push_str(eol);
    out.push_str(body);
    Ok((out, None, true))
}

pub fn update_local_plan_status(
    repo_path: &Path,
    rel_path: &str,
    new_status: &str,
) -> Result<PlanStatusUpdateOutcome, String> {
    let status = validate_writable_plan_status(new_status)?;
    let target = validate_plan_rel_path(repo_path, rel_path)?;
    let original = fs::read_to_string(&target)
        .map_err(|e| format!("Failed to read plan file '{}': {e}", target.display()))?;
    let (updated, previous_status, added_frontmatter) =
        apply_plan_status_update(&original, &status)?;
    fs::write(&target, updated)
        .map_err(|e| format!("Failed to write plan file '{}': {e}", target.display()))?;
    Ok(PlanStatusUpdateOutcome {
        path: rel_path.replace('\\', "/"),
        previous_status,
        new_status: status,
        added_frontmatter,
    })
}

pub fn apply_plan_tags_update(
    content: &str,
    raw_tags: &[String],
) -> Result<(String, Vec<String>, bool), String> {
    let mut tags: Vec<String> = Vec::new();
    for t in raw_tags {
        if let Some(slug) = normalize_tag_slug(t) {
            if !tags.contains(&slug) {
                tags.push(slug);
            }
        }
    }
    if tags.is_empty() {
        return Err("At least one valid tag is required to write frontmatter tags.".to_string());
    }
    tags.truncate(12);
    let rendered = format!("[{}]", tags.join(", "));

    let (bom, body) = if let Some(rest) = content.strip_prefix('\u{feff}') {
        ("\u{feff}", rest)
    } else {
        ("", content)
    };
    let eol = if body.contains("\r\n") { "\r\n" } else { "\n" };
    let lines: Vec<&str> = body.split_inclusive('\n').collect();
    if lines.is_empty() {
        let out = format!("{bom}---{eol}tags: {rendered}{eol}---{eol}");
        return Ok((out, tags, true));
    }

    if lines[0].trim() == "---" {
        let mut closing_idx: Option<usize> = None;
        let mut tags_start: Option<usize> = None;
        let mut tags_end: Option<usize> = None;

        for (i, line) in lines.iter().enumerate().skip(1) {
            let trimmed = line.trim();
            if trimmed == "---" || trimmed == "..." {
                closing_idx = Some(i);
                break;
            }
            if let Some(start) = tags_start {
                if tags_end.is_none() {
                    if line.starts_with(' ') || line.starts_with('\t') || trimmed.starts_with('-') {
                        continue;
                    } else {
                        tags_end = Some(i);
                    }
                }
                let _ = start;
            }
            if !line.starts_with(' ') && !line.starts_with('\t') {
                if let Some((k, _)) = trimmed.split_once(':') {
                    if k.trim().eq_ignore_ascii_case("tags") {
                        tags_start = Some(i);
                    }
                }
            }
        }

        if let Some(close_i) = closing_idx {
            let line_ending = if lines[0].ends_with("\r\n") {
                "\r\n"
            } else {
                "\n"
            };
            let replacement = format!("tags: {rendered}{line_ending}");
            let mut out = String::with_capacity(content.len() + 64);
            out.push_str(bom);

            if let Some(ts) = tags_start {
                let te = tags_end.unwrap_or(close_i);
                for line in &lines[..ts] {
                    out.push_str(line);
                }
                out.push_str(&replacement);
                for line in &lines[te..] {
                    out.push_str(line);
                }
            } else {
                for line in &lines[..close_i] {
                    out.push_str(line);
                }
                out.push_str(&replacement);
                for line in &lines[close_i..] {
                    out.push_str(line);
                }
            }
            return Ok((out, tags, false));
        }
    }

    let mut out = String::with_capacity(content.len() + 64);
    out.push_str(bom);
    out.push_str("---");
    out.push_str(eol);
    out.push_str("tags: ");
    out.push_str(&rendered);
    out.push_str(eol);
    out.push_str("---");
    out.push_str(eol);
    out.push_str(body);
    Ok((out, tags, true))
}

pub fn update_local_plan_tags(
    repo_path: &Path,
    rel_path: &str,
    raw_tags: &[String],
) -> Result<PlanTagsWriteOutcome, String> {
    let target = validate_plan_rel_path(repo_path, rel_path)?;
    let original = fs::read_to_string(&target)
        .map_err(|e| format!("Failed to read plan file '{}': {e}", target.display()))?;
    let (updated, tags, added_frontmatter) = apply_plan_tags_update(&original, raw_tags)?;
    fs::write(&target, updated)
        .map_err(|e| format!("Failed to write plan file '{}': {e}", target.display()))?;
    Ok(PlanTagsWriteOutcome {
        path: rel_path.replace('\\', "/"),
        tags,
        added_frontmatter,
    })
}

pub fn merge_items_into_local_plan(
    repo_path: &Path,
    source_rel_path: &str,
    target_rel_path: &str,
    items: &[String],
    mark_source_superseded: bool,
) -> Result<PlanMergeOutcome, String> {
    let source = validate_plan_rel_path(repo_path, source_rel_path)?;
    let target = validate_plan_rel_path(repo_path, target_rel_path)?;
    if source == target {
        return Err("Source and target plan files must be different.".to_string());
    }

    let target_content = fs::read_to_string(&target)
        .map_err(|e| format!("Failed to read target plan '{}': {e}", target.display()))?;
    let eol = if target_content.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    };
    let lower_target = target_content.to_ascii_lowercase();
    let unmatched: Vec<String> = items
        .iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && !lower_target.contains(&s.to_ascii_lowercase()))
        .collect();

    if !unmatched.is_empty() {
        let mut out = target_content;
        if !out.ends_with('\n') && !out.is_empty() {
            out.push_str(eol);
        }
        out.push_str(eol);
        out.push_str(&format!(
            "## Merged from `{}`{eol}",
            source_rel_path.replace('\\', "/")
        ));
        for item in &unmatched {
            out.push_str(&format!("- [ ] {item}{eol}"));
        }
        fs::write(&target, out)
            .map_err(|e| format!("Failed to write target plan '{}': {e}", target.display()))?;
    }

    if mark_source_superseded {
        update_local_plan_status(repo_path, source_rel_path, "superseded")?;
    }

    Ok(PlanMergeOutcome {
        source_path: source_rel_path.replace('\\', "/"),
        target_path: target_rel_path.replace('\\', "/"),
        appended_count: unmatched.len(),
        marked_source_superseded: mark_source_superseded,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn updates_existing_frontmatter_status_line_only() {
        let src = "---\r\nstatus: active\r\nbranch: feat/x\r\n---\r\n# Title\r\n- [ ] One\r\n";
        let (out, prev, added) = apply_plan_status_update(src, "done").unwrap();
        assert_eq!(prev.as_deref(), Some("active"));
        assert!(!added);
        assert_eq!(
            out,
            "---\r\nstatus: done\r\nbranch: feat/x\r\n---\r\n# Title\r\n- [ ] One\r\n"
        );
    }

    #[test]
    fn inserts_status_into_existing_frontmatter_without_touching_body() {
        let src = "---\nbranch: feat/x\n---\n# Title\nBody line\n";
        let (out, prev, added) = apply_plan_status_update(src, "parked").unwrap();
        assert_eq!(prev, None);
        assert!(!added);
        assert_eq!(out, "---\nstatus: parked\nbranch: feat/x\n---\n# Title\nBody line\n");
    }

    #[test]
    fn prepends_frontmatter_when_missing_preserving_bom_and_crlf() {
        let src = "\u{feff}# My Plan\r\n\r\n- [ ] Task\r\n";
        let (out, prev, added) = apply_plan_status_update(src, "dropped").unwrap();
        assert_eq!(prev, None);
        assert!(added);
        assert_eq!(
            out,
            "\u{feff}---\r\nstatus: dropped\r\n---\r\n# My Plan\r\n\r\n- [ ] Task\r\n"
        );
    }

    #[test]
    fn rejects_invalid_status_and_path_traversal() {
        assert!(validate_writable_plan_status("bogus").is_err());
        assert!(validate_plan_rel_path(Path::new("."), "../outside.md").is_err());
        assert!(validate_plan_rel_path(Path::new("."), "tasks/script.sh").is_err());
    }

    #[test]
    fn updates_and_inserts_frontmatter_tags_preserving_line_endings() {
        let src = "---\r\nstatus: active\r\ntags:\r\n  - old\r\nbranch: main\r\n---\r\n# Plan\r\n";
        let (out, tags, added) = apply_plan_tags_update(src, &["AI & Agents".into(), "infra".into()]).unwrap();
        assert_eq!(tags, vec!["ai-agents", "infra"]);
        assert!(!added);
        assert_eq!(
            out,
            "---\r\nstatus: active\r\ntags: [ai-agents, infra]\r\nbranch: main\r\n---\r\n# Plan\r\n"
        );
    }

    #[test]
    fn reads_local_plan_file_and_rejects_traversal() {
        let dir = tempfile::tempdir().unwrap();
        let tasks_dir = dir.path().join("tasks");
        fs::create_dir_all(&tasks_dir).unwrap();
        let plan_path = tasks_dir.join("sample-plan.md");
        fs::write(&plan_path, "---\nstatus: active\n---\n# Sample\n- [ ] Task\n").unwrap();

        let read = read_local_plan_file(dir.path(), "tasks/sample-plan.md").unwrap();
        assert_eq!(read.path, "tasks/sample-plan.md");
        assert!(!read.truncated);
        assert!(read.content.contains("# Sample"));
        assert!(!read.full_path.starts_with(r"\\?\"));

        assert!(read_local_plan_file(dir.path(), "../outside.md").is_err());
        assert!(read_local_plan_file(dir.path(), "tasks/not-md.txt").is_err());
    }
}
