use std::collections::BTreeMap;
use std::path::Path;

/// Normalizes a git remote URL (HTTPS, SSH, SCP-like, git://) into lowercase `host/owner/name`.
pub fn normalize_remote_to_key(remote_url: &str) -> Option<String> {
    let mut raw = remote_url.trim();
    if raw.is_empty() {
        return None;
    }

    raw = raw.trim_end_matches('/');
    if let Some(stripped) = raw.strip_suffix(".git") {
        raw = stripped;
    }
    raw = raw.trim_end_matches('/');

    let (host_part, path_part) = if let Some(idx) = raw.find("://") {
        let rest = &raw[idx + 3..];
        let slash = rest.find('/')?;
        let authority = &rest[..slash];
        let path = &rest[slash + 1..];
        let host_with_port = authority.rsplit_once('@').map_or(authority, |(_, h)| h);
        let host = strip_port(host_with_port);
        (host, path)
    } else if let Some((left, path)) = raw.split_once(':') {
        // SCP-like syntax: [user@]host:owner/repo (avoid matching Windows drive paths like C:\...)
        if left.len() <= 1 || path.starts_with('\\') {
            return None;
        }
        let host = left.rsplit_once('@').map_or(left, |(_, h)| h);
        (strip_port(host), path)
    } else {
        return None;
    };

    let host_clean = host_part.trim().to_ascii_lowercase();
    let path_clean = path_part.trim_matches('/').replace('\\', "/").to_ascii_lowercase();
    if host_clean.is_empty() || path_clean.is_empty() || !path_clean.contains('/') {
        return None;
    }

    Some(format!("{host_clean}/{path_clean}"))
}

fn strip_port(host: &str) -> &str {
    if host.starts_with('[') {
        return host;
    }
    if let Some((h, port)) = host.rsplit_once(':') {
        if !port.is_empty() && port.chars().all(|c| c.is_ascii_digit()) {
            return h;
        }
    }
    host
}

pub fn normalize_repo_key_token(raw: &str) -> String {
    let trimmed = raw.trim().replace('\\', "/");
    let lower = trimmed.to_ascii_lowercase();
    if let Some(norm) = normalize_remote_to_key(&lower) {
        return norm;
    }
    let no_slash = lower.trim_end_matches('/');
    no_slash.strip_suffix(".git").unwrap_or(no_slash).to_string()
}

pub fn resolve_repo_alias(repo_key: &str, aliases: &BTreeMap<String, String>) -> String {
    let mut current = normalize_repo_key_token(repo_key);
    if aliases.is_empty() {
        return current;
    }
    let mut hops = 0usize;
    while hops < 8 {
        let next = aliases
            .iter()
            .find(|(k, _)| normalize_repo_key_token(k) == current)
            .map(|(_, v)| normalize_repo_key_token(v));
        match next {
            Some(target) if !target.is_empty() && target != current => {
                current = target;
                hops += 1;
            }
            _ => break,
        }
    }
    current
}

pub fn build_repo_key(remote_url: Option<&str>, machine_id: &str, path: &Path) -> String {
    build_repo_key_with_aliases(remote_url, machine_id, path, &BTreeMap::new())
}

pub fn build_repo_key_with_aliases(
    remote_url: Option<&str>,
    machine_id: &str,
    path: &Path,
    aliases: &BTreeMap<String, String>,
) -> String {
    if let Some(url) = remote_url {
        if let Some(key) = normalize_remote_to_key(url) {
            return resolve_repo_alias(&key, aliases);
        }
    }
    let norm_path = path.display().to_string().replace('\\', "/");
    format!("local:{machine_id}:{norm_path}")
}

pub fn slugify_machine_id(raw: &str) -> String {
    let mut out = String::new();
    let mut prev_dash = false;
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
            prev_dash = false;
        } else if !out.is_empty() && !prev_dash {
            out.push('-');
            prev_dash = true;
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "unknown-machine".to_string()
    } else {
        trimmed
    }
}

#[cfg(test)]
mod tests {
    use super::{normalize_remote_to_key, slugify_machine_id};

    #[test]
    fn normalizes_all_common_git_remote_forms() {
        let expected = Some("github.com/wellforce-brandon/repotracker".to_string());
        assert_eq!(
            normalize_remote_to_key("https://github.com/wellforce-brandon/RepoTracker.git"),
            expected
        );
        assert_eq!(
            normalize_remote_to_key("https://github.com/wellforce-brandon/RepoTracker"),
            expected
        );
        assert_eq!(
            normalize_remote_to_key("git@github.com:wellforce-brandon/RepoTracker.git"),
            expected
        );
        assert_eq!(
            normalize_remote_to_key("ssh://git@github.com/wellforce-brandon/RepoTracker.git/"),
            expected
        );
        assert_eq!(
            normalize_remote_to_key("ssh://git@github.com:2222/wellforce-brandon/RepoTracker.git"),
            expected
        );
    }

    #[test]
    fn slugifies_hostnames() {
        assert_eq!(slugify_machine_id("Colt-Shine"), "colt-shine");
        assert_eq!(slugify_machine_id("Pendragon.local"), "pendragon-local");
        assert_eq!(slugify_machine_id("___"), "unknown-machine");
    }

    #[test]
    fn resolves_repo_aliases_case_insensitively() {
        let mut aliases = std::collections::BTreeMap::new();
        aliases.insert(
            "github.com/BoardPandas/supportforge-platform.git".to_string(),
            "github.com/support-forge/supportforge-platform".to_string(),
        );
        let key = super::build_repo_key_with_aliases(
            Some("https://github.com/BoardPandas/supportforge-platform.git"),
            "pendragon",
            std::path::Path::new("/repos/supportforge-platform"),
            &aliases,
        );
        assert_eq!(key, "github.com/support-forge/supportforge-platform");
    }
}
