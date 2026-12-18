use std::collections::HashSet;

use crate::schema::{BranchState, CommitInfo, StashEntry};

#[derive(Debug, Default, PartialEq, Eq)]
pub struct ParsedStatus {
    pub current_branch: Option<String>,
    pub detached: bool,
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub staged: u32,
    pub unstaged: u32,
    pub untracked: u32,
    pub conflicted: u32,
    pub dirty_paths: Vec<String>,
    pub staged_paths: Vec<String>,
    pub unstaged_paths: Vec<String>,
    pub untracked_paths: Vec<String>,
    pub conflicted_paths: Vec<String>,
    pub plan_files: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RawWorktree {
    pub path: String,
    pub head: Option<String>,
    pub branch: Option<String>,
    pub detached: bool,
    pub bare: bool,
    pub locked: bool,
    pub prunable: bool,
}

pub fn parse_status_v2_z(bytes: &[u8]) -> ParsedStatus {
    let mut out = ParsedStatus::default();
    let mut plan_set: HashSet<String> = HashSet::new();
    let tokens: Vec<&[u8]> = bytes.split(|&b| b == b'\0').collect();
    let mut idx = 0;

    while idx < tokens.len() {
        let raw = tokens[idx];
        idx += 1;
        if raw.is_empty() {
            continue;
        }
        let line = String::from_utf8_lossy(raw);

        if let Some(rest) = line.strip_prefix("# branch.head ") {
            let val = rest.trim();
            if val == "(detached)" {
                out.detached = true;
                out.current_branch = None;
            } else {
                out.detached = false;
                out.current_branch = Some(val.to_string());
            }
        } else if let Some(rest) = line.strip_prefix("# branch.upstream ") {
            let val = rest.trim();
            if !val.is_empty() {
                out.upstream = Some(val.to_string());
            }
        } else if let Some(rest) = line.strip_prefix("# branch.ab ") {
            for part in rest.split_whitespace() {
                if let Some(a) = part.strip_prefix('+') {
                    out.ahead = a.parse().unwrap_or(0);
                } else if let Some(b) = part.strip_prefix('-') {
                    out.behind = b.parse().unwrap_or(0);
                }
            }
        } else if line.starts_with("1 ") {
            let parts: Vec<&str> = line.splitn(9, ' ').collect();
            if parts.len() == 9 {
                let (has_staged, has_unstaged) = apply_xy(parts[1], &mut out.staged, &mut out.unstaged);
                let rel = record_dirty_path(parts[8], &mut out.dirty_paths, &mut plan_set);
                if has_staged {
                    out.staged_paths.push(rel.clone());
                }
                if has_unstaged {
                    out.unstaged_paths.push(rel);
                }
            }
        } else if line.starts_with("2 ") {
            let parts: Vec<&str> = line.splitn(10, ' ').collect();
            if parts.len() == 10 {
                let (has_staged, has_unstaged) = apply_xy(parts[1], &mut out.staged, &mut out.unstaged);
                let rel = record_dirty_path(parts[9], &mut out.dirty_paths, &mut plan_set);
                if has_staged {
                    out.staged_paths.push(rel.clone());
                }
                if has_unstaged {
                    out.unstaged_paths.push(rel);
                }
            }
            // Porcelain v2 -z puts origPath as the next NUL-delimited token for rename/copy records.
            if idx < tokens.len() {
                idx += 1;
            }
        } else if line.starts_with("u ") {
            let parts: Vec<&str> = line.splitn(11, ' ').collect();
            if parts.len() == 11 {
                out.conflicted += 1;
                let rel = record_dirty_path(parts[10], &mut out.dirty_paths, &mut plan_set);
                out.conflicted_paths.push(rel);
            }
        } else if let Some(rel) = line.strip_prefix("? ") {
            out.untracked += 1;
            let rel = record_dirty_path(rel, &mut out.dirty_paths, &mut plan_set);
            out.untracked_paths.push(rel);
        }
    }

    for list in [
        &mut out.staged_paths,
        &mut out.unstaged_paths,
        &mut out.untracked_paths,
        &mut out.conflicted_paths,
    ] {
        list.sort();
        list.dedup();
    }

    let mut plan_files: Vec<String> = plan_set.into_iter().collect();
    plan_files.sort();
    out.plan_files = plan_files;
    out
}

fn apply_xy(xy: &str, staged: &mut u32, unstaged: &mut u32) -> (bool, bool) {
    let mut chars = xy.chars();
    let x = chars.next().unwrap_or('.');
    let y = chars.next().unwrap_or('.');
    let has_staged = x != '.';
    let has_unstaged = y != '.';
    if has_staged {
        *staged += 1;
    }
    if has_unstaged {
        *unstaged += 1;
    }
    (has_staged, has_unstaged)
}

fn record_dirty_path(raw: &str, dirty_paths: &mut Vec<String>, plan_set: &mut HashSet<String>) -> String {
    let rel = raw.replace('\\', "/");
    if is_plan_file(&rel) {
        plan_set.insert(rel.clone());
    }
    dirty_paths.push(rel.clone());
    rel
}

pub fn is_plan_file(rel_path: &str) -> bool {
    let norm = rel_path
        .replace('\\', "/")
        .trim_start_matches("./")
        .to_ascii_lowercase();
    let in_plan_dir = norm.starts_with("tasks/") || norm.starts_with("plans/");
    in_plan_dir && norm.ends_with(".md")
}

pub fn parse_worktree_status_v1_z(bytes: &[u8]) -> (u32, u32, u32, u32) {
    let mut staged = 0u32;
    let mut unstaged = 0u32;
    let mut untracked = 0u32;
    let mut conflicted = 0u32;

    let tokens: Vec<&[u8]> = bytes.split(|&b| b == b'\0').collect();
    let mut idx = 0;

    while idx < tokens.len() {
        let entry = tokens[idx];
        idx += 1;
        if entry.len() < 4 {
            continue;
        }
        let x = entry[0];
        let y = entry[1];

        if x == b'?' && y == b'?' {
            untracked += 1;
            continue;
        }
        if x == b'!' && y == b'!' {
            continue;
        }
        if matches!(
            (x, y),
            (b'D', b'D')
                | (b'A', b'U')
                | (b'U', b'D')
                | (b'U', b'A')
                | (b'D', b'U')
                | (b'A', b'A')
                | (b'U', b'U')
        ) {
            conflicted += 1;
            continue;
        }

        if x != b' ' {
            staged += 1;
        }
        if y != b' ' {
            unstaged += 1;
        }
        if (x == b'R' || x == b'C' || y == b'R' || y == b'C') && idx < tokens.len() {
            idx += 1;
        }
    }

    (staged, unstaged, untracked, conflicted)
}

pub fn parse_worktree_list_porcelain(output: &str) -> Vec<RawWorktree> {
    let normalized = output.replace("\r\n", "\n");
    let mut worktrees = Vec::new();

    for block in normalized.split("\n\n") {
        let trimmed = block.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut wt = RawWorktree {
            path: String::new(),
            head: None,
            branch: None,
            detached: false,
            bare: false,
            locked: false,
            prunable: false,
        };

        for line in trimmed.lines() {
            if let Some(p) = line.strip_prefix("worktree ") {
                wt.path = p.trim().to_string();
            } else if let Some(h) = line.strip_prefix("HEAD ") {
                let sha = h.trim();
                if !sha.is_empty() && sha != "(error)" && !sha.chars().all(|c| c == '0') {
                    wt.head = Some(sha.to_string());
                }
            } else if let Some(b) = line.strip_prefix("branch ") {
                let short = b.trim().strip_prefix("refs/heads/").unwrap_or(b.trim());
                wt.branch = Some(short.to_string());
            } else if line == "detached" {
                wt.detached = true;
            } else if line == "bare" {
                wt.bare = true;
            } else if line == "locked" || line.starts_with("locked ") {
                wt.locked = true;
            } else if line == "prunable" || line.starts_with("prunable ") {
                wt.prunable = true;
            }
        }

        if !wt.path.is_empty() {
            worktrees.push(wt);
        }
    }

    worktrees
}

pub fn parse_stash_list(bytes: &[u8], redact_subjects: bool) -> Vec<StashEntry> {
    let text = String::from_utf8_lossy(bytes);
    let mut entries = Vec::new();

    for line in text.lines() {
        let clean = line.trim_end_matches('\r');
        if clean.is_empty() {
            continue;
        }
        let parts: Vec<&str> = clean.splitn(4, '\0').collect();
        let ref_name = parts.first().copied().unwrap_or("").trim();
        let ts_raw = parts.get(1).copied().unwrap_or("0").trim();
        let (sha, subj_raw) = if parts.len() >= 4 {
            let s = parts[2].trim();
            (
                if s.is_empty() { None } else { Some(s.to_string()) },
                parts[3].trim(),
            )
        } else {
            (None, parts.get(2).copied().unwrap_or("").trim())
        };

        let index = parse_stash_index(ref_name).unwrap_or(entries.len() as u32);
        let created_at = ts_raw.parse::<i64>().unwrap_or(0);
        let branch = extract_stash_branch(subj_raw);
        let subject = if redact_subjects {
            None
        } else {
            Some(subj_raw.to_string())
        };

        entries.push(StashEntry {
            index,
            ref_name: ref_name.to_string(),
            created_at,
            subject,
            branch,
            sha,
            files_changed: None,
            insertions: None,
            deletions: None,
            files: Vec::new(),
        });
    }

    entries
}

pub fn parse_stash_numstat(output: &str, max_files: usize) -> (u32, u32, u32, Vec<String>) {
    let mut files_changed = 0u32;
    let mut insertions = 0u32;
    let mut deletions = 0u32;
    let mut files = Vec::new();

    for raw in output.lines() {
        let line = raw.trim_end_matches('\r');
        if line.is_empty() {
            continue;
        }
        let mut parts = line.splitn(3, '\t');
        let Some(ins_raw) = parts.next() else {
            continue;
        };
        let Some(del_raw) = parts.next() else {
            continue;
        };
        let Some(path_raw) = parts.next() else {
            continue;
        };
        let path = path_raw.trim();
        if path.is_empty() {
            continue;
        }
        files_changed = files_changed.saturating_add(1);
        if let Ok(n) = ins_raw.trim().parse::<u32>() {
            insertions = insertions.saturating_add(n);
        }
        if let Ok(n) = del_raw.trim().parse::<u32>() {
            deletions = deletions.saturating_add(n);
        }
        if files.len() < max_files {
            files.push(path.replace('\\', "/"));
        }
    }

    (files_changed, insertions, deletions, files)
}

fn parse_stash_index(ref_name: &str) -> Option<u32> {
    let open = ref_name.find('{')?;
    let close = ref_name[open + 1..].find('}')?;
    ref_name[open + 1..open + 1 + close].parse::<u32>().ok()
}

fn extract_stash_branch(subject: &str) -> Option<String> {
    let rest = subject
        .strip_prefix("WIP on ")
        .or_else(|| subject.strip_prefix("On "))?;
    let colon = rest.find(':')?;
    let branch = rest[..colon].trim();
    if branch.is_empty() || branch == "(no branch)" {
        None
    } else {
        Some(branch.to_string())
    }
}

pub fn parse_upstream_track(track: &str) -> (u32, u32, bool) {
    let trimmed = track.trim();
    if trimmed.is_empty() {
        return (0, 0, false);
    }
    let inner = trimmed.trim_start_matches('[').trim_end_matches(']');
    let mut ahead = 0u32;
    let mut behind = 0u32;
    let mut gone = false;

    for part in inner.split(',') {
        let p = part.trim();
        if p == "gone" {
            gone = true;
        } else if let Some(n) = p.strip_prefix("ahead ") {
            ahead = n.trim().parse().unwrap_or(0);
        } else if let Some(n) = p.strip_prefix("behind ") {
            behind = n.trim().parse().unwrap_or(0);
        }
    }

    (ahead, behind, gone)
}

pub fn parse_for_each_ref_with_ab(
    bytes: &[u8],
    default_branch: &str,
    has_base: bool,
) -> Vec<BranchState> {
    let text = String::from_utf8_lossy(bytes);
    let mut branches = Vec::new();

    for line in text.lines() {
        let clean = line.trim_end_matches('\r');
        if clean.is_empty() {
            continue;
        }
        let parts: Vec<&str> = clean.split('\0').collect();
        if parts.len() < 5 {
            continue;
        }
        let name = parts[0].trim().to_string();
        let upstream = empty_to_none(parts[1]);
        let (ahead_upstream, behind_upstream, upstream_gone) = parse_upstream_track(parts[2]);
        let (ahead_default, behind_default) = parse_space_pair(parts[3]);
        let last_commit_at = parts[4].trim().parse::<i64>().unwrap_or(0);
        let merged = has_base && name != default_branch && ahead_default == 0;

        branches.push(BranchState {
            name,
            upstream,
            ahead_upstream,
            behind_upstream,
            upstream_gone,
            ahead_default,
            behind_default,
            last_commit_at,
            merged,
        });
    }

    branches
}

pub fn parse_for_each_ref_basic(bytes: &[u8]) -> Vec<BranchState> {
    let text = String::from_utf8_lossy(bytes);
    let mut branches = Vec::new();

    for line in text.lines() {
        let clean = line.trim_end_matches('\r');
        if clean.is_empty() {
            continue;
        }
        let parts: Vec<&str> = clean.split('\0').collect();
        if parts.len() < 4 {
            continue;
        }
        let name = parts[0].trim().to_string();
        let upstream = empty_to_none(parts[1]);
        let (ahead_upstream, behind_upstream, upstream_gone) = parse_upstream_track(parts[2]);
        let last_commit_at = parts[3].trim().parse::<i64>().unwrap_or(0);

        branches.push(BranchState {
            name,
            upstream,
            ahead_upstream,
            behind_upstream,
            upstream_gone,
            ahead_default: 0,
            behind_default: 0,
            last_commit_at,
            merged: false,
        });
    }

    branches
}

pub fn parse_space_pair(raw: &str) -> (u32, u32) {
    let mut parts = raw.split_whitespace();
    let left = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    let right = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    (left, right)
}

pub fn parse_last_commit(bytes: &[u8], redact_subjects: bool) -> Option<CommitInfo> {
    let text = String::from_utf8_lossy(bytes);
    let clean = text.trim_end_matches(&['\r', '\n'][..]);
    if clean.is_empty() {
        return None;
    }
    let mut parts = clean.splitn(3, '\0');
    let sha = parts.next()?.trim().to_string();
    if sha.is_empty() {
        return None;
    }
    let committed_at = parts.next()?.trim().parse::<i64>().ok()?;
    let subj_raw = parts.next().unwrap_or("").trim();
    let subject = if redact_subjects {
        None
    } else {
        Some(subj_raw.to_string())
    };
    Some(CommitInfo {
        sha,
        committed_at,
        subject,
    })
}

fn empty_to_none(s: &str) -> Option<String> {
    let t = s.trim();
    if t.is_empty() {
        None
    } else {
        Some(t.to_string())
    }
}
