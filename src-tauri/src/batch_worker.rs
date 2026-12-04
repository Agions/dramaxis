//! dramaxis src-tauri · 持久化后台批处理任务调度器与真实算子分发器 (P0-3)
//!
//! 职责：
//! - 维护后台异步 Worker 池，自动消费 SQLite `batch_jobs` 队列并支持崩溃后租约回收
//! - 将 6 类 `BatchJobType` 真实分发至 ASR / FFmpeg 拆条 / LLM 剧本 / TTS 配音 / 母带压制 / 矩阵裂变引擎
//! - 为每个运行中的任务绑定 `CancelToken` 与 `MediaScheduler` 并发槽位，支持即时取消与进度推送

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use chrono::{Duration as ChronoDuration, Utc};
use dramaxis_core::domain::{BatchJob, BatchJobType};
use dramaxis_core::error::{DramaxisError, LlmProviderKind};
use dramaxis_core::services::{ConfigService, ConfigSnapshot};
use dramaxis_core::{AppContext, CancelToken, MediaScheduler, ResourceSlot};
use dramaxis_detect::Ffmpeg;
use dramaxis_export::renderer::{
    execute_batch_fission_cancellable, render_video_pipeline, BatchFissionParams, RenderVideoParams,
};
use dramaxis_script::{factory_custom, LlmRequest};
use dramaxis_storage::db::{
    complete_batch_job, fail_batch_job, fetch_next_pending_job, get_batch_job,
    reclaim_stale_running_jobs, renew_batch_job_lease, update_batch_job_progress,
};
use dramaxis_storage::DbPool;
use dramaxis_subtitle::{AsrConfig, AsrProvider, AutoAsrEngine};
use dramaxis_voice::{
    engine, EdgeTtsOptions, GptSovitsOptions, MimoTtsOptions, OpenAiTtsOptions, TtsEngineConfig,
    TtsRequest,
};
use tauri::{Emitter, Manager};
use tokio::sync::{Notify, RwLock, Semaphore};

use crate::commands::project::project_dir;

/// 僵尸任务租约超时阈值（15 分钟未续租则认为上次进程异常退出）
const STALE_JOB_LEASE_MINUTES: i64 = 15;
/// 后台批处理并发任务上限（底层仍受 `MediaScheduler` 细分槽位背压保护）
const MAX_CONCURRENT_BATCH_WORKERS: usize = 4;

/// 进程级后台批处理调度状态
#[derive(Debug, Clone)]
pub struct BatchWorkerState {
    notify: Arc<Notify>,
    active_tokens: Arc<RwLock<HashMap<String, CancelToken>>>,
    started: Arc<AtomicBool>,
}

impl Default for BatchWorkerState {
    fn default() -> Self {
        Self::new()
    }
}

impl BatchWorkerState {
    pub fn new() -> Self {
        Self {
            notify: Arc::new(Notify::new()),
            active_tokens: Arc::new(RwLock::new(HashMap::new())),
            started: Arc::new(AtomicBool::new(false)),
        }
    }

    /// 唤醒后台 Worker 拉取新提交的批量任务
    pub fn notify_new_job(&self) {
        self.notify.notify_one();
    }

    /// 注册运行中任务的取消令牌
    pub async fn register_token(&self, job_id: &str, token: CancelToken) {
        self.active_tokens
            .write()
            .await
            .insert(job_id.to_string(), token);
    }

    /// 注销已结束任务的取消令牌
    pub async fn unregister_token(&self, job_id: &str) {
        self.active_tokens.write().await.remove(job_id);
    }

    /// 触发指定任务的子进程级即时取消
    pub async fn cancel_active(&self, job_id: &str) -> bool {
        if let Some(token) = self.active_tokens.read().await.get(job_id) {
            token.cancel();
            true
        } else {
            false
        }
    }

