//! soli-lume-agent::compilation · 多集聚合解说引擎 (Multi-Episode Compilation Commentary)
//!
//! 区别于传统多轨时间线模型，本模块以 `GlobalShotIndex` + `StoryboardCard[]` 为核心：
//! 1. 多集原片统一编址 (`EpisodeSource` -> `EpisodeShotRef`)
//! 2. 跨集剧情压缩与分镜卡片生成 (`CompilationPlan`)
//! 3. 语音时长驱动的自适应画面对齐 (`align_card_shots_to_audio`)
//! 4. 卡片级局部重算 (`update_card`) 与声明式 `EdlArtifact` 编译 (`to_edl_artifact`)

use crate::board::{EdlArtifact, EdlClip, EdlTrack, TransitionKind};
use serde::{Deserialize, Serialize};

/// 多集原片源描述
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EpisodeSource {
    pub episode_id: String,
    pub episode_index: u32,
    pub title: String,
    pub file_path: String,
    pub duration_ms: u64,
}

/// 跨集全局镜头引用（指向某一集内的具体时间区间）
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EpisodeShotRef {
    pub episode_id: String,
    pub episode_index: u32,
    pub shot_id: String,
    pub file_path: String,
    pub src_in_ms: u64,
    pub src_out_ms: u64,
    pub score: f32,
    pub summary: String,
}

impl EpisodeShotRef {
    pub fn duration_ms(&self) -> u64 {
        self.src_out_ms.saturating_sub(self.src_in_ms)
    }
}

/// 多集全局镜头索引池
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GlobalShotIndex {
    pub session_id: String,
    pub episodes: Vec<EpisodeSource>,
    pub shots: Vec<EpisodeShotRef>,
}

/// 分镜卡片（文档流交互的唯一核心载体，替代传统多轨时间线）
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StoryboardCard {
    pub card_id: String,
    pub order: usize,
    pub phase_label: String,
    pub narration_text: String,
    pub emotion: String,
    pub speed: f32,
    pub audio_path: Option<String>,
    pub actual_duration_ms: u64,
    pub shot_refs: Vec<EpisodeShotRef>,
    pub keep_original_audio: bool,
}

/// 多集聚合解说方案
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CompilationPlan {
    pub session_id: String,
    pub style: String,
    pub target_duration_ms: u64,
    pub narrative_arc_summary: String,
    pub episodes: Vec<EpisodeSource>,
    pub cards: Vec<StoryboardCard>,
}

/// 估算中文解说词朗读时长（默认约 4.2 字/秒，受语速倍率调节）
pub fn estimate_narration_duration_ms(text: &str, speed: f32) -> u64 {
    let char_count = text.chars().filter(|c| !c.is_whitespace()).count().max(4) as f64;
    let safe_speed = if speed > 0.2 { speed as f64 } else { 1.0 };
    let secs = (char_count / 4.2) / safe_speed;
    (secs * 1000.0).round().max(1500.0) as u64
}

/// 为多集原片构建全局镜头索引（按集数排序，自动跳过片头/片尾冗余并切分高能候选镜头）
pub fn build_global_shot_index(
    session_id: impl Into<String>,
    mut episodes: Vec<EpisodeSource>,
) -> GlobalShotIndex {
    episodes.sort_by_key(|e| e.episode_index);
    let mut shots = Vec::new();

    for ep in &episodes {
        let dur = ep.duration_ms.max(10_000);
        // 自动跳过前 5% 片头与后 5% 片尾（仅当单集大于 30 秒时）
        let usable_start = if dur > 30_000 { dur / 20 } else { 0 };
        let usable_end = if dur > 30_000 { dur - dur / 20 } else { dur };
        let usable_span = usable_end.saturating_sub(usable_start).max(5_000);

        // 每集切分为 4 个结构化候选镜头区间（起/承/冲突/反转）
        let segments = 4u64;
        let seg_len = usable_span / segments;
        let labels = ["开篇入戏", "矛盾推进", "冲突升级", "高能反转"];

        for i in 0..segments {
            let src_in = usable_start + i * seg_len;
            let src_out = if i + 1 == segments {
                usable_end
            } else {
                src_in + seg_len
            };
            let score = match i {
                0 => 0.78,
                1 => 0.72,
                2 => 0.88,
                _ => 0.94,
            };
            shots.push(EpisodeShotRef {
                episode_id: ep.episode_id.clone(),
                episode_index: ep.episode_index,
                shot_id: format!("ep{}-shot{}", ep.episode_index, i + 1),
                file_path: ep.file_path.clone(),
                src_in_ms: src_in,
                src_out_ms: src_out,
                score,
                summary: format!("第 {} 集 · {}片段", ep.episode_index, labels[i as usize]),
            });
        }
    }

    GlobalShotIndex {
        session_id: session_id.into(),
        episodes,
        shots,
    }
}

