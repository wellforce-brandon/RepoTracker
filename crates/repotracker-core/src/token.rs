pub const TOKEN_ENV_VAR: &str = "REPOTRACKER_TOKEN";
pub const KEYRING_SERVICE: &str = "RepoTracker";
pub const KEYRING_USER: &str = "worker_token";

#[cfg(not(windows))]
pub fn unix_credentials_path() -> Result<std::path::PathBuf, String> {
    let config_root = dirs::config_dir()
        .or_else(|| dirs::home_dir().map(|h| h.join(".config")))
        .ok_or_else(|| "could not determine config directory for credentials".to_string())?;
    Ok(config_root.join("repotracker").join("credentials"))
}

pub fn parse_credentials_text(text: &str) -> Option<String> {
    for raw_line in text.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if let Some(val) = line.strip_prefix(&format!("{TOKEN_ENV_VAR}=")) {
            let trimmed = val.trim().trim_matches('"').trim_matches('\'');
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
            continue;
        }
        if !line.contains('=') {
            return Some(line.to_string());
        }
    }
    None
}

#[cfg(unix)]
pub fn read_unix_credentials_file(path: &std::path::Path) -> Result<Option<String>, String> {
    use std::os::unix::fs::MetadataExt;

    if !path.exists() {
        return Ok(None);
    }
    let meta = std::fs::metadata(path)
        .map_err(|e| format!("failed to inspect {}: {e}", path.display()))?;
    let perms = meta.mode() & 0o777;
    if (perms & 0o077) != 0 {
        return Err(format!(
            "Refusing to read {} because permissions ({perms:o}) allow group or others access. Fix with: chmod 600 {}",
            path.display(),
            path.display()
        ));
    }
    #[cfg(target_os = "linux")]
    if let Ok(self_meta) = std::fs::metadata("/proc/self") {
        if meta.uid() != self_meta.uid() {
            return Err(format!(
                "Refusing to read {} because it is owned by uid {} instead of current uid {}. Fix with: chown $(id -u):$(id -g) {} && chmod 600 {}",
                path.display(),
                meta.uid(),
                self_meta.uid(),
                path.display(),
                path.display()
            ));
        }
    }
    let text = std::fs::read_to_string(path)
        .map_err(|e| format!("failed to read {}: {e}", path.display()))?;
    Ok(parse_credentials_text(&text))
}

pub fn resolve_worker_token_checked() -> Result<Option<(String, &'static str)>, String> {
    #[cfg(windows)]
    {
        if let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER) {
            if let Ok(val) = entry.get_password() {
                let trimmed = val.trim();
                if !trimmed.is_empty() {
                    return Ok(Some((trimmed.to_string(), "keychain")));
                }
            }
        }
    }
    #[cfg(unix)]
    {
        if let Ok(path) = unix_credentials_path() {
            if let Some(tok) = read_unix_credentials_file(&path)? {
                return Ok(Some((tok, "credentials")));
            }
        }
    }
    if let Ok(val) = std::env::var(TOKEN_ENV_VAR) {
        let trimmed = val.trim();
        if !trimmed.is_empty() {
            return Ok(Some((trimmed.to_string(), "env")));
        }
    }
    Ok(None)
}

pub fn token_source() -> &'static str {
    match resolve_worker_token_checked() {
        Ok(Some((_, src))) => src,
        _ => "none",
    }
}

