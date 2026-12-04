//! Multi-Agent 状态图断点持久化与 Time-Travel 分叉

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension, Result as SqlResult};
use serde::{Deserialize, Serialize};

/// Multi-Agent 检查点状态（支持中断挂起、异常、Time-Travel 回退分叉）
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum CheckpointStatus {
    #[default]
    Completed,
    Interrupted,
    Failed,
    RolledBack,
}

impl CheckpointStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Completed => "completed",
            Self::Interrupted => "interrupted",
            Self::Failed => "failed",
            Self::RolledBack => "rolled_back",
        }
    }

    pub fn from_str_lossy(s: &str) -> Self {
        match s {
            "interrupted" => Self::Interrupted,
            "failed" => Self::Failed,
            "rolled_back" => Self::RolledBack,
            _ => Self::Completed,
        }
    }
}

/// Multi-Agent 状态图断点持久化记录
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AgentCheckpointRecord {
    pub id: i64,
    pub checkpoint_id: String,
    pub parent_checkpoint_id: Option<String>,
    pub session_id: String,
    pub project_id: String,
    pub node_id: String,
    pub workflow_profile: String,
    pub status: String,
    pub blackboard_json: String,
    pub dag_snapshot_json: String,
    pub interrupt_payload_json: Option<String>,
    pub human_patch_json: Option<String>,
    pub created_at: String,
}

/// 写入检查点的强类型参数（支持树状分叉与人工干预负载）
#[derive(Debug, Clone)]
pub struct AgentCheckpointInput {
    pub checkpoint_id: Option<String>,
    pub parent_checkpoint_id: Option<String>,
    pub session_id: String,
    pub project_id: String,
    pub node_id: String,
    pub workflow_profile: String,
    pub status: CheckpointStatus,
    pub blackboard_json: String,
    pub dag_snapshot_json: String,
    pub interrupt_payload_json: Option<String>,
    pub human_patch_json: Option<String>,
}

// ════════════════════════════════════════════════════════════════════════
// Multi-Agent 状态图断点持久化 (agent_checkpoints)
// ════════════════════════════════════════════════════════════════════════

fn next_checkpoint_id() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQ: AtomicU64 = AtomicU64::new(1);
    let ts = Utc::now().timestamp_millis();
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    format!("ckpt-{ts}-{seq}")
}

fn row_to_checkpoint(row: &rusqlite::Row<'_>) -> SqlResult<AgentCheckpointRecord> {
    Ok(AgentCheckpointRecord {
        id: row.get(0)?,
        checkpoint_id: row.get(1)?,
        parent_checkpoint_id: row.get(2)?,
        session_id: row.get(3)?,
        project_id: row.get(4)?,
        node_id: row.get(5)?,
        workflow_profile: row.get(6)?,
        status: row.get(7)?,
        blackboard_json: row.get(8)?,
        dag_snapshot_json: row.get(9)?,
        interrupt_payload_json: row.get(10)?,
        human_patch_json: row.get(11)?,
        created_at: row.get(12)?,
    })
}

const CHECKPOINT_SELECT_COLS: &str = "id, checkpoint_id, parent_checkpoint_id, session_id, project_id, node_id, workflow_profile, status, blackboard_json, dag_snapshot_json, interrupt_payload_json, human_patch_json, created_at";

