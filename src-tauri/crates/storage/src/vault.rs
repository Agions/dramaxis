//! soli-lume-storage::vault · 安全凭证隔离金库 (Secure Credential Vault)
//!
//! 专为存储 OpenAI, Claude, DeepSeek, TTS, ASR 等 API 密钥而设计。
//! 机制：
//! 1. 优先对接操作系统原生凭据库（macOS Keychain / Windows DPAPI / Linux Secret Service）
//!    托管随机 256 位主密钥；在无 Keyring 守护进程的环境下自动降级为 `0600` 本地随机密钥文件。
//! 2. 凭证落盘为独立受保护的 `credentials.vault` 文件（Unix 权限 `0600`）。
//! 3. 采用标准 AES-256-GCM 认证加密（`DRA3` 主密钥加密 / `DRA2` 机器指纹兼容 / 旧版 XOR 兼容）。
//! 4. 使用 `zeroize` 在内存生命周期结束时自动擦除主密钥与明文缓冲，并提供跨 IPC 脱敏掩码工具。

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use ring::aead::{LessSafeKey, Nonce, UnboundKey, AES_256_GCM, NONCE_LEN};
use ring::rand::{SecureRandom, SystemRandom};
use zeroize::Zeroizing;

const VAULT_SALT: &[u8] = b"soli-lume-credential-vault-v1-secure-salt";
const VAULT_MAGIC_V2: &[u8; 4] = b"DRA2";
const VAULT_MAGIC_V3: &[u8; 4] = b"DRA3";

const KEYCHAIN_SERVICE: &str = "com.soli-lume.desktop";
const KEYCHAIN_ACCOUNT: &str = "vault-master-key";

/// 将敏感密钥脱敏为掩码字符串（如 `sk-****abcd`），绝不跨 IPC 返回明文
pub fn mask_secret(secret: &str) -> String {
    let trimmed = secret.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() >= 10 {
        let prefix: String = chars[..3].iter().collect();
        let suffix: String = chars[chars.len() - 4..].iter().collect();
        format!("{prefix}****{suffix}")
    } else {
        "********".to_string()
    }
}

/// 判断前端回传的值是否为掩码占位符（保存配置时保留后端金库原密钥）
pub fn is_masked_secret(value: &str) -> bool {
    let trimmed = value.trim();
    trimmed == "********" || (trimmed.contains("****") && trimmed.chars().count() <= 24)
}

/// 进程内缓存的主密钥，避免每次读取配置反复唤起系统 Keychain CLI
fn cached_master_key() -> &'static Mutex<Option<Zeroizing<[u8; 32]>>> {
    static CACHE: OnceLock<Mutex<Option<Zeroizing<[u8; 32]>>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(None))
}

/// 凭证金库
#[derive(Debug, Clone, Default)]
pub struct CredentialVault {
    entries: HashMap<String, String>,
}

impl CredentialVault {
    /// 派生当前机器专属兼容密钥 (32 字节 / 256 位，用于迁移旧版 DRA2 / XOR 金库)
    fn derive_machine_key() -> Zeroizing<[u8; 32]> {
        let mut hasher = ring::digest::Context::new(&ring::digest::SHA256);
        hasher.update(VAULT_SALT);

        if let Ok(hostname) = std::env::var("HOSTNAME").or_else(|_| std::env::var("HOST")) {
            hasher.update(hostname.as_bytes());
        }
        if let Some(home) = dirs::home_dir() {
            hasher.update(home.to_string_lossy().as_bytes());
        }
        if let Some(user) = dirs::data_dir() {
            hasher.update(user.to_string_lossy().as_bytes());
        }

        let result = hasher.finish();
        let mut key = Zeroizing::new([0u8; 32]);
        key.copy_from_slice(&result.as_ref()[..32]);
        key
    }

    fn decode_hex_key(hex_str: &str) -> Option<Zeroizing<[u8; 32]>> {
        let clean = hex_str.trim();
        if clean.len() != 64 {
            return None;
        }
        let mut out = Zeroizing::new([0u8; 32]);
        for i in 0..32 {
            let byte = u8::from_str_radix(&clean[i * 2..i * 2 + 2], 16).ok()?;
            out[i] = byte;
        }
        Some(out)
    }

    fn encode_hex_key(key: &[u8; 32]) -> Zeroizing<String> {
        let mut s = String::with_capacity(64);
        for b in key {
            s.push_str(&format!("{b:02x}"));
        }
        Zeroizing::new(s)
    }

