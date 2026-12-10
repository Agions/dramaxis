//! soli-lume-voice v1.0.0 · TTS 配音与语音克隆引擎
//!
//! ## 责任范围 (严格遵循文件名 <= 8 字母规范)
//! - `openai`: OpenAI 兼容 `/v1/audio/speech` (openai.rs)
//! - `edge`: Microsoft Edge TTS (WebSocket 协议, 免费免密钥) (edge.rs)
//! - `sovits`: GPT-SoVITS 本地推理 API (sovits.rs)
//! - `mimo`: MiniMax / MiMo TTS 引擎 (mimo.rs)

pub mod edge;
pub mod mimo;
pub mod openai;
pub mod sovits;

pub use edge::{escape_xml, EdgeTtsEngine, EdgeTtsOptions};
pub use mimo::{MimoTtsEngine, MimoTtsOptions};
pub use openai::{OpenAiTtsEngine, OpenAiTtsOptions};
pub use sovits::{GptSovitsOptions, GptSovitsTtsEngine};

use async_trait::async_trait;
use soli_lume_core::error::{SoliLumeError, SoliLumeResult};
use std::path::{Path, PathBuf};

pub use soli_lume_core::error::TtsProviderKind;
pub use soli_lume_core::error::TtsProviderKind as ProviderKind;

/// 一次合成请求。
#[derive(Debug, Clone)]
pub struct TtsRequest {
    /// 待合成文本 (中文叙述段)
    pub text: String,
    /// 音色覆盖 (None = 引擎默认)
    pub voice: Option<String>,
    /// 语速百分比偏移 (-50..=+50, 0 = 常速)
    pub rate_percent: i32,
    /// 音频产物落盘路径 (mp3 / wav 由引擎决定)
    pub output_path: PathBuf,
}

/// 合成结果。
#[derive(Debug, Clone)]
pub struct TtsOutcome {
    pub bytes_written: u64,
    pub format: &'static str,
}

/// TTS 引擎统一抽象。
#[async_trait]
pub trait TtsEngine: Send + Sync {
    fn kind(&self) -> TtsProviderKind;
    async fn synthesize(&self, req: &TtsRequest) -> SoliLumeResult<TtsOutcome>;
}

pub(crate) fn tts_err(provider: TtsProviderKind, message: impl Into<String>) -> SoliLumeError {
    SoliLumeError::Tts(format!("{provider:?}: {}", message.into()))
}

pub(crate) async fn write_output(path: &Path, bytes: &[u8]) -> SoliLumeResult<u64> {
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    tokio::fs::write(path, bytes).await?;
    Ok(bytes.len() as u64)
}

pub(crate) fn truncate(s: &str, n: usize) -> String {
    if s.chars().count() <= n {
        s.to_string()
    } else {
        s.chars().take(n).collect::<String>() + "…"
    }
}

/// 按引擎类型构造 (与 ConfigService 的 tts_provider 字段对接)。
#[derive(Debug)]
pub enum TtsEngineConfig {
    Edge(EdgeTtsOptions),
    OpenAi(OpenAiTtsOptions),
    GptSovits(GptSovitsOptions),
    Mimo(MimoTtsOptions),
}

pub fn engine(config: TtsEngineConfig) -> Box<dyn TtsEngine> {
    match config {
        TtsEngineConfig::Edge(o) => Box::new(EdgeTtsEngine::new(o)),
        TtsEngineConfig::OpenAi(o) => Box::new(OpenAiTtsEngine::new(o)),
        TtsEngineConfig::GptSovits(o) => Box::new(GptSovitsTtsEngine::new(o)),
        TtsEngineConfig::Mimo(o) => Box::new(MimoTtsEngine::new(o)),
    }
}

/// 便捷构造: 免费 Edge 引擎 (无密钥场景默认)
pub fn edge_engine() -> Box<dyn TtsEngine> {
    engine(TtsEngineConfig::Edge(EdgeTtsOptions::default()))
}

/// 统一 TTS 引擎构建入参（供 ConfigSnapshot 与 VoicePreviewParams 共享）
#[derive(Debug, Default, Clone)]
pub struct TtsFactoryParams {
    pub provider: Option<String>,
    pub api_key: Option<String>,
    pub fallback_api_key: Option<String>,
    pub base_url: Option<String>,
    pub model: Option<String>,
    pub voice: Option<String>,
    pub ref_audio_path: Option<String>,
    pub prompt_text: Option<String>,
    pub default_edge_voice: String,
}

fn non_empty(s: Option<&str>) -> Option<String> {
    s.map(str::trim)
        .filter(|v| !v.is_empty())
        .map(ToString::to_string)
}

