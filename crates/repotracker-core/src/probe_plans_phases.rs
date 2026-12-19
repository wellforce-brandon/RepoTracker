use std::path::{Component, Path};

use crate::schema::{PlanPhase, PlanPhaseItem};

const MAX_PHASES_PER_PLAN: usize = 64;
const MAX_ITEMS_PER_PLAN: usize = 500;
const MAX_ITEM_TEXT_CHARS: usize = 180;
const MAX_TITLE_CHARS: usize = 160;

const PHASE_KEYWORDS: [&str; 7] = [
    "phase",
    "step",
    "stage",
    "milestone",
    "part",
    "wave",
    "sprint",
];

const DEFERRED_HEADING_MARKERS: [&str; 9] = [
    "deferred",
    "out of scope",
    "out-of-scope",
    "future",
    "non-goals",
    "non goals",
    "follow-ups",
    "follow ups",
    "parking lot",
];

#[derive(Debug, Clone, Default)]
pub struct ParsedPhaseTree {
    pub phases: Vec<PlanPhase>,
    pub truncated: bool,
}

fn strip_frontmatter(content: &str) -> &str {
    let stripped = content.strip_prefix('\u{feff}').unwrap_or(content);
    let mut lines = stripped.split_inclusive('\n');
    let Some(first) = lines.next() else {
        return stripped;
    };
    if first.trim() != "---" {
        return stripped;
    }
    let mut offset = first.len();
    for line in lines {
        offset += line.len();
        let t = line.trim();
        if t == "---" || t == "..." {
            return &stripped[offset..];
        }
    }
    stripped
}

fn parse_atx_heading(trimmed: &str) -> Option<(u8, &str)> {
    let hashes = trimmed.bytes().take_while(|&b| b == b'#').count();
    if hashes == 0 || hashes > 6 {
        return None;
    }
    let rest = trimmed[hashes..].trim();
    if rest.is_empty() || !trimmed[hashes..].starts_with(' ') {
        return None;
    }
    let clean = rest.trim_end_matches('#').trim();
    if clean.is_empty() {
        None
    } else {
        Some((hashes as u8, clean))
    }
}

fn parse_numbered_phase_heading(title: &str) -> Option<(String, String)> {
    let cleaned = title
        .trim()
        .trim_start_matches(['✅', '✓', '✔', '🚧', '❌', '✗', '🔄', '*', '_', '`', ' ']);
    let lower = cleaned.to_ascii_lowercase();

    for kw in PHASE_KEYWORDS {
        if let Some(after_kw) = lower.strip_prefix(kw) {
            let after_ws = after_kw.trim_start_matches([' ', '\t', '#']);
            if after_ws.len() == after_kw.len() {
                continue;
            }
            let num: String = after_ws
                .chars()
                .take_while(|c| c.is_ascii_digit() || *c == '.')
                .collect();
            let num_trimmed = num.trim_matches('.');
            if num_trimmed.is_empty() || !num_trimmed.chars().next().is_some_and(|c| c.is_ascii_digit()) {
                continue;
            }
            let rem = &after_ws[num.len()..];
            let suffix_letter = rem
                .chars()
                .next()
                .filter(|c| c.is_ascii_alphabetic())
                .filter(|_| {
                    rem.chars()
                        .nth(1)
                        .map_or(true, |n| !n.is_ascii_alphanumeric())
                });
            let full_num = match suffix_letter {
                Some(ch) => format!("{num_trimmed}{ch}"),
                None => num_trimmed.to_string(),
            };
            return Some((kw.to_string(), full_num));
        }
    }
    None
}

fn is_deferred_heading(title: &str) -> bool {
    let lower = title.to_ascii_lowercase();
    DEFERRED_HEADING_MARKERS.iter().any(|m| lower.contains(m))
}

fn detect_heading_status(title: &str) -> Option<String> {
    if title.contains('✅') || title.contains('✓') || title.contains('✔') {
        return Some("complete".to_string());
    }
    if title.contains('❌') || title.contains('✗') {
        return Some("ignored".to_string());
    }
    if title.contains('🚧') {
        return Some("in_progress".to_string());
    }

    let lower = title.to_ascii_lowercase();
    if is_deferred_heading(&lower) || lower.contains("postponed") || lower.contains("parked") {
        return Some("deferred".to_string());
    }

    for marker in [
        "complete & verified",
        "completed & verified",
        "complete and verified",
        "[done]",
        "(done)",
        " - done",
        ": done",
        "— done",
        "complete)",
        "completed)",
        "[complete]",
        "[shipped]",
        "(shipped)",
        " - shipped",
        " - complete",
        " - completed",
        " - verified",
        "(verified)",
        "(complete)",
        "(completed)",
    ] {
        if lower.contains(marker) {
            return Some("complete".to_string());
        }
    }
    if lower.ends_with(" done")
        || lower.ends_with(" complete")
        || lower.ends_with(" completed")
        || lower.ends_with(" shipped")
        || lower.ends_with(" verified")
    {
        return Some("complete".to_string());
    }
    for marker in ["in progress", "(wip)", "[wip]", " - wip", "(active)"] {
        if lower.contains(marker) {
            return Some("in_progress".to_string());
        }
    }
    for marker in ["(dropped)", "[dropped]", "(skipped)", "[skipped]", "(n/a)", "won't do"] {
        if lower.contains(marker) {
            return Some("ignored".to_string());
        }
    }
    None
}

