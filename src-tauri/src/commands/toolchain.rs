//! src-tauri 命令 · toolchain 托管工具链探测与一键下载器 (FFmpeg / Whisper-CLI / Whisper 模型)
//!
//! 为轻量安装包架构提供首次启动及设置页按需安装能力：
//! - 统一将外部二进制与离线模型托管安装至 `<app_data_dir>/tools/{bin,models}`
//! - 通过 `dramaxis_core::tools::register_tool_bin_dir` 自动接入全局发现链，无需修改系统 PATH
//! - 下载流支持 `toolchain://progress` 进度推送、`CancelToken` 即时中止、自定义镜像 URL 覆盖

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use futures::StreamExt;
use serde::{Deserialize, Serialize};
use tauri::{Manager, State};
use tokio::io::AsyncWriteExt;
use tokio::sync::Mutex;
use uuid::Uuid;

use dramaxis_core::error::DramaxisError;
use dramaxis_core::services::ConfigService;
use dramaxis_core::tools::{
    register_tool_bin_dir, resolve_binary_origin, resolve_default_whisper_model,
};
use dramaxis_core::{AppContext, CancelToken};

use crate::commands::settings::persist_snapshot;

/// 可由工具链管理器托管安装的组件类别
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum ToolchainComponent {
    Ffmpeg,
    WhisperCli,
    WhisperModel,
}

impl ToolchainComponent {
    fn key(self) -> &'static str {
        match self {
            Self::Ffmpeg => "ffmpeg",
            Self::WhisperCli => "whisper_cli",
            Self::WhisperModel => "whisper_model",
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Ffmpeg => "FFmpeg + FFprobe",
            Self::WhisperCli => "Whisper.cpp CLI",
            Self::WhisperModel => "Whisper Base 离线模型",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolEntryStatus {
    pub ready: bool,
    pub managed: bool,
    pub path: Option<String>,
    pub version: Option<String>,
    pub size_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolchainUrls {
    pub ffmpeg: String,
    pub whisper_cli: String,
    pub whisper_model: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolchainStatus {
    pub platform: String,
    pub tools_dir: String,
    pub ffmpeg: ToolEntryStatus,
    pub ffprobe: ToolEntryStatus,
    pub whisper_cli: ToolEntryStatus,
    pub whisper_model: ToolEntryStatus,
    pub recommended_urls: ToolchainUrls,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolchainProgressEvent {
    pub component: ToolchainComponent,
    pub phase: String,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: Option<u8>,
    pub message: String,
}

/// 运行期工具下载并发保护与取消令牌池
#[derive(Debug, Default)]
pub struct ToolchainState {
    active: Arc<Mutex<HashMap<String, CancelToken>>>,
}

impl ToolchainState {
    pub fn new() -> Self {
        Self::default()
    }
}

pub fn current_platform_tag() -> &'static str {
    if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        "macos-arm64"
    } else if cfg!(all(target_os = "macos", target_arch = "x86_64")) {
        "macos-x64"
    } else if cfg!(target_os = "windows") {
        "windows-x64"
    } else {
        "linux-x64"
    }
}

pub fn default_download_url(component: ToolchainComponent) -> &'static str {
    match component {
        ToolchainComponent::Ffmpeg => {
            if cfg!(target_os = "macos") {
                "https://evermeet.cx/ffmpeg/getrelease/zip"
            } else if cfg!(target_os = "windows") {
                "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"
            } else {
                "https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz"
            }
        }
        ToolchainComponent::WhisperCli => {
            if cfg!(target_os = "windows") {
                "https://github.com/ggml-org/whisper.cpp/releases/latest/download/whisper-bin-x64.zip"
            } else {
                "https://github.com/ggml-org/whisper.cpp/releases/latest"
            }
        }
        ToolchainComponent::WhisperModel => {
            "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin"
        }
    }
}

fn app_tools_root(app: &tauri::AppHandle) -> Result<PathBuf, DramaxisError> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| DramaxisError::Io(format!("无法获取 app data 目录: {e}")))?;
    Ok(base.join("tools"))
}

async fn probe_first_line(bin_path: &Path, arg: &str) -> Option<String> {
    let out = tokio::process::Command::new(bin_path)
        .arg(arg)
        .output()
        .await
        .ok()?;
    if !out.status.success() && out.stdout.is_empty() {
        return None;
    }
    let s = String::from_utf8_lossy(&out.stdout);
    s.lines().next().map(|l| l.trim().to_string())
}