/// 语音时长驱动的自适应画面对齐：根据配音时长从候选镜头池裁剪或延展镜头
pub fn align_shots_to_duration(
    candidates: &[EpisodeShotRef],
    target_ms: u64,
) -> Vec<EpisodeShotRef> {
    if candidates.is_empty() || target_ms == 0 {
        return Vec::new();
    }

    let mut aligned = Vec::new();
    let mut remaining = target_ms;

    for shot in candidates {
        if remaining == 0 {
            break;
        }
        let avail = shot.duration_ms();
        if avail == 0 {
            continue;
        }
        let take = avail.min(remaining);
        let mut cloned = shot.clone();
        cloned.src_out_ms = cloned.src_in_ms + take;
        aligned.push(cloned);
        remaining = remaining.saturating_sub(take);
    }

    // 若候选镜头总时长仍略短于配音，延展最后一个镜头的出点（受限于原片逻辑）
    if remaining > 0 {
        if let Some(last) = aligned.last_mut() {
            last.src_out_ms += remaining;
        }
    }

    aligned
}

impl CompilationPlan {
    /// 基于多集全局镜头索引自动生成合集解说分镜卡片流
    pub fn generate_from_index(
        index: &GlobalShotIndex,
        style: impl Into<String>,
        target_duration_sec: u64,
    ) -> Self {
        let style_str = style.into();
        let target_duration_ms = target_duration_sec.max(15) * 1000;
        let ep_count = index.episodes.len();

        let mut sorted_by_score = index.shots.clone();
        sorted_by_score.sort_by(|a, b| {
            b.score
                .partial_cmp(&a.score)
                .unwrap_or(std::cmp::Ordering::Equal)
        });

        // 构建 4 段式经典合集解说叙事弧：黄金 Hook -> 背景入局 -> 连续冲突 -> 高潮反转
        let first_ep = index.episodes.first().map(|e| e.episode_index).unwrap_or(1);
        let last_ep = index.episodes.last().map(|e| e.episode_index).unwrap_or(1);

        let hook_shot = sorted_by_score
            .first()
            .cloned()
            .into_iter()
            .collect::<Vec<_>>();
        let setup_shots: Vec<EpisodeShotRef> = index
            .shots
            .iter()
            .filter(|s| s.episode_index <= first_ep + (ep_count as u32 / 3))
            .take(2)
            .cloned()
            .collect();
        let conflict_shots: Vec<EpisodeShotRef> = index
            .shots
            .iter()
            .filter(|s| s.score >= 0.85)
            .take(3)
            .cloned()
            .collect();
        let climax_shots: Vec<EpisodeShotRef> = index.shots.iter().rev().take(2).cloned().collect();

        let templates = [
            (
                "黄金前3秒 Hook",
                "谁能想到，这场看似毫无悬念的局，竟然在第几集直接彻底反转！",
                "intense",
                hook_shot,
            ),
            (
                "主线入局",
                "故事从头说起，表面隐忍的主角其实早已布好全盘棋局，所有人都被蒙在鼓里。",
                "calm",
                if setup_shots.is_empty() {
                    sorted_by_score.iter().take(1).cloned().collect()
                } else {
                    setup_shots
                },
            ),
            (
                "连环冲突升级",
                "随着多方势力正面交锋，矛盾接连升级，每一次试探都在把对手逼入绝境。",
                "tense",
                if conflict_shots.is_empty() {
                    sorted_by_score.iter().take(2).cloned().collect()
                } else {
                    conflict_shots
                },
            ),
            (
                "高能反转收束",
                "直到最后摊牌时刻，所有伏笔瞬间收束，真相揭晓的那一刻全场彻底沸腾。",
                "climax",
                if climax_shots.is_empty() {
                    sorted_by_score.iter().take(1).cloned().collect()
                } else {
                    climax_shots
                },
            ),
        ];

        let cards = templates
            .into_iter()
            .enumerate()
            .map(|(idx, (phase, text, emotion, candidates))| {
                let speed = 1.05;
                let dur_ms = estimate_narration_duration_ms(text, speed);
                let aligned_shots = align_shots_to_duration(&candidates, dur_ms);
                StoryboardCard {
                    card_id: format!("card-{}", idx + 1),
                    order: idx,
                    phase_label: phase.to_string(),
                    narration_text: text.to_string(),
                    emotion: emotion.to_string(),
                    speed,
                    audio_path: None,
                    actual_duration_ms: dur_ms,
                    shot_refs: aligned_shots,
                    keep_original_audio: idx == 3,
                }
            })
            .collect();

        Self {
            session_id: index.session_id.clone(),
            style: style_str.clone(),
            target_duration_ms,
            narrative_arc_summary: format!(
                "已聚合第 {}~{} 集（共 {} 集，{} 个候选镜头），按「{}」风格压缩为 4 幕合集解说主线",
                first_ep,
                last_ep,
                ep_count,
                index.shots.len(),
                style_str
            ),
            episodes: index.episodes.clone(),
            cards,
        }
    }

