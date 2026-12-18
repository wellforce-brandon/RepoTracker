use std::fs;

use repotracker_core::handoff_fs::{
    build_handoff_filename, sanitize_handoff_dir, save_repo_handoff_file,
};
use tempfile::TempDir;

#[test]
fn sanitize_handoff_dir_accepts_relative_and_rejects_traversal() {
    assert_eq!(sanitize_handoff_dir("tasks/handoffs").unwrap(), "tasks/handoffs");
    assert_eq!(
        sanitize_handoff_dir(r"  docs\ai-handoffs/ ").unwrap(),
        "docs/ai-handoffs"
    );
    assert!(sanitize_handoff_dir("").is_err());
    assert!(sanitize_handoff_dir("../escape").is_err());
    assert!(sanitize_handoff_dir("tasks/../.git").is_err());
    assert!(sanitize_handoff_dir("/etc/passwd").is_err());
    assert!(sanitize_handoff_dir(r"C:\Temp\handoffs").is_err());
    assert!(sanitize_handoff_dir(".git/hooks").is_err());
    assert!(sanitize_handoff_dir("tasks/./handoffs").is_err());
}

#[test]
fn build_handoff_filename_slugifies_repo_name() {
    assert_eq!(
        build_handoff_filename("SupportForge Platform!", "2026-12-18"),
        "2026-12-18-supportforge-platform-resolution.md"
    );
}

#[test]
fn save_repo_handoff_file_creates_missing_folder_and_writes_content() {
    let tmp = TempDir::new().unwrap();
    let content = "# AI Resolution Handoff: demo\n";

    let first = save_repo_handoff_file(tmp.path(), "tasks/handoffs", "Demo Repo", content)
        .expect("first save should succeed");
    assert!(first.created_dir);
    assert!(first.relative_path.starts_with("tasks/handoffs/"));
    assert!(first.relative_path.ends_with("-demo-repo-resolution.md"));
    assert_eq!(fs::read_to_string(&first.saved_path).unwrap(), content);

    let second = save_repo_handoff_file(tmp.path(), "tasks/handoffs", "Demo Repo", "# updated\n")
        .expect("second save should succeed");
    assert!(!second.created_dir);
    assert_eq!(fs::read_to_string(&second.saved_path).unwrap(), "# updated\n");
}