async fn probe_binary_status(bin_name: &str, version_arg: Option<&str>) -> ToolEntryStatus {
    let Some((path, managed)) = resolve_binary_origin(bin_name) else {
        return ToolEntryStatus {
            ready: false,
            managed: false,
            path: None,
            version: None,
            size_bytes: None,
        };
    };
    let size_bytes = tokio::fs::metadata(&path).await.ok().map(|m| m.len());
    let version = if let Some(arg) = version_arg {
        probe_first_line(&path, arg).await
    } else {
        None
    };
    ToolEntryStatus {
        ready: true,
        managed,
        path: Some(path.to_string_lossy().into_owned()),
        version,
        size_bytes,
    }
}

async fn probe_whisper_model_status(app_ctx: &AppContext) -> ToolEntryStatus {
    let configured = if let Ok(svc) = app_ctx.service::<ConfigService>().await {
        svc.snapshot().await.asr_whisper_model_path
    } else {
        None
    };
    let resolved = configured
        .map(PathBuf::from)
        .filter(|p| p.is_file())
        .or_else(resolve_default_whisper_model);

    match resolved {
        Some(path) => {
            let managed = app_tools_dir_match(&path);
            let size_bytes = tokio::fs::metadata(&path).await.ok().map(|m| m.len());
            ToolEntryStatus {
                ready: true,
                managed,
                path: Some(path.to_string_lossy().into_owned()),
                version: path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .map(str::to_string),
                size_bytes,
            }
        }
        None => ToolEntryStatus {
            ready: false,
            managed: false,
            path: None,
            version: None,
            size_bytes: None,
        },
    }
}

fn app_tools_dir_match(path: &Path) -> bool {
    path.components()
        .any(|c| c.as_os_str() == std::ffi::OsStr::new("tools"))
}

/// 探测本机与 AppData 托管目录工具链就绪状态
#[tauri::command]
pub async fn toolchain_status(
    app: tauri::AppHandle,
    app_ctx: State<'_, AppContext>,
) -> Result<ToolchainStatus, DramaxisError> {
    let tools_dir = app_tools_root(&app)?;
    register_tool_bin_dir(tools_dir.join("bin"));

    let (ffmpeg, ffprobe, whisper_cli, whisper_model) = tokio::join!(
        probe_binary_status("ffmpeg", Some("-version")),
        probe_binary_status("ffprobe", Some("-version")),
        probe_binary_status("whisper-cli", None),
        probe_whisper_model_status(&app_ctx)
    );

    Ok(ToolchainStatus {
        platform: current_platform_tag().to_string(),
        tools_dir: tools_dir.to_string_lossy().into_owned(),
        ffmpeg,
        ffprobe,
        whisper_cli,
        whisper_model,
        recommended_urls: ToolchainUrls {
            ffmpeg: default_download_url(ToolchainComponent::Ffmpeg).to_string(),
            whisper_cli: default_download_url(ToolchainComponent::WhisperCli).to_string(),
            whisper_model: default_download_url(ToolchainComponent::WhisperModel).to_string(),
        },
    })
}

struct ProgressSink<'a> {
    app: &'a tauri::AppHandle,
    component: ToolchainComponent,
    channel: &'a tauri::ipc::Channel<ToolchainProgressEvent>,
}

impl ProgressSink<'_> {
    fn send(
        &self,
        phase: &str,
        downloaded_bytes: u64,
        total_bytes: Option<u64>,
        message: impl Into<String>,
    ) {
        let percent = total_bytes
            .and_then(|t| downloaded_bytes.saturating_mul(100).checked_div(t))
            .map(|p| p.min(100) as u8);
        let _ = self.channel.send(ToolchainProgressEvent {
            component: self.component,
            phase: phase.to_string(),
            downloaded_bytes,
            total_bytes,
            percent,
            message: message.into(),
        });
    }
}

fn validate_http_url(raw: &str) -> Result<reqwest::Url, DramaxisError> {
    let url = reqwest::Url::parse(raw.trim())
        .map_err(|e| DramaxisError::InvalidInput(format!("下载地址格式无效: {e}")))?;
    match url.scheme() {
        "https" | "http" => Ok(url),
        other => Err(DramaxisError::InvalidInput(format!(
            "仅支持 http/https 下载协议，不支持: {other}"
        ))),
    }
}

