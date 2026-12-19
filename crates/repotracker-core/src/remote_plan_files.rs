use std::collections::BTreeMap;
use std::fs;
use std::io::{ErrorKind, Read};
use std::path::{Component, Path, PathBuf};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::plan_actions::format_local_plan_file_path;

pub const DEFAULT_CACHE_MAX_AGE_SECS: i64 = 14 * 86_400;
const INDEX_FILE_NAME: &str = "index.json";
const MAX_LOCAL_COPY_READ_BYTES: usize = 512 * 1024;
const MAX_SEGMENT_CHARS: usize = 80;
const MAX_REL_PATH_CHARS: usize = 400;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SavedRemotePlanMeta {
    pub machine_id: String,
    pub machine_name: String,
    pub repo_key: String,
    pub repo_name: String,
    pub rel_path: String,
    pub saved_path: String,
    pub source_kind: String,
    pub fetched_at: i64,
    pub remote_modified_at: Option<i64>,
    pub size_bytes: u64,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RemotePlanLocalCopy {
    pub meta: SavedRemotePlanMeta,
    pub content: String,
}

#[derive(Debug, Clone)]
pub struct SaveRemotePlanInput {
    pub machine_id: String,
    pub machine_name: String,
    pub repo_key: String,
    pub repo_name: String,
    pub rel_path: String,
    pub content: String,
    pub source_kind: String,
    pub remote_modified_at: Option<i64>,
    pub truncated: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct RemotePlanIndex {
    #[serde(default = "default_index_version")]
    version: u32,
    #[serde(default)]
    entries: BTreeMap<String, SavedRemotePlanMeta>,
}

fn default_index_version() -> u32 {
    1
}

pub fn now_unix_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub fn default_saved_files_dir() -> Result<PathBuf, String> {
    if let Some(docs) = dirs::document_dir() {
        return Ok(docs.join("RepoTracker").join("Files"));
    }
    let data = dirs::data_local_dir()
        .ok_or_else(|| "Could not determine platform Documents or local data directory.".to_string())?;
    Ok(data.join("RepoTracker").join("Files"))
}

pub fn default_remote_plan_cache_dir() -> Result<PathBuf, String> {
    let base = dirs::data_local_dir()
        .ok_or_else(|| "Could not determine platform local data directory.".to_string())?;
    #[cfg(windows)]
    {
        Ok(base.join("RepoTracker").join("remote-plan-cache"))
    }
    #[cfg(not(windows))]
    {
        Ok(base.join("repotracker").join("remote-plan-cache"))
    }
}

pub fn sanitize_path_segment(raw: &str, fallback: &str) -> String {
    let mut out = String::with_capacity(raw.len().min(MAX_SEGMENT_CHARS));
    let mut prev_dash = false;
    for ch in raw.trim().chars() {
        let allowed = ch.is_ascii_alphanumeric() || ch == '.' || ch == '_' || ch == '-';
        if allowed {
            out.push(ch);
            prev_dash = false;
        } else if !prev_dash && !out.is_empty() {
            out.push('-');
            prev_dash = true;
        }
        if out.len() >= MAX_SEGMENT_CHARS {
            break;
        }
    }
    let trimmed = out.trim_matches(|c| c == '.' || c == '-').to_string();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return fallback.to_string();
    }
    const RESERVED: [&str; 22] = [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7",
        "COM8", "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    ];
    let upper = trimmed.to_ascii_uppercase();
    if RESERVED.contains(&upper.as_str()) {
        format!("_{trimmed}")
    } else {
        trimmed
    }
}

pub fn validate_remote_plan_rel_path(rel_path: &str) -> Result<String, String> {
    let trimmed = rel_path.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_REL_PATH_CHARS {
        return Err("Remote plan path must be non-empty and under 400 characters.".to_string());
    }
    if trimmed.bytes().any(|b| b < 0x20 || b == 0x7f) {
        return Err("Remote plan path must not contain control characters.".to_string());
    }
    if trimmed.starts_with('/') || trimmed.starts_with('\\') {
        return Err("Remote plan path must be relative.".to_string());
    }
    let bytes = trimmed.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        return Err("Remote plan path must not contain a drive prefix.".to_string());
    }
    let normalized = trimmed.replace('\\', "/");
    if !normalized.to_ascii_lowercase().ends_with(".md") {
        return Err("Remote plan path must point to a Markdown (.md) file.".to_string());
    }
    let rel = Path::new(&normalized);
    if rel.is_absolute() {
        return Err("Remote plan path must be relative.".to_string());
    }
    let mut parts = Vec::new();
    for seg in normalized.split('/') {
        if seg.is_empty() || seg == "." || seg == ".." || seg.contains("..") {
            return Err("Remote plan path must not contain empty, '.', or '..' segments.".to_string());
        }
        parts.push(seg);
    }
    for comp in rel.components() {
        if !matches!(comp, Component::Normal(_)) {
            return Err("Remote plan path contains unsupported path components.".to_string());
        }
    }
    Ok(parts.join("/"))
}

fn index_key(machine_id: &str, repo_name: &str, norm_rel: &str) -> String {
    let m = sanitize_path_segment(machine_id, "unknown-machine").to_ascii_lowercase();
    let r = sanitize_path_segment(repo_name, "unknown-repo").to_ascii_lowercase();
    format!("{m}/{r}/{}", norm_rel.to_ascii_lowercase())
}

fn ensure_no_symlinks_under(base_dir: &Path, target: &Path) -> Result<(), String> {
    let Ok(rel) = target.strip_prefix(base_dir) else {
        return Err("Target path escapes configured storage directory.".to_string());
    };
    let mut cursor = base_dir.to_path_buf();
    for comp in rel.components() {
        cursor.push(comp);
        if let Ok(meta) = fs::symlink_metadata(&cursor) {
            if meta.file_type().is_symlink() {
                return Err(format!(
                    "Refusing to access symlinked path '{}'.",
                    cursor.display()
                ));
            }
        }
    }
    Ok(())
}

fn canonicalize_deepest_existing(path: &Path) -> Result<PathBuf, String> {
    let mut suffix: Vec<std::ffi::OsString> = Vec::new();
    let mut cursor = path.to_path_buf();
    while !cursor.exists() {
        let Some(name) = cursor.file_name() else {
            return Err(format!("Path '{}' has no existing ancestor.", path.display()));
        };
        suffix.push(name.to_os_string());
        let Some(parent) = cursor.parent() else {
            return Err(format!("Path '{}' has no parent directory.", path.display()));
        };
        cursor = parent.to_path_buf();
    }
    let mut resolved = fs::canonicalize(&cursor)
        .map_err(|e| format!("Failed to resolve path '{}': {e}", cursor.display()))?;
    for part in suffix.into_iter().rev() {
        resolved.push(part);
    }
    Ok(resolved)
}

pub fn resolve_remote_plan_target(
    base_dir: &Path,
    machine_id: &str,
    repo_name: &str,
    rel_path: &str,
) -> Result<PathBuf, String> {
    let norm_rel = validate_remote_plan_rel_path(rel_path)?;
    let safe_machine = sanitize_path_segment(machine_id, "unknown-machine");
    let safe_repo = sanitize_path_segment(repo_name, "unknown-repo");
    let target = base_dir.join(safe_machine).join(safe_repo).join(&norm_rel);
    ensure_no_symlinks_under(base_dir, &target)?;

    if base_dir.exists() {
        let canon_base = fs::canonicalize(base_dir)
            .map_err(|e| format!("Failed to resolve storage root '{}': {e}", base_dir.display()))?;
        let resolved = canonicalize_deepest_existing(&target)?;
        if !resolved.starts_with(&canon_base) {
            return Err("Resolved target escapes storage root directory.".to_string());
        }
        return Ok(resolved);
    }
    Ok(target)
}

fn atomic_write_file(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = target
        .parent()
        .ok_or_else(|| format!("Target '{}' has no parent directory.", target.display()))?;
    fs::create_dir_all(parent)
        .map_err(|e| format!("Failed to create directory '{}': {e}", parent.display()))?;

    let tmp_name = format!(".tmp-{}.part", Uuid::new_v4());
    let tmp_path = parent.join(tmp_name);
    fs::write(&tmp_path, bytes)
        .map_err(|e| format!("Failed to write temporary file '{}': {e}", tmp_path.display()))?;

    let mut last_err = None;
    for attempt in 0..4 {
        match fs::rename(&tmp_path, target) {
            Ok(()) => return Ok(()),
            Err(err) if err.kind() == ErrorKind::PermissionDenied && attempt < 3 => {
                last_err = Some(err);
                thread::sleep(Duration::from_millis(50));
            }
            Err(err) => {
                last_err = Some(err);
                break;
            }
        }
    }
    let _ = fs::remove_file(&tmp_path);
    let err = last_err.unwrap_or_else(|| std::io::Error::other("rename failed"));
    Err(format!(
        "Failed to save file '{}': {err}",
        target.display()
    ))
}

fn load_index(base_dir: &Path) -> RemotePlanIndex {
    let path = base_dir.join(INDEX_FILE_NAME);
    let Ok(text) = fs::read_to_string(&path) else {
        return RemotePlanIndex::default();
    };
    serde_json::from_str(&text).unwrap_or_default()
}

fn save_index(base_dir: &Path, index: &RemotePlanIndex) -> Result<(), String> {
    let path = base_dir.join(INDEX_FILE_NAME);
    let json = serde_json::to_vec_pretty(index)
        .map_err(|e| format!("Failed to serialize remote plan index: {e}"))?;
    atomic_write_file(&path, &json)
}

pub fn write_remote_plan_copy(
    base_dir: &Path,
    input: &SaveRemotePlanInput,
    now_secs: i64,
) -> Result<SavedRemotePlanMeta, String> {
    fs::create_dir_all(base_dir)
        .map_err(|e| format!("Failed to create storage directory '{}': {e}", base_dir.display()))?;
    let norm_rel = validate_remote_plan_rel_path(&input.rel_path)?;
    let target =
        resolve_remote_plan_target(base_dir, &input.machine_id, &input.repo_name, &norm_rel)?;
    atomic_write_file(&target, input.content.as_bytes())?;

    let meta = SavedRemotePlanMeta {
        machine_id: input.machine_id.trim().to_string(),
        machine_name: input.machine_name.trim().to_string(),
        repo_key: input.repo_key.trim().to_ascii_lowercase(),
        repo_name: input.repo_name.trim().to_string(),
        rel_path: norm_rel.clone(),
        saved_path: format_local_plan_file_path(&target),
        source_kind: input.source_kind.trim().to_string(),
        fetched_at: now_secs,
        remote_modified_at: input.remote_modified_at,
        size_bytes: input.content.len() as u64,
        truncated: input.truncated,
    };

    let mut index = load_index(base_dir);
    let key = index_key(&meta.machine_id, &meta.repo_name, &norm_rel);
    index.entries.insert(key, meta.clone());
    save_index(base_dir, &index)?;
    Ok(meta)
}

pub fn find_remote_plan_copy(
    base_dir: &Path,
    machine_id: &str,
    repo_name: &str,
    rel_path: &str,
) -> Result<Option<RemotePlanLocalCopy>, String> {
    if !base_dir.exists() {
        return Ok(None);
    }
    let norm_rel = validate_remote_plan_rel_path(rel_path)?;
    let target = resolve_remote_plan_target(base_dir, machine_id, repo_name, &norm_rel)?;
    let Ok(sym_meta) = fs::symlink_metadata(&target) else {
        return Ok(None);
    };
    if sym_meta.file_type().is_symlink() || !sym_meta.is_file() {
        return Err("Target local copy is not a regular file.".to_string());
    }
    let file = fs::File::open(&target)
        .map_err(|e| format!("Failed to open local plan copy '{}': {e}", target.display()))?;
    let mut buf = Vec::with_capacity((sym_meta.len() as usize).min(MAX_LOCAL_COPY_READ_BYTES));
    file.take(MAX_LOCAL_COPY_READ_BYTES as u64)
        .read_to_end(&mut buf)
        .map_err(|e| format!("Failed to read local plan copy '{}': {e}", target.display()))?;
    let content = String::from_utf8_lossy(&buf).into_owned();

    let index = load_index(base_dir);
    let key = index_key(machine_id, repo_name, &norm_rel);
    let meta = index.entries.get(&key).cloned().unwrap_or_else(|| {
        let mtime = sym_meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        SavedRemotePlanMeta {
            machine_id: machine_id.trim().to_string(),
            machine_name: machine_id.trim().to_string(),
            repo_key: repo_name.trim().to_ascii_lowercase(),
            repo_name: repo_name.trim().to_string(),
            rel_path: norm_rel,
            saved_path: format_local_plan_file_path(&target),
            source_kind: "remote_job".to_string(),
            fetched_at: mtime,
            remote_modified_at: None,
            size_bytes: sym_meta.len(),
            truncated: false,
        }
    });

    Ok(Some(RemotePlanLocalCopy { meta, content }))
}

pub fn list_remote_plan_copies(base_dir: &Path) -> Result<Vec<SavedRemotePlanMeta>, String> {
    if !base_dir.exists() {
        return Ok(Vec::new());
    }
    let index = load_index(base_dir);
    let mut out: Vec<SavedRemotePlanMeta> = index
        .entries
        .into_values()
        .filter(|entry| Path::new(&entry.saved_path).is_file())
        .collect();
    out.sort_by_key(|a| std::cmp::Reverse(a.fetched_at));
    Ok(out)
}

pub fn prune_stale_cache_entries(
    cache_dir: &Path,
    max_age_secs: i64,
    now_secs: i64,
) -> Result<usize, String> {
    if !cache_dir.exists() {
        return Ok(0);
    }
    let canon_cache = fs::canonicalize(cache_dir)
        .map_err(|e| format!("Failed to resolve cache directory: {e}"))?;
    let mut index = load_index(cache_dir);
    let mut removed = 0usize;
    let mut kept = BTreeMap::new();

    for (key, entry) in index.entries {
        let stale = now_secs.saturating_sub(entry.fetched_at) > max_age_secs;
        let path = PathBuf::from(&entry.saved_path);
        if stale || !path.exists() {
            if let Ok(canon_file) = fs::canonicalize(&path) {
                if canon_file.starts_with(&canon_cache) && canon_file.is_file() {
                    let _ = fs::remove_file(&canon_file);
                    let mut parent = canon_file.parent();
                    while let Some(dir) = parent {
                        if dir == canon_cache {
                            break;
                        }
                        if fs::remove_dir(dir).is_err() {
                            break;
                        }
                        parent = dir.parent();
                    }
                }
            }
            removed += 1;
        } else {
            kept.insert(key, entry);
        }
    }

    if removed > 0 {
        index.entries = kept;
        save_index(cache_dir, &index)?;
    }
    Ok(removed)
}

pub fn validate_file_within_base(
    file_path: &Path,
    allowed_base_dir: &Path,
) -> Result<PathBuf, String> {
    let ext_ok = file_path
        .extension()
        .and_then(|s| s.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("md"));
    if !ext_ok {
        return Err("Only Markdown (.md) files can be opened from saved remote plans.".to_string());
    }
    let canon_base = fs::canonicalize(allowed_base_dir).map_err(|e| {
        format!(
            "Failed to resolve allowed folder '{}': {e}",
            allowed_base_dir.display()
        )
    })?;
    let sym = fs::symlink_metadata(file_path)
        .map_err(|e| format!("Saved plan file not found at '{}': {e}", file_path.display()))?;
    if sym.file_type().is_symlink() {
        return Err("Refusing to open symlinked file.".to_string());
    }
    if !sym.is_file() {
        return Err("Target path is not a regular file.".to_string());
    }
    let canon_file = fs::canonicalize(file_path)
        .map_err(|e| format!("Failed to resolve saved plan file: {e}"))?;
    if !canon_file.starts_with(&canon_base) {
        return Err("Saved plan file resolves outside the configured folder.".to_string());
    }
    Ok(canon_file)
}

pub fn check_saved_dir_overlaps_scan_roots(
    saved_dir: &Path,
    scan_roots: &[PathBuf],
    excluded_paths: &[String],
) -> Option<String> {
    let norm_saved = canonicalize_deepest_existing(saved_dir).unwrap_or_else(|_| saved_dir.to_path_buf());
    for root in scan_roots {
        let norm_root = canonicalize_deepest_existing(root).unwrap_or_else(|_| root.clone());
        if let Ok(rel) = norm_saved.strip_prefix(&norm_root) {
            let excluded = rel.components().any(|comp| {
                let s = comp.as_os_str().to_string_lossy();
                excluded_paths
                    .iter()
                    .any(|ex| !ex.trim().is_empty() && s.eq_ignore_ascii_case(ex.trim()))
            });
            if !excluded {
                return Some(format!(
                    "Saved files folder '{}' is inside scan root '{}'. Choose a folder outside scan directories so saved copies are not scanned as local repositories.",
                    format_local_plan_file_path(&norm_saved),
                    format_local_plan_file_path(&norm_root)
                ));
            }
        }
    }
    None
}

