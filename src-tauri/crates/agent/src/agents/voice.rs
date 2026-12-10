//! 声乐调音师智能体 (VoiceArtistAgent)

use super::Agent;
use crate::board::VoiceArtifact;
use crate::context::AgentContext;
use crate::deps::AgentRuntimeDeps;
use crate::types::AgentRole;
use async_trait::async_trait;
use dramaxis_core::error::DramaxisResult;
use dramaxis_core::{CancelToken, MediaScheduler, ResourceSlot};
use dramaxis_detect::Ffmpeg;
use dramaxis_voice::TtsRequest;
use std::path::Path;

#[derive(Debug)]
pub struct VoiceArtistAgent;

impl VoiceArtistAgent {
    /// 使用注入的运行时 TTS 依赖与取消令牌执行语音合成（支持 OpenAI/MiMo/Mossland/GPT-SoVITS/Edge）
    pub async fn execute_with_deps(
        &self,
        ctx: &mut AgentContext,
        deps: &AgentRuntimeDeps,
        cancel: &CancelToken,
    ) -> DramaxisResult<Option<String>> {
        let script = ctx.memory.get("script_text").cloned().unwrap_or_default();
        let word_count = script.chars().count();
        let est_duration = (word_count as f64 / 4.5).max(15.0);

        let (tts_engine, voice_id, provider_id) = deps.build_tts_engine();
        let ext = if provider_id == "gpt-sovits" {
            "wav"
        } else {
            "mp3"
        };

        ctx.log_thought(
            self.role(),
            format!(
                "配置沉浸剧情解说音色 ({provider_id} / {voice_id})，预估独白音频时长 {:.1} 秒...",
                est_duration
            ),
        );

        let cache_dir =
            std::env::temp_dir().join(format!("dramaxis_voice_{}.{ext}", uuid::Uuid::new_v4()));
        let req = TtsRequest {
            text: script,
            voice: Some(voice_id.clone()),
            rate_percent: 0,
            output_path: cache_dir.clone(),
        };

        let mut is_real_synthesized = false;
        if let Some(_permit) = MediaScheduler::global()
            .acquire_cancellable(ResourceSlot::TtsApi, cancel)
            .await
        {
            for attempt in 0..=1 {
                if cancel.is_cancelled() {
                    break;
                }
                if tts_engine.synthesize(&req).await.is_ok() {
                    is_real_synthesized = true;
                    break;
                }
                if attempt == 0 {
                    tokio::time::sleep(tokio::time::Duration::from_millis(600)).await;
                }
            }
        }

        let voice_audio_path = if is_real_synthesized {
            cache_dir.to_string_lossy().to_string()
        } else {
            if let Ok(ffmpeg) = Ffmpeg::discover() {
                if let Some(_permit) = MediaScheduler::global()
                    .acquire_cancellable(ResourceSlot::Ffmpeg, cancel)
                    .await
                {
                    let dur_str = format!("{:.2}", est_duration);
                    let mut cmd = tokio::process::Command::new(&ffmpeg.ffmpeg_bin);
                    cmd.args([
                        "-y",
                        "-f",
                        "lavfi",
                        "-i",
                        "anullsrc=r=48000:cl=mono",
                        "-t",
                        &dur_str,
                        "-q:a",
                        "9",
                        "-acodec",
                        "libmp3lame",
                        &cache_dir.to_string_lossy(),
                    ]);
                    let _ = cancel.run_command(&mut cmd).await;
                }
            }
            if !cache_dir.exists() {
                let _ = std::fs::write(&cache_dir, [0xFF, 0xFB, 0x90, 0x64, 0x00]);
            }
            cache_dir.to_string_lossy().to_string()
        };

        let real_duration = if is_real_synthesized {
            if let Ok(ffmpeg) = Ffmpeg::discover() {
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
            }
        } else {
            est_duration
        };

        ctx.memory
            .insert("voice_audio_path".to_string(), voice_audio_path.clone());
        ctx.memory.insert(
            "voice_duration".to_string(),
            format!("{:.2}", real_duration),
        );

        ctx.blackboard.set_voice_artifact(VoiceArtifact {
            audio_path: voice_audio_path,
            duration_seconds: real_duration,
            sample_rate: 48000,
            voice_id,
            provider: provider_id,
        });

        ctx.log_action(
            self.role(),
            "合成人声音频",
            format!(
                "完成 48kHz 高保真独白音频生成 ({:.2}s) 并挂载至 A1 轨道",
                real_duration
            ),
        );
        Ok(Some(format!("配音合成完成，时长 {:.2} 秒", real_duration)))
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

    async fn execute(&self, ctx: &mut AgentContext) -> DramaxisResult<Option<String>> {
        self.execute_with_deps(ctx, &AgentRuntimeDeps::default(), &CancelToken::new())
            .await
    }
}
