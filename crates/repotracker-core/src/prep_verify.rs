use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RuleUnit {
    pub file: String,
    pub heading: String,
    pub text: String,
    pub normalized: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DuplicateGroup {
    pub normalized: String,
    pub kept_file: String,
    pub files: Vec<String>,
    pub sample: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ContradictionItem {
    pub subject: String,
    pub first_file: String,
    pub first_text: String,
    pub second_file: String,
    pub second_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct MappingRow {
    pub original_file: String,
    pub heading: String,
    pub preview: String,
    pub destination: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PrepCoverageReport {
    pub convention_version: u32,
    pub passed: bool,
    pub units_in: usize,
    pub units_out: usize,
    pub merged_duplicates: Vec<DuplicateGroup>,
    pub unmapped_units: Vec<RuleUnit>,
    pub unsourced_units: Vec<RuleUnit>,
    pub contradictions: Vec<ContradictionItem>,
    pub coverage_file: String,
    pub mapping_file: String,
}

const OUTPUT_INSTRUCTION_FILES: [&str; 7] = [
    "AGENTS.md",
    "CLAUDE.md",
    "docs/agents/lessons.md",
    "GEMINI.md",
    ".github/copilot-instructions.md",
    ".windsurfrules",
    ".clinerules",
];

fn normalize_unit_text(raw: &str) -> String {
    let trimmed = raw
        .trim()
        .trim_start_matches(['-', '*', '+'])
        .trim();
    let without_num = strip_numbered_prefix(trimmed);
    without_num
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_ascii_lowercase()
}

fn strip_numbered_prefix(s: &str) -> &str {
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i > 0 && i + 1 < bytes.len() && (bytes[i] == b'.' || bytes[i] == b')') && bytes[i + 1] == b' ' {
        s[i + 2..].trim()
    } else {
        s
    }
}

fn is_allowed_scaffold_unit(norm: &str) -> bool {
    if norm.is_empty() {
        return true;
    }
    norm == "@agents.md"
        || norm == "@.repotracker/conventions.md"
        || norm == "@docs/agents/lessons.md"
        || norm.starts_with("project rules live in agents.md")
        || norm.starts_with("see agents.md")
        || norm.starts_with("follow .repotracker/conventions.md")
        || norm.starts_with("follow `.repotracker/conventions.md`")
}

pub fn split_markdown_into_units(file_label: &str, content: &str) -> Vec<RuleUnit> {
    let mut units = Vec::new();
    let mut heading = "(root)".to_string();
    let mut in_fence = false;
    let mut fence_buf = String::new();
    let mut in_marked_block = false;
    let mut para_buf = Vec::<String>::new();

    let flush_para = |buf: &mut Vec<String>, h: &str, out: &mut Vec<RuleUnit>| {
        if buf.is_empty() {
            return;
        }
        let joined = buf.join(" ");
        buf.clear();
        let norm = normalize_unit_text(&joined);
        if !norm.is_empty() {
            out.push(RuleUnit {
                file: file_label.to_string(),
                heading: h.to_string(),
                text: joined.trim().to_string(),
                normalized: norm,
            });
        }
    };

    for raw in content.strip_prefix('\u{feff}').unwrap_or(content).lines() {
        let trimmed = raw.trim();

        if trimmed.starts_with("<!-- repotracker:begin") {
            flush_para(&mut para_buf, &heading, &mut units);
            in_marked_block = true;
            continue;
        }
        if trimmed.contains("<!-- repotracker:end -->") {
            in_marked_block = false;
            continue;
        }
        if in_marked_block {
            continue;
        }

        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            flush_para(&mut para_buf, &heading, &mut units);
            if in_fence {
                in_fence = false;
                let norm = normalize_unit_text(&fence_buf);
                if !norm.is_empty() {
                    units.push(RuleUnit {
                        file: file_label.to_string(),
                        heading: heading.clone(),
                        text: fence_buf.trim().to_string(),
                        normalized: norm,
                    });
                }
                fence_buf.clear();
            } else {
                in_fence = true;
                fence_buf.clear();
            }
            continue;
        }

        if in_fence {
            fence_buf.push_str(raw);
            fence_buf.push('\n');
            continue;
        }

        if trimmed.is_empty() || trimmed == "---" || trimmed == "***" {
            flush_para(&mut para_buf, &heading, &mut units);
            continue;
        }

        if trimmed.starts_with('#') && trimmed.contains(' ') {
            flush_para(&mut para_buf, &heading, &mut units);
            heading = trimmed.trim_start_matches('#').trim().to_string();
            continue;
        }

        // Table rows (skip separator row)
        if trimmed.starts_with('|') && trimmed.ends_with('|') {
            flush_para(&mut para_buf, &heading, &mut units);
            let is_sep = trimmed
                .trim_matches('|')
                .split('|')
                .all(|c| c.trim().chars().all(|ch| matches!(ch, '-' | ':' | ' ')));
            if !is_sep {
                let norm = normalize_unit_text(trimmed);
                if !norm.is_empty() {
                    units.push(RuleUnit {
                        file: file_label.to_string(),
                        heading: heading.clone(),
                        text: trimmed.to_string(),
                        normalized: norm,
                    });
                }
            }
            continue;
        }

        // Bullets or numbered items
        let is_bullet = trimmed.starts_with("- ")
            || trimmed.starts_with("* ")
            || trimmed.starts_with("+ ")
            || strip_numbered_prefix(trimmed).len() < trimmed.len();
        if is_bullet {
            flush_para(&mut para_buf, &heading, &mut units);
            let norm = normalize_unit_text(trimmed);
            if !norm.is_empty() {
                units.push(RuleUnit {
                    file: file_label.to_string(),
                    heading: heading.clone(),
                    text: trimmed.to_string(),
                    normalized: norm,
                });
            }
            continue;
        }

        para_buf.push(trimmed.to_string());
    }

    flush_para(&mut para_buf, &heading, &mut units);
    units
}

pub fn detect_contradictions(units: &[RuleUnit]) -> Vec<ContradictionItem> {
    let mut out = Vec::new();
    let checks: [(&str, &[(&str, &str)]); 3] = [
        (
            "package_manager",
            &[
                ("npm", "use npm"),
                ("pnpm", "use pnpm"),
                ("yarn", "use yarn"),
                ("bun", "use bun"),
            ],
        ),
        (
            "test_runner",
            &[
                ("vitest", "use vitest"),
                ("jest", "use jest"),
                ("pytest", "use pytest"),
            ],
        ),
        (
            "plan_folder",
            &[
                ("tasks/", "save plans to tasks/"),
                ("plans/", "save plans to plans/"),
                ("planning/", "save plans to planning/"),
            ],
        ),
    ];

    for (subject, choices) in checks {
        let mut seen: Vec<(&str, &RuleUnit)> = Vec::new();
        for u in units {
            let n = &u.normalized;
            for &(label, phrase) in choices {
                if n.contains(phrase) && !seen.iter().any(|(l, _)| *l == label) {
                    seen.push((label, u));
                }
            }
        }
        if seen.len() >= 2 {
            out.push(ContradictionItem {
                subject: subject.to_string(),
                first_file: seen[0].1.file.clone(),
                first_text: seen[0].1.text.clone(),
                second_file: seen[1].1.file.clone(),
                second_text: seen[1].1.text.clone(),
            });
        }
    }
    out
}

fn find_latest_backup_dir(repo_path: &Path) -> Option<PathBuf> {
    let prep_dir = repo_path.join(".repotracker").join("prep");
    let entries = fs::read_dir(prep_dir).ok()?;
    let mut dirs: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.is_dir()
                && p.file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.starts_with("backup-"))
        })
        .collect();
    dirs.sort();
    dirs.pop()
}