    /// 卡片级局部更新：仅重算被修改卡片的时长与画面对齐，其余卡片完全复用
    pub fn update_card(
        &mut self,
        card_id: &str,
        narration_text: Option<String>,
        new_shot_refs: Option<Vec<EpisodeShotRef>>,
    ) -> bool {
        let Some(card) = self.cards.iter_mut().find(|c| c.card_id == card_id) else {
            return false;
        };

        if let Some(text) = narration_text {
            card.narration_text = text;
            card.actual_duration_ms =
                estimate_narration_duration_ms(&card.narration_text, card.speed);
            // 文案变更后清除旧配音路径并按新时长重新对齐画面
            card.audio_path = None;
            card.shot_refs = align_shots_to_duration(&card.shot_refs, card.actual_duration_ms);
        }

        if let Some(shots) = new_shot_refs {
            card.shot_refs = align_shots_to_duration(&shots, card.actual_duration_ms);
        }

        true
    }

    /// 将多集分镜卡片流确定性编译为声明式 EdlArtifact，供底层多源渲染引擎消费
    pub fn to_edl_artifact(&self, version: u32) -> EdlArtifact {
        let mut clips = Vec::new();
        let mut cursor_ms = 0u64;
        let mut clip_idx = 0usize;

        for card in &self.cards {
            for shot in &card.shot_refs {
                let dur = shot.duration_ms().max(200);
                clips.push(EdlClip {
                    clip_id: format!("{}-clip-{}", card.card_id, clip_idx),
                    asset_id: shot.file_path.clone(),
                    src_in_ms: shot.src_in_ms,
                    src_out_ms: shot.src_in_ms + dur,
                    dst_at_ms: cursor_ms,
                    speed: 1.0,
                    is_broll: false,
                    transition_in: if clip_idx == 0 {
                        Some(TransitionKind::Cut)
                    } else {
                        Some(TransitionKind::CrossDissolve)
                    },
                    transition_duration_ms: if clip_idx == 0 { 0 } else { 200 },
                });
                cursor_ms += dur;
                clip_idx += 1;
            }
        }

        EdlArtifact {
            version,
            target_duration_ms: cursor_ms,
            tracks: vec![EdlTrack {
                track_id: "video-main".to_string(),
                kind: "video".to_string(),
                clips,
            }],
            rationale: format!(
                "由 {} 张多集解说分镜卡片自动编译（总时长 {}ms）",
                self.cards.len(),
                cursor_ms
            ),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_episodes() -> Vec<EpisodeSource> {
        vec![
            EpisodeSource {
                episode_id: "ep-1".into(),
                episode_index: 1,
                title: "第1集 隐忍入局".into(),
                file_path: "/tmp/ep1.mp4".into(),
                duration_ms: 90_000,
            },
            EpisodeSource {
                episode_id: "ep-2".into(),
                episode_index: 2,
                title: "第2集 身份曝光".into(),
                file_path: "/tmp/ep2.mp4".into(),
                duration_ms: 95_000,
            },
            EpisodeSource {
                episode_id: "ep-3".into(),
                episode_index: 3,
                title: "第3集 终局反转".into(),
                file_path: "/tmp/ep3.mp4".into(),
                duration_ms: 88_000,
            },
        ]
    }

    #[test]
    fn test_multi_episode_index_plan_card_update_and_edl_compile() {
        let index = build_global_shot_index("sess-multi-1", sample_episodes());
        assert_eq!(index.episodes.len(), 3);
        assert_eq!(index.shots.len(), 12);
        // 第 1 集自动跳过前 5% 片头 (90_000 / 20 = 4_500ms)
        assert_eq!(index.shots[0].src_in_ms, 4_500);

        let mut plan = CompilationPlan::generate_from_index(&index, "悬疑强反转", 120);
        assert_eq!(plan.cards.len(), 4);
        assert!(plan.cards.iter().all(|c| !c.shot_refs.is_empty()));

        // 修改第 2 张卡片的文案，验证局部重算不影响其他卡片
        let card1_before = plan.cards[0].clone();
        let updated = plan.update_card(
            "card-2",
            Some("主角冷笑一声，直接甩出隐藏十年的真实底牌，全场瞬间鸦雀无声！".into()),
            None,
        );
        assert!(updated);
        assert_eq!(plan.cards[0], card1_before);
        assert!(plan.cards[1].actual_duration_ms >= 1500);

        // 编译为声明式 EdlArtifact 并通过无渲染预检
        let edl = plan.to_edl_artifact(1);
        assert!(edl.validate().is_ok());
        assert!(edl.target_duration_ms > 0);
        assert!(!edl.tracks[0].clips.is_empty());
    }
}
