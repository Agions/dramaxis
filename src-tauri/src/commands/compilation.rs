//! Tauri 命令分组 · 多集聚合解说分镜编排 (`compilation_*`)

use std::sync::Arc;

use soli_lume_agent::{
    build_global_shot_index, CompilationPlan, EdlArtifact, EpisodeShotRef, EpisodeSource,
    GlobalShotIndex,
};
use soli_lume_core::error::SoliLumeError;
use tauri::State;
use tokio::sync::RwLock;

/// 多集聚合编排全局状态（与单视频 6-Agent 工作流会话状态分离）
#[derive(Debug, Default)]
pub struct CompilationState {
    pub active_shot_index: Arc<RwLock<Option<GlobalShotIndex>>>,
    pub active_compilation: Arc<RwLock<Option<CompilationPlan>>>,
}

impl CompilationState {
    pub fn new() -> Self {
        Self::default()
    }
}

/// 基于多集原片构建跨集全局索引并生成合集解说分镜卡片流
#[tauri::command]
pub async fn compilation_build_plan(
    episodes: Vec<EpisodeSource>,
    style: String,
    target_duration_sec: u64,
    state: State<'_, CompilationState>,
) -> Result<CompilationPlan, SoliLumeError> {
    if episodes.is_empty() {
        return Err(SoliLumeError::InvalidInput(
            "请至少选择 1 集原片视频".to_string(),
        ));
    }
    let session_id = format!("comp-{}", chrono::Utc::now().timestamp_millis());
    let index = build_global_shot_index(session_id, episodes);
    let plan = CompilationPlan::generate_from_index(&index, style, target_duration_sec);

    *state.active_shot_index.write().await = Some(index);
    *state.active_compilation.write().await = Some(plan.clone());
    Ok(plan)
}

/// 卡片级局部修正（修改单张分镜卡片文案或替换跨集镜头，仅局部重算该卡片）
#[tauri::command]
pub async fn compilation_update_card(
    card_id: String,
    narration_text: Option<String>,
    shot_refs: Option<Vec<EpisodeShotRef>>,
    state: State<'_, CompilationState>,
) -> Result<Option<CompilationPlan>, SoliLumeError> {
    let mut lock = state.active_compilation.write().await;
    if let Some(plan) = lock.as_mut() {
        if plan.update_card(&card_id, narration_text, shot_refs) {
            return Ok(Some(plan.clone()));
        }
    }
    Ok(None)
}

/// 获取当前多集解说分镜方案
#[tauri::command]
pub async fn compilation_get_plan(
    state: State<'_, CompilationState>,
) -> Result<Option<CompilationPlan>, SoliLumeError> {
    Ok(state.active_compilation.read().await.clone())
}

/// 将当前多集解说分镜卡片流编译为声明式 EdlArtifact 供底层多源渲染合成
#[tauri::command]
pub async fn compilation_to_edl(
    state: State<'_, CompilationState>,
) -> Result<Option<EdlArtifact>, SoliLumeError> {
    let lock = state.active_compilation.read().await;
    Ok(lock.as_ref().map(|p| p.to_edl_artifact(1)))
}
