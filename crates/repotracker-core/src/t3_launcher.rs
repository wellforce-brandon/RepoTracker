use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;
use tokio::time::timeout;

use crate::handoff_fs::{save_repo_handoff_file, DEFAULT_HANDOFF_DIR};
use crate::process::hidden_command;
pub use crate::t3_catalog::{resolve_latest_runtime_version, resolve_t3_binary};
use crate::t3_catalog::{
    is_missing_default_model_error, load_local_t3_catalog, T3ModelOption,
};

const VERSION_TIMEOUT: Duration = Duration::from_secs(5);
const PROJECT_ADD_TIMEOUT: Duration = Duration::from_secs(15);
const THREAD_START_TIMEOUT: Duration = Duration::from_secs(30);
const APP_FOCUS_TIMEOUT: Duration = Duration::from_secs(5);
const MAX_TITLE_CHARS: usize = 160;
const MAX_SLUG_CHARS: usize = 100;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct T3Status {
    pub available: bool,
    pub binary_path: Option<String>,
    pub version: Option<String>,
    pub source: String,
    #[serde(default)]
    pub default_provider: Option<String>,
    #[serde(default)]
    pub default_model: Option<String>,
    #[serde(default)]
    pub model_options: Vec<T3ModelOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct T3LaunchRequest {
    pub repo_path: PathBuf,
    pub repo_name: String,
    pub title: Option<String>,
    pub prompt: String,
    pub save_handoff_file: bool,
    pub handoff_dir: Option<String>,
    pub provider: Option<String>,
    pub model: Option<String>,
    pub focus_app: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct T3LaunchResult {
    pub thread_id: String,
    pub project_id: Option<String>,
    pub link: Option<String>,
    pub title: Option<String>,
    pub saved_relative_path: Option<String>,
    pub focused: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedT3Thread {
    pub thread_id: String,
    pub project_id: Option<String>,
    pub link: Option<String>,
    pub title: Option<String>,
}

pub fn validate_optional_slug(
    field: &str,
    raw: Option<&str>,
    max_len: usize,
) -> Result<Option<String>, String> {
    let Some(val) = raw else {
        return Ok(None);
    };
    let trimmed = val.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if trimmed.len() > max_len {
        return Err(format!("{field} exceeds max length of {max_len} characters."));
    }
    if trimmed.starts_with('-') {
        return Err(format!("{field} must not start with '-'."));
    }
    if !trimmed.chars().all(|c| {
        c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | ':' | '/' | '-')
    }) {
        return Err(format!(
            "{field} contains invalid characters (allowed: letters, digits, . _ : / -)."
        ));
    }
    Ok(Some(trimmed.to_string()))
}

pub fn validate_provider_model(
    provider: Option<&str>,
    model: Option<&str>,
) -> Result<(Option<String>, Option<String>), String> {
    let p = validate_optional_slug("provider", provider, MAX_SLUG_CHARS)?;
    let m = validate_optional_slug("model", model, MAX_SLUG_CHARS)?;
    match (&p, &m) {
        (Some(_), None) | (None, Some(_)) => {
            Err("provider and model must either both be set or both be left blank.".to_string())
        }
        _ => Ok((p, m)),
    }
}

pub fn sanitize_title(raw: Option<&str>, fallback_repo_name: &str) -> String {
    let source = raw
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("Resolve pull blockers: {fallback_repo_name}"));
    let cleaned: String = source
        .chars()
        .filter(|c| !c.is_control())
        .take(MAX_TITLE_CHARS)
        .collect();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        format!("Resolve pull blockers: {fallback_repo_name}")
    } else {
        trimmed.to_string()
    }
}

fn build_t3_command(bin: &Path) -> Command {
    #[cfg(windows)]
    {
        let is_batch = bin
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("cmd") || e.eq_ignore_ascii_case("bat"))
            .unwrap_or(false);
        if is_batch {
            let mut cmd = hidden_command("cmd");
            cmd.arg("/C").arg(bin);
            cmd.kill_on_drop(true);
            return cmd;
        }
    }
    let mut cmd = hidden_command(&bin.to_string_lossy());
    cmd.kill_on_drop(true);
    cmd
}