fn classify_text_modifiers(text: &str, in_deferred_section: bool) -> Option<(&'static str, &'static str)> {
    let trimmed = text.trim();
    if trimmed.starts_with("~~") && trimmed.contains("~~") && trimmed[2..].contains("~~") {
        return Some(("ignored", "text"));
    }
    let lower = trimmed.to_ascii_lowercase();
    for marker in ["won't do", "wontdo", "skipped", "skip ", "(skip)", "n/a", "(n/a)", "dropped"] {
        if lower.contains(marker) {
            return Some(("ignored", "text"));
        }
    }
    for marker in ["deferred", "(later)", " later", "blocked", "out of scope", "postponed"] {
        if lower.contains(marker) {
            return Some(("deferred", "text"));
        }
    }
    if in_deferred_section {
        return Some(("deferred", "section"));
    }
    None
}

fn parse_list_prefix(trimmed: &str) -> Option<&str> {
    if let Some(rest) = trimmed
        .strip_prefix("- ")
        .or_else(|| trimmed.strip_prefix("* "))
        .or_else(|| trimmed.strip_prefix("+ "))
    {
        return Some(rest.trim_start());
    }
    let bytes = trimmed.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i > 0 && i + 1 < bytes.len() && (bytes[i] == b'.' || bytes[i] == b')') && bytes[i + 1] == b' ' {
        return Some(trimmed[i + 2..].trim_start());
    }
    None
}

fn parse_list_item(trimmed: &str, in_deferred_section: bool) -> Option<(String, &'static str, &'static str)> {
    let rest = parse_list_prefix(trimmed)?;

    // Checkboxes
    if let Some(tail) = rest.strip_prefix("[x]").or_else(|| rest.strip_prefix("[X]")) {
        if tail.is_empty() || tail.starts_with(' ') || tail.starts_with('\t') {
            return Some((tail.trim().to_string(), "complete", "text"));
        }
    } else if let Some(tail) = rest.strip_prefix("[-]") {
        if tail.is_empty() || tail.starts_with(' ') || tail.starts_with('\t') {
            return Some((tail.trim().to_string(), "ignored", "text"));
        }
    } else if let Some(tail) = rest.strip_prefix("[~]").or_else(|| rest.strip_prefix("[/]")) {
        if tail.is_empty() || tail.starts_with(' ') || tail.starts_with('\t') {
            let text = tail.trim();
            let (st, src) = classify_text_modifiers(text, in_deferred_section)
                .unwrap_or(("in_progress", "text"));
            return Some((text.to_string(), st, src));
        }
    } else if let Some(tail) = rest.strip_prefix("[ ]") {
        if tail.is_empty() || tail.starts_with(' ') || tail.starts_with('\t') {
            let text = tail.trim();
            let (st, src) = classify_text_modifiers(text, in_deferred_section)
                .unwrap_or(("incomplete", "text"));
            return Some((text.to_string(), st, src));
        }
    }

    // Check-mark or cross list items
    if let Some(tail) = rest
        .strip_prefix('✅')
        .or_else(|| rest.strip_prefix('✓'))
        .or_else(|| rest.strip_prefix('✔'))
    {
        return Some((tail.trim().to_string(), "complete", "text"));
    }
    if let Some(tail) = rest.strip_prefix('❌').or_else(|| rest.strip_prefix('✗')) {
        return Some((tail.trim().to_string(), "ignored", "text"));
    }
    if let Some(tail) = rest.strip_prefix('🚧').or_else(|| rest.strip_prefix('🔄')) {
        return Some((tail.trim().to_string(), "in_progress", "text"));
    }
    None
}

fn is_table_separator_row(cells: &[&str]) -> bool {
    !cells.is_empty()
        && cells.iter().all(|c| {
            let t = c.trim();
            !t.is_empty() && t.chars().all(|ch| matches!(ch, '-' | ':' | ' '))
        })
}

