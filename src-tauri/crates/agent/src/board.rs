//! soli-lume-agent::blackboard · 强类型版本化多智能体黑板总线 (Typed Versioned Blackboard)
//!
//! 提供跨智能体数据传递、剧本版本链追溯 (v1, v2, v3...) 与多模态视听产物存储

use crate::types::AgentRole;
use serde::{Deserialize, Serialize};

/// 镜头级视听剧情时序切片标注 (Shot-by-Shot Annotation)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ShotAnnotation {
    pub shot_index: usize,
    pub start_time: f64,
    pub end_time: f64,
    pub duration: f64,
    pub keyframe_path: Option<String>,
    pub motion_intensity: f32,
    pub emotion_tag: String,
    pub conflict_score: f32,
    pub visual_summary: String,
    pub target_word_budget: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptArtifact {
    pub version: u32,
    pub author_agent: AgentRole,
    pub prompt_used: String,
    pub text: String,
    pub hook_type: String,
    pub hook_text: String,
    pub estimated_retention: f32,
    pub hook_score: Option<f32>,
    pub pacing_score: Option<f32>,
    pub conflict_score: Option<f32>,
    pub critique_feedback: Option<String>,
    #[serde(default)]
    pub critique_suggestions: Vec<String>,
    pub created_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct VisualBriefArtifact {
    pub total_duration_sec: f64,
    pub scene_cuts_sec: Vec<f64>,
    pub keyframe_paths: Vec<String>,
    pub visual_summary: String,
    #[serde(default)]
    pub shots: Vec<ShotAnnotation>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeechInterval {
    pub start: f64,
    pub end: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioBriefArtifact {
    pub has_original_speech: bool,
    pub speech_intervals: Vec<SpeechInterval>,
    pub bgm_intensity_peaks: Vec<f64>,
    pub dialogue_summary: String,
    /// P0-1: 真实 ASR 原片台词流（带时间戳与原声金句标注）
    #[serde(default)]
    pub transcript_segments: Vec<soli_lume_subtitle::TranscriptSegment>,
    /// 实际命中的 ASR 通道（sidecar_srt / whisper_cli_local / whisper_http_api / none_fallback）
    #[serde(default)]
    pub asr_provider: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceArtifact {
    pub audio_path: String,
    pub duration_seconds: f64,
    pub sample_rate: u32,
    pub voice_id: String,
    pub provider: String,
}

/// 转场效果类型（声明式 EDL 原语）
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TransitionKind {
    Cut,
    CrossDissolve,
    DipToBlack,
    WhipPan,
}

/// 声明式 EDL 片段
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EdlClip {
    pub clip_id: String,
    pub asset_id: String,
    pub src_in_ms: u64,
    pub src_out_ms: u64,
    pub dst_at_ms: u64,
    pub speed: f32,
    pub is_broll: bool,
    pub transition_in: Option<TransitionKind>,
    pub transition_duration_ms: u64,
}

/// 声明式 EDL 轨道
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EdlTrack {
    pub track_id: String,
    pub kind: String,
    pub clips: Vec<EdlClip>,
}

/// 声明式剪辑操作指令（供 RoughCutEditor 产出及前端 HITL 增量 Patch 共用）
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum EdlOp {
    InsertClip {
        track_id: String,
        clip: EdlClip,
    },
    TrimClip {
        clip_id: String,
        new_in_ms: u64,
        new_out_ms: u64,
    },
    MoveClip {
        clip_id: String,
        new_dst_at_ms: u64,
    },
    ReplaceWithBroll {
        target_clip_id: String,
        broll_asset_id: String,
        reason: String,
    },
    RemoveClip {
        clip_id: String,
    },
}

/// 声明式剪辑决策表 (Timeline IR)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EdlArtifact {
    pub version: u32,
    pub target_duration_ms: u64,
    pub tracks: Vec<EdlTrack>,
    pub rationale: String,
}

impl EdlArtifact {
    /// 应用增量剪辑 Patch（用于人工结构化微调或局部重算），并自增版本号
    pub fn apply_ops(&mut self, ops: &[EdlOp]) -> usize {
        let mut applied = 0usize;
        for op in ops {
            match op {
                EdlOp::InsertClip { track_id, clip } => {
                    if let Some(track) = self.tracks.iter_mut().find(|t| t.track_id == *track_id) {
                        track.clips.push(clip.clone());
                        applied += 1;
                    } else {
                        self.tracks.push(EdlTrack {
                            track_id: track_id.clone(),
                            kind: "video".to_string(),
                            clips: vec![clip.clone()],
                        });
                        applied += 1;
                    }
                }
                EdlOp::TrimClip {
                    clip_id,
                    new_in_ms,
                    new_out_ms,
                } => {
                    if *new_out_ms > *new_in_ms {
                        for track in &mut self.tracks {
                            if let Some(c) = track.clips.iter_mut().find(|c| c.clip_id == *clip_id)
                            {
                                c.src_in_ms = *new_in_ms;
                                c.src_out_ms = *new_out_ms;
                                applied += 1;
                            }
                        }
                    }
                }
                EdlOp::MoveClip {
                    clip_id,
                    new_dst_at_ms,
                } => {
                    for track in &mut self.tracks {
                        if let Some(c) = track.clips.iter_mut().find(|c| c.clip_id == *clip_id) {
                            c.dst_at_ms = *new_dst_at_ms;
                            applied += 1;
                        }
                    }
                }
                EdlOp::ReplaceWithBroll {
                    target_clip_id,
                    broll_asset_id,
                    ..
                } => {
                    for track in &mut self.tracks {
                        if let Some(c) = track
                            .clips
                            .iter_mut()
                            .find(|c| c.clip_id == *target_clip_id)
                        {
                            c.asset_id = broll_asset_id.clone();
                            c.is_broll = true;
                            applied += 1;
                        }
                    }
                }
                EdlOp::RemoveClip { clip_id } => {
                    for track in &mut self.tracks {
                        let before = track.clips.len();
                        track.clips.retain(|c| c.clip_id != *clip_id);
                        if track.clips.len() != before {
                            applied += 1;
                        }
                    }
                }
            }
        }
        if applied > 0 {
            self.version += 1;
        }
        applied
    }

    /// 渲染前无副作用预检：检测非法区间与轨道片段重叠
    pub fn validate(&self) -> Result<(), Vec<String>> {
        let mut errors = Vec::new();
        for track in &self.tracks {
            let mut sorted = track.clips.clone();
            sorted.sort_by_key(|c| c.dst_at_ms);
            for (idx, clip) in sorted.iter().enumerate() {
                if clip.src_out_ms <= clip.src_in_ms {
                    errors.push(format!(
                        "轨道 {} 片段 {} 源区间无效 ({}..{})",
                        track.track_id, clip.clip_id, clip.src_in_ms, clip.src_out_ms
                    ));
                }
                if idx + 1 < sorted.len() {
                    let speed = if clip.speed > 0.0 { clip.speed } else { 1.0 };
                    let dur = ((clip.src_out_ms - clip.src_in_ms) as f32 / speed) as u64;
                    let end_ms = clip.dst_at_ms + dur;
                    if end_ms > sorted[idx + 1].dst_at_ms {
                        errors.push(format!(
                            "轨道 {} 片段 {} 与 {} 存在时间重叠 ({} > {})",
                            track.track_id,
                            clip.clip_id,
                            sorted[idx + 1].clip_id,
                            end_ms,
                            sorted[idx + 1].dst_at_ms
                        ));
                    }
                }
            }
        }
        if errors.is_empty() {
            Ok(())
        } else {
            Err(errors)
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimelineArtifact {
    pub total_duration: f64,
    pub tracks_count: usize,
    pub subtitle_count: usize,
    pub b_roll_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QualityReportArtifact {
    pub hook_score: f32,
    pub sync_tolerance_ms: f32,
    pub pacing_score: f32,
    pub compliance_passed: bool,
    pub overall_score: f32,
    pub suggestions: Vec<String>,
}

/// 强类型版本化黑板总线
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Blackboard {
    pub session_id: String,
    pub created_at: u64,
    /// 视觉分析产物
    pub visual_brief: Option<VisualBriefArtifact>,
    /// 原片音频与对白特征产物
    pub audio_brief: Option<AudioBriefArtifact>,
    /// 剧本版本链 (支持自反思迭代与版本对比)
    pub script_versions: Vec<ScriptArtifact>,
    /// 当前生效的剧本版本索引
    pub active_script_index: usize,
    /// 48kHz 配音产物
    pub voice_artifact: Option<VoiceArtifact>,
    /// 声明式剪辑决策表 (Timeline IR)
    #[serde(default)]
    pub edl_artifact: Option<EdlArtifact>,
    /// 多轨工程时间线资产产物
    pub timeline_artifact: Option<TimelineArtifact>,
    /// 质量与留存张力终审报告
    pub quality_report: Option<QualityReportArtifact>,
}

impl Blackboard {
    pub fn new(session_id: String) -> Self {
        Self {
            session_id,
            created_at: chrono::Utc::now().timestamp_millis() as u64,
            visual_brief: None,
            audio_brief: None,
            script_versions: Vec::new(),
            active_script_index: 0,
            voice_artifact: None,
            edl_artifact: None,
            timeline_artifact: None,
            quality_report: None,
        }
    }

    /// 追加新版本剧本并激活
    #[allow(clippy::too_many_arguments)]
    pub fn push_script_version(
        &mut self,
        author_agent: AgentRole,
        prompt_used: impl Into<String>,
        text: impl Into<String>,
        hook_type: impl Into<String>,
        hook_text: impl Into<String>,
        estimated_retention: f32,
        critique_feedback: Option<String>,
    ) -> u32 {
        self.push_script_version_with_metrics(
            author_agent,
            prompt_used,
            text,
            hook_type,
            hook_text,
            estimated_retention,
            None,
            None,
            None,
            critique_feedback,
            Vec::new(),
        )
    }

    /// 追加带有完备多维质量评分的新版本剧本并激活
    #[allow(clippy::too_many_arguments)]
    pub fn push_script_version_with_metrics(
        &mut self,
        author_agent: AgentRole,
        prompt_used: impl Into<String>,
        text: impl Into<String>,
        hook_type: impl Into<String>,
        hook_text: impl Into<String>,
        estimated_retention: f32,
        hook_score: Option<f32>,
        pacing_score: Option<f32>,
        conflict_score: Option<f32>,
        critique_feedback: Option<String>,
        critique_suggestions: Vec<String>,
    ) -> u32 {
        let next_version = (self.script_versions.len() + 1) as u32;
        let artifact = ScriptArtifact {
            version: next_version,
            author_agent,
            prompt_used: prompt_used.into(),
            text: text.into(),
            hook_type: hook_type.into(),
            hook_text: hook_text.into(),
            estimated_retention,
            hook_score,
            pacing_score,
            conflict_score,
            critique_feedback,
            critique_suggestions,
            created_at: chrono::Utc::now().timestamp_millis() as u64,
        };
        self.script_versions.push(artifact);
        self.active_script_index = self.script_versions.len() - 1;
        next_version
    }

    /// 获取当前生效的剧本文案
    pub fn active_script(&self) -> Option<&ScriptArtifact> {
        self.script_versions.get(self.active_script_index)
    }

    /// 回滚生效剧本到指定版本号
    pub fn rollback_script_to_version(&mut self, target_version: u32) -> bool {
        if let Some(pos) = self
            .script_versions
            .iter()
            .position(|s| s.version == target_version)
        {
            self.active_script_index = pos;
            true
        } else {
            false
        }
    }

    pub fn set_visual_brief(&mut self, brief: VisualBriefArtifact) {
        self.visual_brief = Some(brief);
    }

    pub fn set_audio_brief(&mut self, brief: AudioBriefArtifact) {
        self.audio_brief = Some(brief);
    }

    pub fn set_voice_artifact(&mut self, voice: VoiceArtifact) {
        self.voice_artifact = Some(voice);
    }

    pub fn set_edl_artifact(&mut self, edl: EdlArtifact) {
        self.edl_artifact = Some(edl);
    }

    pub fn apply_edl_ops(&mut self, ops: &[EdlOp]) -> usize {
        if let Some(edl) = &mut self.edl_artifact {
            edl.apply_ops(ops)
        } else {
            0
        }
    }

    pub fn set_timeline_artifact(&mut self, timeline: TimelineArtifact) {
        self.timeline_artifact = Some(timeline);
    }

    pub fn set_quality_report(&mut self, report: QualityReportArtifact) {
        self.quality_report = Some(report);
    }
}