async fn run_t3_output(
    bin: &Path,
    args: &[&str],
    stdin_data: Option<&[u8]>,
    dur: Duration,
) -> Result<std::process::Output, String> {
    let mut cmd = build_t3_command(bin);
    cmd.args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    if stdin_data.is_some() {
        cmd.stdin(Stdio::piped());
    } else {
        cmd.stdin(Stdio::null());
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("failed to launch t3 CLI: {e}"))?;

    if let Some(bytes) = stdin_data {
        if let Some(mut stdin) = child.stdin.take() {
            stdin
                .write_all(bytes)
                .await
                .map_err(|e| format!("failed to send prompt to t3 stdin: {e}"))?;
            stdin
                .shutdown()
                .await
                .map_err(|e| format!("failed to flush t3 stdin: {e}"))?;
        }
    }

    timeout(dur, child.wait_with_output())
        .await
        .map_err(|_| format!("t3 {:?} timed out after {}s", args.first().copied().unwrap_or(""), dur.as_secs()))?
        .map_err(|e| format!("t3 process failed: {e}"))
}

pub async fn detect_t3_status() -> T3Status {
    let catalog = tokio::task::spawn_blocking(load_local_t3_catalog)
        .await
        .unwrap_or_default();
    let Some((bin, source)) = tokio::task::spawn_blocking(resolve_t3_binary)
        .await
        .ok()
        .flatten()
    else {
        return T3Status {
            available: false,
            binary_path: None,
            version: None,
            source: "not_found".to_string(),
            default_provider: catalog.default_provider,
            default_model: catalog.default_model,
            model_options: catalog.options,
        };
    };

    let version = match run_t3_output(&bin, &["--version"], None, VERSION_TIMEOUT).await {
        Ok(out) if out.status.success() => {
            let text = String::from_utf8_lossy(&out.stdout);
            let line = text.lines().next().map(str::trim).unwrap_or("");
            if line.is_empty() {
                None
            } else {
                Some(line.to_string())
            }
        }
        _ => None,
    };

    T3Status {
        available: true,
        binary_path: Some(bin.display().to_string()),
        version,
        source: source.to_string(),
        default_provider: catalog.default_provider,
        default_model: catalog.default_model,
        model_options: catalog.options,
    }
}

pub fn is_missing_project_error(output: &str) -> bool {
    let low = output.to_ascii_lowercase();
    low.contains("project")
        && (low.contains("not found")
            || low.contains("no project")
            || low.contains("no t3 code project")
            || low.contains("project matches")
            || low.contains("unknown project")
            || low.contains("not registered"))
}

pub fn parse_t3_thread_start_output(stdout: &str) -> Result<ParsedT3Thread, String> {
    let trimmed = stdout.trim();
    if trimmed.is_empty() {
        return Err("t3 thread start returned empty output.".to_string());
    }
    if let Ok(val) = serde_json::from_str::<Value>(trimmed) {
        let thread_id = val
            .get("threadId")
            .or_else(|| val.get("id"))
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        if let Some(tid) = thread_id {
            let pick = |key: &str| {
                val.get(key)
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
            };
            return Ok(ParsedT3Thread {
                thread_id: tid,
                project_id: pick("projectId"),
                link: pick("link"),
                title: pick("title"),
            });
        }
    }
    let first_line = trimmed
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .ok_or_else(|| "t3 thread start did not return a thread id.".to_string())?;
    Ok(ParsedT3Thread {
        thread_id: first_line.to_string(),
        project_id: None,
        link: None,
        title: None,
    })
}

async fn run_thread_start_once(
    bin: &Path,
    repo_path_str: &str,
    title: &str,
    provider: Option<&str>,
    model: Option<&str>,
    prompt: &str,
) -> Result<std::process::Output, String> {
    let mut args = vec![
        "thread",
        "start",
        "--generate-title",
        "--title",
        title,
    ];
    if let (Some(p), Some(m)) = (provider, model) {
        args.push("--provider");
        args.push(p);
        args.push("--model");
        args.push(m);
    }
    args.push(repo_path_str);
    args.push("-");
    args.push("--json");
    run_t3_output(bin, &args, Some(prompt.as_bytes()), THREAD_START_TIMEOUT).await
}

