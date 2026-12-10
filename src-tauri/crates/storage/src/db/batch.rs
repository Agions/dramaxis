//! Batch Jobs 持久化任务队列与租约机制

use chrono::{DateTime, Utc};
use soli_lume_core::domain::{BatchJob, BatchJobStatus, BatchJobType};
use rusqlite::{params, Connection, Result as SqlResult};

// ── Batch Jobs 持久化任务队列 (P2-1) ───────────────────────────────────

/// 保存或更新后台批处理任务实体 (P2-1)
pub fn save_batch_job(conn: &Connection, job: &BatchJob) -> SqlResult<()> {
    let job_type_s =
        serde_json::to_string(&job.job_type).unwrap_or_else(|_| "\"asr_transcribe\"".into());
    let status_s = job.status.to_string();
    conn.execute(
        r#"
        INSERT INTO batch_jobs (id, job_type, status, payload_json, result_json, error_message, progress, retry_count, max_retries, created_at, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
        ON CONFLICT(id) DO UPDATE SET
            status = excluded.status,
            result_json = excluded.result_json,
            error_message = excluded.error_message,
            progress = excluded.progress,
            retry_count = excluded.retry_count,
            max_retries = excluded.max_retries,
            updated_at = excluded.updated_at
        "#,
        params![
            job.id,
            job_type_s.trim_matches('"'),
            status_s,
            job.payload_json,
            job.result_json,
            job.error_message,
            job.progress,
            job.retry_count,
            job.max_retries,
            job.created_at.to_rfc3339(),
            job.updated_at.to_rfc3339(),
        ],
    )?;
    Ok(())
}

/// 查询单个后台任务
pub fn get_batch_job(conn: &Connection, id: &str) -> SqlResult<Option<BatchJob>> {
    let mut stmt = conn.prepare(
        "SELECT id, job_type, status, payload_json, result_json, error_message, progress, retry_count, max_retries, created_at, updated_at FROM batch_jobs WHERE id = ?1",
    )?;
    let mut rows = stmt.query_map(params![id], parse_batch_job_row)?;
    if let Some(r) = rows.next() {
        Ok(Some(r?))
    } else {
        Ok(None)
    }
}

/// 列出批处理任务 (可按状态过滤)
pub fn list_batch_jobs(
    conn: &Connection,
    status: Option<&str>,
    limit: usize,
) -> SqlResult<Vec<BatchJob>> {
    if let Some(st) = status {
        let mut stmt = conn.prepare(
            "SELECT id, job_type, status, payload_json, result_json, error_message, progress, retry_count, max_retries, created_at, updated_at FROM batch_jobs WHERE status = ?1 ORDER BY created_at DESC LIMIT ?2",
        )?;
        let rows = stmt.query_map(params![st, limit as i64], parse_batch_job_row)?;
        rows.collect()
    } else {
        let mut stmt = conn.prepare(
            "SELECT id, job_type, status, payload_json, result_json, error_message, progress, retry_count, max_retries, created_at, updated_at FROM batch_jobs ORDER BY created_at DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64], parse_batch_job_row)?;
        rows.collect()
    }
}

/// 从队列中单语句原子认领下一个待执行的任务 (UPDATE ... RETURNING，消除竞态)
pub fn fetch_next_pending_job(conn: &Connection) -> SqlResult<Option<BatchJob>> {
    let now = Utc::now().to_rfc3339();
    let mut stmt = conn.prepare(
        r#"
        UPDATE batch_jobs
        SET status = 'running', locked_at = ?1, updated_at = ?1
        WHERE id = (
            SELECT id FROM batch_jobs
            WHERE status = 'pending'
            ORDER BY created_at ASC
            LIMIT 1
        ) AND status = 'pending'
        RETURNING id, job_type, status, payload_json, result_json, error_message, progress, retry_count, max_retries, created_at, updated_at
        "#,
    )?;
    let mut rows = stmt.query_map(params![now], parse_batch_job_row)?;
    if let Some(r) = rows.next() {
        Ok(Some(r?))
    } else {
        Ok(None)
    }
}

/// 续租正在运行的批量任务心跳（防止长视频任务被误判为僵尸任务）
pub fn renew_batch_job_lease(conn: &Connection, id: &str) -> SqlResult<()> {
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE batch_jobs SET locked_at = ?1, updated_at = ?1 WHERE id = ?2 AND status = 'running'",
        params![now, id],
    )?;
    Ok(())
}

/// 回收因崩溃或超时滞留的僵尸 `running` 任务（未超重试上限则回退为 `pending`，否则标记 `failed`）
pub fn reclaim_stale_running_jobs(
    conn: &Connection,
    stale_before_rfc3339: &str,
) -> SqlResult<usize> {
    let now = Utc::now().to_rfc3339();
    let requeued = conn.execute(
        r#"
        UPDATE batch_jobs
        SET status = 'pending',
            retry_count = retry_count + 1,
            locked_at = NULL,
            error_message = '任务执行超时或进程异常退出，已自动重新排队',
            updated_at = ?1
        WHERE status = 'running'
          AND (locked_at IS NULL OR locked_at < ?2)
          AND (retry_count + 1) < max_retries
        "#,
        params![now, stale_before_rfc3339],
    )?;

    let failed = conn.execute(
        r#"
        UPDATE batch_jobs
        SET status = 'failed',
            retry_count = retry_count + 1,
            locked_at = NULL,
            error_message = '任务执行超时且已达最大重试次数',
            updated_at = ?1
        WHERE status = 'running'
          AND (locked_at IS NULL OR locked_at < ?2)
          AND (retry_count + 1) >= max_retries
        "#,
        params![now, stale_before_rfc3339],
    )?;

    Ok(requeued + failed)
}

/// 更新任务进度与当前阶段
pub fn update_batch_job_progress(conn: &Connection, id: &str, progress: f32) -> SqlResult<()> {
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE batch_jobs SET progress = ?1, locked_at = ?2, updated_at = ?2 WHERE id = ?3",
        params![progress, now, id],
    )?;
    Ok(())
}