fn classify_status_cell(cell: &str) -> Option<&'static str> {
    let trimmed = cell.trim();
    if trimmed.contains('✅') || trimmed.contains('✓') || trimmed.contains('✔') {
        return Some("complete");
    }
    if trimmed.contains('❌') || trimmed.contains('✗') {
        return Some("ignored");
    }
    if trimmed.contains('🚧') {
        return Some("in_progress");
    }
    let clean = trimmed
        .trim_matches(|c: char| matches!(c, '*' | '_' | '`' | '[' | ']'))
        .trim()
        .to_ascii_lowercase();
    match clean.as_str() {
        "done" | "complete" | "completed" | "shipped" | "verified" | "pass" | "passed" => {
            Some("complete")
        }
        "in progress" | "in-progress" | "wip" | "partial" | "partly" | "active" => {
            Some("in_progress")
        }
        "open" | "todo" | "to do" | "pending" | "missing" | "not started" | "incomplete" => {
            Some("incomplete")
        }
        "deferred" | "later" | "blocked" | "postponed" | "parked" | "future" => Some("deferred"),
        "dropped" | "skipped" | "n/a" | "won't do" | "wontdo" | "cancelled" | "canceled" => {
            Some("ignored")
        }
        _ => None,
    }
}

fn parse_table_status_row(trimmed: &str, in_deferred_section: bool) -> Option<(String, &'static str)> {
    if !trimmed.contains('|') {
        return None;
    }
    let inner = trimmed.trim_matches('|');
    let cells: Vec<&str> = inner.split('|').map(|c| c.trim()).collect();
    if cells.len() < 2 || is_table_separator_row(&cells) {
        return None;
    }
    // Skip table header rows
    let header_like = cells.iter().any(|c| {
        matches!(
            c.trim().to_ascii_lowercase().as_str(),
            "status" | "state" | "progress" | "item" | "feature" | "task" | "measure"
        )
    });
    if header_like {
        return None;
    }

    let mut status_idx: Option<(usize, &'static str)> = None;
    for (idx, cell) in cells.iter().enumerate() {
        if let Some(st) = classify_status_cell(cell) {
            status_idx = Some((idx, st));
            break;
        }
    }
    let (s_idx, mut status) = status_idx?;
    let label_cell = cells
        .iter()
        .enumerate()
        .find(|(idx, c)| *idx != s_idx && !c.trim().is_empty())
        .map(|(_, c)| c.trim())
        .unwrap_or("");
    if label_cell.is_empty() {
        return None;
    }
    if status == "incomplete" && in_deferred_section {
        status = "deferred";
    }
    Some((label_cell.to_string(), status))
}

fn check_named_file_exists(repo_root: Option<&Path>, text: &str) -> Option<bool> {
    let root = repo_root?;
    let mut rest = text;
    while let Some(start) = rest.find('`') {
        let after = &rest[start + 1..];
        let Some(end) = after.find('`') else {
            break;
        };
        let token = after[..end].trim();
        rest = &after[end + 1..];

        if !token.contains('/') || token.contains(' ') || token.len() > 200 {
            continue;
        }
        let clean = token.trim_start_matches("./").split(':').next().unwrap_or(token);
        let p = Path::new(clean);
        if p.is_absolute() || p.extension().is_none() {
            continue;
        }
        if p.components().any(|c| !matches!(c, Component::Normal(_))) {
            continue;
        }
        if root.join(p).is_file() {
            return Some(true);
        }
    }
    None
}

fn capitalize(word: &str) -> String {
    let mut chars = word.chars();
    match chars.next() {
        Some(first) => format!("{}{}", first.to_ascii_uppercase(), chars.as_str()),
        None => String::new(),
    }
}

pub fn parse_plan_phases(
    content: &str,
    repo_root: Option<&Path>,
    redact_subjects: bool,
) -> ParsedPhaseTree {
    let body = strip_frontmatter(content);

    // Pre-pass: check whether explicit `Phase N` headings exist so `Step N` nests under them
    let mut has_phase_headings = false;
    {
        let mut fence = false;
        for raw in body.lines() {
            let t = raw.trim();
            if t.starts_with("```") || t.starts_with("~~~") {
                fence = !fence;
                continue;
            }
            if fence {
                continue;
            }
            if let Some((_, title)) = parse_atx_heading(t) {
                if parse_numbered_phase_heading(title).is_some_and(|(kw, _)| kw == "phase") {
                    has_phase_headings = true;
                    break;
                }
            }
        }
    }

    let mut phases: Vec<PlanPhase> = Vec::new();
    let mut current_phase_idx: Option<usize> = None;
    let mut deferred_until_level: Option<u8> = None;
    let mut in_fence = false;
    let mut total_items = 0usize;
    let mut truncated = false;

    for raw in body.lines() {
        let trimmed = raw.trim();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }

        if let Some((raw_level, title)) = parse_atx_heading(trimmed) {
            if let Some(def_lvl) = deferred_until_level {
                if raw_level <= def_lvl {
                    deferred_until_level = None;
                }
            }
            let heading_is_deferred = is_deferred_heading(title);
            if heading_is_deferred {
                deferred_until_level = Some(raw_level);
            }
            let in_deferred = deferred_until_level.is_some();

            if let Some((kw, num)) = parse_numbered_phase_heading(title) {
                if phases.len() >= MAX_PHASES_PER_PLAN {
                    truncated = true;
                    continue;
                }
                let effective_level = if kw == "step" && has_phase_headings {
                    raw_level.saturating_add(1).min(6)
                } else {
                    raw_level
                };
                let id = format!("{kw}-{num}-{}", phases.len() + 1);
                let label = format!("{} {num}", capitalize(&kw));

                // Determine parent: dotted sub-phase number (e.g. 1.1 -> 1), Step under Phase, or lower heading level
                let parent_id = find_parent_phase(&phases, &kw, &num, effective_level, has_phase_headings);
                let heading_status = detect_heading_status(title);
                let clean_title: String = if redact_subjects {
                    label.clone()
                } else {
                    title.chars().take(MAX_TITLE_CHARS).collect()
                };

                phases.push(PlanPhase {
                    id,
                    label,
                    title: clean_title,
                    keyword: kw,
                    number: Some(num),
                    level: effective_level,
                    parent_id,
                    heading_status,
                    is_deferred_section: in_deferred,
                    items: Vec::new(),
                });
                current_phase_idx = Some(phases.len() - 1);
            } else if heading_is_deferred {
                if phases.len() < MAX_PHASES_PER_PLAN {
                    let id = format!("deferred-{}", phases.len() + 1);
                    let label = "Deferred".to_string();
                    let clean_title: String = if redact_subjects {
                        label.clone()
                    } else {
                        title.chars().take(MAX_TITLE_CHARS).collect()
                    };
                    phases.push(PlanPhase {
                        id,
                        label,
                        title: clean_title,
                        keyword: "section".to_string(),
                        number: None,
                        level: raw_level,
                        parent_id: None,
                        heading_status: Some("deferred".to_string()),
                        is_deferred_section: true,
                        items: Vec::new(),
                    });
                    current_phase_idx = Some(phases.len() - 1);
                }
            } else if raw_level == 2 && !has_phase_headings {
                // Plain top-level sections when document has no numbered phases: only keep if it has a status word or later collects items
                if let Some(hs) = detect_heading_status(title) {
                    if phases.len() < MAX_PHASES_PER_PLAN {
                        let id = format!("section-{}", phases.len() + 1);
                        let clean_title: String = if redact_subjects {
                            format!("Section {}", phases.len() + 1)
                        } else {
                            title.chars().take(MAX_TITLE_CHARS).collect()
                        };
                        phases.push(PlanPhase {
                            id,
                            label: clean_title.clone(),
                            title: clean_title,
                            keyword: "section".to_string(),
                            number: None,
                            level: raw_level,
                            parent_id: None,
                            heading_status: Some(hs),
                            is_deferred_section: in_deferred,
                            items: Vec::new(),
                        });
                        current_phase_idx = Some(phases.len() - 1);
                    }
                }
            }
            continue;
        }

        let in_deferred = deferred_until_level.is_some();
        let parsed_item: Option<(String, &'static str, &'static str)> =
            if let Some(li) = parse_list_item(trimmed, in_deferred) {
                Some(li)
            } else {
                parse_table_status_row(trimmed, in_deferred).map(|(txt, st)| (txt, st, "table"))
            };

        if let Some((text, status, source)) = parsed_item {
            if total_items >= MAX_ITEMS_PER_PLAN {
                truncated = true;
                continue;
            }
            let phase_idx = match current_phase_idx {
                Some(idx) => idx,
                None => {
                    if phases.len() >= MAX_PHASES_PER_PLAN {
                        truncated = true;
                        continue;
                    }
                    phases.push(PlanPhase {
                        id: "section-0".to_string(),
                        label: "Checklist".to_string(),
                        title: "Checklist".to_string(),
                        keyword: "section".to_string(),
                        number: None,
                        level: 2,
                        parent_id: None,
                        heading_status: None,
                        is_deferred_section: in_deferred,
                        items: Vec::new(),
                    });
                    current_phase_idx = Some(phases.len() - 1);
                    phases.len() - 1
                }
            };

            let named_file_exists = if matches!(status, "incomplete" | "in_progress") {
                check_named_file_exists(repo_root, &text)
            } else {
                None
            };

            let final_text = if redact_subjects {
                String::new()
            } else {
                text.chars().take(MAX_ITEM_TEXT_CHARS).collect()
            };

            phases[phase_idx].items.push(PlanPhaseItem {
                text: final_text,
                status: status.to_string(),
                source: source.to_string(),
                named_file_exists,
            });
            total_items += 1;
        }
    }

    ParsedPhaseTree { phases, truncated }
}