    /// 幂等启动后台批处理消费循环
    pub fn ensure_started(&self, app: tauri::AppHandle) {
        if self.started.swap(true, Ordering::SeqCst) {
            return;
        }
        let state = self.clone();
        tauri::async_runtime::spawn(async move {
            let Ok(base_dir) = project_dir(&app) else {
                tracing::warn!("无法获取默认项目目录，跳过后台 BatchWorker 初始化");
                return;
            };
            let db_path = base_dir.join("library.db");

            // 启动时先回收上次异常退出遗留的僵尸 running 任务
            let stale_cutoff =
                (Utc::now() - ChronoDuration::minutes(STALE_JOB_LEASE_MINUTES)).to_rfc3339();
            if let Ok(reclaimed) = DbPool::global()
                .exec(db_path.clone(), move |conn| {
                    reclaim_stale_running_jobs(conn, &stale_cutoff)
                })
                .await
            {
                if reclaimed > 0 {
                    tracing::info!(reclaimed, "启动时已自动回收并重排僵尸批处理任务");
                }
            }

            let worker_sem = Arc::new(Semaphore::new(MAX_CONCURRENT_BATCH_WORKERS));
            loop {
                // 尽量排空当前可执行任务直至并发上限
                let mut claimed_any = false;
                while let Ok(permit) = worker_sem.clone().try_acquire_owned() {
                    match DbPool::global()
                        .exec(db_path.clone(), |conn| fetch_next_pending_job(conn))
                        .await
                    {
                        Ok(Some(job)) => {
                            claimed_any = true;
                            let app_clone = app.clone();
                            let state_clone = state.clone();
                            let db_clone = db_path.clone();
                            tokio::spawn(async move {
                                let _permit = permit;
                                process_claimed_job(app_clone, state_clone, db_clone, job).await;
                            });
                        }
                        Ok(None) => {
                            drop(permit);
                            break;
                        }
                        Err(err) => {
                            drop(permit);
                            tracing::warn!("拉取批处理队列失败: {err}");
                            break;
                        }
                    }
                }

                if claimed_any {
                    // 短暂让出调度权继续检查是否有新空位或新任务
                    tokio::task::yield_now().await;
                }

                // 等待新任务唤醒或 30s 周期巡检僵尸租约
                tokio::select! {
                    _ = state.notify.notified() => {}
                    _ = tokio::time::sleep(Duration::from_secs(30)) => {
                        let cutoff = (Utc::now() - ChronoDuration::minutes(STALE_JOB_LEASE_MINUTES)).to_rfc3339();
                        let _ = DbPool::global()
                            .exec(db_path.clone(), move |conn| reclaim_stale_running_jobs(conn, &cutoff))
                            .await;
                    }
                }
            }
        });
    }
}

/// 处理已原子认领的单个任务：心跳续租 + 执行真实算子 + 落盘结果 + 广播状态事件
pub async fn process_claimed_job(
    app: tauri::AppHandle,
    worker_state: BatchWorkerState,
    db_path: PathBuf,
    job: BatchJob,
) {
    let job_id = job.id.clone();
    let cancel = CancelToken::new();
    worker_state.register_token(&job_id, cancel.clone()).await;

    let _ = app.emit("batch://job_updated", &job);

    // 后台心跳续租，防止长视频压制任务被误回收
    let lease_db = db_path.clone();
    let lease_job_id = job_id.clone();
    let lease_cancel = cancel.clone();
    let lease_task = tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = lease_cancel.cancelled() => break,
                _ = tokio::time::sleep(Duration::from_secs(30)) => {
                    let id = lease_job_id.clone();
                    let _ = DbPool::global()
                        .exec(lease_db.clone(), move |conn| renew_batch_job_lease(conn, &id))
                        .await;
                }
            }
        }
    });

    let id_progress = job_id.clone();
    let _ = DbPool::global()
        .exec(db_path.clone(), move |conn| {
            update_batch_job_progress(conn, &id_progress, 15.0)
        })
        .await;

    let exec_res = execute_batch_job(&app, &job, &cancel).await;
    lease_task.abort();
    worker_state.unregister_token(&job_id).await;

    match exec_res {
        Ok(result_json) => {
            let id = job_id.clone();
            let _ = DbPool::global()
                .exec(db_path.clone(), move |conn| {
                    complete_batch_job(conn, &id, &result_json)
                })
                .await;
        }
        Err(err) => {
            if !cancel.is_cancelled() {
                let id = job_id.clone();
                let msg = err.to_string();
                let _ = DbPool::global()
                    .exec(db_path.clone(), move |conn| fail_batch_job(conn, &id, &msg))
                    .await;
            }
        }
    }

    let id_fetch = job_id.clone();
    if let Ok(Some(updated)) = DbPool::global()
        .exec(db_path, move |conn| get_batch_job(conn, &id_fetch))
        .await
    {
        let _ = app.emit("batch://job_updated", &updated);
    }
}