    fn generate_random_key() -> Result<Zeroizing<[u8; 32]>, std::io::Error> {
        let rng = SystemRandom::new();
        let mut key = Zeroizing::new([0u8; 32]);
        rng.fill(&mut *key)
            .map_err(|_| std::io::Error::other("Failed to generate random master key"))?;
        Ok(key)
    }

    /// 判断是否允许访问真实操作系统 Keychain（测试环境与显式关闭时跳过，防止弹窗污染宿主机）
    fn os_keyring_enabled() -> bool {
        if cfg!(test) {
            return false;
        }
        std::env::var("SOLI_LUME_VAULT_NO_KEYCHAIN").as_deref() != Ok("1")
    }

    /// 从操作系统原生 Keychain / Credential Manager 读取 256 位主密钥
    fn read_os_keychain() -> Option<Zeroizing<[u8; 32]>> {
        if !Self::os_keyring_enabled() {
            return None;
        }

        #[cfg(target_os = "macos")]
        {
            let output = std::process::Command::new("/usr/bin/security")
                .args([
                    "find-generic-password",
                    "-s",
                    KEYCHAIN_SERVICE,
                    "-a",
                    KEYCHAIN_ACCOUNT,
                    "-w",
                ])
                .output()
                .ok()?;
            if output.status.success() {
                let text = Zeroizing::new(String::from_utf8_lossy(&output.stdout).into_owned());
                return Self::decode_hex_key(&text);
            }
        }

        #[cfg(target_os = "linux")]
        {
            let output = std::process::Command::new("secret-tool")
                .args([
                    "lookup",
                    "service",
                    KEYCHAIN_SERVICE,
                    "account",
                    KEYCHAIN_ACCOUNT,
                ])
                .output()
                .ok()?;
            if output.status.success() {
                let text = Zeroizing::new(String::from_utf8_lossy(&output.stdout).into_owned());
                return Self::decode_hex_key(&text);
            }
        }

        #[cfg(target_os = "windows")]
        {
            if let Some(local_app) = dirs::data_local_dir() {
                let dpapi_file = local_app.join("soli-lume").join("vault.key.dpapi");
                if dpapi_file.exists() {
                    if let Ok(enc_b64) = std::fs::read_to_string(&dpapi_file) {
                        let script = "$b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim());\
                            $p=[System.Security.Cryptography.ProtectedData]::Unprotect($b,$null,'CurrentUser');\
                            [Text.Encoding]::UTF8.GetString($p)";
                        if let Ok(mut child) = std::process::Command::new("powershell")
                            .args(["-NoProfile", "-NonInteractive", "-Command", script])
                            .stdin(std::process::Stdio::piped())
                            .stdout(std::process::Stdio::piped())
                            .spawn()
                        {
                            if let Some(mut stdin) = child.stdin.take() {
                                use std::io::Write;
                                let _ = stdin.write_all(enc_b64.as_bytes());
                            }
                            if let Ok(out) = child.wait_with_output() {
                                if out.status.success() {
                                    let text = Zeroizing::new(
                                        String::from_utf8_lossy(&out.stdout).into_owned(),
                                    );
                                    return Self::decode_hex_key(&text);
                                }
                            }
                        }
                    }
                }
            }
        }

        None
    }

    /// 将 256 位随机主密钥写入操作系统原生 Keychain（通过 stdin 传递，避免进程参数表泄露）
    fn write_os_keychain(key: &[u8; 32]) -> bool {
        if !Self::os_keyring_enabled() {
            return false;
        }
        let hex = Self::encode_hex_key(key);

        #[cfg(target_os = "macos")]
        {
            if let Ok(mut child) = std::process::Command::new("/usr/bin/security")
                .arg("-i")
                .stdin(std::process::Stdio::piped())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()
            {
                if let Some(mut stdin) = child.stdin.take() {
                    use std::io::Write;
                    let cmd = Zeroizing::new(format!(
                        "add-generic-password -U -s {KEYCHAIN_SERVICE} -a {KEYCHAIN_ACCOUNT} -w {}\n",
                        &*hex
                    ));
                    let _ = stdin.write_all(cmd.as_bytes());
                }
                if let Ok(status) = child.wait() {
                    return status.success();
                }
            }
        }

        #[cfg(target_os = "linux")]
        {
            if let Ok(mut child) = std::process::Command::new("secret-tool")
                .args([
                    "store",
                    "--label=soli-lume Vault Master Key",
                    "service",
                    KEYCHAIN_SERVICE,
                    "account",
                    KEYCHAIN_ACCOUNT,
                ])
                .stdin(std::process::Stdio::piped())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()
            {
                if let Some(mut stdin) = child.stdin.take() {
                    use std::io::Write;
                    let _ = stdin.write_all(hex.as_bytes());
                }
                if let Ok(status) = child.wait() {
                    return status.success();
                }
            }
        }

        #[cfg(target_os = "windows")]
        {
            if let Some(local_app) = dirs::data_local_dir() {
                let dir = local_app.join("soli-lume");
                let _ = std::fs::create_dir_all(&dir);
                let dpapi_file = dir.join("vault.key.dpapi");
                let script = "$raw=[Text.Encoding]::UTF8.GetBytes([Console]::In.ReadToEnd().Trim());\
                    $enc=[System.Security.Cryptography.ProtectedData]::Protect($raw,$null,'CurrentUser');\
                    [Convert]::ToBase64String($enc)";
                if let Ok(mut child) = std::process::Command::new("powershell")
                    .args(["-NoProfile", "-NonInteractive", "-Command", script])
                    .stdin(std::process::Stdio::piped())
                    .stdout(std::process::Stdio::piped())
                    .spawn()
                {
                    if let Some(mut stdin) = child.stdin.take() {
                        use std::io::Write;
                        let _ = stdin.write_all(hex.as_bytes());
                    }
                    if let Ok(out) = child.wait_with_output() {
                        if out.status.success() {
                            let b64 = String::from_utf8_lossy(&out.stdout);
                            return std::fs::write(dpapi_file, b64.trim()).is_ok();
                        }
                    }
                }
            }
        }

        false
    }

