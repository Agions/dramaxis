//! 关键帧 + RFC 6902 增量 Patch Undo/Redo 引擎

use super::project::save_project;
use crate::patch::{apply_patch, diff_json, PatchOp};
use chrono::Utc;
use soli_lume_core::domain::Project;
use rusqlite::{params, Connection, OptionalExtension, Result as SqlResult};

/// 每隔多少步增量 Patch 写入一次全量关键帧快照
const UNDO_KEYFRAME_INTERVAL: usize = 20;
/// 单项目撤销栈最大保留步数
const UNDO_MAX_DEPTH: usize = 200;

/// 从指定 undo_redo_log 记录 ID 重建完整 Project JSON（支持关键帧 + 增量 Patch 链）
fn reconstruct_value_at(
    tx: &rusqlite::Transaction<'_>,
    project_id: &str,
    target_id: i64,
) -> SqlResult<Option<serde_json::Value>> {
    // 1. 定位 target_id 之前（含自身）最近的关键帧
    let keyframe: Option<(i64, String)> = tx
        .query_row(
            r#"
            SELECT id, snapshot_json FROM undo_redo_log
            WHERE project_id = ?1 AND id <= ?2 AND is_keyframe = 1
            ORDER BY id DESC LIMIT 1
            "#,
            params![project_id, target_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?;

    let Some((kf_id, kf_json)) = keyframe else {
        return Ok(None);
    };

    let Ok(mut doc) = serde_json::from_str::<serde_json::Value>(&kf_json) else {
        return Ok(None);
    };

    if kf_id == target_id {
        return Ok(Some(doc));
    }

    // 2. 顺序重放 kf_id < id <= target_id 之间的所有增量 Patch
    let mut stmt = tx.prepare(
        r#"
        SELECT patch_json, snapshot_json, is_keyframe FROM undo_redo_log
        WHERE project_id = ?1 AND id > ?2 AND id <= ?3
        ORDER BY id ASC
        "#,
    )?;
    let rows = stmt.query_map(params![project_id, kf_id, target_id], |row| {
        Ok((
            row.get::<_, Option<String>>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, i64>(2)?,
        ))
    })?;

    for row in rows {
        let (patch_json, snap_json, is_kf) = row?;
        if is_kf != 0 && !snap_json.is_empty() {
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&snap_json) {
                doc = v;
            }
        } else if let Some(pj) = patch_json {
            if let Ok(ops) = serde_json::from_str::<Vec<PatchOp>>(&pj) {
                if let Ok(next_doc) = apply_patch(&doc, &ops) {
                    doc = next_doc;
                }
            }
        }
    }

    Ok(Some(doc))
}

/// 保存 Undo / Redo 操作记录（每 20 步落盘 1 次全量关键帧，中间步仅存 RFC 6902 增量 Patch）
pub fn save_checkpoint(
    conn: &mut Connection,
    project: &Project,
    action_name: &str,
) -> SqlResult<i64> {
    let tx = conn.transaction()?;

    // 剪除被标记为已撤销 (is_undone = 1) 的未来分支
    tx.execute(
        "DELETE FROM undo_redo_log WHERE project_id = ?1 AND is_undone = 1",
        params![project.id],
    )?;

    let current_val = serde_json::to_value(project).unwrap_or(serde_json::Value::Null);
    let now_str = Utc::now().to_rfc3339();

    // 查询当前最新活动记录 ID 与距离上次关键帧的步数
    let latest_id: Option<i64> = tx
        .query_row(
            "SELECT id FROM undo_redo_log WHERE project_id = ?1 AND is_undone = 0 ORDER BY id DESC LIMIT 1",
            params![project.id],
            |row| row.get(0),
        )
        .optional()?;

    let steps_since_kf: usize = tx
        .query_row(
            r#"
            SELECT COUNT(*) FROM undo_redo_log
            WHERE project_id = ?1 AND is_undone = 0
              AND id > COALESCE(
                  (SELECT MAX(id) FROM undo_redo_log WHERE project_id = ?1 AND is_undone = 0 AND is_keyframe = 1),
                  0
              )
            "#,
            params![project.id],
            |row| row.get::<_, i64>(0),
        )
        .unwrap_or(0) as usize;

    let should_be_keyframe = latest_id.is_none() || steps_since_kf + 1 >= UNDO_KEYFRAME_INTERVAL;

    let (is_keyframe, snapshot_json, patch_json) = if should_be_keyframe {
        (
            1i64,
            serde_json::to_string(&current_val).unwrap_or_default(),
            None,
        )
    } else if let Some(prev_id) = latest_id {
        if let Some(prev_val) = reconstruct_value_at(&tx, &project.id, prev_id)? {
            let ops = diff_json(&prev_val, &current_val);
            (
                0i64,
                String::new(),
                Some(serde_json::to_string(&ops).unwrap_or_else(|_| "[]".into())),
            )
        } else {
            (
                1i64,
                serde_json::to_string(&current_val).unwrap_or_default(),
                None,
            )
        }
    } else {
        (
            1i64,
            serde_json::to_string(&current_val).unwrap_or_default(),
            None,
        )
    };

    tx.execute(
        r#"
        INSERT INTO undo_redo_log (project_id, action_name, snapshot_json, created_at, is_undone, is_keyframe, patch_json)
        VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6)
        "#,
        params![
            project.id,
            action_name,
            snapshot_json,
            now_str,
            is_keyframe,
            patch_json
        ],
    )?;

    let insert_id = tx.last_insert_rowid();

    // 限制单项目历史栈深度最多 UNDO_MAX_DEPTH 步，裁切前确保新的最老保留节点升级为关键帧
    let total_count: i64 = tx.query_row(
        "SELECT COUNT(*) FROM undo_redo_log WHERE project_id = ?1",
        params![project.id],
        |row| row.get(0),
    )?;
    if total_count as usize > UNDO_MAX_DEPTH {
        let keep_min_id: Option<i64> = tx
            .query_row(
                "SELECT id FROM undo_redo_log WHERE project_id = ?1 ORDER BY id DESC LIMIT 1 OFFSET ?2",
                params![project.id, (UNDO_MAX_DEPTH - 1) as i64],
                |row| row.get(0),
            )
            .optional()?;

        if let Some(min_keep) = keep_min_id {
            if let Some(rebuilt) = reconstruct_value_at(&tx, &project.id, min_keep)? {
                let rebuilt_json = serde_json::to_string(&rebuilt).unwrap_or_default();
                tx.execute(
                    "UPDATE undo_redo_log SET is_keyframe = 1, snapshot_json = ?1, patch_json = NULL WHERE id = ?2",
                    params![rebuilt_json, min_keep],
                )?;
            }
            tx.execute(
                "DELETE FROM undo_redo_log WHERE project_id = ?1 AND id < ?2",
                params![project.id, min_keep],
            )?;
        }
    }

    tx.commit()?;
    Ok(insert_id)
}

