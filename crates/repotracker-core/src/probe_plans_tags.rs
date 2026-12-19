use crate::token::sha256_hex;

const MAX_EXCERPT_CHARS: usize = 1600;
const HASH_PREFIX_BYTES: usize = 2048;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PlanTagMetadata {
    pub frontmatter_tags: Vec<String>,
    pub keyword_tags: Vec<String>,
    pub content_hash: Option<String>,
    pub excerpt: Option<String>,
}

const KEYWORD_RULES: [(&str, &[&str]); 9] = [
    (
        "security",
        &[
            "auth",
            "oauth",
            "jwt",
            "rbac",
            "csrf",
            "xss",
            "secret",
            "token",
            "encrypt",
            "vulnerability",
            "owasp",
            "permission",
            "keychain",
            "credential",
            "audit",
        ],
    ),
    (
        "ai-agents",
        &[
            "agent",
            "mcp",
            "llm",
            "prompt",
            "claude",
            "gemini",
            "codex",
            "embedding",
            "rag",
            "handoff",
            "t3 code",
            "subagent",
            "skill",
            "anthropic",
            "openai",
        ],
    ),
    (
        "integration",
        &[
            "webhook",
            "sync",
            "graphql",
            "github app",
            "slack",
            "stripe",
            "api",
            "bridge",
            "connector",
            "import",
            "export",
            "oauth",
            "hub",
        ],
    ),
    (
        "infra",
        &[
            "docker",
            "cloudflare",
            "wrangler",
            "d1",
            "deploy",
            "ci/cd",
            "github actions",
            "workflow",
            "terraform",
            "nginx",
            "systemd",
            "migration",
            "release",
            "worker",
            "vps",
        ],
    ),
    (
        "design",
        &[
            "ui",
            "ux",
            "layout",
            "modal",
            "drawer",
            "theme",
            "css",
            "tailwind",
            "typography",
            "responsive",
            "component",
            "mockup",
            "visual",
            "toolbar",
            "badge",
        ],
    ),
    (
        "ops-reporting",
        &[
            "dashboard",
            "report",
            "metrics",
            "analytics",
            "telemetry",
            "alert",
            "monitor",
            "health",
            "sla",
            "billing",
            "quota",
            "cron",
            "schedule",
        ],
    ),
    (
        "research",
        &[
            "research",
            "spike",
            "poc",
            "prototype",
            "benchmark",
            "evaluate",
            "investigation",
            "feasibility",
            "compare",
            "comparison",
            "rfc",
        ],
    ),
    (
        "process",
        &[
            "convention",
            "template",
            "runbook",
            "sop",
            "onboarding",
            "triage",
            "retrospective",
            "checklist",
            "workflow",
            "roadmap",
            "policy",
            "prep",
        ],
    ),
    (
        "coding",
        &[
            "refactor",
            "parser",
            "rust",
            "typescript",
            "react",
            "tauri",
            "cli",
            "endpoint",
            "database",
            "schema",
            "test",
            "bug",
            "fix",
            "feature",
            "module",
        ],
    ),
];

pub fn normalize_tag_slug(raw: &str) -> Option<String> {
    let mut out = String::new();
    let mut prev_dash = false;
    for ch in raw.trim().to_ascii_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            prev_dash = false;
        } else if matches!(ch, '-' | '_' | ' ' | '&' | '/') && !prev_dash && !out.is_empty() {
            out.push('-');
            prev_dash = true;
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() || trimmed.len() > 48 {
        None
    } else {
        Some(trimmed)
    }
}