    /// 本地 `0600` 密钥文件降级路径（位于同目录下 `.vault.key`）
    fn fallback_keyfile_path(vault_path: &Path) -> PathBuf {
        vault_path
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join(".vault.key")
    }

    fn read_fallback_keyfile(vault_path: &Path) -> Option<Zeroizing<[u8; 32]>> {
        let kf = Self::fallback_keyfile_path(vault_path);
        let raw = std::fs::read_to_string(kf).ok()?;
        let text = Zeroizing::new(raw);
        Self::decode_hex_key(&text)
    }

    fn write_fallback_keyfile(vault_path: &Path, key: &[u8; 32]) -> bool {
        let kf = Self::fallback_keyfile_path(vault_path);
        if let Some(parent) = kf.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let hex = Self::encode_hex_key(key);
        if std::fs::write(&kf, hex.as_bytes()).is_err() {
            return false;
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&kf, std::fs::Permissions::from_mode(0o600));
        }
        true
    }

    /// 解析或初始化主密钥：OS Keychain -> 本地 0600 随机密钥文件 -> 机器特征兜底
    fn resolve_or_create_master_key(vault_path: &Path) -> Zeroizing<[u8; 32]> {
        let mut guard = cached_master_key()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if let Some(ref k) = *guard {
            return k.clone();
        }

        let key = if let Some(k) = Self::read_os_keychain() {
            k
        } else if let Some(k) = Self::read_fallback_keyfile(vault_path) {
            // 若 Keychain 可用则自动迁移上去
            if Self::write_os_keychain(&k) {
                let _ = std::fs::remove_file(Self::fallback_keyfile_path(vault_path));
            }
            k
        } else if let Ok(new_key) = Self::generate_random_key() {
            if !Self::write_os_keychain(&new_key) {
                tracing::warn!("操作系统 Keychain 不可用，凭证主密钥已降级保存至受限权限密钥文件");
                let _ = Self::write_fallback_keyfile(vault_path, &new_key);
            }
            new_key
        } else {
            Self::derive_machine_key()
        };

        *guard = Some(key.clone());
        key
    }

    /// 旧版流式异或解密 (向后兼容 v1.0/v1.1)
    fn legacy_xor_cipher(data: &[u8], key: &[u8; 32]) -> Zeroizing<Vec<u8>> {
        let out: Vec<u8> = data
            .iter()
            .enumerate()
            .map(|(i, &b)| b ^ key[i % key.len()] ^ ((i & 0xFF) as u8))
            .collect();
        Zeroizing::new(out)
    }

    /// 使用 AES-256-GCM 加密数据
    fn encrypt_aes256_gcm_with_magic(
        magic: &[u8; 4],
        plain_bytes: &[u8],
        key_bytes: &[u8; 32],
    ) -> Result<Vec<u8>, std::io::Error> {
        let unbound_key = UnboundKey::new(&AES_256_GCM, key_bytes)
            .map_err(|_| std::io::Error::other("AES-256 key init failed"))?;
        let key = LessSafeKey::new(unbound_key);

        let rng = SystemRandom::new();
        let mut nonce_bytes = [0u8; NONCE_LEN];
        rng.fill(&mut nonce_bytes)
            .map_err(|_| std::io::Error::other("Failed to generate random nonce"))?;

        let nonce = Nonce::try_assume_unique_for_key(&nonce_bytes)
            .map_err(|_| std::io::Error::other("Invalid nonce"))?;

        let mut in_out = plain_bytes.to_vec();
        key.seal_in_place_append_tag(nonce, ring::aead::Aad::empty(), &mut in_out)
            .map_err(|_| std::io::Error::other("AES-GCM encryption failed"))?;

        // 组装格式: MAGIC (4B) + Nonce (12B) + Ciphertext & Tag
        let mut result = Vec::with_capacity(4 + NONCE_LEN + in_out.len());
        result.extend_from_slice(magic);
        result.extend_from_slice(&nonce_bytes);
        result.extend_from_slice(&in_out);

        Ok(result)
    }

    /// 使用 AES-256-GCM 解密数据
    fn decrypt_aes256_gcm(
        encrypted: &[u8],
        key_bytes: &[u8; 32],
    ) -> Result<Zeroizing<Vec<u8>>, std::io::Error> {
        if encrypted.len() < 4 + NONCE_LEN + 16 {
            return Err(std::io::Error::new(
                std::io::ErrorKind::UnexpectedEof,
                "Vault payload too short",
            ));
        }

        let nonce_bytes = &encrypted[4..4 + NONCE_LEN];
        let mut in_out = encrypted[4 + NONCE_LEN..].to_vec();

        let unbound_key = UnboundKey::new(&AES_256_GCM, key_bytes)
            .map_err(|_| std::io::Error::other("AES-256 key init failed"))?;
        let key = LessSafeKey::new(unbound_key);

        let nonce = Nonce::try_assume_unique_for_key(nonce_bytes)
            .map_err(|_| std::io::Error::other("Invalid nonce"))?;

        let decrypted = key
            .open_in_place(nonce, ring::aead::Aad::empty(), &mut in_out)
            .map_err(|_| {
                std::io::Error::new(
                    std::io::ErrorKind::InvalidData,
                    "AES-GCM decryption / authentication failed",
                )
            })?;

        Ok(Zeroizing::new(decrypted.to_vec()))
    }

    /// 从受保护的文件中加载金库（依次兼容 DRA3 Keychain -> DRA2 机器密钥 -> 旧版 XOR）
    pub async fn load(path: &Path) -> Self {
        if !path.exists() {
            return Self::default();
        }

        if let Ok(raw_bytes) = tokio::fs::read(path).await {
            if raw_bytes.starts_with(VAULT_MAGIC_V3) {
                let path_owned = path.to_path_buf();
                if let Ok(master_key) = tokio::task::spawn_blocking(move || {
                    Self::resolve_or_create_master_key(&path_owned)
                })
                .await
                {
                    if let Ok(decrypted) = Self::decrypt_aes256_gcm(&raw_bytes, &master_key) {
                        if let Ok(entries) =
                            serde_json::from_slice::<HashMap<String, String>>(&decrypted)
                        {
                            return Self { entries };
                        }
                    }
                }
            }

            let machine_key = Self::derive_machine_key();

            if raw_bytes.starts_with(VAULT_MAGIC_V2) {
                if let Ok(decrypted) = Self::decrypt_aes256_gcm(&raw_bytes, &machine_key) {
                    if let Ok(entries) =
                        serde_json::from_slice::<HashMap<String, String>>(&decrypted)
                    {
                        return Self { entries };
                    }
                }
            }

            let decrypted = Self::legacy_xor_cipher(&raw_bytes, &machine_key);
            if let Ok(entries) = serde_json::from_slice::<HashMap<String, String>>(&decrypted) {
                return Self { entries };
            }
        }

        Self::default()
    }

    /// 保存金库到磁盘（统一升级为 `DRA3` + Keychain/受限随机主密钥 AES-256-GCM）
    pub async fn save(&self, path: &Path) -> Result<(), std::io::Error> {
        if let Some(parent) = path.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }

        let path_owned = path.to_path_buf();
        let key =
            tokio::task::spawn_blocking(move || Self::resolve_or_create_master_key(&path_owned))
                .await
                .map_err(|e| std::io::Error::other(format!("vault key task join error: {e}")))?;
        let plain_bytes = Zeroizing::new(
            serde_json::to_vec(&self.entries)
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?,
        );

        let encrypted = Self::encrypt_aes256_gcm_with_magic(VAULT_MAGIC_V3, &plain_bytes, &key)?;

        tokio::fs::write(path, encrypted).await?;

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let perm = std::fs::Permissions::from_mode(0o600);
            let _ = tokio::fs::set_permissions(path, perm).await;
        }

        Ok(())
    }

    /// 获取凭证
    pub fn get(&self, key: &str) -> Option<&String> {
        self.entries.get(key)
    }

    /// 设置凭证
    pub fn set(&mut self, key: impl Into<String>, value: impl Into<String>) {
        let v = value.into();
        if v.trim().is_empty() {
            self.entries.remove(&key.into());
        } else {
            self.entries.insert(key.into(), v);
        }
    }

    /// 移除凭证
    pub fn remove(&mut self, key: &str) -> Option<String> {
        self.entries.remove(key)
    }

    /// 获取全部条目副本
    pub fn entries(&self) -> HashMap<String, String> {
        self.entries.clone()
    }

    /// 默认金库存储路径 (例如 `app_data_dir/credentials.vault`)
    pub fn default_vault_path(app_data_dir: &Path) -> PathBuf {
        app_data_dir.join("credentials.vault")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_mask_secret_and_detection() {
        assert_eq!(mask_secret(""), "");
        assert_eq!(mask_secret("short"), "********");
        assert_eq!(mask_secret("sk-proj-1234567890abcdef"), "sk-****cdef");
        assert!(is_masked_secret("********"));
        assert!(is_masked_secret("sk-****cdef"));
        assert!(!is_masked_secret("sk-proj-1234567890abcdef"));
    }

    #[tokio::test]
    async fn test_vault_roundtrip_aes_gcm_v3() {
        let tmp_dir = std::env::temp_dir().join(format!("test_vault_v3_{}", uuid_v4_simple()));
        let tmp = tmp_dir.join("credentials.vault");
        let mut vault = CredentialVault::default();
        vault.set("openai_api_key", "sk-proj-1234567890abcdef");
        vault.set("claude_api_key", "sk-ant-0987654321fedcba");

        vault.save(&tmp).await.expect("save vault");

        let disk_bytes = tokio::fs::read(&tmp).await.expect("read vault");
        assert!(disk_bytes.starts_with(b"DRA3"));
        let disk_str = String::from_utf8_lossy(&disk_bytes);
        assert!(!disk_str.contains("sk-proj-1234567890abcdef"));
        assert!(!disk_str.contains("sk-ant-0987654321fedcba"));

        let loaded = CredentialVault::load(&tmp).await;
        assert_eq!(
            loaded.get("openai_api_key").map(|s| s.as_str()),
            Some("sk-proj-1234567890abcdef")
        );
        assert_eq!(
            loaded.get("claude_api_key").map(|s| s.as_str()),
            Some("sk-ant-0987654321fedcba")
        );

        let _ = tokio::fs::remove_dir_all(&tmp_dir).await;
    }

    #[tokio::test]
    async fn test_vault_legacy_v2_and_xor_upgrade() {
        let tmp_dir = std::env::temp_dir().join(format!("test_vault_legacy_{}", uuid_v4_simple()));
        tokio::fs::create_dir_all(&tmp_dir).await.unwrap();
        let tmp = tmp_dir.join("credentials.vault");
        let key = CredentialVault::derive_machine_key();

        // 1. 构造旧版 XOR 密文
        let mut legacy_map = HashMap::new();
        legacy_map.insert("legacy_key".to_string(), "legacy_secret_value".to_string());
        let plain = serde_json::to_vec(&legacy_map).unwrap();
        let legacy_cipher = CredentialVault::legacy_xor_cipher(&plain, &key);
        tokio::fs::write(&tmp, legacy_cipher).await.unwrap();

        let loaded = CredentialVault::load(&tmp).await;
        assert_eq!(
            loaded.get("legacy_key").map(|s| s.as_str()),
            Some("legacy_secret_value")
        );

        // 2. 保存自动平滑升级为 DRA3
        loaded.save(&tmp).await.unwrap();
        let disk_bytes = tokio::fs::read(&tmp).await.unwrap();
        assert!(disk_bytes.starts_with(b"DRA3"));

        // 3. 验证旧版 DRA2 仍能正常加载
        let v2_cipher =
            CredentialVault::encrypt_aes256_gcm_with_magic(VAULT_MAGIC_V2, &plain, &key).unwrap();
        tokio::fs::write(&tmp, v2_cipher).await.unwrap();
        let loaded_v2 = CredentialVault::load(&tmp).await;
        assert_eq!(
            loaded_v2.get("legacy_key").map(|s| s.as_str()),
            Some("legacy_secret_value")
        );

        let _ = tokio::fs::remove_dir_all(&tmp_dir).await;
    }

    fn uuid_v4_simple() -> u64 {
        use std::time::{SystemTime, UNIX_EPOCH};
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos() as u64
    }
}