pub async fn launch_t3_handoff(req: &T3LaunchRequest) -> Result<T3LaunchResult, String> {
    if !req.repo_path.is_dir() {
        return Err(format!(
            "Repository directory does not exist: {}",
            req.repo_path.display()
        ));
    }
    if req.prompt.trim().is_empty() {
        return Err("Handoff prompt must not be empty.".to_string());
    }
    let (provider, model) =
        validate_provider_model(req.provider.as_deref(), req.model.as_deref())?;
    let title = sanitize_title(req.title.as_deref(), &req.repo_name);

    let saved_relative_path = if req.save_handoff_file {
        let dir = req
            .handoff_dir
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(DEFAULT_HANDOFF_DIR);
        let saved = save_repo_handoff_file(&req.repo_path, dir, &req.repo_name, &req.prompt)?;
        Some(saved.relative_path)
    } else {
        None
    };

    let (bin, _) = resolve_t3_binary().ok_or_else(|| {
        "T3 Code CLI (`t3`) was not found on this machine. Install T3 Code or set T3_BIN."
            .to_string()
    })?;

    let repo_path_str = req.repo_path.to_string_lossy().to_string();
    let mut output = run_thread_start_once(
        &bin,
        &repo_path_str,
        &title,
        provider.as_deref(),
        model.as_deref(),
        &req.prompt,
    )
    .await?;

    if !output.status.success() {
        let combined = format!(
            "{}\n{}",
            String::from_utf8_lossy(&output.stderr),
            String::from_utf8_lossy(&output.stdout)
        );
        if is_missing_project_error(&combined) {
            let add_out = run_t3_output(
                &bin,
                &["project", "add", &repo_path_str],
                None,
                PROJECT_ADD_TIMEOUT,
            )
            .await?;
            if !add_out.status.success() {
                let add_err = String::from_utf8_lossy(&add_out.stderr).trim().to_string();
                let add_stdout = String::from_utf8_lossy(&add_out.stdout).trim().to_string();
                let detail = if !add_err.is_empty() { add_err } else { add_stdout };
                return Err(format!("Failed to register project in T3 Code: {detail}"));
            }
            output = run_thread_start_once(
                &bin,
                &repo_path_str,
                &title,
                provider.as_deref(),
                model.as_deref(),
                &req.prompt,
            )
            .await?;
        }
    }

    if !output.status.success() && provider.is_none() && model.is_none() {
        let combined = format!(
            "{}\n{}",
            String::from_utf8_lossy(&output.stderr),
            String::from_utf8_lossy(&output.stdout)
        );
        if is_missing_default_model_error(&combined) {
            let fallback = tokio::task::spawn_blocking(load_local_t3_catalog)
                .await
                .ok()
                .and_then(|c| c.preferred_pair());
            if let Some((fb_provider, fb_model)) = fallback {
                output = run_thread_start_once(
                    &bin,
                    &repo_path_str,
                    &title,
                    Some(&fb_provider),
                    Some(&fb_model),
                    &req.prompt,
                )
                .await?;
            }
        }
    }

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let detail = if !stderr.is_empty() { stderr } else { stdout };
        if is_missing_default_model_error(&detail) {
            return Err(
                "This project has no default model in T3 Code yet. Set a default provider and model in Settings -> AI Launcher and try again."
                    .to_string(),
            );
        }
        return Err(format!("t3 thread start failed: {detail}"));
    }

    let stdout_text = String::from_utf8_lossy(&output.stdout);
    let parsed = parse_t3_thread_start_output(&stdout_text)?;

    let focused = if req.focus_app {
        run_t3_output(&bin, &["app", &repo_path_str], None, APP_FOCUS_TIMEOUT)
            .await
            .map(|o| o.status.success())
            .unwrap_or(false)
    } else {
        false
    };

    Ok(T3LaunchResult {
        thread_id: parsed.thread_id,
        project_id: parsed.project_id,
        link: parsed.link,
        title: parsed.title.or(Some(title)),
        saved_relative_path,
        focused,
    })
}
