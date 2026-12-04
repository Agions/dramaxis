//! dramaxis-compose · 无状态声画时空对齐算子 (DualDrivenAligner)
//!
//! 职责收口：
//! - 全流程智能体编排与状态图执行统一由 `dramaxis-agent` (`DagOrchestrator`) 承载
//! - 本 crate 仅暴露语义与情绪双驱动的跨模态对齐计划 (`DualDrivenAligner` / `AlignmentPlan`)

pub mod align;
pub use align as alignment;

pub use align::*;
