//! 剪辑决策智能体 (RoughCutEditorAgent)
//!
//! 职责：将“语义剪辑决策”从混音装配 (`SoundEngineerAgent`) 中解耦出来。
//! 读取 `VisualBriefArtifact` 与 `VoiceArtifact` 时长约束，生成可逆、可 Diff、可预检的
//! 声明式剪辑决策表 `EdlArtifact` (Timeline IR)。

use super::Agent;
use crate::board::{EdlArtifact, EdlClip, EdlTrack, TransitionKind};
use crate::context::AgentContext;
use crate::types::AgentRole;
use async_trait::async_trait;
use soli_lume_core::error::SoliLumeResult;

#[derive(Debug)]
pub struct RoughCutEditorAgent;

#[async_trait]
impl Agent for RoughCutEditorAgent {
    fn role(&self) -> AgentRole {
        AgentRole::RoughCutEditor
    }

    fn name(&self) -> &str {
        "✂️ 剪辑决策师 (RoughCutEditor)"
    }

    async fn execute(&self, ctx: &mut AgentContext) -> SoliLumeResult<Option<String>> {
        let target_duration_ms = ctx
            .blackboard
            .voice_artifact
            .as_ref()
            .map(|v| (v.duration_seconds * 1000.0).round() as u64)
            .filter(|&d| d > 0)
            .unwrap_or(15_000);

        let default_asset_id = ctx
            .project
            .media_files
            .first()
            .map(|m| m.path.to_string_lossy().into_owned())
            .unwrap_or_else(|| "primary-media".to_string());

        let mut clips = Vec::new();
        let mut cursor_ms: u64 = 0;

        if let Some(visual) = &ctx.blackboard.visual_brief {
            let mut shots = visual.shots.clone();
            // 优先按冲突度与动作强度排序挑选高能镜头，再按时间顺序编排
            shots.sort_by(|a, b| {
                let score_b = b.conflict_score + b.motion_intensity;
                let score_a = a.conflict_score + a.motion_intensity;
                score_b
                    .partial_cmp(&score_a)
                    .unwrap_or(std::cmp::Ordering::Equal)
            });

            let mut selected = Vec::new();
            let mut accumulated_ms = 0u64;
            for shot in shots {
                let shot_dur = ((shot.end_time - shot.start_time).max(0.5) * 1000.0).round() as u64;
                selected.push(shot);
                accumulated_ms += shot_dur;
                if accumulated_ms >= target_duration_ms {
                    break;
                }
            }
            selected.sort_by(|a, b| {
                a.start_time
                    .partial_cmp(&b.start_time)
                    .unwrap_or(std::cmp::Ordering::Equal)
            });

            for (idx, shot) in selected.into_iter().enumerate() {
                if cursor_ms >= target_duration_ms {
                    break;
                }
                let src_in_ms = (shot.start_time.max(0.0) * 1000.0).round() as u64;
                let raw_out_ms = (shot.end_time.max(shot.start_time + 0.5) * 1000.0).round() as u64;
                let remaining = target_duration_ms.saturating_sub(cursor_ms);
                let dur = (raw_out_ms - src_in_ms).min(remaining).max(200);
                let src_out_ms = src_in_ms + dur;

                clips.push(EdlClip {
                    clip_id: format!("edl-clip-{idx}"),
                    asset_id: default_asset_id.clone(),
                    src_in_ms,
                    src_out_ms,
                    dst_at_ms: cursor_ms,
                    speed: 1.0,
                    is_broll: false,
                    transition_in: if idx == 0 {
                        Some(TransitionKind::Cut)
                    } else {
                        Some(TransitionKind::CrossDissolve)
                    },
                    transition_duration_ms: if idx == 0 { 0 } else { 250 },
                });
                cursor_ms += dur;
            }
        }

        if clips.is_empty() {
            clips.push(EdlClip {
                clip_id: "edl-clip-0".to_string(),
                asset_id: default_asset_id,
                src_in_ms: 0,
                src_out_ms: target_duration_ms,
                dst_at_ms: 0,
                speed: 1.0,
                is_broll: false,
                transition_in: Some(TransitionKind::Cut),
                transition_duration_ms: 0,
            });
        }

        let clip_count = clips.len();
        let next_version = ctx
            .blackboard
            .edl_artifact
            .as_ref()
            .map(|e| e.version + 1)
            .unwrap_or(1);

        let edl = EdlArtifact {
            version: next_version,
            target_duration_ms,
            tracks: vec![EdlTrack {
                track_id: "video-main".to_string(),
                kind: "video".to_string(),
                clips,
            }],
            rationale: format!(
                "依据配音目标时长 {}ms 与镜头冲突/动作强度评分自动编排 {} 个主轨片段",
                target_duration_ms, clip_count
            ),
        };

        if let Err(errs) = edl.validate() {
            ctx.log_thought(
                self.role(),
                format!("EDL 预检发现 {} 项异常: {:?}", errs.len(), errs),
            );
        }

        ctx.blackboard.set_edl_artifact(edl);
        ctx.log_action(
            self.role(),
            "生成声明式 EDL",
            format!("已输出 EdlArtifact v{next_version}，包含 {clip_count} 个主轨剪辑片段"),
        );

        Ok(Some(format!(
            "已生成声明式剪辑表 EdlArtifact v{next_version}（{clip_count} 片段，目标 {target_duration_ms}ms）"
        )))
    }
}
