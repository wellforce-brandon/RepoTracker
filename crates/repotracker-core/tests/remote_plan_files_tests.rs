use std::fs;
use std::path::Path;

use repotracker_core::remote_plan_files::{
    check_saved_dir_overlaps_scan_roots, find_remote_plan_copy, list_remote_plan_copies,
    prune_stale_cache_entries, sanitize_path_segment, validate_file_within_base,
    validate_remote_plan_rel_path, write_remote_plan_copy, SaveRemotePlanInput,
};

#[test]
fn sanitizes_segments_and_rejects_traversal() {
    assert_eq!(sanitize_path_segment("colt/shine:1", "fallback"), "colt-shine-1");
    assert_eq!(sanitize_path_segment("CON", "fallback"), "_CON");
    assert_eq!(sanitize_path_segment("...", "fallback"), "fallback");

    assert!(validate_remote_plan_rel_path("tasks/plan.md").is_ok());
    assert!(validate_remote_plan_rel_path("../secret.md").is_err());
    assert!(validate_remote_plan_rel_path("/abs/plan.md").is_err());
    assert!(validate_remote_plan_rel_path("C:/abs/plan.md").is_err());
    assert!(validate_remote_plan_rel_path("tasks/script.sh").is_err());
}

#[test]
fn writes_finds_lists_validates_and_prunes_copies() {
    let dir = tempfile::tempdir().unwrap();
    let input = SaveRemotePlanInput {
        machine_id: "pendragon".into(),
        machine_name: "Pendragon".into(),
        repo_key: "github.com/org/caravail".into(),
        repo_name: "caravail".into(),
        rel_path: "tasks/2026-12-08-caravail-app-plan.md".into(),
        content: "# Caravail\n- [ ] Ship v1\n".into(),
        source_kind: "remote_job".into(),
        remote_modified_at: Some(1_700_000_000),
        truncated: false,
    };
    let meta = write_remote_plan_copy(dir.path(), &input, 1_700_000_100).unwrap();
    assert!(Path::new(&meta.saved_path).is_file());
    assert_eq!(meta.size_bytes, input.content.len() as u64);

    assert!(validate_file_within_base(Path::new(&meta.saved_path), dir.path()).is_ok());

    let outside = tempfile::tempdir().unwrap();
    let outside_file = outside.path().join("other.md");
    fs::write(&outside_file, "# outside").unwrap();
    assert!(validate_file_within_base(&outside_file, dir.path()).is_err());

    let found = find_remote_plan_copy(
        dir.path(),
        "pendragon",
        "caravail",
        "tasks/2026-12-08-caravail-app-plan.md",
    )
    .unwrap()
    .expect("saved copy should be found");
    assert_eq!(found.content, input.content);
    assert_eq!(found.meta.remote_modified_at, Some(1_700_000_000));

    let listed = list_remote_plan_copies(dir.path()).unwrap();
    assert_eq!(listed.len(), 1);

    let pruned_none = prune_stale_cache_entries(dir.path(), 3600, 1_700_000_200).unwrap();
    assert_eq!(pruned_none, 0);

    let pruned_one = prune_stale_cache_entries(dir.path(), 3600, 1_700_010_000).unwrap();
    assert_eq!(pruned_one, 1);
    assert!(find_remote_plan_copy(
        dir.path(),
        "pendragon",
        "caravail",
        "tasks/2026-12-08-caravail-app-plan.md",
    )
    .unwrap()
    .is_none());
}

#[test]
fn detects_scan_root_overlap_respecting_exclusions() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("workspace");
    let inside = root.join("RepoTracker").join("Files");
    let onedrive = root
        .join("OneDrive")
        .join("Documents")
        .join("RepoTracker")
        .join("Files");
    fs::create_dir_all(&inside).unwrap();
    fs::create_dir_all(&onedrive).unwrap();

    let warn = check_saved_dir_overlaps_scan_roots(
        &inside,
        std::slice::from_ref(&root),
        &["OneDrive".into()],
    );
    assert!(warn.is_some());

    let excluded = check_saved_dir_overlaps_scan_roots(&onedrive, &[root], &["OneDrive".into()]);
    assert!(excluded.is_none());
}
