//! 金牌编剧智能体 (ScreenwriterAgent)

use super::{resolve_agent_llm, Agent};
use crate::context::AgentContext;
use crate::types::AgentRole;
use async_trait::async_trait;
use soli_lume_core::error::{SoliLumeError, SoliLumeResult};
use soli_lume_core::CancelToken;
use soli_lume_script::LlmRequest;
use std::sync::Arc;
use tokio::sync::RwLock;

#[derive(Debug)]
pub struct ScreenwriterAgent;

struct ScreenwriterSnapshot {
    cuts: String,
    project_name: String,
    keyframe_paths: Vec<String>,
    keyframes_base64_json: Option<String>,
    video_duration: f64,
    shots: Vec<crate::board::ShotAnnotation>,
    story_bible_context: Option<String>,
    asr_transcript_context: Option<String>,
    critique_feedback: Option<String>,
}

struct LlmCallConfig {
    kind: soli_lume_core::error::LlmProviderKind,
    api_key: String,
    model_override: Option<String>,
    base_url: Option<String>,
    temperature: f32,
}

impl ScreenwriterAgent {
    fn snapshot_from_ctx(ctx: &AgentContext) -> ScreenwriterSnapshot {
        let cuts = ctx
            .memory
            .get("scene_count")
            .cloned()
            .unwrap_or_else(|| "4".into());
        let project_name = ctx.project.name.clone();
        let keyframe_paths = ctx
            .blackboard
            .visual_brief
            .as_ref()
            .map(|v| v.keyframe_paths.clone())
            .or_else(|| {
                ctx.memory
                    .get("keyframe_paths_json")
                    .and_then(|j| serde_json::from_str(j).ok())
            })
            .unwrap_or_default();
        let keyframes_base64_json = ctx.memory.get("keyframes_base64_json").cloned();
        let video_duration: f64 = ctx
            .memory
            .get("video_duration")
            .and_then(|s| s.parse().ok())
            .unwrap_or(60.0);
        let shots = ctx
            .blackboard
            .visual_brief
            .as_ref()
            .map(|v| v.shots.clone())
            .unwrap_or_default();
        let story_bible_context = ctx.memory.get("story_bible_context").cloned();
        let asr_transcript_context = ctx.memory.get("asr_transcript_context").cloned();
        let critique_feedback = ctx.memory.get("critique_feedback").cloned();

        ScreenwriterSnapshot {
            cuts,
            project_name,
            keyframe_paths,
            keyframes_base64_json,
            video_duration,
            shots,
            story_bible_context,
            asr_transcript_context,
            critique_feedback,
        }
    }

