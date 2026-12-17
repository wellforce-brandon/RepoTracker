use std::fs;
use std::path::{Path, PathBuf};

use thiserror::Error;

use crate::schema::Snapshot;

#[derive(Debug, Error)]
pub enum OutboxError {
    #[error("outbox I/O error at {0}: {1}")]
    Io(PathBuf, std::io::Error),
    #[error("outbox JSON error at {0}: {1}")]
    Json(PathBuf, serde_json::Error),
}

pub fn write_snapshot(outbox_dir: &Path, snapshot: &Snapshot) -> Result<PathBuf, OutboxError> {
    fs::create_dir_all(outbox_dir).map_err(|e| OutboxError::Io(outbox_dir.to_path_buf(), e))?;

    let filename = format!("{:020}_{}.json", snapshot.scanned_at.max(0), snapshot.snapshot_id);
    let dest = outbox_dir.join(filename);
    let tmp = outbox_dir.join(format!(".{}.tmp", snapshot.snapshot_id));

    let data = serde_json::to_vec(snapshot).map_err(|e| OutboxError::Json(dest.clone(), e))?;
    fs::write(&tmp, data).map_err(|e| OutboxError::Io(tmp.clone(), e))?;
    fs::rename(&tmp, &dest).map_err(|e| OutboxError::Io(dest.clone(), e))?;

    Ok(dest)
}

pub fn list_pending(outbox_dir: &Path) -> Result<Vec<PathBuf>, OutboxError> {
    if !outbox_dir.exists() {
        return Ok(Vec::new());
    }
    let mut files = Vec::new();
    let entries =
        fs::read_dir(outbox_dir).map_err(|e| OutboxError::Io(outbox_dir.to_path_buf(), e))?;
    for entry in entries.flatten() {
        let p = entry.path();
        let is_json = p.extension().and_then(|s| s.to_str()) == Some("json");
        let is_hidden = p
            .file_name()
            .and_then(|s| s.to_str())
            .is_some_and(|n| n.starts_with('.'));
        if p.is_file() && is_json && !is_hidden {
            files.push(p);
        }
    }
    files.sort();
    Ok(files)
}

pub fn read_snapshot(path: &Path) -> Result<Snapshot, OutboxError> {
    let bytes = fs::read(path).map_err(|e| OutboxError::Io(path.to_path_buf(), e))?;
    serde_json::from_slice(&bytes).map_err(|e| OutboxError::Json(path.to_path_buf(), e))
}

pub fn remove_snapshot(path: &Path) -> Result<(), OutboxError> {
    if path.exists() {
        fs::remove_file(path).map_err(|e| OutboxError::Io(path.to_path_buf(), e))?;
    }
    Ok(())
}