/// 标记任务完成
pub fn complete_batch_job(conn: &Connection, id: &str, result_json: &str) -> SqlResult<()> {
    conn.execute(
        "UPDATE batch_jobs SET status = 'completed', progress = 100.0, result_json = ?1, locked_at = NULL, updated_at = ?2 WHERE id = ?3",
        params![result_json, Utc::now().to_rfc3339(), id],
    )?;
    Ok(())
}

/// 标记任务失败 (支持自动增加重试计数或进入重试等待)
pub fn fail_batch_job(conn: &Connection, id: &str, error: &str) -> SqlResult<()> {
    let job = get_batch_job(conn, id)?;
    if let Some(j) = job {
        let next_retry = j.retry_count + 1;
        let next_status = if next_retry < j.max_retries {
            "pending" // 自动重新排队
        } else {
            "failed"
        };
        conn.execute(
            "UPDATE batch_jobs SET status = ?1, error_message = ?2, retry_count = ?3, locked_at = NULL, updated_at = ?4 WHERE id = ?5",
            params![next_status, error, next_retry, Utc::now().to_rfc3339(), id],
        )?;
    }
    Ok(())
}

/// 取消指定任务
pub fn cancel_batch_job(conn: &Connection, id: &str) -> SqlResult<()> {
    conn.execute(
        "UPDATE batch_jobs SET status = 'cancelled', locked_at = NULL, updated_at = ?1 WHERE id = ?2",
        params![Utc::now().to_rfc3339(), id],
    )?;
    Ok(())
}

fn parse_batch_job_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<BatchJob> {
    let type_str: String = row.get(1)?;
    let status_str: String = row.get(2)?;
    let created_s: String = row.get(9)?;
    let updated_s: String = row.get(10)?;

    let job_type = match type_str.as_str() {
        "scene_analysis" => BatchJobType::SceneAnalysis,
        "script_generation" => BatchJobType::ScriptGeneration,
        "voice_synthesis" => BatchJobType::VoiceSynthesis,
        "master_render" => BatchJobType::MasterRender,
        "full_fission" => BatchJobType::FullFission,
        _ => BatchJobType::AsrTranscribe,
    };

    let status = match status_str.as_str() {
        "running" => BatchJobStatus::Running,
        "completed" => BatchJobStatus::Completed,
        "failed" => BatchJobStatus::Failed,
        "cancelled" => BatchJobStatus::Cancelled,
        _ => BatchJobStatus::Pending,
    };

    Ok(BatchJob {
        id: row.get(0)?,
        job_type,
        status,
        payload_json: row.get(3)?,
        result_json: row.get(4)?,
        error_message: row.get(5)?,
        progress: row.get(6)?,
        retry_count: row.get(7)?,
        max_retries: row.get(8)?,
        created_at: DateTime::parse_from_rfc3339(&created_s)
            .map(|d| d.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
        updated_at: DateTime::parse_from_rfc3339(&updated_s)
            .map(|d| d.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now()),
    })
}
