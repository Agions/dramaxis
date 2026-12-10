//! src-tauri 命令 · app 元信息 + 系统探测

use std::sync::atomic::{AtomicBool, Ordering};

use chrono::{DateTime, Utc};
use soli_lume_core::AppContext;
use soli_lume_detect::Ffmpeg;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

static MAIN_REVEALED: AtomicBool = AtomicBool::new(false);

/// 幂等显示主窗口并关闭 Splash 启动窗（冷启动零白屏切换）
pub fn reveal_main_window(app: &AppHandle) {
    if MAIN_REVEALED.swap(true, Ordering::SeqCst) {
        return;
    }
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.show();
        let _ = main.set_focus();
    }
    if let Some(splash) = app.get_webview_window("splash") {
        let _ = splash.close();
    }
}

/// 前端首屏挂载完成后通知 Rust 展示主窗口并关闭 Splash
#[tauri::command]
pub async fn app_ready(app: AppHandle) {
    reveal_main_window(&app);
}

/// 返回 AppContext 中的 semver 版本 (字符串格式)
#[tauri::command]
pub fn app_version(state: State<'_, AppContext>) -> String {
    state.version.to_string()
}

/// 返回 AppContext 中记录的进程启动时间 (ISO 8601)
#[tauri::command]
pub fn app_started_at(state: State<'_, AppContext>) -> Result<DateTime<Utc>, String> {
    Ok(state.started_at)
}

/// 系统探测 (ffmpeg 可用性 + 版本)
#[tauri::command]
pub async fn app_system_info() -> SystemInfo {
    let ffmpeg_available = Ffmpeg::is_available();
    let ffmpeg_version = if ffmpeg_available {
        probe_ffmpeg_version().await
    } else {
        None
    };
    SystemInfo {
        ffmpeg_available,
        ffmpeg_version,
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub ffmpeg_available: bool,
    pub ffmpeg_version: Option<String>,
}

/// 调用发现的 ffmpeg -version 并提取第一行 (用于 UI 显示)
async fn probe_ffmpeg_version() -> Option<String> {
    use tokio::process::Command;
    let bin = Ffmpeg::discover()
        .map(|f| f.ffmpeg_bin)
        .unwrap_or_else(|_| std::path::PathBuf::from("ffmpeg"));
    let out = Command::new(bin).arg("-version").output().await.ok()?;
    if !out.status.success() {
        return None;
    }
    let s = String::from_utf8_lossy(&out.stdout);
    s.lines().next().map(|l| l.to_string())
}