fn find_parent_phase(
    phases: &[PlanPhase],
    kw: &str,
    num: &str,
    effective_level: u8,
    has_phase_headings: bool,
) -> Option<String> {
    if let Some((prefix, _)) = num.rsplit_once('.') {
        if let Some(p) = phases
            .iter()
            .rev()
            .find(|p| p.keyword == kw && p.number.as_deref() == Some(prefix))
        {
            return Some(p.id.clone());
        }
    }
    if kw == "step" && has_phase_headings {
        if let Some(p) = phases.iter().rev().find(|p| p.keyword == "phase") {
            return Some(p.id.clone());
        }
    }
    phases
        .iter()
        .rev()
        .find(|p| p.keyword != "section" && p.level < effective_level)
        .map(|p| p.id.clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_subphases_heading_status_tables_strikethrough_and_deferred_sections() {
        let md = "\
---
status: active
---
# Big Multi-Phase Plan

## Phase 1: Foundation - Complete & Verified
- [x] Scaffold crate
- ✅ Wire CI

### Phase 1.1: Schema Parity
- [x] Generate JSON schema

## Phase 2: Core Parser
### Step 1: Parse Checkboxes
- [ ] Add `crates/repotracker-core/src/probe_plans_phases.rs`
- [-] Old dropped idea
- [ ] ~~Strikethrough dropped task~~
- [~] In-progress work
- [ ] Export CSV (deferred to later)

| Component | Status |
| --- | --- |
| Status Table | Done |
| Evidence Rollup | In Progress |
| Legacy Adapter | N/A |

## Deferred
- [ ] Nice-to-have polish
";
        let parsed = parse_plan_phases(md, None, false);
        assert!(!parsed.truncated);
        assert_eq!(parsed.phases.len(), 5);

        let p1 = &parsed.phases[0];
        assert_eq!(p1.label, "Phase 1");
        assert_eq!(p1.heading_status.as_deref(), Some("complete"));
        assert_eq!(p1.items.len(), 2);
        assert!(p1.items.iter().all(|i| i.status == "complete"));

        let p11 = &parsed.phases[1];
        assert_eq!(p11.label, "Phase 1.1");
        assert_eq!(p11.parent_id.as_deref(), Some(p1.id.as_str()));

        let p2 = &parsed.phases[2];
        assert_eq!(p2.label, "Phase 2");

        let step1 = &parsed.phases[3];
        assert_eq!(step1.label, "Step 1");
        assert_eq!(step1.parent_id.as_deref(), Some(p2.id.as_str()));
        let statuses: Vec<&str> = step1.items.iter().map(|i| i.status.as_str()).collect();
        assert_eq!(
            statuses,
            vec![
                "incomplete",
                "ignored",
                "ignored",
                "in_progress",
                "deferred",
                "complete",
                "in_progress",
                "ignored"
            ]
        );
        assert_eq!(step1.items[5].source, "table");

        let def = &parsed.phases[4];
        assert!(def.is_deferred_section);
        assert_eq!(def.items.len(), 1);
        assert_eq!(def.items[0].status, "deferred");
        assert_eq!(def.items[0].source, "section");
    }

    #[test]
    fn detects_named_file_existence_hint_safely() {
        let dir = std::env::temp_dir().join(format!(
            "repotracker-phase-file-hint-{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(dir.join("src")).unwrap();
        std::fs::write(dir.join("src/widget.ts"), "export const x = 1;").unwrap();

        let md = "## Phase 1: Build\n- [ ] Implement `src/widget.ts`\n- [ ] Implement `src/missing.ts`\n";
        let parsed = parse_plan_phases(md, Some(&dir), false);
        assert_eq!(parsed.phases[0].items[0].named_file_exists, Some(true));
        assert_eq!(parsed.phases[0].items[1].named_file_exists, None);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
