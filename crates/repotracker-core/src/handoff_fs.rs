use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

pub const DEFAULT_HANDOFF_DIR: &str = "tasks/handoffs";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SavedHandoffFile {
    pub saved_path: String,
    pub relative_path: String,
    pub created_dir: bool,
}

/// Validates and normalizes a repository-relative handoff directory.
/// Rejects empty values, absolute paths, drive letters, control characters,
/// `.`, `..`, and `.git` segments to prevent path traversal or `.git` writes.
pub fn sanitize_handoff_dir(raw: &str) -> Result<String, String> {
    if raw.chars().any(|ch| ch.is_control()) {
        return Err("Handoff folder must not contain control characters.".to_string());
    }
    let normalized = raw.replace('\\', "/");
    let trimmed = normalized.trim();
    if trimmed.is_empty() {
        return Err("Handoff folder must not be empty.".to_string());
    }
    if trimmed.starts_with('/') || trimmed.contains(':') {
        return Err("Handoff folder must be a relative path inside the repository.".to_string());
    }

    let mut segments = Vec::new();
    for seg in trimmed.split('/') {
        let part = seg.trim();
        if part.is_empty() {
            continue;
        }
        if part == "." || part == ".." {
            return Err("Handoff folder must not contain '.' or '..' segments.".to_string());
        }
        if part.eq_ignore_ascii_case(".git") {
            return Err("Handoff folder must not target '.git'.".to_string());
        }
        segments.push(part);
    }

    if segments.is_empty() {
        return Err("Handoff folder must contain at least one folder name.".to_string());
    }
    Ok(segments.join("/"))
}

pub fn build_handoff_filename(repo_name: &str, date_ymd: &str) -> String {
    let mut slug = String::new();
    let mut last_dash = false;
    for ch in repo_name.chars() {
        if ch.is_ascii_alphanumeric() {
            slug.push(ch.to_ascii_lowercase());
            last_dash = false;
        } else if !last_dash && !slug.is_empty() {
            slug.push('-');
            last_dash = true;
        }
    }
    while slug.ends_with('-') {
        slug.pop();
    }
    if slug.is_empty() {
        slug.push_str("repo");
    }
    format!("{date_ymd}-{slug}-resolution.md")
}

/// Converts current UTC Unix seconds into YYYY-MM-DD using Howard Hinnant's civil_from_days.
pub fn utc_today_ymd() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let z = secs.div_euclid(86_400) + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };
    format!("{year:04}-{m:02}-{d:02}")
}

pub fn save_repo_handoff_file(
    repo_path: &Path,
    handoff_dir: &str,
    repo_name: &str,
    markdown: &str,
) -> Result<SavedHandoffFile, String> {
    if !repo_path.is_dir() {
        return Err(format!(
            "Repository directory does not exist: {}",
            repo_path.display()
        ));
    }
    let clean_dir = sanitize_handoff_dir(handoff_dir)?;
    let filename = build_handoff_filename(repo_name, &utc_today_ymd());

    let mut target_dir = repo_path.to_path_buf();
    for seg in clean_dir.split('/') {
        target_dir.push(seg);
    }

    let created_dir = !target_dir.exists();
    if created_dir {
        fs::create_dir_all(&target_dir)
            .map_err(|e| format!("Failed to create handoff folder {}: {e}", target_dir.display()))?;
    }

    let file_path = target_dir.join(&filename);
    fs::write(&file_path, markdown)
        .map_err(|e| format!("Failed to write handoff file {}: {e}", file_path.display()))?;

    Ok(SavedHandoffFile {
        saved_path: file_path.display().to_string(),
        relative_path: format!("{clean_dir}/{filename}"),
        created_dir,
    })
}
