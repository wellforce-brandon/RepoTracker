use std::fs;
use std::path::PathBuf;

use repotracker_core::schema::snapshot_json_schema;

#[test]
fn snapshot_schema_file_matches_rust_types() {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let schema_path = manifest_dir
        .join("..")
        .join("..")
        .join("schema")
        .join("snapshot.schema.json");

    let raw = fs::read_to_string(&schema_path)
        .unwrap_or_else(|e| panic!("failed to read {}: {e}", schema_path.display()));
    let clean = raw.trim_start_matches('\u{feff}');
    let on_disk: serde_json::Value = serde_json::from_str(clean)
        .unwrap_or_else(|e| panic!("invalid JSON in {}: {e}", schema_path.display()));

    let generated = serde_json::to_value(snapshot_json_schema())
        .expect("failed to serialize generated snapshot schema");

    assert_eq!(
        on_disk, generated,
        "schema/snapshot.schema.json has drifted from Rust schema.rs; regenerate with `cargo run -p repotracker-cli -- schema`"
    );
}