fn collect_md_files_in_dir(root: &Path, current: &Path, out: &mut Vec<(String, PathBuf)>) {
    let Ok(entries) = fs::read_dir(current) else {
        return;
    };
    let mut children: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
    children.sort();
    for p in children {
        if p.is_dir() {
            collect_md_files_in_dir(root, &p, out);
        } else if p.is_file() {
            if let Ok(rel) = p.strip_prefix(root) {
                out.push((rel.to_string_lossy().replace('\\', "/"), p));
            }
        }
    }
}

fn today_date_tag() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("{secs}")
}

pub fn verify_repo_prep(repo_path: &Path, version: u32) -> Result<PrepCoverageReport, String> {
    let backup_dir = find_latest_backup_dir(repo_path).ok_or_else(|| {
        "No backup folder found under .repotracker/prep/backup-<date>/; back up originals before verifying."
            .to_string()
    })?;

    let mut backup_files = Vec::new();
    collect_md_files_in_dir(&backup_dir, &backup_dir, &mut backup_files);
    if backup_files.is_empty() {
        return Err(format!(
            "Backup directory '{}' contains no instruction files.",
            backup_dir.display()
        ));
    }

    let mut orig_units = Vec::new();
    for (rel, full) in &backup_files {
        let content = fs::read_to_string(full)
            .map_err(|e| format!("Failed reading backup file '{}': {e}", full.display()))?;
        orig_units.extend(split_markdown_into_units(rel, &content));
    }

    let mut out_units = Vec::new();
    for rel in OUTPUT_INSTRUCTION_FILES {
        let full = repo_path.join(rel);
        if full.is_file() {
            let content = fs::read_to_string(&full)
                .map_err(|e| format!("Failed reading output file '{}': {e}", full.display()))?;
            out_units.extend(split_markdown_into_units(rel, &content));
        }
    }

    // Index output units by normalized text
    let mut out_by_norm: HashMap<String, Vec<&RuleUnit>> = HashMap::new();
    for u in &out_units {
        out_by_norm.entry(u.normalized.clone()).or_default().push(u);
    }

    // Track duplicates among originals
    let mut orig_files_by_norm: HashMap<String, Vec<String>> = HashMap::new();
    for u in &orig_units {
        let list = orig_files_by_norm.entry(u.normalized.clone()).or_default();
        if !list.contains(&u.file) {
            list.push(u.file.clone());
        }
    }

    let mut merged_duplicates = Vec::new();
    let mut seen_dup_norms = HashSet::new();
    for u in &orig_units {
        if let Some(files) = orig_files_by_norm.get(&u.normalized) {
            if files.len() > 1 && seen_dup_norms.insert(u.normalized.clone()) {
                let kept = if files.iter().any(|f| f.eq_ignore_ascii_case("AGENTS.md")) {
                    "AGENTS.md".to_string()
                } else {
                    files[0].clone()
                };
                merged_duplicates.push(DuplicateGroup {
                    normalized: u.normalized.clone(),
                    kept_file: kept,
                    files: files.clone(),
                    sample: u.text.chars().take(120).collect(),
                });
            }
        }
    }

    let mut unmapped_units = Vec::new();
    let mut mapping_rows = Vec::new();
    for u in &orig_units {
        if let Some(targets) = out_by_norm.get(&u.normalized) {
            let dest = targets[0].file.clone();
            let is_dup = orig_files_by_norm
                .get(&u.normalized)
                .is_some_and(|fs| fs.len() > 1);
            let status = if is_dup {
                "merged_duplicate"
            } else if dest.eq_ignore_ascii_case(&u.file) {
                "unchanged"
            } else {
                "moved"
            };
            mapping_rows.push(MappingRow {
                original_file: u.file.clone(),
                heading: u.heading.clone(),
                preview: u.text.chars().take(60).collect(),
                destination: dest,
                status: status.to_string(),
            });
        } else {
            unmapped_units.push(u.clone());
            mapping_rows.push(MappingRow {
                original_file: u.file.clone(),
                heading: u.heading.clone(),
                preview: u.text.chars().take(60).collect(),
                destination: "(missing)".to_string(),
                status: "unmapped".to_string(),
            });
        }
    }

    let orig_norm_set: HashSet<&str> = orig_units.iter().map(|u| u.normalized.as_str()).collect();
    let mut unsourced_units = Vec::new();
    for u in &out_units {
        if !orig_norm_set.contains(u.normalized.as_str()) && !is_allowed_scaffold_unit(&u.normalized)
        {
            unsourced_units.push(u.clone());
        }
    }

    let contradictions = detect_contradictions(&orig_units);
    let passed = unmapped_units.is_empty() && unsourced_units.is_empty();

    let prep_dir = repo_path.join(".repotracker").join("prep");
    fs::create_dir_all(&prep_dir)
        .map_err(|e| format!("Failed creating .repotracker/prep/: {e}"))?;

    let coverage_rel = format!(".repotracker/prep/coverage-v{version}.json");
    let mapping_rel = format!(".repotracker/prep/mapping-{}.md", today_date_tag());

    let report = PrepCoverageReport {
        convention_version: version,
        passed,
        units_in: orig_units.len(),
        units_out: out_units.len(),
        merged_duplicates,
        unmapped_units,
        unsourced_units,
        contradictions,
        coverage_file: coverage_rel.clone(),
        mapping_file: mapping_rel.clone(),
    };

    let cov_json = serde_json::to_string_pretty(&report)
        .map_err(|e| format!("Failed serializing coverage report: {e}"))?;
    fs::write(repo_path.join(&coverage_rel), cov_json)
        .map_err(|e| format!("Failed writing {coverage_rel}: {e}"))?;

    let mut md = String::from(
        "# RepoTracker Prep Unit Mapping\n\n| Original | Heading | Preview | Destination | Status |\n| --- | --- | --- | --- | --- |\n",
    );
    for r in &mapping_rows {
        let esc = |s: &str| s.replace('|', "\\|").replace('\n', " ");
        md.push_str(&format!(
            "| `{}` | {} | {} | `{}` | {} |\n",
            esc(&r.original_file),
            esc(&r.heading),
            esc(&r.preview),
            esc(&r.destination),
            r.status
        ));
    }
    fs::write(repo_path.join(&mapping_rel), md)
        .map_err(|e| format!("Failed writing {mapping_rel}: {e}"))?;

    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn verify_fails_on_deleted_bullet_and_lists_seeded_contradiction() {
        let dir = std::env::temp_dir().join(format!(
            "repotracker-prep-verify-{}",
            uuid::Uuid::new_v4()
        ));
        let backup = dir.join(".repotracker/prep/backup-2026-12-19");
        fs::create_dir_all(&backup).unwrap();

        fs::write(
            backup.join("CLAUDE.md"),
            "# Rules\n- Always use pnpm for installs\n- Never commit secrets\n",
        )
        .unwrap();
        fs::write(
            backup.join("AGENTS.md"),
            "# Rules\n- Always use npm for installs\n- Never commit secrets\n",
        )
        .unwrap();

        // Missing "Never commit secrets" in output -> verify MUST fail and name the bullet
        fs::write(
            dir.join("AGENTS.md"),
            "# Rules\n- Always use pnpm for installs\n- Always use npm for installs\n",
        )
        .unwrap();
        fs::write(
            dir.join("CLAUDE.md"),
            "Project rules live in AGENTS.md.\n@AGENTS.md\n",
        )
        .unwrap();

        let failed = verify_repo_prep(&dir, 1).unwrap();
        assert!(!failed.passed);
        assert!(failed
            .unmapped_units
            .iter()
            .any(|u| u.text.contains("Never commit secrets")));
        assert!(failed
            .contradictions
            .iter()
            .any(|c| c.subject == "package_manager"));
        assert!(!failed.merged_duplicates.is_empty());

        // Restore the missing bullet -> verify passes!
        fs::write(
            dir.join("AGENTS.md"),
            "# Rules\n- Always use pnpm for installs\n- Always use npm for installs\n- Never commit secrets\n<!-- repotracker:begin v1 sha=abc -->\n## Plans (RepoTracker)\nFollow `.repotracker/CONVENTIONS.md`.\n<!-- repotracker:end -->\n",
        )
        .unwrap();
        let ok = verify_repo_prep(&dir, 1).unwrap();
        assert!(ok.passed);
        assert!(dir.join(".repotracker/prep/coverage-v1.json").is_file());

        let _ = fs::remove_dir_all(&dir);
    }
}
