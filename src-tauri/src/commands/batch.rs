//! soli-lume src-tauri · 批量持久化任务队列与算力节点探测命令
//!
//! 包含:
//! - 批处理任务队列增删查与取消 (SQLite 原子性队列)
//! - 局域网/私有 GPU 算力节点健康检查与延迟探测

use chrono::Utc;
use uuid::Uuid;

use soli_lume_core::compute::{
    ComputeHealth, ComputeNodeConfig, ComputeProvider, HttpComputeProvider,
};
use soli_lume_core::domain::{BatchJob, BatchJobStatus, BatchJobType};
use soli_lume_core::error::SoliLumeError;
use soli_lume_storage::db::{
    cancel_batch_job, fetch_next_pending_job, get_batch_job, list_batch_jobs, save_batch_job,
};
use soli_lume_storage::DbPool;
use tauri::State;

use crate::batch_worker::BatchWorkerState;
use crate::commands::project::resolve_db_path;

/// 创建并提交新的批量任务到持久化队列，并立即唤醒后台 Worker
#[allow(unused_variables)]
#[tauri::command]
pub async fn batch_create_job(
    app: tauri::AppHandle,
    worker: State<'_, BatchWorkerState>,
    project_id: Option<String>,
    job_type: BatchJobType,
    payload: String,
    priority: Option<i32>,
    bundle_path: Option<String>,
) -> Result<BatchJob, SoliLumeError> {
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    let job = BatchJob {
        id: Uuid::new_v4().to_string(),
        job_type,
        status: BatchJobStatus::Pending,
        progress: 0.0,
        payload_json: payload,
        result_json: None,
        error_message: None,
        retry_count: 0,
        max_retries: 3,
        created_at: Utc::now(),
        updated_at: Utc::now(),
    };

    let job_clone = job.clone();
    DbPool::global()
        .exec(db_path, move |conn| save_batch_job(conn, &job_clone))
        .await?;
    if bundle_path.is_none() {
        worker.notify_new_job();
    }
    Ok(job)
}

/// 列举批量队列中的任务 (支持按状态过滤)
#[allow(unused_variables)]
#[tauri::command]
pub async fn batch_list_jobs(
    app: tauri::AppHandle,
    status: Option<BatchJobStatus>,
    project_id: Option<String>,
    limit: Option<usize>,
    bundle_path: Option<String>,
) -> Result<Vec<BatchJob>, SoliLumeError> {
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    let status_str = status.map(|s| s.to_string());
    let limit_val = limit.unwrap_or(50);
    DbPool::global()
        .exec(db_path, move |conn| {
            list_batch_jobs(conn, status_str.as_deref(), limit_val)
        })
        .await
}

/// 获取单个批量任务详情
#[tauri::command]
pub async fn batch_get_job(
    app: tauri::AppHandle,
    id: String,
    bundle_path: Option<String>,
) -> Result<Option<BatchJob>, SoliLumeError> {
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    DbPool::global()
        .exec(db_path, move |conn| get_batch_job(conn, &id))
        .await
}

/// 取消正在等待或运行中的批量任务（同步触发运行中子进程取消）
#[tauri::command]
pub async fn batch_cancel_job(
    app: tauri::AppHandle,
    worker: State<'_, BatchWorkerState>,
    id: String,
    bundle_path: Option<String>,
) -> Result<(), SoliLumeError> {
    worker.cancel_active(&id).await;
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    DbPool::global()
        .exec(db_path, move |conn| cancel_batch_job(conn, &id))
        .await
}

/// 原子认领并执行队列中的下一条待处理批处理任务（真实算子分发）
#[tauri::command]
pub async fn batch_process_next(
    app: tauri::AppHandle,
    worker: State<'_, BatchWorkerState>,
    bundle_path: Option<String>,
) -> Result<Option<BatchJob>, SoliLumeError> {
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    let Some(job) = DbPool::global()
        .exec(db_path.clone(), |conn| fetch_next_pending_job(conn))
        .await?
    else {
        return Ok(None);
    };

    let job_id = job.id.clone();
    crate::batch_worker::process_claimed_job(app, worker.inner().clone(), db_path.clone(), job)
        .await;

    DbPool::global()
        .exec(db_path, move |conn| get_batch_job(conn, &job_id))
        .await
}

/// 局域网/私有 GPU 外部算力节点健康检查
#[tauri::command]
pub async fn compute_check_health(
    config: ComputeNodeConfig,
) -> Result<ComputeHealth, SoliLumeError> {
    let provider = HttpComputeProvider::new(config);
    provider.health_check().await
}
