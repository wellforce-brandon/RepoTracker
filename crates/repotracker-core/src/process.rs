use std::path::Path;
use std::process::Stdio;
use std::time::Duration;
use tokio::process::Command;
use tokio::time::timeout;

#[derive(Debug, Clone)]
pub struct GitCommandOptions {
    pub timeout: Duration,
    pub allow_safe_directory: bool,
}

impl Default for GitCommandOptions {
    fn default() -> Self {
        Self {
            timeout: Duration::from_secs(10),
            allow_safe_directory: false,
        }
    }
}

/// Builds a command for a console tool (git, gh, ssh) that won't pop a console window on Windows.
/// GUI-subsystem release builds allocate a visible console per spawned child without CREATE_NO_WINDOW.
pub fn hidden_command(program: &str) -> Command {
    #[cfg(windows)]
    {
        let mut command = Command::new(program);
        command.creation_flags(0x0800_0000);
        command
    }
    #[cfg(not(windows))]
    {
        Command::new(program)
    }
}

pub async fn run_git_output(
    repo_path: &Path,
    args: &[&str],
    opts: &GitCommandOptions,
) -> Result<std::process::Output, String> {
    let mut cmd = hidden_command("git");
    cmd.env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .stdin(Stdio::null())
        .kill_on_drop(true);

    if opts.allow_safe_directory {
        cmd.args(["-c", "safe.directory=*"]);
    }

    cmd.arg("-C").arg(repo_path).args(args);

    timeout(opts.timeout, cmd.output())
        .await
        .map_err(|_| {
            format!(
                "git {:?} timed out after {}s",
                args.first().copied().unwrap_or(""),
                opts.timeout.as_secs()
            )
        })?
        .map_err(|e| format!("failed to run git: {e}"))
}

pub async fn run_git_bytes(
    repo_path: &Path,
    args: &[&str],
    opts: &GitCommandOptions,
) -> Result<Vec<u8>, String> {
    let output = run_git_output(repo_path, args, opts).await?;
    if output.status.success() {
        Ok(output.stdout)
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        if stderr.is_empty() {
            Err(format!(
                "git {:?} exited with status {}",
                args.first().copied().unwrap_or(""),
                output.status
            ))
        } else {
            Err(stderr)
        }
    }
}

pub async fn run_git(
    repo_path: &Path,
    args: &[&str],
    opts: &GitCommandOptions,
) -> Result<String, String> {
    let bytes = run_git_bytes(repo_path, args, opts).await?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

pub async fn run_git_global(args: &[&str], timeout_dur: Duration) -> Result<String, String> {
    let mut cmd = hidden_command("git");
    cmd.env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .stdin(Stdio::null())
        .kill_on_drop(true)
        .args(args);

    let output = timeout(timeout_dur, cmd.output())
        .await
        .map_err(|_| format!("git timed out after {}s", timeout_dur.as_secs()))?
        .map_err(|e| format!("failed to run git: {e}"))?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).trim().to_string())
    }
}

pub async fn detect_git_version() -> Option<(u32, u32, u32, String)> {
    let raw = run_git_global(&["--version"], Duration::from_secs(5))
        .await
        .ok()?;
    parse_git_version(&raw)
}

pub fn parse_git_version(raw: &str) -> Option<(u32, u32, u32, String)> {
    let token = raw.split_whitespace().find(|part| {
        part.chars()
            .next()
            .is_some_and(|ch| ch.is_ascii_digit())
    })?;

    let mut nums = token.split('.').take(3).filter_map(|s| s.parse::<u32>().ok());
    let major = nums.next()?;
    let minor = nums.next().unwrap_or(0);
    let patch = nums.next().unwrap_or(0);
    Some((major, minor, patch, token.to_string()))
}

#[cfg(test)]
mod tests {
    use super::parse_git_version;

    #[test]
    fn parses_windows_and_linux_git_versions() {
        assert_eq!(
            parse_git_version("git version 2.56.1.windows.2"),
            Some((2, 56, 1, "2.56.1.windows.2".to_string()))
        );
        assert_eq!(
            parse_git_version("git version 2.41.0"),
            Some((2, 41, 0, "2.41.0".to_string()))
        );
        assert_eq!(
            parse_git_version("git version 2.39.5 (Apple Git-154)"),
            Some((2, 39, 5, "2.39.5".to_string()))
        );
    }
}