async fn stream_download_to_file(
    sink: &ProgressSink<'_>,
    url: &reqwest::Url,
    dest_file: &Path,
    cancel: &CancelToken,
) -> Result<u64, DramaxisError> {
    if let Some(parent) = dest_file.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| DramaxisError::Io(e.to_string()))?;
    }
    let part_file = dest_file.with_extension("part");
    let client = reqwest::Client::builder()
        .user_agent("Dramaxis/1.3.0")
        .build()
        .map_err(|e| DramaxisError::Updater(format!("初始化 HTTP 客户端失败: {e}")))?;

    let resp = tokio::select! {
        biased;
        _ = cancel.cancelled() => {
            return Err(DramaxisError::Updater("下载已被用户取消".into()));
        }
        r = client.get(url.clone()).send() => {
            r.map_err(|e| DramaxisError::Updater(format!("请求工具链失败: {e}")))?
        }
    };

    if !resp.status().is_success() {
        return Err(DramaxisError::Updater(format!(
            "下载服务器返回异常状态: HTTP {}",
            resp.status().as_u16()
        )));
    }

    let total = resp.content_length();
    let mut file = tokio::fs::File::create(&part_file)
        .await
        .map_err(|e| DramaxisError::Io(e.to_string()))?;
    let mut stream = resp.bytes_stream();
    let mut downloaded: u64 = 0;
    let mut last_reported_mb: u64 = 0;

    sink.send(
        "downloading",
        0,
        total,
        format!("正在下载 {}...", sink.component.label()),
    );

    loop {
        let next_chunk = tokio::select! {
            biased;
            _ = cancel.cancelled() => {
                let _ = file.flush().await;
                drop(file);
                let _ = tokio::fs::remove_file(&part_file).await;
                sink.send("cancelled", downloaded, total, "已取消下载");
                return Err(DramaxisError::Updater("下载已被用户取消".into()));
            }
            item = stream.next() => item,
        };

        let Some(chunk_res) = next_chunk else {
            break;
        };
        let chunk = match chunk_res {
            Ok(c) => c,
            Err(e) => {
                drop(file);
                let _ = tokio::fs::remove_file(&part_file).await;
                return Err(DramaxisError::Updater(format!("下载数据流中断: {e}")));
            }
        };

        file.write_all(&chunk)
            .await
            .map_err(|e| DramaxisError::Io(e.to_string()))?;
        downloaded = downloaded.saturating_add(chunk.len() as u64);

        let cur_mb = downloaded / (512 * 1024);
        if cur_mb > last_reported_mb || total.is_some_and(|t| downloaded >= t) {
            last_reported_mb = cur_mb;
            sink.send(
                "downloading",
                downloaded,
                total,
                format!("已下载 {:.1} MB", downloaded as f64 / (1024.0 * 1024.0)),
            );
        }
    }

    file.flush()
        .await
        .map_err(|e| DramaxisError::Io(e.to_string()))?;
    drop(file);

    tokio::fs::rename(&part_file, dest_file)
        .await
        .map_err(|e| DramaxisError::Io(format!("重命名下载文件失败: {e}")))?;

    Ok(downloaded)
}

async fn extract_archive(archive_path: &Path, stage_dir: &Path) -> Result<(), DramaxisError> {
    tokio::fs::create_dir_all(stage_dir)
        .await
        .map_err(|e| DramaxisError::Io(e.to_string()))?;

    let lower = archive_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    if lower.ends_with(".zip") {
        #[cfg(target_os = "windows")]
        let status = tokio::process::Command::new("tar.exe")
            .arg("-xf")
            .arg(archive_path)
            .arg("-C")
            .arg(stage_dir)
            .status()
            .await;
        #[cfg(not(target_os = "windows"))]
        let status = tokio::process::Command::new("unzip")
            .arg("-q")
            .arg("-o")
            .arg(archive_path)
            .arg("-d")
            .arg(stage_dir)
            .status()
            .await;

        let ok = status
            .map_err(|e| DramaxisError::Io(format!("调用 unzip 解压失败: {e}")))?
            .success();
        if !ok {
            return Err(DramaxisError::Updater(
                "ZIP 解压失败，请确认压缩包完整".into(),
            ));
        }
    } else if lower.ends_with(".tar.gz")
        || lower.ends_with(".tgz")
        || lower.ends_with(".tar.xz")
        || lower.ends_with(".tar")
    {
        let status = tokio::process::Command::new("tar")
            .arg("-xf")
            .arg(archive_path)
            .arg("-C")
            .arg(stage_dir)
            .status()
            .await
            .map_err(|e| DramaxisError::Io(format!("调用 tar 解压失败: {e}")))?;
        if !status.success() {
            return Err(DramaxisError::Updater(
                "归档解压失败，请确认文件完整".into(),
            ));
        }
    } else {
        return Err(DramaxisError::InvalidInput(
            "不支持的归档格式，请提供 .zip / .tar.gz / .tar.xz 或直接指向目标二进制".into(),
        ));
    }

    Ok(())
}