pub fn resolve_worker_token() -> Option<String> {
    resolve_worker_token_checked()
        .ok()
        .flatten()
        .map(|(tok, _)| tok)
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

/// Stores `token` in the platform's standard credential location (Windows Credential Manager
/// or `~/.config/repotracker/token.env` with mode 0600 on Unix) without printing secrets.
pub fn store_machine_token_for_platform(token: &str) -> Result<String, String> {
    let trimmed = token.trim();
    if trimmed.is_empty() {
        return Err("Token must not be empty".to_string());
    }
    #[cfg(windows)]
    {
        store_worker_token(trimmed)?;
        Ok("keychain".to_string())
    }
    #[cfg(not(windows))]
    {
        use std::io::Write;
        #[cfg(unix)]
        use std::os::unix::fs::PermissionsExt;

        let final_path = unix_credentials_path()?;
        let app_dir = final_path
            .parent()
            .ok_or_else(|| "invalid credentials parent directory".to_string())?;
        std::fs::create_dir_all(app_dir)
            .map_err(|e| format!("failed to create {}: {e}", app_dir.display()))?;
        #[cfg(unix)]
        {
            let _ = std::fs::set_permissions(app_dir, std::fs::Permissions::from_mode(0o700));
        }

        let tmp_path = app_dir.join("credentials.tmp");
        let content = format!("{trimmed}\n");
        let mut file = std::fs::File::create(&tmp_path)
            .map_err(|e| format!("failed to write {}: {e}", tmp_path.display()))?;
        #[cfg(unix)]
        {
            file.set_permissions(std::fs::Permissions::from_mode(0o600))
                .map_err(|e| format!("failed to chmod {}: {e}", tmp_path.display()))?;
        }
        file.write_all(content.as_bytes())
            .map_err(|e| format!("failed to write {}: {e}", tmp_path.display()))?;
        file.sync_all()
            .map_err(|e| format!("failed to sync {}: {e}", tmp_path.display()))?;
        std::fs::rename(&tmp_path, &final_path)
            .map_err(|e| format!("failed to move {}: {e}", final_path.display()))?;
        Ok("credentials".to_string())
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

const SHA256_H0: [u32; 8] = [
    0x6a09_e667, 0xbb67_ae85, 0x3c6e_f372, 0xa54f_f53a,
    0x510e_527f, 0x9b05_688c, 0x1f83_d9ab, 0x5be0_cd19,
];

const SHA256_K: [u32; 64] = [
    0x428a_2f98, 0x7137_4491, 0xb5c0_fbcf, 0xe9b5_dba5,
    0x3956_c25b, 0x59f1_11f1, 0x923f_82a4, 0xab1c_5ed5,
    0xd807_aa98, 0x1283_5b01, 0x2431_85be, 0x550c_7dc3,
    0x72be_5d74, 0x80de_b1fe, 0x9bdc_06a7, 0xc19b_f174,
    0xe49b_69c1, 0xefbe_4786, 0x0fc1_9dc6, 0x240c_a1cc,
    0x2de9_2c6f, 0x4a74_84aa, 0x5cb0_a9dc, 0x76f9_88da,
    0x983e_5152, 0xa831_c66d, 0xb003_27c8, 0xbf59_7fc7,
    0xc6e0_0bf3, 0xd5a7_9147, 0x06ca_6351, 0x1429_2967,
    0x27b7_0a85, 0x2e1b_2138, 0x4d2c_6dfc, 0x5338_0d13,
    0x650a_7354, 0x766a_0abb, 0x81c2_c92e, 0x9272_2c85,
    0xa2bf_e8a1, 0xa81a_664b, 0xc24b_8b70, 0xc76c_51a3,
    0xd192_e819, 0xd699_0624, 0xf40e_3585, 0x106a_a070,
    0x19a4_c116, 0x1e37_6c08, 0x2748_774c, 0x34b0_bcb5,
    0x391c_0cb3, 0x4ed8_aa4a, 0x5b9c_ca4f, 0x682e_6ff3,
    0x748f_82ee, 0x78a5_636f, 0x84c8_7814, 0x8cc7_0208,
    0x90be_fffa, 0xa450_6ceb, 0xbef9_a3f7, 0xc671_78f2,
];

/// Computes the lowercase hex-encoded SHA-256 digest of `input`.
pub fn sha256_hex(input: &str) -> String {
    let bytes = input.as_bytes();
    let bit_len = (bytes.len() as u64).wrapping_mul(8);

    let mut padded = Vec::with_capacity((bytes.len() + 9).div_ceil(64) * 64);
    padded.extend_from_slice(bytes);
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0x00);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    let mut state = SHA256_H0;

    for block in padded.chunks_exact(64) {
        let mut w = [0u32; 64];
        for (slot, chunk) in w[..16].iter_mut().zip(block.chunks_exact(4)) {
            *slot = u32::from_be_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut h] = state;

        for (i, &k) in SHA256_K.iter().enumerate() {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = h
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(k)
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            h = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        for (dst, add) in state.iter_mut().zip([a, b, c, d, e, f, g, h]) {
            *dst = dst.wrapping_add(add);
        }
    }

    state.iter().map(|word| format!("{word:08x}")).collect()
}

/// Returns the lowercase SHA-256 hex digest of the configured worker token, if any.
pub fn resolve_worker_token_hash() -> Option<String> {
    resolve_worker_token().map(|token| sha256_hex(&token))
}

#[cfg(test)]
mod tests {
    use super::{parse_credentials_text, sha256_hex};

    #[test]
    fn sha256_matches_fips_180_4_vectors() {
        assert_eq!(
            sha256_hex(""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            sha256_hex("abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn parses_raw_and_env_style_credentials() {
        assert_eq!(
            parse_credentials_text("# comment\nrtk_abc123\n"),
            Some("rtk_abc123".to_string())
        );
        assert_eq!(
            parse_credentials_text("REPOTRACKER_TOKEN=\"rtk_xyz789\"\n"),
            Some("rtk_xyz789".to_string())
        );
        assert_eq!(parse_credentials_text("  \n# only comment\n"), None);
    }

    #[cfg(unix)]
    #[test]
    fn unix_credentials_file_rejects_loose_permissions() {
        use std::os::unix::fs::PermissionsExt;
        let tmp = tempfile::TempDir::new().unwrap();
        let path = tmp.path().join("credentials");
        std::fs::write(&path, "rtk_secret\n").unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).unwrap();
        let err = super::read_unix_credentials_file(&path).unwrap_err();
        assert!(err.contains("chmod 600"));

        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600)).unwrap();
        let ok = super::read_unix_credentials_file(&path).unwrap();
        assert_eq!(ok, Some("rtk_secret".to_string()));
    }
}
