use std::collections::{HashSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};

pub const DEFAULT_EXCLUDED_SEGMENTS: &[&str] = &["onedrive", "node_modules", "target", ".venv"];
pub const DEFAULT_MAX_DEPTH: usize = 4;

pub async fn discover_repos(
    roots: &[PathBuf],
    excluded: &[String],
    max_depth: usize,
) -> Vec<PathBuf> {
    let roots_owned = roots.to_vec();
    let excluded_owned = excluded.to_vec();

    tokio::task::spawn_blocking(move || {
        discover_repos_blocking(&roots_owned, &excluded_owned, max_depth)
    })
    .await
    .unwrap_or_default()
}

pub fn discover_repos_blocking(
    roots: &[PathBuf],
    excluded: &[String],
    max_depth: usize,
) -> Vec<PathBuf> {
    let filter = ExclusionFilter::new(excluded);
    let mut found: Vec<PathBuf> = Vec::new();
    let mut seen_paths: HashSet<String> = HashSet::new();
    let mut visited_dirs: HashSet<String> = HashSet::new();

    for root in roots {
        if is_reparse_or_symlink(root) {
            continue;
        }
        let Ok(root_meta) = fs::symlink_metadata(root) else {
            continue;
        };
        if !root_meta.is_dir() || filter.is_excluded(root) {
            continue;
        }

        let mut queue: VecDeque<(PathBuf, usize)> = VecDeque::new();
        queue.push_back((root.clone(), 0));

        while let Some((dir, depth)) = queue.pop_front() {
            let visit_key = normalize_dedup_key(&dir);
            if !visited_dirs.insert(visit_key.clone()) {
                continue;
            }
            if filter.is_excluded(&dir) {
                continue;
            }

            let dot_git = dir.join(".git");
            if let Ok(git_meta) = fs::symlink_metadata(&dot_git) {
                if is_metadata_reparse_or_symlink(&git_meta) {
                    continue;
                }
                if git_meta.is_dir() {
                    if seen_paths.insert(visit_key) {
                        found.push(dir);
                    }
                    // Never descend inside a git repository
                    continue;
                }
                if git_meta.is_file() {
                    // .git file indicates a worktree or submodule; attach to parent repo instead
                    continue;
                }
            }

            if depth >= max_depth {
                continue;
            }

            let Ok(entries) = fs::read_dir(&dir) else {
                continue;
            };
            for entry in entries.flatten() {
                let child = entry.path();
                if is_reparse_or_symlink(&child) {
                    continue;
                }
                let Ok(meta) = fs::symlink_metadata(&child) else {
                    continue;
                };
                if meta.is_dir() && !filter.is_excluded(&child) {
                    queue.push_back((child, depth + 1));
                }
            }
        }
    }

    found.sort_by_key(|p| normalize_dedup_key(p));
    found
}

struct ExclusionFilter {
    segments_lower: HashSet<String>,
    paths_norm: Vec<String>,
}

impl ExclusionFilter {
    fn new(excluded: &[String]) -> Self {
        let mut segments_lower: HashSet<String> = DEFAULT_EXCLUDED_SEGMENTS
            .iter()
            .map(|s| (*s).to_string())
            .collect();
        let mut paths_norm = Vec::new();

        for item in excluded {
            let trimmed = item.trim();
            if trimmed.is_empty() {
                continue;
            }
            if trimmed.contains('/') || trimmed.contains('\\') || trimmed.contains(':') {
                paths_norm.push(normalize_for_match(trimmed));
            } else {
                segments_lower.insert(trimmed.to_ascii_lowercase());
            }
        }

        Self {
            segments_lower,
            paths_norm,
        }
    }

    fn is_excluded(&self, path: &Path) -> bool {
        for component in path.components() {
            if let Some(name) = component.as_os_str().to_str() {
                if self.segments_lower.contains(&name.to_ascii_lowercase()) {
                    return true;
                }
            }
        }

        let norm = normalize_for_match(&path.display().to_string());
        for prefix in &self.paths_norm {
            if norm == *prefix || norm.starts_with(&format!("{prefix}/")) {
                return true;
            }
        }
        false
    }
}

fn normalize_for_match(raw: &str) -> String {
    let forward = raw.replace('\\', "/");
    let trimmed = forward.trim_end_matches('/');
    #[cfg(windows)]
    {
        trimmed.to_ascii_lowercase()
    }
    #[cfg(not(windows))]
    {
        trimmed.to_string()
    }
}

fn normalize_dedup_key(path: &Path) -> String {
    normalize_for_match(&path.display().to_string())
}

fn is_reparse_or_symlink(path: &Path) -> bool {
    let Ok(meta) = fs::symlink_metadata(path) else {
        return false;
    };
    is_metadata_reparse_or_symlink(&meta)
}

fn is_metadata_reparse_or_symlink(meta: &fs::Metadata) -> bool {
    if meta.file_type().is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;
        if (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return true;
        }
    }
    false
}