/// 根据 `BatchJobType` 分发执行真实业务算子并返回结果 JSON 字符串
pub async fn execute_batch_job(
    app: &tauri::AppHandle,
    job: &BatchJob,
    cancel: &CancelToken,
) -> Result<String, DramaxisError> {
    if cancel.is_cancelled() {
        return Err(DramaxisError::Pipeline("批量任务已被取消".into()));
    }

    let payload: serde_json::Value = serde_json::from_str(&job.payload_json)
        .map_err(|e| DramaxisError::InvalidInput(format!("无效的任务载荷 JSON: {e}")))?;

    let config = load_config_snapshot(app).await;

    match job.job_type {
        BatchJobType::AsrTranscribe => {
            let media_str =
                extract_str(&payload, &["videoPath", "audioPath", "path"]).ok_or_else(|| {
                    DramaxisError::InvalidInput("ASR 任务缺少 videoPath / audioPath 字段".into())
                })?;
            let asr_cfg = AsrConfig {
                whisper_cli_path: config.asr_whisper_cli_path.clone().map(PathBuf::from),
                whisper_model_path: config.asr_whisper_model_path.clone().map(PathBuf::from),
                api_base_url: config.asr_api_base_url.clone(),
                api_key: config.asr_api_key.clone(),
                api_model: config
                    .asr_api_model
                    .clone()
                    .unwrap_or_else(|| "whisper-1".into()),
                language: payload
                    .get("language")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
                    .or_else(|| config.asr_language.clone())
                    .unwrap_or_else(|| "zh".into()),
            };
            let engine = AutoAsrEngine::new(asr_cfg);
            let outcome = engine
                .transcribe(Path::new(&media_str), cancel)
                .await
                .map_err(|e| DramaxisError::Pipeline(e.to_string()))?;
            serde_json::to_string(&outcome)
                .map_err(|e| DramaxisError::Other(format!("序列化 ASR 结果失败: {e}")))
        }
        BatchJobType::SceneAnalysis => {
            let video_str = extract_str(&payload, &["videoPath", "path"]).ok_or_else(|| {
                DramaxisError::InvalidInput("场景分析任务缺少 videoPath 字段".into())
            })?;
            let threshold = payload
                .get("threshold")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.3);
            let video_path = Path::new(&video_str);
            if !video_path.exists() {
                return Err(DramaxisError::InvalidInput(format!(
                    "视频文件不存在: {video_str}"
                )));
            }
            let ffmpeg = Ffmpeg::discover()?;
            let probe = ffmpeg.probe_cancellable(video_path, cancel).await?;
            let cuts = ffmpeg.detect_scenes(video_path, threshold).await?;
            Ok(serde_json::json!({
                "videoPath": video_str,
                "totalCuts": cuts.len(),
                "cuts": cuts,
                "probe": probe,
            })
            .to_string())
        }
        BatchJobType::ScriptGeneration => {
            let user_prompt =
                extract_str(&payload, &["user", "prompt", "text"]).ok_or_else(|| {
                    DramaxisError::InvalidInput("剧本生成任务缺少 prompt / user 字段".into())
                })?;
            let system_prompt = extract_str(&payload, &["system"]).unwrap_or_else(|| {
                "你是资深短剧与影视解说编剧，请生成结构紧凑、节奏紧凑的第一人称解说文案。".into()
            });
            let kind: LlmProviderKind =
                config.llm_provider.parse().unwrap_or(LlmProviderKind::Qwen);
            let api_key = config.llm_api_key.clone().unwrap_or_default();
            let _permit = MediaScheduler::global()
                .acquire_cancellable(ResourceSlot::LlmApi, cancel)
                .await
                .ok_or_else(|| DramaxisError::Pipeline("LLM 任务已取消".into()))?;
            let provider = factory_custom(kind, api_key, config.llm_base_url.clone());
            let req = LlmRequest {
                system: system_prompt,
                user: user_prompt,
                model: payload
                    .get("model")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
                    .or_else(|| config.llm_model.clone()),
                max_tokens: payload
                    .get("maxTokens")
                    .and_then(|v| v.as_u64())
                    .map(|n| n as u32),
                temperature: payload
                    .get("temperature")
                    .and_then(|v| v.as_f64())
                    .map(|f| f as f32),
                stream: false,
                images_base64: Vec::new(),
            };
            let resp = provider.chat(&req).await?;
            serde_json::to_string(&resp)
                .map_err(|e| DramaxisError::Other(format!("序列化剧本结果失败: {e}")))
        }
        BatchJobType::VoiceSynthesis => {
            let text = extract_str(&payload, &["text", "narrationText"])
                .ok_or_else(|| DramaxisError::InvalidInput("配音任务缺少 text 字段".into()))?;
            let out_path = extract_str(&payload, &["outputPath"])
                .map(PathBuf::from)
                .unwrap_or_else(|| {
                    std::env::temp_dir().join(format!("dramaxis_batch_tts_{}.mp3", job.id))
                });
            let voice = extract_str(&payload, &["voice"]).or_else(|| config.tts_voice.clone());
            let rate_percent = payload
                .get("ratePercent")
                .and_then(|v| v.as_i64())
                .unwrap_or(0) as i32;
            let _permit = MediaScheduler::global()
                .acquire_cancellable(ResourceSlot::TtsApi, cancel)
                .await
                .ok_or_else(|| DramaxisError::Pipeline("TTS 任务已取消".into()))?;
            let tts_engine = build_tts_from_config(&config, voice.clone());
            let outcome = tts_engine
                .synthesize(&TtsRequest {
                    text,
                    voice,
                    rate_percent,
                    output_path: out_path.clone(),
                })
                .await?;
            Ok(serde_json::json!({
                "outputPath": out_path.to_string_lossy(),
                "format": outcome.format,
                "bytesWritten": outcome.bytes_written,
            })
            .to_string())
        }
        BatchJobType::MasterRender => {
            let params: RenderVideoParams = serde_json::from_value(payload)
                .map_err(|e| DramaxisError::InvalidInput(format!("母带渲染任务参数无效: {e}")))?;
            let output_file = params
                .output_path
                .clone()
                .map(PathBuf::from)
                .unwrap_or_else(|| {
                    app.path()
                        .download_dir()
                        .unwrap_or_else(|_| std::env::temp_dir())
                        .join(format!("dramaxis_batch_{}.mp4", job.id))
                });
            let (dur, bytes) = render_video_pipeline(
                &params.video_path,
                params.voice_path.as_deref(),
                &params.subtitles,
                params.platform_preset.as_deref(),
                params.enable_ambient_blur.unwrap_or(true),
                &params.dedup.unwrap_or_default(),
                params.scene_cuts.as_deref(),
                params.bgm_path.as_deref(),
                params.bgm_volume,
                params.enable_audio_ducking.unwrap_or(true),
                params.subtitle_style.as_deref(),
                &output_file,
                None,
            )
            .await?;
            Ok(serde_json::json!({
                "outputPath": output_file,
                "durationSeconds": dur,
                "sizeBytes": bytes,
            })
            .to_string())
        }
        BatchJobType::FullFission => {
            let params: BatchFissionParams = serde_json::from_value(payload)
                .map_err(|e| DramaxisError::InvalidInput(format!("批量裂变任务参数无效: {e}")))?;
            let output_dir = params
                .output_dir
                .clone()
                .map(PathBuf::from)
                .unwrap_or_else(|| {
                    app.path()
                        .download_dir()
                        .unwrap_or_else(|_| std::env::temp_dir())
                        .join(format!("fission_batch_{}", job.id))
                });
            let res =
                execute_batch_fission_cancellable(params, &output_dir, cancel, |_, _, _, _| {})
                    .await?;
            serde_json::to_string(&res)
                .map_err(|e| DramaxisError::Other(format!("序列化裂变结果失败: {e}")))
        }
    }
}

