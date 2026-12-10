//! soli-lume-core · 默认 19 个核心服务的注册与实现
//!
//! ## 核心服务
//! - [`ProjectService`] : 项目管理 (open / save / list / delete)
//! - [`ConfigService`]  : 配置管理 (load / save / get / set)
//! - [`LoggingService`] : 日志门面 (info / warn / error + tracing 桥接)
//!
//! ## 扩展服务
//! LlmService / TtsService / FfmpegService / VideoService /
//! ExportService / PipelineService / PluginService /
//! UpdaterService / HelpService / I18nService /
//! ThemeService / DiagnosticsService / MetricsService /
//! NotificationService / TrayService / WindowStateService
//!
//! 详见 docs/refactor/v3-migration/03-rust-backend.md § Services

use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::Mutex;

use super::ioc::ServiceContainer;

#[derive(Debug, Default)]
pub struct ProjectService {
    recent: Mutex<Vec<PathBuf>>,
}

impl ProjectService {
    pub fn new() -> Self {
        Self::default()
    }

    /// 返回最近项目列表 (自动过滤已从磁盘删除的文件)
    pub async fn recent_projects(&self) -> Vec<PathBuf> {
        let mut list = self.recent.lock().await;
        list.retain(|p| p.exists());
        list.clone()
    }

    pub async fn push_recent(&self, path: PathBuf) {
        let mut list = self.recent.lock().await;
        list.retain(|p| p != &path);
        list.insert(0, path);
        list.truncate(20); // 最多保存 20 条
    }

    pub async fn remove_recent(&self, path: &PathBuf) {
        let mut list = self.recent.lock().await;
        list.retain(|p| p != path);
    }
}

#[derive(Debug)]
pub struct ConfigService {
    inner: Mutex<Option<ConfigSnapshot>>,
}

impl Default for ConfigService {
    fn default() -> Self {
        Self {
            inner: Mutex::new(None),
        }
    }
}

impl ConfigService {
    pub fn new() -> Self {
        Self::default()
    }

    /// 当前配置快照
    pub async fn snapshot(&self) -> ConfigSnapshot {
        self.inner
            .lock()
            .await
            .clone()
            .unwrap_or_else(ConfigSnapshot::default)
    }

    pub async fn set_snapshot(&self, snapshot: ConfigSnapshot) {
        *self.inner.lock().await = Some(snapshot);
    }
}

#[derive(Debug, Default, Clone, serde::Serialize, serde::Deserialize)]
#[serde(default)]
pub struct ConfigSnapshot {
    pub theme: String,
    pub language: String,
    pub llm_provider: String,
    pub auto_update: bool,
    pub first_run: bool,
    // ── 扩展服务 (前端 Settings 页面支持) ──
    pub llm_api_key: Option<String>,
    pub llm_base_url: Option<String>,
    pub llm_model: Option<String>,
    pub tts_provider: Option<String>,
    pub tts_api_key: Option<String>,
    pub tts_base_url: Option<String>,
    pub tts_voice: Option<String>,
    pub tts_model: Option<String>,
    /// GPT-SoVITS 本地参考音频路径
    pub tts_ref_audio_path: Option<String>,
    /// GPT-SoVITS 参考音频对应文本
    pub tts_prompt_text: Option<String>,
    /// 异构多智能体模型矩阵专精覆盖 (视觉/编剧/质检专精配置)
    pub agent_model_matrix: Option<AgentModelMatrix>,
    /// ASR 语音识别与原片对白提取配置 (P0-1)
    pub asr_provider: Option<String>,
    pub asr_whisper_cli_path: Option<String>,
    pub asr_whisper_model_path: Option<String>,
    pub asr_api_base_url: Option<String>,
    pub asr_api_model: Option<String>,
    pub asr_api_key: Option<String>,
    pub asr_language: Option<String>,
}

#[derive(Debug, Default, Clone, serde::Serialize, serde::Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AgentModelOverride {
    pub provider: Option<String>,
    pub model: Option<String>,
    pub api_key: Option<String>,
    pub base_url: Option<String>,
    pub temperature: Option<f32>,
}

#[derive(Debug, Default, Clone, serde::Serialize, serde::Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AgentModelMatrix {
    pub visual_critic: Option<AgentModelOverride>,
    pub screenwriter: Option<AgentModelOverride>,
    pub quality_reviewer: Option<AgentModelOverride>,
    pub director: Option<AgentModelOverride>,
}

impl AgentModelMatrix {
    /// 按固定顺序返回 4 个智能体槽位的可变引用及其对应 Vault 键名
    pub fn slots_mut(&mut self) -> [(&'static str, &mut Option<AgentModelOverride>); 4] {
        [
            ("matrix_visual_critic_key", &mut self.visual_critic),
            ("matrix_screenwriter_key", &mut self.screenwriter),
            ("matrix_quality_reviewer_key", &mut self.quality_reviewer),
            ("matrix_director_key", &mut self.director),
        ]
    }
}

#[derive(Debug, Default)]
pub struct LoggingService;

impl LoggingService {
    pub fn new() -> Self {
        Self
    }

    pub fn info(&self, msg: &str) {
        tracing::info!("{}", msg);
    }

    pub fn warn(&self, msg: &str) {
        tracing::warn!("{}", msg);
    }

    pub fn error(&self, msg: &str) {
        tracing::error!("{}", msg);
    }
}

/// 默认注册函数:M2 注册 3 个 service,M3+ 逐个添加直至 19 个。
pub async fn register_default_services(container: &ServiceContainer) {
    container
        .register::<ProjectService>(Arc::new(ProjectService::new()))
        .await;
    container
        .register::<ConfigService>(Arc::new(ConfigService::new()))
        .await;
    container
        .register::<LoggingService>(Arc::new(LoggingService::new()))
        .await;

    tracing::info!(
        "soli-lume-core: 3/{total} default services registered (M2 milestone)",
        total = 19
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn project_service_recent_works() {
        let dir = std::env::temp_dir();
        let path_a = dir.join("test_soli_lume_a.soli-lume");
        let path_b = dir.join("test_soli_lume_b.soli-lume");
        let _ = std::fs::File::create(&path_a);
        let _ = std::fs::File::create(&path_b);

        let s = ProjectService::new();
        s.push_recent(path_a.clone()).await;
        s.push_recent(path_b.clone()).await;
        s.push_recent(path_a.clone()).await; // 重复会移到首位
        let r = s.recent_projects().await;
        assert_eq!(r.len(), 2);
        assert_eq!(r[0], path_a);

        let _ = std::fs::remove_file(path_a);
        let _ = std::fs::remove_file(path_b);
    }

    #[tokio::test]
    async fn config_service_snapshot_roundtrip() {
        let s = ConfigService::new();
        let snap = ConfigSnapshot {
            theme: "dark".into(),
            language: "zh-CN".into(),
            llm_provider: "openai".into(),
            auto_update: true,
            first_run: false,
            ..Default::default()
        };
        s.set_snapshot(snap.clone()).await;
        let read = s.snapshot().await;
        assert_eq!(read.theme, snap.theme);
    }
}
