use std::fs;
use std::time::Duration;

use repotracker_core::t3_launcher::{
    is_missing_project_error, parse_t3_thread_start_output, resolve_latest_runtime_version,
    sanitize_title, validate_provider_model, ParsedT3Thread,
};

#[test]
fn validates_provider_and_model_pairing_and_slugs() {
    assert_eq!(validate_provider_model(None, None).unwrap(), (None, None));
    assert_eq!(
        validate_provider_model(Some("antigravity"), Some("gemini-pro:high")).unwrap(),
        (
            Some("antigravity".to_string()),
            Some("gemini-pro:high".to_string())
        )
    );
    assert!(validate_provider_model(Some("antigravity"), None).is_err());
    assert!(validate_provider_model(None, Some("gpt-5")).is_err());
    assert!(validate_provider_model(Some("-bad"), Some("ok")).is_err());
    assert!(validate_provider_model(Some("bad space"), Some("ok")).is_err());
}

#[test]
fn sanitizes_titles_and_strips_controls() {
    assert_eq!(
        sanitize_title(Some("  Fix\nMCP\tnow  "), "MCP"),
        "FixMCPnow"
    );
    assert_eq!(sanitize_title(None, "tcg"), "Resolve pull blockers: tcg");
}

#[test]
fn parses_t3_json_and_plain_fallback() {
    let json = r#"{"threadId":"t-123","projectId":"p-9","link":"https://app.t3.codes/t/t-123","title":"MCP"}"#;
    assert_eq!(
        parse_t3_thread_start_output(json).unwrap(),
        ParsedT3Thread {
            thread_id: "t-123".to_string(),
            project_id: Some("p-9".to_string()),
            link: Some("https://app.t3.codes/t/t-123".to_string()),
            title: Some("MCP".to_string()),
        }
    );
    assert_eq!(
        parse_t3_thread_start_output("plain-thread-id\n").unwrap(),
        ParsedT3Thread {
            thread_id: "plain-thread-id".to_string(),
            project_id: None,
            link: None,
            title: None,
        }
    );
    assert!(parse_t3_thread_start_output("   ").is_err());
}

#[test]
fn resolves_newest_runtime_version_binary() {
    let tmp = std::env::temp_dir().join(format!("repotracker-t3-test-{}", uuid::Uuid::new_v4()));
    let v1 = tmp.join("0.1.17-nightly.20261215.1000");
    let v2 = tmp.join("0.1.17-nightly.20261218.2000");
    fs::create_dir_all(&v1).unwrap();
    fs::create_dir_all(&v2).unwrap();
    fs::write(v1.join("t3"), b"old").unwrap();
    std::thread::sleep(Duration::from_millis(20));
    fs::write(v2.join("t3"), b"new").unwrap();
    let found = resolve_latest_runtime_version(&tmp, "t3").unwrap();
    assert_eq!(found, v2.join("t3"));
    let _ = fs::remove_dir_all(&tmp);
}

#[test]
fn detects_missing_project_errors() {
    assert!(is_missing_project_error(
        "No T3 Code project matches 'C:\\Github\\MyRepo'. Pass a project id or a path inside a project."
    ));
    assert!(is_missing_project_error(
        r#"{"error":"No T3 Code project matches '/home/brandon/repos/demo'"}"#
    ));
    assert!(is_missing_project_error("Project not found"));
    assert!(is_missing_project_error("No project registered for path"));
    assert!(is_missing_project_error("Unknown project id"));
    assert!(is_missing_project_error("Project is not registered"));

    assert!(!is_missing_project_error(""));
    assert!(!is_missing_project_error("Authentication failed"));
    assert!(!is_missing_project_error("Failed to connect to T3 Code server"));
    assert!(!is_missing_project_error(
        "Project directory is not a git repository"
    ));
}