/// 从统一参数构造 TTS 引擎，返回 `(engine, resolved_voice_id, normalized_provider)`
pub fn from_params(params: TtsFactoryParams) -> (Box<dyn TtsEngine>, String, String) {
    let provider = non_empty(params.provider.as_deref())
        .unwrap_or_else(|| "edge".into())
        .to_lowercase();
    let default_edge = if params.default_edge_voice.is_empty() {
        "zh-CN-YunxiNeural"
    } else {
        params.default_edge_voice.as_str()
    };

    let (cfg, resolved_voice) = match provider.as_str() {
        "mossland" => {
            let voice =
                non_empty(params.voice.as_deref()).unwrap_or_else(|| "moss-narrator-male".into());
            (
                TtsEngineConfig::OpenAi(OpenAiTtsOptions {
                    api_key: non_empty(params.api_key.as_deref()).unwrap_or_default(),
                    base_url: non_empty(params.base_url.as_deref())
                        .unwrap_or_else(|| "https://api.mossland.studio/v1".into()),
                    model: non_empty(params.model.as_deref())
                        .unwrap_or_else(|| "moss-tts-v1".into()),
                    voice: voice.clone(),
                }),
                voice,
            )
        }
        "open-ai" | "openai" | "custom" => {
            let voice = non_empty(params.voice.as_deref()).unwrap_or_else(|| "alloy".into());
            (
                TtsEngineConfig::OpenAi(OpenAiTtsOptions {
                    api_key: non_empty(params.api_key.as_deref())
                        .or_else(|| non_empty(params.fallback_api_key.as_deref()))
                        .unwrap_or_default(),
                    base_url: non_empty(params.base_url.as_deref())
                        .unwrap_or_else(|| "https://api.openai.com/v1".into()),
                    model: non_empty(params.model.as_deref()).unwrap_or_else(|| "tts-1".into()),
                    voice: voice.clone(),
                }),
                voice,
            )
        }
        "mimo" => {
            let voice =
                non_empty(params.voice.as_deref()).unwrap_or_else(|| "male-qn-qingse".into());
            (
                TtsEngineConfig::Mimo(MimoTtsOptions {
                    api_key: non_empty(params.api_key.as_deref()).unwrap_or_default(),
                    base_url: non_empty(params.base_url.as_deref())
                        .unwrap_or_else(|| "https://api.xiaomimimo.com/v1".into()),
                    model: non_empty(params.model.as_deref())
                        .unwrap_or_else(|| "mimo-v2.5-tts".into()),
                    voice: voice.clone(),
                }),
                voice,
            )
        }
        "gpt-sovits" => {
            let voice =
                non_empty(params.voice.as_deref()).unwrap_or_else(|| default_edge.to_string());
            (
                TtsEngineConfig::GptSovits(GptSovitsOptions {
                    base_url: non_empty(params.base_url.as_deref())
                        .unwrap_or_else(|| "http://127.0.0.1:9880".into()),
                    ref_audio_path: non_empty(params.ref_audio_path.as_deref()).unwrap_or_default(),
                    prompt_text: non_empty(params.prompt_text.as_deref()).unwrap_or_default(),
                    prompt_lang: "zh".into(),
                }),
                voice,
            )
        }
        _ => {
            let voice =
                non_empty(params.voice.as_deref()).unwrap_or_else(|| default_edge.to_string());
            (
                TtsEngineConfig::Edge(EdgeTtsOptions {
                    voice: voice.clone(),
                }),
                voice,
            )
        }
    };

    (engine(cfg), resolved_voice, provider)
}

/// 从系统配置快照构造 TTS 引擎，返回 `(engine, resolved_voice_id, normalized_provider)`
pub fn from_config(
    config: &soli_lume_core::services::ConfigSnapshot,
    voice_override: Option<&str>,
) -> (Box<dyn TtsEngine>, String, String) {
    from_params(TtsFactoryParams {
        provider: config.tts_provider.clone(),
        api_key: config.tts_api_key.clone(),
        fallback_api_key: config.llm_api_key.clone(),
        base_url: config.tts_base_url.clone(),
        model: config.tts_model.clone(),
        voice: voice_override
            .map(ToString::to_string)
            .or_else(|| config.tts_voice.clone()),
        ref_audio_path: config.tts_ref_audio_path.clone(),
        prompt_text: config.tts_prompt_text.clone(),
        default_edge_voice: "zh-CN-YunxiNeural".into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn factory_kinds_correct() {
        let e = engine(TtsEngineConfig::Edge(EdgeTtsOptions::default()));
        assert_eq!(e.kind(), TtsProviderKind::Edge);
        let o = engine(TtsEngineConfig::OpenAi(OpenAiTtsOptions::default()));
        assert_eq!(o.kind(), TtsProviderKind::OpenAi);
        let g = engine(TtsEngineConfig::GptSovits(GptSovitsOptions::default()));
        assert_eq!(g.kind(), TtsProviderKind::GptSovits);
    }

    #[test]
    fn ssml_escapes_xml() {
        let e = EdgeTtsEngine::new(EdgeTtsOptions::default());
        let ssml = e.build_ssml(&TtsRequest {
            text: "我说：<你好> & '世界'".into(),
            voice: None,
            rate_percent: 10,
            output_path: PathBuf::from("/tmp/x.mp3"),
        });
        assert!(ssml.contains("&lt;你好&gt;"));
        assert!(ssml.contains("&amp;"));
        assert!(ssml.contains("rate='+10%'"));
        assert!(ssml.contains("zh-CN-XiaoxiaoNeural"));
    }

    #[test]
    fn gpt_sovits_requires_ref_audio() {
        let rt = tokio::runtime::Runtime::new().unwrap();
        let e = GptSovitsTtsEngine::new(GptSovitsOptions::default());
        let r = rt.block_on(e.synthesize(&TtsRequest {
            text: "测试".into(),
            voice: None,
            rate_percent: 0,
            output_path: PathBuf::from("/tmp/x.wav"),
        }));
        let err = r.unwrap_err();
        assert!(matches!(
            err,
            SoliLumeError::Tts(msg) if msg.contains("GptSovits")
        ));
    }

    #[tokio::test]
    async fn write_output_creates_parent_dirs() {
        let dir = std::env::temp_dir().join(format!("sf-tts-test-{}", std::process::id()));
        let path = dir.join("nested/out.mp3");
        let n = write_output(&path, b"hello").await.unwrap();
        assert_eq!(n, 5);
        assert!(path.exists());
        let _ = tokio::fs::remove_dir_all(&dir).await;
    }
}