/// 执行 Undo：回退一步操作 (至少保留初始基准快照)
pub fn undo(conn: &mut Connection, project_id: &str) -> SqlResult<Option<Project>> {
    let prev_value = {
        let tx = conn.transaction()?;

        let active_ids: Vec<i64> = {
            let mut stmt = tx.prepare(
                "SELECT id FROM undo_redo_log WHERE project_id = ?1 AND is_undone = 0 ORDER BY id DESC LIMIT 2",
            )?;
            let rows = stmt.query_map(params![project_id], |row| row.get::<_, i64>(0))?;
            rows.filter_map(|r| r.ok()).collect()
        };

        if active_ids.len() >= 2 {
            let active_id = active_ids[0];
            let target_id = active_ids[1];
            let rebuilt = reconstruct_value_at(&tx, project_id, target_id)?;

            tx.execute(
                "UPDATE undo_redo_log SET is_undone = 1 WHERE id = ?1",
                params![active_id],
            )?;
            tx.commit()?;
            rebuilt
        } else {
            tx.commit()?;
            None
        }
    };

    if let Some(val) = prev_value {
        if let Ok(project) = serde_json::from_value::<Project>(val) {
            let _ = save_project(conn, &project);
            return Ok(Some(project));
        }
    }

    Ok(None)
}

/// 执行 Redo：重做一步操作
pub fn redo(conn: &mut Connection, project_id: &str) -> SqlResult<Option<Project>> {
    let next_value = {
        let tx = conn.transaction()?;

        let next_undone_id: Option<i64> = tx
            .query_row(
                "SELECT id FROM undo_redo_log WHERE project_id = ?1 AND is_undone = 1 ORDER BY id ASC LIMIT 1",
                params![project_id],
                |row| row.get(0),
            )
            .optional()?;

        if let Some(undone_id) = next_undone_id {
            tx.execute(
                "UPDATE undo_redo_log SET is_undone = 0 WHERE id = ?1",
                params![undone_id],
            )?;
            let rebuilt = reconstruct_value_at(&tx, project_id, undone_id)?;
            tx.commit()?;
            rebuilt
        } else {
            tx.commit()?;
            None
        }
    };

    if let Some(val) = next_value {
        if let Ok(project) = serde_json::from_value::<Project>(val) {
            let _ = save_project(conn, &project);
            return Ok(Some(project));
        }
    }

    Ok(None)
}