    async fn run_lock_free_io(
        &self,
        snap: ScreenwriterSnapshot,
        llm: LlmCallConfig,
        cancel: &CancelToken,
    ) -> SoliLumeResult<(String, String)> {
        let LlmCallConfig {
            kind,
            api_key,
            model_override,
            base_url,
            temperature,
        } = llm;
        let mut images_base64: Vec<String> = Vec::new();
        for p in snap.keyframe_paths.iter().take(4) {
            if let Ok(bytes) = tokio::fs::read(p).await {
                use base64::Engine;
                images_base64.push(base64::engine::general_purpose::STANDARD.encode(&bytes));
            }
        }
        if images_base64.is_empty() {
            if let Some(json_str) = snap.keyframes_base64_json.as_deref() {
                images_base64 = serde_json::from_str(json_str).unwrap_or_default();
            }
        }

        let thought_msg = format!(
            "根据 {} 组视觉分镜 (挂载 {} 张多模态图像) 与【{}】情绪走向，调用 LLM 构思 0~3s 黄金 Hook 悬疑反转独白...",
            snap.cuts,
            images_base64.len(),
            snap.project_name
        );

        if cancel.is_cancelled() {
            return Err(SoliLumeError::Pipeline("剧本生成已取消".into()));
        }
        if api_key.trim().is_empty() {
            return Err(SoliLumeError::Config(
                "未配置大语言模型 API Key，请前往「设置」完善配置".into(),
            ));
        }

        let final_script = {
            let provider = soli_lume_script::factory_custom(kind, api_key, base_url);
            let target_word_count = ((snap.video_duration * 4.3).round() as usize).clamp(40, 1200);

            let shots_instruction = if !snap.shots.is_empty() {
                let mut buf =
                    String::from("\n【镜头级时序分镜指引 (按镜头节奏与画面内容紧密咬合撰写)】:\n");
                for shot in snap.shots.iter().take(8) {
                    buf.push_str(&format!(
                        "- 镜头 {}: {:.1}s~{:.1}s (约{}字, 情绪: {}): {}\n",
                        shot.shot_index,
                        shot.start_time,
                        shot.end_time,
                        shot.target_word_budget,
                        shot.emotion_tag,
                        shot.visual_summary
                    ));
                }
                buf
            } else {
                String::new()
            };

            let story_bible_instruction = snap
                .story_bible_context
                .as_deref()
                .filter(|s| !s.trim().is_empty())
                .map(|sb| {
                    format!(
                        "\n【剧集 Story Bible 跨集剧情圣经（严禁人物改名或违背前情）】:\n{}\n",
                        sb
                    )
                })
                .unwrap_or_default();

            let asr_instruction = snap
                .asr_transcript_context
                .as_deref()
                .filter(|s| !s.trim().is_empty())
                .map(|asr_ctx| {
                    format!(
                        "\n【原片 ASR 真实台词与★金句参考（严禁编造与原片台词矛盾的剧情，可自然呼应★金句）】:\n{}\n",
                        asr_ctx
                    )
                })
                .unwrap_or_default();

            let critique_instruction = if let Some(fb) = &snap.critique_feedback {
                format!(
                    "\n【⚠️ 剧本质检上一轮打回批注 (本轮必须重点解决以下问题)】:\n{}\n",
                    fb
                )
            } else {
                String::new()
            };

            let system_prompt = format!(
                "你是一名拥有千万播放量的爆款短剧解说与电影编剧。\n\
                【绝对字数与时长红线】\n\
                本段视频有效播放总时长为 {:.1} 秒。按照短剧解说黄金语速（约 4.3 汉字/秒），你的解说词总字数必须严格控制在约 {} 字以内（允许 ±10% 误差），切忌废话与过长台词导致音画失配！\n\
                【多模态视听要求】\n\
                已传入本视频关键帧画面（共 {} 张）。请仔细观察画面中人物的动作、表情、所处环境及发生的冲突事件，以主角第一人称【我】输出 0~3s 抓人眼球的黄金 Hook 以及扣人心弦的高能解说，必须做到每一句话都与镜头画面真实事件严密对应。{}{}{}{}",
                snap.video_duration, target_word_count, images_base64.len(), story_bible_instruction, shots_instruction, asr_instruction, critique_instruction
            );

            let req = LlmRequest {
                system: system_prompt,
                user: format!(
                    "剧名/工程: {}，场景切片数量: {}，有效总时长: {:.1}s。请结合关键帧视觉画面与镜头时序切片撰写第一人称解说台词，严格控制在约 {} 字以内。{}",
                    snap.project_name, snap.cuts, snap.video_duration, target_word_count,
                    if snap.critique_feedback.is_some() { "【请严格按照质检批注进行悬念反转与节奏修正】" } else { "" }
                ),
                model: model_override,
                max_tokens: Some(1024),
                temperature: Some(temperature),
                stream: false,
                images_base64,
            };

            // OpenAiCompatible::chat 内部已通过 send_with_retry(..., 2) 处理指数退避重试，此处不再叠加外层重试
            match provider.chat(&req).await {
                Ok(resp) if !resp.content.trim().is_empty() => resp.content.trim().to_string(),
                Ok(_) => {
                    return Err(SoliLumeError::Llm {
                        provider: kind,
                        message: "大语言模型返回了空剧本内容".into(),
                    });
                }
                Err(e) => return Err(e),
            }
        };

        Ok((thought_msg, final_script))
    }

