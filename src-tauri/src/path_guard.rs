//! dramaxis src-tauri · 统一路径安全边界守卫与 Tauri AssetProtocol 动态授权 (P1-4)

use std::path::{Component, Path, PathBuf};

use dramaxis_core::error::DramaxisError;
use tauri::Manager;

/// 检查路径中是否包含可疑字符或 `..` 目录穿越段
fn reject_traversal_and_control(path: &Path) -> Result<(), DramaxisError> {
    let raw = path.to_string_lossy();
    if raw.trim().is_empty() {
        return Err(DramaxisError::InvalidInput("路径不能为空".into()));
    }
    if raw.chars().any(|c| c == '\0' || c.is_control()) {
        return Err(DramaxisError::InvalidInput("路径包含非法控制字符".into()));
    }
    for comp in path.components() {
        if matches!(comp, Component::ParentDir) {
            return Err(DramaxisError::InvalidInput(format!(
                "安全策略拒绝包含 `..` 穿越段的路径: {raw}"
            )));
        }
    }
    Ok(())
}

/// 判断规范化路径是否指向系统敏感目录或高危凭据文件
fn is_forbidden_system_or_secret_path(canon: &Path) -> bool {
    let lower = canon.to_string_lossy().to_lowercase();
    let file_name = canon
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();

    // 禁止读取金库私钥与常见凭据目录
    if file_name == "credentials.vault"
        || file_name == ".vault.key"
        || file_name == "vault.key.dpapi"
        || lower.contains("/.ssh/")
        || lower.contains("\\.ssh\\")
        || lower.contains("/.gnupg/")
        || lower.contains("\\.gnupg\\")
    {
        return true;
    }

    if canon.parent().is_none() {
        return true;
    }

    #[cfg(any(target_os = "macos", target_os = "linux"))]
    {
        let prefixes = [
            "/system",
            "/etc",
            "/sbin",
            "/usr/sbin",
            "/bin",
            "/private/etc",
            "/var/db",
        ];
        if prefixes
            .iter()
            .any(|p| lower == *p || lower.starts_with(&format!("{p}/")))
        {
            return true;
        }
    }

    #[cfg(target_os = "windows")]
    {
        let prefixes = [
            "c:\\windows",
            "c:\\program files",
            "c:\\program files (x86)",
        ];
        if prefixes
            .iter()
            .any(|p| lower == *p || lower.starts_with(&format!("{p}\\")))
        {
            return true;
        }
    }

    false
}

/// 校验并规范化可读媒体/工程文件输入路径
pub fn ensure_readable_file(path: &Path) -> Result<PathBuf, DramaxisError> {
    reject_traversal_and_control(path)?;
    if !path.exists() {
        return Err(DramaxisError::InvalidInput(format!(
            "目标文件不存在: {}",
            path.display()
        )));
    }
    let canon = path
        .canonicalize()
        .map_err(|e| DramaxisError::Io(format!("规范化路径失败: {e}")))?;
    if !canon.is_file() {
        return Err(DramaxisError::InvalidInput(format!(
            "目标路径不是有效文件: {}",
            canon.display()
        )));
    }
    if is_forbidden_system_or_secret_path(&canon) {
        return Err(DramaxisError::InvalidInput(format!(
            "安全策略拒绝访问受保护的系统或凭据路径: {}",
            canon.display()
        )));
    }
    Ok(canon)
}

/// 校验并规范化可读目录路径
pub fn ensure_readable_dir(path: &Path) -> Result<PathBuf, DramaxisError> {
    reject_traversal_and_control(path)?;
    if !path.exists() {
        return Err(DramaxisError::InvalidInput(format!(
            "目标目录不存在: {}",
            path.display()
        )));
    }
    let canon = path
        .canonicalize()
        .map_err(|e| DramaxisError::Io(format!("规范化目录路径失败: {e}")))?;
    if !canon.is_dir() {
        return Err(DramaxisError::InvalidInput(format!(
            "目标路径不是有效目录: {}",
            canon.display()
        )));
    }
    if is_forbidden_system_or_secret_path(&canon) {
        return Err(DramaxisError::InvalidInput(format!(
            "安全策略拒绝扫描系统受保护目录: {}",
            canon.display()
        )));
    }
    Ok(canon)
}

