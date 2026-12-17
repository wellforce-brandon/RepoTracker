pub const TOKEN_ENV_VAR: &str = "REPOTRACKER_TOKEN";
pub const KEYRING_SERVICE: &str = "RepoTracker";
pub const KEYRING_USER: &str = "worker_token";

pub fn token_source() -> &'static str {
    if std::env::var(TOKEN_ENV_VAR)
        .ok()
        .is_some_and(|v| !v.trim().is_empty())
    {
        return "env";
    }
    #[cfg(windows)]
    {
        if let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER) {
            if entry
                .get_password()
                .ok()
                .is_some_and(|v| !v.trim().is_empty())
            {
                return "keychain";
            }
        }
    }
    "none"
}

pub fn resolve_worker_token() -> Option<String> {
    if let Ok(val) = std::env::var(TOKEN_ENV_VAR) {
        let trimmed = val.trim();
        if !trimmed.is_empty() {
            return Some(trimmed.to_string());
        }
    }
    #[cfg(windows)]
    {
        if let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER) {
            if let Ok(val) = entry.get_password() {
                let trimmed = val.trim();
                if !trimmed.is_empty() {
                    return Some(trimmed.to_string());
                }
            }
        }
    }
    None
}

pub fn has_worker_token() -> bool {
    resolve_worker_token().is_some()
}

pub fn store_worker_token(token: &str) -> Result<(), String> {
    let trimmed = token.trim();
    if trimmed.is_empty() {
        return Err("Token must not be empty".to_string());
    }
    #[cfg(windows)]
    {
        let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
            .map_err(|e| format!("failed to open Windows Credential Manager: {e}"))?;
        entry
            .set_password(trimmed)
            .map_err(|e| format!("failed to store token in Windows Credential Manager: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err(format!(
            "OS keychain storage is only configured on Windows; set {TOKEN_ENV_VAR} or ~/.config/repotracker/token.env on Linux"
        ))
    }
}

pub fn delete_worker_token() -> Result<(), String> {
    #[cfg(windows)]
    {
        let entry = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
            .map_err(|e| format!("failed to open Windows Credential Manager: {e}"))?;
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(format!(
                "failed to remove token from Windows Credential Manager: {e}"
            )),
        }
    }
    #[cfg(not(windows))]
    {
        Err(format!(
            "OS keychain storage is only configured on Windows; unset {TOKEN_ENV_VAR} on Linux"
        ))
    }
}