pub fn parse_frontmatter_tags(content: &str) -> Vec<String> {
    let stripped = content.strip_prefix('\u{feff}').unwrap_or(content);
    let mut lines = stripped.lines();
    let Some(first) = lines.next() else {
        return Vec::new();
    };
    if first.trim() != "---" {
        return Vec::new();
    }

    let mut tags = Vec::new();
    let mut in_tags_list = false;
    for line in lines {
        let trimmed = line.trim();
        if trimmed == "---" || trimmed == "..." {
            break;
        }
        if in_tags_list {
            if line.starts_with(' ') || line.starts_with('\t') || trimmed.starts_with('-') {
                if let Some(item) = trimmed.strip_prefix('-') {
                    let cleaned = item.trim().trim_matches(|c| c == '"' || c == '\'');
                    if let Some(slug) = normalize_tag_slug(cleaned) {
                        if !tags.contains(&slug) {
                            tags.push(slug);
                        }
                    }
                    continue;
                }
            }
            in_tags_list = false;
        }

        if !line.starts_with(' ') && !line.starts_with('\t') {
            if let Some((k, v)) = trimmed.split_once(':') {
                if k.trim().eq_ignore_ascii_case("tags") {
                    let val = v.split('#').next().unwrap_or(v).trim();
                    if val.is_empty() {
                        in_tags_list = true;
                    } else {
                        let inner = val.trim_start_matches('[').trim_end_matches(']');
                        for part in inner.split(',') {
                            let cleaned = part.trim().trim_matches(|c| c == '"' || c == '\'');
                            if let Some(slug) = normalize_tag_slug(cleaned) {
                                if !tags.contains(&slug) {
                                    tags.push(slug);
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    tags.truncate(12);
    tags
}

fn strip_frontmatter_body(content: &str) -> &str {
    let stripped = content.strip_prefix('\u{feff}').unwrap_or(content);
    let mut offset = 0usize;
    let mut lines = stripped.split_inclusive('\n');
    let Some(first) = lines.next() else {
        return stripped;
    };
    if first.trim() != "---" {
        return stripped;
    }
    offset += first.len();
    for line in lines {
        offset += line.len();
        let trimmed = line.trim();
        if trimmed == "---" || trimmed == "..." {
            return &stripped[offset..];
        }
    }
    stripped
}

fn extract_headings(body: &str) -> Vec<&str> {
    let mut headings = Vec::new();
    let mut in_fence = false;
    for line in body.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("```") || trimmed.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if !in_fence && trimmed.starts_with('#') {
            let h = trimmed.trim_start_matches('#').trim();
            if !h.is_empty() {
                headings.push(h);
                if headings.len() >= 32 {
                    break;
                }
            }
        }
    }
    headings
}

fn compute_content_hash(title: Option<&str>, body: &str) -> String {
    let headings = extract_headings(body);
    let mut input = String::new();
    if let Some(t) = title {
        input.push_str(t.trim());
        input.push('\n');
    }
    for h in headings {
        input.push_str(h);
        input.push('\n');
    }
    let normalized = body.replace("\r\n", "\n");
    let prefix: String = normalized.chars().take(HASH_PREFIX_BYTES).collect();
    input.push_str(&prefix);
    let hex = sha256_hex(&input);
    hex.chars().take(16).collect()
}

fn keyword_match_score(haystack: &str, keywords: &[&str]) -> usize {
    let mut hits = 0usize;
    for kw in keywords {
        if kw.contains(' ') || kw.contains('/') {
            if haystack.contains(kw) {
                hits += 1;
            }
        } else if contains_word(haystack, kw) {
            hits += 1;
        }
    }
    hits
}

fn contains_word(haystack: &str, needle: &str) -> bool {
    let bytes = haystack.as_bytes();
    let nlen = needle.len();
    let mut start = 0usize;
    while let Some(pos) = haystack[start..].find(needle) {
        let idx = start + pos;
        let before_ok = idx == 0 || !bytes[idx - 1].is_ascii_alphanumeric();
        let after_idx = idx + nlen;
        let after_ok = after_idx >= bytes.len() || !bytes[after_idx].is_ascii_alphanumeric();
        if before_ok && after_ok {
            return true;
        }
        start = idx + 1;
    }
    false
}

pub fn extract_plan_tag_metadata(
    rel_path: &str,
    title: Option<&str>,
    content: &str,
    strip_text: bool,
) -> PlanTagMetadata {
    let frontmatter_tags = parse_frontmatter_tags(content);
    let body = strip_frontmatter_body(content);
    let content_hash = Some(compute_content_hash(title, body));

    // Local deterministic keyword tagger always runs locally (even for counts_only/local_only)
    let headings = extract_headings(body).join(" ");
    let body_sample: String = body.chars().take(2400).collect();
    let haystack = format!(
        "{} {} {} {}",
        rel_path.to_ascii_lowercase(),
        title.unwrap_or_default().to_ascii_lowercase(),
        headings.to_ascii_lowercase(),
        body_sample.to_ascii_lowercase()
    );

    let mut scored: Vec<(&str, usize)> = KEYWORD_RULES
        .iter()
        .filter_map(|(cat, words)| {
            let hits = keyword_match_score(&haystack, words);
            if hits > 0 {
                Some((*cat, hits))
            } else {
                None
            }
        })
        .collect();
    scored.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(b.0)));

    let mut keyword_tags: Vec<String> = scored
        .into_iter()
        .take(3)
        .map(|(cat, _)| cat.to_string())
        .collect();
    if keyword_tags.is_empty() {
        keyword_tags.push("coding".to_string());
    }

    let excerpt = if strip_text {
        None
    } else {
        let cleaned = body.replace("\r\n", "\n").trim().to_string();
        if cleaned.is_empty() {
            None
        } else {
            Some(cleaned.chars().take(MAX_EXCERPT_CHARS).collect())
        }
    };

    PlanTagMetadata {
        frontmatter_tags,
        keyword_tags,
        content_hash,
        excerpt,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_inline_and_list_frontmatter_tags_and_assigns_keywords() {
        let md = "\
---
status: active
tags: [AI & Agents, Security, infra]
---
# MCP OAuth Deployment Plan

Deploy Cloudflare Worker with D1 migrations and OAuth token audit.
";
        let meta = extract_plan_tag_metadata("tasks/2026-12-19-mcp-oauth.md", Some("MCP OAuth Deployment Plan"), md, false);
        assert_eq!(meta.frontmatter_tags, vec!["ai-agents", "security", "infra"]);
        assert!(meta.keyword_tags.contains(&"security".to_string()));
        assert!(meta.keyword_tags.contains(&"infra".to_string()));
        assert!(meta.content_hash.as_ref().is_some_and(|h| h.len() == 16));
        assert!(meta.excerpt.as_ref().is_some_and(|e| e.contains("Cloudflare Worker")));

        // Stripped text mode still assigns keyword_tags locally, omits excerpt
        let redacted = extract_plan_tag_metadata("tasks/2026-12-19-mcp-oauth.md", None, md, true);
        assert!(redacted.excerpt.is_none());
        assert!(!redacted.keyword_tags.is_empty());
    }

    #[test]
    fn parses_yaml_bullet_tags_list() {
        let md = "---\ntags:\n  - Design\n  - Ops & Reporting\n---\n# UI Metrics\n";
        assert_eq!(parse_frontmatter_tags(md), vec!["design", "ops-reporting"]);
    }
}
