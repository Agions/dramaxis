//! soli-lume-storage::db · 嵌入式 SQLite 核心数据持久化与 Undo/Redo 引擎
//!
//! 按业务域拆分为子模块：
//! - `schema`: DDL Schema 初始化与版本迁移
//! - `project`: Project 分片哈希增量存取
//! - `undo`: 关键帧 + RFC 6902 Patch 撤销重做栈
//! - `ckpt`: Multi-Agent 状态图断点与时间旅行分叉
//! - `series`: 剧集 / 分集 / 变体 / Story Bible 管理
//! - `batch`: 持久化异步任务队列与租约回收
//! - `fts`: FTS5 trigram 台词全文检索

mod batch;
mod ckpt;
mod fts;
mod project;
mod schema;
mod series;
mod undo;

pub use batch::{
    cancel_batch_job, complete_batch_job, fail_batch_job, fetch_next_pending_job, get_batch_job,
    list_batch_jobs, reclaim_stale_running_jobs, renew_batch_job_lease, save_batch_job,
    update_batch_job_progress,
};
pub use ckpt::{
    clear_agent_checkpoints, fork_from_checkpoint, fork_from_checkpoint_at_path,
    list_agent_checkpoints, list_agent_checkpoints_at_path, load_agent_checkpoint_by_id,
    load_latest_agent_checkpoint, load_latest_project_checkpoint, save_agent_checkpoint,
    save_agent_checkpoint_at_path, save_agent_checkpoint_v2, AgentCheckpointInput,
    AgentCheckpointRecord, CheckpointStatus,
};
pub use fts::{search_script_segments_fts, ScriptSegmentHit};
pub use project::{load_project, save_project};
pub use schema::{init_database, CURRENT_SCHEMA_VERSION};
pub use series::{
    list_episodes, list_series, list_variants, load_story_bible, save_episode, save_series,
    save_story_bible, save_variant,
};
pub use undo::{redo, save_checkpoint, undo};

#[cfg(test)]
mod tests;
