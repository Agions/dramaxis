//! 运行时后端私有依赖 (AgentRuntimeDeps)
//!
//! 包含敏感凭据与重量级底层服务句柄 (LLM, TTS, ASR, FFmpeg, Config)
//! 严格只驻留在 Rust 进程内存中，绝不随 AgentContext 序列化至前端 IPC。

use crate::types::AgentRole;
use soli_lume_core::services::{AgentModelMatrix, ConfigSnapshot};
use soli_lume_script::LlmProviderKind;
use soli_lume_voice::{TtsEngine, TtsFactoryParams};

/// 智能体私有运行时依赖容器
#[derive(Debug, Clone, Default)]
pub struct AgentRuntimeDeps {
    pub api_key: Option<String>,
    pub base_url: Option<String>,
    pub model: Option<String>,
    pub provider: Option<String>,
    pub matrix: Option<AgentModelMatrix>,
    /// 原片 ASR 语音转写配置（本地 whisper-cli / 局域网或云端 Whisper API）
    pub asr_config: soli_lume_subtitle::AsrConfig,
    /// 配音 TTS 引擎配置（支持 Edge / OpenAI / MiMo / Mossland / GPT-SoVITS）
    pub tts_provider: Option<String>,
    pub tts_api_key: Option<String>,
    pub tts_base_url: Option<String>,
    pub tts_voice: Option<String>,
    pub tts_model: Option<String>,
    pub tts_ref_audio_path: Option<String>,
    pub tts_prompt_text: Option<String>,
}

impl AgentRuntimeDeps {
    /// 从系统配置快照构造（完整注入 LLM / ASR / TTS 运行时参数）
    pub fn from_config(snap: &ConfigSnapshot) -> Self {
        let asr_config = soli_lume_subtitle::AsrConfig::from_config(snap, None);

        Self {
            api_key: snap.llm_api_key.clone(),
            base_url: snap.llm_base_url.clone(),
            model: snap.llm_model.clone(),
            provider: Some(snap.llm_provider.clone()),
            matrix: snap.agent_model_matrix.clone(),
            asr_config,
            tts_provider: snap.tts_provider.clone(),
            tts_api_key: snap.tts_api_key.clone(),
            tts_base_url: snap.tts_base_url.clone(),
            tts_voice: snap.tts_voice.clone(),
            tts_model: snap.tts_model.clone(),
            tts_ref_audio_path: snap.tts_ref_audio_path.clone(),
            tts_prompt_text: snap.tts_prompt_text.clone(),
        }
    }

    /// 解析指定智能体角色的专精大模型参数 (带 Matrix 动态重载支持)
    /// 返回: (LlmProviderKind, api_key, model_override, base_url, temperature)
    pub fn resolve_agent_llm(
        &self,
        role: AgentRole,
    ) -> (LlmProviderKind, String, Option<String>, Option<String>, f32) {
        let role_override = self.matrix.as_ref().and_then(|m| match role {
            AgentRole::Director => m.director.clone(),
            AgentRole::VisualCritic => m.visual_critic.clone(),
            AgentRole::Screenwriter => m.screenwriter.clone(),
            AgentRole::QualityReviewer => m.quality_reviewer.clone(),
            _ => None,
        });

        let default_provider_str = self.provider.clone().unwrap_or_else(|| "qwen".into());
        let default_api_key = self.api_key.clone().unwrap_or_default();
        let default_base_url = self.base_url.clone();
        let default_model = self.model.clone();

        let (prov_str, api_key, model, base_url, temp) = if let Some(ov) = role_override {
            (
                ov.provider.unwrap_or(default_provider_str),
                ov.api_key.unwrap_or(default_api_key),
                ov.model.or(default_model),
                ov.base_url.or(default_base_url),
                ov.temperature.unwrap_or(0.75),
            )
        } else {
            (
                default_provider_str,
                default_api_key,
                default_model,
                default_base_url,
                0.75,
            )
        };

        let kind: LlmProviderKind = prov_str.parse().unwrap_or(LlmProviderKind::Qwen);

        (kind, api_key, model, base_url, temp)
    }

    /// 根据注入的配音配置构建对应 TTS 引擎实例，返回 `(engine, voice_id, provider_id)`
    pub fn build_tts_engine(&self) -> (Box<dyn TtsEngine>, String, String) {
        soli_lume_voice::from_params(TtsFactoryParams {
            provider: self.tts_provider.clone(),
            api_key: self.tts_api_key.clone(),
            fallback_api_key: self.api_key.clone(),
            base_url: self.tts_base_url.clone(),
            model: self.tts_model.clone(),
            voice: self.tts_voice.clone(),
            ref_audio_path: self.tts_ref_audio_path.clone(),
            prompt_text: self.tts_prompt_text.clone(),
            default_edge_voice: "zh-CN-YunxiNeural".into(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn from_config_populates_asr_and_tts_and_builds_engine() {
        let snap = ConfigSnapshot {
            llm_api_key: Some("llm-key".into()),
            asr_api_base_url: Some("http://127.0.0.1:9000/v1".into()),
            asr_api_key: Some("asr-key".into()),
            asr_api_model: Some("whisper-large-v3".into()),
            asr_language: Some("zh".into()),
            tts_provider: Some("openai".into()),
            tts_voice: Some("nova".into()),
            tts_model: Some("tts-1-hd".into()),
            ..Default::default()
        };

        let deps = AgentRuntimeDeps::from_config(&snap);
        assert_eq!(
            deps.asr_config.api_base_url.as_deref(),
            Some("http://127.0.0.1:9000/v1")
        );
        assert_eq!(deps.asr_config.api_model, "whisper-large-v3");
        assert_eq!(deps.asr_config.language, "zh");

        let (engine_inst, voice, provider) = deps.build_tts_engine();
        assert_eq!(provider, "openai");
        assert_eq!(voice, "nova");
        assert_eq!(engine_inst.kind(), soli_lume_voice::TtsProviderKind::OpenAi);

        let default_deps = AgentRuntimeDeps::default();
        let (default_engine, default_voice, default_provider) = default_deps.build_tts_engine();
        assert_eq!(default_provider, "edge");
        assert_eq!(default_voice, "zh-CN-YunxiNeural");
        assert_eq!(
            default_engine.kind(),
            soli_lume_voice::TtsProviderKind::Edge
        );
    }
}