    fn commit_to_ctx(
        &self,
        ctx: &mut AgentContext,
        thought_msg: String,
        final_script: String,
    ) -> Option<String> {
        ctx.log_thought(self.role(), thought_msg);

        ctx.memory
            .insert("script_text".to_string(), final_script.clone());
        let critique_feedback = ctx.memory.get("critique_feedback").cloned();
        let first_sentence = final_script.lines().next().unwrap_or("").trim().to_string();
        let ver = ctx.blackboard.push_script_version(
            self.role(),
            "第一人称解说台词生成",
            final_script.clone(),
            "conflict",
            first_sentence,
            88.0,
            critique_feedback,
        );

        ctx.log_action(
            self.role(),
            format!("输出多模态剧本文案 (v{})", ver),
            format!(
                "完成 {} 字第一人称剧情独白生成并写入黑板总线",
                final_script.chars().count()
            ),
        );
        Some(final_script)
    }

    /// 无锁执行剧本撰写：短读锁快照 -> 无锁读取关键帧与 LLM HTTP 调用 -> 短写锁提交结果
    pub async fn execute_lock_free(
        &self,
        context: &Arc<RwLock<AgentContext>>,
        deps: &crate::deps::AgentRuntimeDeps,
        cancel: &CancelToken,
    ) -> SoliLumeResult<Option<String>> {
        let (kind, api_key, model_override, base_url, temperature) =
            deps.resolve_agent_llm(self.role());
        let snap = {
            let ctx = context.read().await;
            Self::snapshot_from_ctx(&ctx)
        };
        let (thought_msg, final_script) = self
            .run_lock_free_io(
                snap,
                LlmCallConfig {
                    kind,
                    api_key,
                    model_override,
                    base_url,
                    temperature,
                },
                cancel,
            )
            .await?;
        let mut ctx = context.write().await;
        Ok(self.commit_to_ctx(&mut ctx, thought_msg, final_script))
    }

    /// 使用注入的运行时依赖 (API Key、模型参数) 执行解说撰写
    pub async fn execute_with_deps(
        &self,
        ctx: &mut AgentContext,
        deps: &crate::deps::AgentRuntimeDeps,
    ) -> SoliLumeResult<Option<String>> {
        let (kind, api_key, model_override, base_url, temperature) =
            deps.resolve_agent_llm(self.role());
        let snap = Self::snapshot_from_ctx(ctx);
        let cancel = CancelToken::new();
        let (thought_msg, final_script) = self
            .run_lock_free_io(
                snap,
                LlmCallConfig {
                    kind,
                    api_key,
                    model_override,
                    base_url,
                    temperature,
                },
                &cancel,
            )
            .await?;
        Ok(self.commit_to_ctx(ctx, thought_msg, final_script))
    }
}

#[async_trait]
impl Agent for ScreenwriterAgent {
    fn role(&self) -> AgentRole {
        AgentRole::Screenwriter
    }

    fn name(&self) -> &str {
        "✍️ 金牌编剧 (Screenwriter)"
    }

    async fn execute(&self, ctx: &mut AgentContext) -> SoliLumeResult<Option<String>> {
        let (kind, api_key, model_override, base_url, temperature) =
            resolve_agent_llm(ctx, self.role());
        let snap = Self::snapshot_from_ctx(ctx);
        let cancel = CancelToken::new();
        let (thought_msg, final_script) = self
            .run_lock_free_io(
                snap,
                LlmCallConfig {
                    kind,
                    api_key,
                    model_override,
                    base_url,
                    temperature,
                },
                &cancel,
            )
            .await?;
        Ok(self.commit_to_ctx(ctx, thought_msg, final_script))
    }
}