async fn load_config_snapshot(app: &tauri::AppHandle) -> ConfigSnapshot {
    if let Some(ctx) = app.try_state::<AppContext>() {
        if let Ok(cfg) = ctx.service::<ConfigService>().await {
            return cfg.snapshot().await;
        }
    }
    ConfigSnapshot::default()
}

fn extract_str(val: &serde_json::Value, keys: &[&str]) -> Option<String> {
    keys.iter().find_map(|k| {
        val.get(*k)
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string)
    })
}

fn build_tts_from_config(
    config: &ConfigSnapshot,
    voice_override: Option<String>,
) -> Box<dyn dramaxis_voice::TtsEngine> {
    let provider = config.tts_provider.as_deref().unwrap_or("edge");
    let voice = voice_override
        .or_else(|| config.tts_voice.clone())
        .unwrap_or_else(|| "zh-CN-XiaoxiaoNeural".into());
    let cfg = match provider {
        "open-ai" | "openai" | "custom" | "mossland" => TtsEngineConfig::OpenAi(OpenAiTtsOptions {
            api_key: config
                .tts_api_key
                .clone()
                .or_else(|| config.llm_api_key.clone())
                .unwrap_or_default(),
            base_url: config
                .tts_base_url
                .clone()
                .unwrap_or_else(|| "https://api.openai.com/v1".into()),
            model: config.tts_model.clone().unwrap_or_else(|| "tts-1".into()),
            voice,
        }),
        "mimo" => TtsEngineConfig::Mimo(MimoTtsOptions {
            api_key: config.tts_api_key.clone().unwrap_or_default(),
            base_url: config
                .tts_base_url
                .clone()
                .unwrap_or_else(|| "https://api.xiaomimimo.com/v1".into()),
            model: config
                .tts_model
                .clone()
                .unwrap_or_else(|| "mimo-v2.5-tts".into()),
            voice,
        }),
        "gpt-sovits" => TtsEngineConfig::GptSovits(GptSovitsOptions {
            base_url: config
                .tts_base_url
                .clone()
                .unwrap_or_else(|| "http://127.0.0.1:9880".into()),
            ref_audio_path: config.tts_ref_audio_path.clone().unwrap_or_default(),
            prompt_text: config.tts_prompt_text.clone().unwrap_or_default(),
            prompt_lang: "zh".into(),
        }),
        _ => TtsEngineConfig::Edge(EdgeTtsOptions { voice }),
    };
    engine(cfg)
}
