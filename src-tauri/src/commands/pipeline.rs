//! src-tauri 命令 · compose 声画时空对齐算子

use soli_lume_core::error::SoliLumeError;
use soli_lume_detect::SceneVisualFeature;
use soli_lume_detect::{AlignmentPlan, DualDrivenAligner};

/// 语义 + 情绪双驱动时空对齐与微变速规划
#[tauri::command]
pub fn compose_align_script_with_scenes(
    scenes: Vec<SceneVisualFeature>,
    script_lines: Vec<String>,
    voice_duration: Option<f64>,
) -> Result<AlignmentPlan, SoliLumeError> {
    let aligner = DualDrivenAligner::new();
    let duration = voice_duration.unwrap_or(0.0);
    Ok(aligner.align(&scenes, &script_lines, duration))
}