/// 在解压目录递归查找匹配的可执行文件名（按候选顺序匹配，跳过空文件与符号链接）
pub fn find_extracted_binaries(root: &Path, targets: &[&str]) -> Vec<(String, PathBuf)> {
    let mut found = Vec::new();
    let mut stack = vec![root.to_path_buf()];

    while let Some(dir) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(meta) = std::fs::symlink_metadata(&path) else {
                continue;
            };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.is_dir() {
                stack.push(path);
                continue;
            }
            if meta.is_file() && meta.len() > 0 {
                let fname = entry.file_name().to_string_lossy().into_owned();
                for &t in targets {
                    let expected = if cfg!(target_os = "windows") && !t.ends_with(".exe") {
                        format!("{t}.exe")
                    } else {
                        t.to_string()
                    };
                    if fname == expected && !found.iter().any(|(k, _)| k == t) {
                        found.push((t.to_string(), path.clone()));
                    }
                }
            }
        }
    }

    found
}

async fn finalize_executable(src: &Path, dest: &Path) -> Result<(), DramaxisError> {
    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| DramaxisError::Io(e.to_string()))?;
    }
    tokio::fs::copy(src, dest)
        .await
        .map_err(|e| DramaxisError::Io(format!("安装二进制失败: {e}")))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let perms = std::fs::Permissions::from_mode(0o755);
        tokio::fs::set_permissions(dest, perms)
            .await
            .map_err(|e| DramaxisError::Io(e.to_string()))?;
    }

    #[cfg(target_os = "macos")]
    {
        let _ = tokio::process::Command::new("xattr")
            .args(["-d", "com.apple.quarantine"])
            .arg(dest)
            .status()
            .await;
    }

    Ok(())
}

struct BundleInstallSpec<'a> {
    component: ToolchainComponent,
    url: &'a reqwest::Url,
    bin_dir: &'a Path,
    archive_file: &'a Path,
    stage_dir: &'a Path,
    target_names: &'a [&'a str],
}

async fn install_binary_bundle(
    sink: &ProgressSink<'_>,
    spec: BundleInstallSpec<'_>,
    cancel: &CancelToken,
) -> Result<Vec<PathBuf>, DramaxisError> {
    stream_download_to_file(sink, spec.url, spec.archive_file, cancel).await?;
    sink.send("extracting", 0, None, "正在解压并校验二进制...");

    extract_archive(spec.archive_file, spec.stage_dir).await?;
    let hits = find_extracted_binaries(spec.stage_dir, spec.target_names);
    if hits.is_empty() {
        return Err(DramaxisError::Updater(format!(
            "解压完成但未在压缩包内找到目标可执行文件 ({})",
            spec.target_names.join(", ")
        )));
    }

    let mut installed = Vec::new();
    for (canonical_name, src_path) in hits {
        let dest_name = match (spec.component, canonical_name.as_str()) {
            (ToolchainComponent::WhisperCli, "main" | "whisper-cpp") => {
                if cfg!(target_os = "windows") {
                    "whisper-cli.exe".to_string()
                } else {
                    "whisper-cli".to_string()
                }
            }
            _ => {
                if cfg!(target_os = "windows") && !canonical_name.ends_with(".exe") {
                    format!("{canonical_name}.exe")
                } else {
                    canonical_name
                }
            }
        };
        let dest = spec.bin_dir.join(dest_name);
        finalize_executable(&src_path, &dest).await?;
        installed.push(dest);
    }

    Ok(installed)
}

