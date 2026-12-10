//! 声乐调音师智能体 (VoiceArtistAgent)

use super::Agent;
use crate::board::VoiceArtifact;
use crate::context::AgentContext;
use crate::deps::AgentRuntimeDeps;
use crate::types::AgentRole;
use async_trait::async_trait;
use soli_lume_core::error::{SoliLumeError, SoliLumeResult};
use soli_lume_core::{CancelToken, MediaScheduler, ResourceSlot};
use soli_lume_detect::Ffmpeg;
use soli_lume_voice::TtsRequest;
use std::path::Path;
use std::sync::Arc;
use tokio::sync::RwLock;

#[derive(Debug)]
pub struct VoiceArtistAgent;

struct VoiceSynthesisOutput {
    voice_audio_path: String,
    real_duration: f64,
    est_duration: f64,
    voice_id: String,
    provider_id: String,
}

impl VoiceArtistAgent {
    async fn run_synthesis_io(
        script: String,
        deps: &AgentRuntimeDeps,
        cancel: &CancelToken,
    ) -> SoliLumeResult<VoiceSynthesisOutput> {
        if script.trim().is_empty() {
            return Err(SoliLumeError::Tts("脚本内容为空，无法执行语音合成".into()));
        }
        let word_count = script.chars().count();
        let est_duration = (word_count as f64 / 4.5).max(15.0);

        let (tts_engine, voice_id, provider_id) = deps.build_tts_engine();
        let ext = if provider_id == "gpt-sovits" {
            "wav"
        } else {
            "mp3"
        };

        let cache_dir =
            std::env::temp_dir().join(format!("soli_lume_voice_{}.{ext}", uuid::Uuid::new_v4()));
        let req = TtsRequest {
            text: script,
            voice: Some(voice_id.clone()),
            rate_percent: 0,
            output_path: cache_dir.clone(),
        };

        let mut last_err: Option<String> = None;
        let mut is_real_synthesized = false;
        if let Some(_permit) = MediaScheduler::global()
            .acquire_cancellable(ResourceSlot::TtsApi, cancel)
            .await
        {
            for attempt in 0..=1 {
                if cancel.is_cancelled() {
                    return Err(SoliLumeError::Pipeline("语音合成已取消".into()));
                }
                match tts_engine.synthesize(&req).await {
                    Ok(_) => {
                        is_real_synthesized = true;
                        break;
                    }
                    Err(e) => {
                        last_err = Some(e.to_string());
                    }
                }
                if attempt == 0 {
                    tokio::time::sleep(tokio::time::Duration::from_millis(600)).await;
                }
            }
        }

        if !is_real_synthesized {
            return Err(SoliLumeError::Tts(format!(
                "语音合成失败（{}）：{}",
                provider_id,
                last_err.unwrap_or_else(|| "请检查 TTS 引擎配置与网络连接".into())
            )));
        }

        let voice_audio_path = cache_dir.to_string_lossy().to_string();

        let real_duration = if let Ok(ffmpeg) = Ffmpeg::discover() {
            if let Ok(probe) = ffmpeg
                .probe_cancellable(Path::new(&voice_audio_path), cancel)
                .await
            {
                probe.duration_seconds
            } else {
                est_duration
            }
        } else {
            est_duration
        };

        Ok(VoiceSynthesisOutput {
            voice_audio_path,
            real_duration,
            est_duration,
            voice_id,
            provider_id,
        })
    }

    fn commit_output(&self, ctx: &mut AgentContext, out: VoiceSynthesisOutput) -> Option<String> {
        ctx.log_thought(
            self.role(),
            format!(
                "配置沉浸剧情解说音色 ({} / {})，预估独白音频时长 {:.1} 秒...",
                out.provider_id, out.voice_id, out.est_duration
            ),
        );

        ctx.memory
            .insert("voice_audio_path".to_string(), out.voice_audio_path.clone());
        ctx.memory.insert(
            "voice_duration".to_string(),
            format!("{:.2}", out.real_duration),
        );

        ctx.blackboard.set_voice_artifact(VoiceArtifact {
            audio_path: out.voice_audio_path,
            duration_seconds: out.real_duration,
            sample_rate: 48000,
            voice_id: out.voice_id,
            provider: out.provider_id,
        });

        ctx.log_action(
            self.role(),
            "合成人声音频",
            format!(
                "完成 48kHz 高保真独白音频生成 ({:.2}s) 并挂载至 A1 轨道",
                out.real_duration
            ),
        );
        Some(format!("配音合成完成，时长 {:.2} 秒", out.real_duration))
    }

    /// 无锁执行语音合成：短读锁读取台词 -> 无锁调用 TTS/FFmpeg -> 短写锁提交音频产物
    pub async fn execute_lock_free(
        &self,
        context: &Arc<RwLock<AgentContext>>,
        deps: &AgentRuntimeDeps,
        cancel: &CancelToken,
    ) -> SoliLumeResult<Option<String>> {
        let script = {
            let ctx = context.read().await;
            ctx.memory.get("script_text").cloned().unwrap_or_default()
        };
        let out = Self::run_synthesis_io(script, deps, cancel).await?;
        let mut ctx = context.write().await;
        Ok(self.commit_output(&mut ctx, out))
    }

    /// 使用注入的运行时 TTS 依赖与取消令牌执行语音合成（支持 OpenAI/MiMo/Mossland/GPT-SoVITS/Edge）
    pub async fn execute_with_deps(
        &self,
        ctx: &mut AgentContext,
        deps: &AgentRuntimeDeps,
        cancel: &CancelToken,
    ) -> SoliLumeResult<Option<String>> {
        let script = ctx.memory.get("script_text").cloned().unwrap_or_default();
        let out = Self::run_synthesis_io(script, deps, cancel).await?;
        Ok(self.commit_output(ctx, out))
    }
}

#[async_trait]
impl Agent for VoiceArtistAgent {
    fn role(&self) -> AgentRole {
        AgentRole::VoiceArtist
    }

    fn name(&self) -> &str {
        "🎙️ 声乐调音师 (VoiceArtist)"
    }

    async fn execute(&self, ctx: &mut AgentContext) -> SoliLumeResult<Option<String>> {
        self.execute_with_deps(ctx, &AgentRuntimeDeps::default(), &CancelToken::new())
            .await
    }
}
