//! soli-lume-core::tools · 跨平台外部工具链（FFmpeg / FFprobe / Whisper）路径探测与托管注册
//!
//! 统一收口 `AppData/tools/bin` 托管目录、系统 `PATH`、Sidecar 与常见包管理目录探测逻辑，
//! 供 `soli-lume-detect`、`soli-lume-subtitle` 与宿主命令层共享，消除重复的 `which` 实现。

use std::path::{Path, PathBuf};
use std::sync::{OnceLock, RwLock};

static EXTRA_BIN_DIRS: OnceLock<RwLock<Vec<PathBuf>>> = OnceLock::new();

fn extra_dirs_lock() -> &'static RwLock<Vec<PathBuf>> {
    EXTRA_BIN_DIRS.get_or_init(|| RwLock::new(Vec::new()))
}

/// 在应用启动阶段注册 Tauri `app_data_dir()/tools/bin` 等托管工具目录
pub fn register_tool_bin_dir(dir: PathBuf) {
    if let Ok(mut guard) = extra_dirs_lock().write() {
        if !guard.contains(&dir) {
            guard.insert(0, dir);
        }
    }
}

/// 返回所有托管二进制工具目录（按优先级排列）
pub fn managed_tool_bin_dirs() -> Vec<PathBuf> {
    let mut dirs_out = Vec::new();
    if let Ok(guard) = extra_dirs_lock().read() {
        dirs_out.extend(guard.iter().cloned());
    }
    if let Some(local_data) = dirs::data_local_dir() {
        for app_id in ["com.soli-lume.desktop", "soli-lume"] {
            let candidate = local_data.join(app_id).join("tools").join("bin");
            if !dirs_out.contains(&candidate) {
                dirs_out.push(candidate);
            }
        }
    }
    dirs_out
}

/// 返回托管 Whisper 模型存放目录列表（`<tools>/models`）
pub fn managed_tool_model_dirs() -> Vec<PathBuf> {
    let mut dirs_out = Vec::new();
    for bin_dir in managed_tool_bin_dirs() {
        if let Some(tools_root) = bin_dir.parent() {
            let models = tools_root.join("models");
            if !dirs_out.contains(&models) {
                dirs_out.push(models);
            }
        }
    }
    dirs_out
}

fn candidate_bin_names(bin: &str) -> Vec<String> {
    if cfg!(target_os = "windows") && !bin.ends_with(".exe") {
        vec![format!("{bin}.exe"), bin.to_string()]
    } else {
        vec![bin.to_string()]
    }
}

fn find_in_dir(dir: &Path, bin_names: &[String]) -> Option<PathBuf> {
    for name in bin_names {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

/// 解析外部二进制可执行文件路径，并标注是否位于应用托管目录
pub fn resolve_binary_origin(bin: &str) -> Option<(PathBuf, bool)> {
    let names = candidate_bin_names(bin);

    // 1. 优先命中 AppData 托管工具目录（轻安装包用户一键下载落盘位置）
    for dir in managed_tool_bin_dirs() {
        if let Some(hit) = find_in_dir(&dir, &names) {
            return Some((hit, true));
        }
    }

    // 2. 系统 PATH
    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            if let Some(hit) = find_in_dir(&dir, &names) {
                return Some((hit, false));
            }
        }
    }

    // 3. 当前可执行文件同级目录 / macOS Bundle Resources/bin
    if let Ok(current_exe) = std::env::current_exe() {
        if let Some(parent) = current_exe.parent() {
            if let Some(hit) = find_in_dir(parent, &names) {
                return Some((hit, false));
            }
            if let Some(hit) = find_in_dir(&parent.join("../Resources/bin"), &names) {
                return Some((hit, false));
            }
        }
    }

    // 4. 各平台常见包管理器 / 默认安装目录兜底
    #[cfg(target_os = "macos")]
    {
        for dir_str in [
            "/opt/homebrew/bin",
            "/usr/local/bin",
            "/usr/bin",
            "/bin",
            "/opt/local/bin",
        ] {
            if let Some(hit) = find_in_dir(Path::new(dir_str), &names) {
                return Some((hit, false));
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
            let base_dir = PathBuf::from(local_app_data).join("ffmpeg").join("bin");
            if let Some(hit) = find_in_dir(&base_dir, &names) {
                return Some((hit, false));
            }
        }
        if let Some(hit) = find_in_dir(Path::new(r"C:\ffmpeg\bin"), &names) {
            return Some((hit, false));
        }
    }

    #[cfg(target_os = "linux")]
    {
        for dir_str in ["/usr/bin", "/usr/local/bin", "/bin", "/snap/bin"] {
            if let Some(hit) = find_in_dir(Path::new(dir_str), &names) {
                return Some((hit, false));
            }
        }
    }

    None
}

/// 解析外部二进制可执行文件路径
pub fn resolve_binary(bin: &str) -> Option<PathBuf> {
    resolve_binary_origin(bin).map(|(p, _)| p)
}

/// 在托管模型目录中发现可用的 Whisper GGML 模型（优先 base / small / tiny）
pub fn resolve_default_whisper_model() -> Option<PathBuf> {
    let preferred = [
        "ggml-base.bin",
        "ggml-base-q5_1.bin",
        "ggml-small.bin",
        "ggml-tiny.bin",
    ];
    for model_dir in managed_tool_model_dirs() {
        for name in preferred {
            let p = model_dir.join(name);
            if p.is_file() {
                return Some(p);
            }
        }
        if let Ok(entries) = std::fs::read_dir(&model_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file() && p.extension().and_then(|e| e.to_str()) == Some("bin") {
                    return Some(p);
                }
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_register_and_resolve_managed_binary_and_model() {
        let root = std::env::temp_dir().join(format!(
            "soli_lume_tools_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        let bin_dir = root.join("bin");
        let model_dir = root.join("models");
        std::fs::create_dir_all(&bin_dir).unwrap();
        std::fs::create_dir_all(&model_dir).unwrap();

        let fake_bin_name = if cfg!(target_os = "windows") {
            "soli-lume-fake-tool.exe"
        } else {
            "soli-lume-fake-tool"
        };
        let fake_bin = bin_dir.join(fake_bin_name);
        std::fs::write(&fake_bin, b"ok").unwrap();

        let fake_model = model_dir.join("ggml-base.bin");
        std::fs::write(&fake_model, b"model").unwrap();

        register_tool_bin_dir(bin_dir.clone());

        let resolved = resolve_binary_origin("soli-lume-fake-tool").expect("should find tool");
        assert_eq!(resolved.0, fake_bin);
        assert!(resolved.1, "should mark registered dir as managed");

        assert!(managed_tool_model_dirs().contains(&model_dir));
        assert!(resolve_default_whisper_model().is_some());

        let _ = std::fs::remove_dir_all(&root);
    }
}