/// 校验可写导出/保存目标路径（拦截系统目录与符号链接穿越）
pub fn ensure_writable_target(path: &Path) -> Result<PathBuf, DramaxisError> {
    reject_traversal_and_control(path)?;

    // 寻找最近已存在的祖先目录进行规范化校验
    let mut probe = path.to_path_buf();
    let mut suffix_parts = Vec::new();
    while !probe.exists() {
        let Some(name) = probe.file_name().map(ToOwned::to_owned) else {
            break;
        };
        suffix_parts.push(name);
        if !probe.pop() {
            break;
        }
    }

    let mut resolved = if probe.exists() {
        probe
            .canonicalize()
            .map_err(|e| DramaxisError::Io(format!("校验输出祖先目录失败: {e}")))?
    } else {
        path.to_path_buf()
    };

    for part in suffix_parts.into_iter().rev() {
        resolved.push(part);
    }

    if is_forbidden_system_or_secret_path(&resolved) {
        return Err(DramaxisError::InvalidInput(format!(
            "安全策略拒绝写入受保护的系统或凭据路径: {}",
            resolved.display()
        )));
    }

    Ok(resolved)
}

/// 动态为已验证的用户媒体文件授权 Webview `asset://` 协议读取权限
pub fn allow_asset_file(app: &tauri::AppHandle, path: &Path) {
    if let Ok(canon) = ensure_readable_file(path) {
        let _ = app.asset_protocol_scope().allow_file(&canon);
    }
}

/// 动态为已验证的素材目录或工程包目录授权 Webview `asset://` 协议读取权限
pub fn allow_asset_dir(app: &tauri::AppHandle, dir: &Path, recursive: bool) {
    if let Ok(canon) = ensure_readable_dir(dir) {
        let _ = app
            .asset_protocol_scope()
            .allow_directory(&canon, recursive);
    }
}

/// 为工程内所有媒体文件、配音、配乐及环境音效统一授予 Webview `asset://` 读取权限
pub fn authorize_project_media(
    app: &tauri::AppHandle,
    project: &dramaxis_core::domain::Project,
) {
    for media in &project.media_files {
        allow_asset_file(app, &media.path);
    }
    if let Some(ref ws) = project.settings.workshop {
        if let Some(ref voice) = ws.voice_audio_path {
            allow_asset_file(app, Path::new(voice));
        }
        if let Some(ref bgm) = ws.bgm_path {
            allow_asset_file(app, Path::new(bgm));
        }
        if let Some(ref ambient) = ws.ambient_path {
            allow_asset_file(app, Path::new(ambient));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_traversal_and_secret_paths() {
        assert!(ensure_writable_target(Path::new("/tmp/../../etc/passwd")).is_err());
        assert!(ensure_writable_target(Path::new("")).is_err());
        assert!(ensure_writable_target(Path::new("/tmp/credentials.vault")).is_err());

        let valid = ensure_writable_target(Path::new("/tmp/dramaxis_safe_out.mp4"));
        assert!(valid.is_ok());
    }

    #[test]
    fn ensures_readable_file_and_dir_boundaries() {
        let dir = std::env::temp_dir().join(format!(
            "dramaxis_path_guard_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let sample = dir.join("clip.mp4");
        std::fs::write(&sample, b"mp4").unwrap();
        let vault = dir.join("credentials.vault");
        std::fs::write(&vault, b"DRA3").unwrap();

        assert!(ensure_readable_file(&sample).is_ok());
        assert!(ensure_readable_dir(&dir).is_ok());
        assert!(ensure_readable_file(&dir).is_err());
        assert!(ensure_readable_file(&vault).is_err());
        assert!(ensure_readable_file(&dir.join("missing.mp4")).is_err());
        assert!(ensure_readable_file(Path::new("../etc/passwd")).is_err());

        let _ = std::fs::remove_dir_all(&dir);
    }
}