/// 保存全节点检查点（支持树状分叉、HITL 挂起负载与人工 Patch 记录）
pub fn save_agent_checkpoint_v2(
    conn: &Connection,
    input: &AgentCheckpointInput,
) -> SqlResult<AgentCheckpointRecord> {
    let ckpt_id = input
        .checkpoint_id
        .clone()
        .unwrap_or_else(next_checkpoint_id);
    let now_str = Utc::now().to_rfc3339();
    conn.execute(
        r#"
        INSERT INTO agent_checkpoints (
            checkpoint_id, parent_checkpoint_id, session_id, project_id, node_id,
            workflow_profile, status, blackboard_json, dag_snapshot_json,
            interrupt_payload_json, human_patch_json, created_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
        "#,
        params![
            ckpt_id,
            input.parent_checkpoint_id,
            input.session_id,
            input.project_id,
            input.node_id,
            input.workflow_profile,
            input.status.as_str(),
            input.blackboard_json,
            input.dag_snapshot_json,
            input.interrupt_payload_json,
            input.human_patch_json,
            now_str
        ],
    )?;
    let row_id = conn.last_insert_rowid();
    Ok(AgentCheckpointRecord {
        id: row_id,
        checkpoint_id: ckpt_id,
        parent_checkpoint_id: input.parent_checkpoint_id.clone(),
        session_id: input.session_id.clone(),
        project_id: input.project_id.clone(),
        node_id: input.node_id.clone(),
        workflow_profile: input.workflow_profile.clone(),
        status: input.status.as_str().to_string(),
        blackboard_json: input.blackboard_json.clone(),
        dag_snapshot_json: input.dag_snapshot_json.clone(),
        interrupt_payload_json: input.interrupt_payload_json.clone(),
        human_patch_json: input.human_patch_json.clone(),
        created_at: now_str,
    })
}

/// 保存一次 Multi-Agent 节点执行断点（向后兼容入口）
pub fn save_agent_checkpoint(
    conn: &Connection,
    session_id: &str,
    project_id: &str,
    node_id: &str,
    workflow_profile: &str,
    blackboard_json: &str,
    dag_snapshot_json: &str,
) -> SqlResult<i64> {
    let rec = save_agent_checkpoint_v2(
        conn,
        &AgentCheckpointInput {
            checkpoint_id: None,
            parent_checkpoint_id: None,
            session_id: session_id.to_string(),
            project_id: project_id.to_string(),
            node_id: node_id.to_string(),
            workflow_profile: workflow_profile.to_string(),
            status: CheckpointStatus::Completed,
            blackboard_json: blackboard_json.to_string(),
            dag_snapshot_json: dag_snapshot_json.to_string(),
            interrupt_payload_json: None,
            human_patch_json: None,
        },
    )?;
    Ok(rec.id)
}

/// 按 checkpoint_id 精确查询历史检查点（Time-Travel 定位）
pub fn load_agent_checkpoint_by_id(
    conn: &Connection,
    checkpoint_id: &str,
) -> SqlResult<Option<AgentCheckpointRecord>> {
    let sql = format!(
        "SELECT {CHECKPOINT_SELECT_COLS} FROM agent_checkpoints WHERE checkpoint_id = ?1 LIMIT 1"
    );
    conn.query_row(&sql, params![checkpoint_id], row_to_checkpoint)
        .optional()
}

/// 从指定历史检查点分叉回退（Time-Travel Rollback），生成新的分支检查点
pub fn fork_from_checkpoint(
    conn: &Connection,
    target_checkpoint_id: &str,
    human_patch_json: Option<&str>,
) -> SqlResult<Option<AgentCheckpointRecord>> {
    let Some(target) = load_agent_checkpoint_by_id(conn, target_checkpoint_id)? else {
        return Ok(None);
    };
    let forked = save_agent_checkpoint_v2(
        conn,
        &AgentCheckpointInput {
            checkpoint_id: None,
            parent_checkpoint_id: Some(target.checkpoint_id.clone()),
            session_id: target.session_id.clone(),
            project_id: target.project_id.clone(),
            node_id: target.node_id.clone(),
            workflow_profile: target.workflow_profile.clone(),
            status: CheckpointStatus::RolledBack,
            blackboard_json: target.blackboard_json.clone(),
            dag_snapshot_json: target.dag_snapshot_json.clone(),
            interrupt_payload_json: None,
            human_patch_json: human_patch_json.map(str::to_string),
        },
    )?;
    Ok(Some(forked))
}

/// 读取指定 session 的最新 Agent 断点
pub fn load_latest_agent_checkpoint(
    conn: &Connection,
    session_id: &str,
) -> SqlResult<Option<AgentCheckpointRecord>> {
    let sql = format!(
        "SELECT {CHECKPOINT_SELECT_COLS} FROM agent_checkpoints WHERE session_id = ?1 ORDER BY id DESC LIMIT 1"
    );
    conn.query_row(&sql, params![session_id], row_to_checkpoint)
        .optional()
}

/// 读取指定 project 的最新 Agent 断点（用于重新打开项目时恢复上次未完成的工作流）
pub fn load_latest_project_checkpoint(
    conn: &Connection,
    project_id: &str,
) -> SqlResult<Option<AgentCheckpointRecord>> {
    let sql = format!(
        "SELECT {CHECKPOINT_SELECT_COLS} FROM agent_checkpoints WHERE project_id = ?1 ORDER BY id DESC LIMIT 1"
    );
    conn.query_row(&sql, params![project_id], row_to_checkpoint)
        .optional()
}

/// 列出指定 session 的全部断点历史
pub fn list_agent_checkpoints(
    conn: &Connection,
    session_id: &str,
) -> SqlResult<Vec<AgentCheckpointRecord>> {
    let sql = format!(
        "SELECT {CHECKPOINT_SELECT_COLS} FROM agent_checkpoints WHERE session_id = ?1 ORDER BY id ASC"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params![session_id], row_to_checkpoint)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

/// 清理指定 session 的断点记录
pub fn clear_agent_checkpoints(conn: &Connection, session_id: &str) -> SqlResult<usize> {
    conn.execute(
        "DELETE FROM agent_checkpoints WHERE session_id = ?1",
        params![session_id],
    )
}

/// 便捷落盘入口：在指定 SQLite 文件路径上自动通过连接池写入 Agent 断点（供 Tauri 宿主回调使用）
pub fn save_agent_checkpoint_at_path(
    db_path: &std::path::Path,
    session_id: &str,
    project_id: &str,
    node_id: &str,
    workflow_profile: &str,
    blackboard_json: &str,
    dag_snapshot_json: &str,
) -> SqlResult<i64> {
    crate::pool::DbPool::global().with_conn(db_path, |conn| {
        save_agent_checkpoint(
            conn,
            session_id,
            project_id,
            node_id,
            workflow_profile,
            blackboard_json,
            dag_snapshot_json,
        )
    })
}

/// 便捷查询入口：从指定 SQLite 文件路径通过连接池读取会话检查点历史
pub fn list_agent_checkpoints_at_path(
    db_path: &std::path::Path,
    session_id: &str,
) -> SqlResult<Vec<AgentCheckpointRecord>> {
    crate::pool::DbPool::global()
        .with_conn(db_path, |conn| list_agent_checkpoints(conn, session_id))
}

/// 便捷回退入口：在指定 SQLite 文件路径上通过连接池从历史检查点分叉回退
pub fn fork_from_checkpoint_at_path(
    db_path: &std::path::Path,
    target_checkpoint_id: &str,
    human_patch_json: Option<&str>,
) -> SqlResult<Option<AgentCheckpointRecord>> {
    crate::pool::DbPool::global().with_conn(db_path, |conn| {
        fork_from_checkpoint(conn, target_checkpoint_id, human_patch_json)
    })
}