/// 一键下载并安装指定工具链组件到 `<app_data_dir>/tools`
#[tauri::command]
pub async fn toolchain_download(
    app: tauri::AppHandle,
    app_ctx: State<'_, AppContext>,
    state: State<'_, ToolchainState>,
    component: ToolchainComponent,
    custom_url: Option<String>,
    on_progress: tauri::ipc::Channel<ToolchainProgressEvent>,
) -> Result<ToolchainStatus, DramaxisError> {
    let key = component.key().to_string();
    let cancel = CancelToken::new();

    {
        let mut guard = state.active.lock().await;
        if guard.contains_key(&key) {
            return Err(DramaxisError::Pipeline(format!(
                "{} 正在下载中，请勿重复启动",
                component.label()
            )));
        }
        guard.insert(key.clone(), cancel.clone());
    }

    let sink = ProgressSink {
        app: &app,
        component,
        channel: &on_progress,
    };

    let result = run_download_install(&sink, &app_ctx, custom_url.as_deref(), &cancel).await;

    state.active.lock().await.remove(&key);

    if let Err(ref e) = result {
        sink.send("error", 0, None, e.to_string());
    }

    result?;
    toolchain_status(app, app_ctx).await
}

async fn run_download_install(
    sink: &ProgressSink<'_>,
    app_ctx: &AppContext,
    custom_url: Option<&str>,
    cancel: &CancelToken,
) -> Result<(), DramaxisError> {
    let app = sink.app;
    let component = sink.component;
    let tools_dir = app_tools_root(app)?;
    let bin_dir = tools_dir.join("bin");
    let model_dir = tools_dir.join("models");
    let dl_dir = tools_dir.join("downloads");
    let stage_dir = tools_dir.join("tmp").join(Uuid::new_v4().to_string());
    register_tool_bin_dir(bin_dir.clone());

    let raw_url = custom_url
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| default_download_url(component));
    let url = validate_http_url(raw_url)?;

    let install_res: Result<(), DramaxisError> = match component {
        ToolchainComponent::Ffmpeg => {
            let ext = if raw_url.ends_with(".tar.xz") {
                "ffmpeg.tar.xz"
            } else if raw_url.ends_with(".tar.gz") || raw_url.ends_with(".tgz") {
                "ffmpeg.tar.gz"
            } else {
                "ffmpeg.zip"
            };
            let installed = install_binary_bundle(
                sink,
                BundleInstallSpec {
                    component,
                    url: &url,
                    bin_dir: &bin_dir,
                    archive_file: &dl_dir.join(ext),
                    stage_dir: &stage_dir.join("ffmpeg"),
                    target_names: &["ffmpeg", "ffprobe"],
                },
                cancel,
            )
            .await?;

            // macOS evermeet 默认发布包把 ffprobe 单独打包，若未提供自定义地址且未安装 ffprobe 则自动补齐
            let has_ffprobe = installed
                .iter()
                .any(|p| p.file_stem().and_then(|s| s.to_str()) == Some("ffprobe"));
            if cfg!(target_os = "macos")
                && !has_ffprobe
                && custom_url.is_none_or(|u| u.trim().is_empty())
            {
                let ffprobe_url =
                    validate_http_url("https://evermeet.cx/ffmpeg/getrelease/ffprobe/zip")?;
                let _ = install_binary_bundle(
                    sink,
                    BundleInstallSpec {
                        component,
                        url: &ffprobe_url,
                        bin_dir: &bin_dir,
                        archive_file: &dl_dir.join("ffprobe.zip"),
                        stage_dir: &stage_dir.join("ffprobe"),
                        target_names: &["ffprobe"],
                    },
                    cancel,
                )
                .await?;
            }
            Ok(())
        }
        ToolchainComponent::WhisperCli => {
            if !url.path().ends_with(".zip")
                && !url.path().ends_with(".tar.gz")
                && !url.path().ends_with(".tgz")
                && !url.path().ends_with(".tar.xz")
            {
                return Err(DramaxisError::InvalidInput(
                    "当前平台暂无直链预编译 Whisper-CLI，请在高级选项输入预编译归档 URL 或使用系统包管理器安装 (brew install whisper-cpp)".into(),
                ));
            }
            let ext = if url.path().ends_with(".tar.gz") || url.path().ends_with(".tgz") {
                "whisper.tar.gz"
            } else if url.path().ends_with(".tar.xz") {
                "whisper.tar.xz"
            } else {
                "whisper.zip"
            };
            let installed = install_binary_bundle(
                sink,
                BundleInstallSpec {
                    component,
                    url: &url,
                    bin_dir: &bin_dir,
                    archive_file: &dl_dir.join(ext),
                    stage_dir: &stage_dir.join("whisper"),
                    target_names: &["whisper-cli", "whisper-cpp", "main"],
                },
                cancel,
            )
            .await?;
            if let Some(cli_path) = installed.first() {
                if let Ok(svc) = app_ctx.service::<ConfigService>().await {
                    let mut snap = svc.snapshot().await;
                    snap.asr_whisper_cli_path = Some(cli_path.to_string_lossy().into_owned());
                    let _ = persist_snapshot(app, app_ctx, snap).await;
                }
            }
            Ok(())
        }
        ToolchainComponent::WhisperModel => {
            let file_name = url
                .path_segments()
                .and_then(|mut s| s.next_back())
                .filter(|s| s.ends_with(".bin"))
                .unwrap_or("ggml-base.bin")
                .to_string();
            let dest = model_dir.join(&file_name);
            stream_download_to_file(sink, &url, &dest, cancel).await?;
            if let Ok(svc) = app_ctx.service::<ConfigService>().await {
                let mut snap = svc.snapshot().await;
                snap.asr_whisper_model_path = Some(dest.to_string_lossy().into_owned());
                let _ = persist_snapshot(app, app_ctx, snap).await;
            }
            Ok(())
        }
    };

    let _ = tokio::fs::remove_dir_all(&stage_dir).await;
    install_res?;
    sink.send(
        "ready",
        100,
        Some(100),
        format!("{} 已安装至托管目录", component.label()),
    );
    Ok(())
}

/// 取消指定或全部正在进行的工具链下载
#[tauri::command]
pub async fn toolchain_cancel(
    state: State<'_, ToolchainState>,
    component: Option<ToolchainComponent>,
) -> Result<bool, DramaxisError> {
    let guard = state.active.lock().await;
    if let Some(c) = component {
        if let Some(tok) = guard.get(c.key()) {
            tok.cancel();
            return Ok(true);
        }
        return Ok(false);
    }
    let any = !guard.is_empty();
    for tok in guard.values() {
        tok.cancel();
    }
    Ok(any)
}

/// 在系统文件管理器中打开 AppData 托管工具目录（方便手动放入二进制或离线模型）
#[tauri::command]
pub async fn toolchain_open_dir(app: tauri::AppHandle) -> Result<String, DramaxisError> {
    let tools_dir = app_tools_root(&app)?;
    tokio::fs::create_dir_all(tools_dir.join("bin"))
        .await
        .map_err(|e| DramaxisError::Io(e.to_string()))?;
    tokio::fs::create_dir_all(tools_dir.join("models"))
        .await
        .map_err(|e| DramaxisError::Io(e.to_string()))?;

    #[cfg(target_os = "macos")]
    {
        let _ = tokio::process::Command::new("open").arg(&tools_dir).spawn();
    }
    #[cfg(target_os = "windows")]
    {
        let _ = tokio::process::Command::new("explorer.exe")
            .arg(&tools_dir)
            .spawn();
    }
    #[cfg(target_os = "linux")]
    {
        let _ = tokio::process::Command::new("xdg-open")
            .arg(&tools_dir)
            .spawn();
    }

    Ok(tools_dir.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_default_urls_and_platform_tag_valid() {
        assert!(!current_platform_tag().is_empty());
        for comp in [
            ToolchainComponent::Ffmpeg,
            ToolchainComponent::WhisperCli,
            ToolchainComponent::WhisperModel,
        ] {
            let url = default_download_url(comp);
            assert!(validate_http_url(url).is_ok(), "invalid url for {comp:?}");
        }
        assert!(validate_http_url("file:///etc/passwd").is_err());
    }

    #[test]
    fn test_find_extracted_binaries_ignores_empty_and_finds_nested() {
        let root = std::env::temp_dir().join(format!(
            "dramaxis_extract_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ));
        let nested = root.join("ffmpeg-7.0").join("bin");
        std::fs::create_dir_all(&nested).unwrap();

        let ff_name = if cfg!(target_os = "windows") {
            "ffmpeg.exe"
        } else {
            "ffmpeg"
        };
        let empty_name = if cfg!(target_os = "windows") {
            "ffprobe.exe"
        } else {
            "ffprobe"
        };

        std::fs::write(nested.join(ff_name), b"ELF_FAKE_BIN").unwrap();
        std::fs::write(nested.join(empty_name), b"").unwrap();

        let found = find_extracted_binaries(&root, &["ffmpeg", "ffprobe"]);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].0, "ffmpeg");

        let _ = std::fs::remove_dir_all(&root);
    }
}
