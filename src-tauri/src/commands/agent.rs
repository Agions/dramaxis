//! Tauri 命令分组 · dramaxis-agent 多智能体协同服务 (按 Project 隔离会话与断点存储)

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;

use dramaxis_agent::{
    AgentContext, AgentEventPayload, AgentRuntimeDeps, Blackboard, BreakpointRequest,
    DagOrchestrator, DagSnapshot, EdlOp, EventEmitter, WorkflowProfile,
};
use dramaxis_core::domain::Project;
use dramaxis_core::error::DramaxisError;
use dramaxis_core::services::{ConfigService, ConfigSnapshot};
use dramaxis_core::{AppContext, CancelToken};
use dramaxis_storage::db::{
    fork_from_checkpoint, list_agent_checkpoints, save_agent_checkpoint, AgentCheckpointRecord,
};
use dramaxis_storage::DbPool;
use tauri::{Emitter, State};
use tokio::sync::{mpsc, oneshot, RwLock};

use crate::commands::project::resolve_project_db_path;

#[derive(Debug, Default)]
struct SnapshotSlot {
    seq: u64,
    snapshot: Option<DagSnapshot>,
}

enum CheckpointMsg {
    Save {
        session_id: String,
        project_id: String,
        node_id: String,
        profile: String,
        blackboard_json: String,
        dag_snapshot_json: String,
    },
    Flush(oneshot::Sender<()>),
}

/// 异步串行检查点写入器：彻底消除 `block_in_place` 与并发写乱序竞争
#[derive(Clone)]
struct CheckpointWriter {
    tx: mpsc::UnboundedSender<CheckpointMsg>,
}

impl CheckpointWriter {
    fn spawn(db_path: PathBuf) -> Self {
        let (tx, mut rx) = mpsc::unbounded_channel::<CheckpointMsg>();
        tokio::spawn(async move {
            while let Some(msg) = rx.recv().await {
                match msg {
                    CheckpointMsg::Save {
                        session_id,
                        project_id,
                        node_id,
                        profile,
                        blackboard_json,
                        dag_snapshot_json,
                    } => {
                        let path = db_path.clone();
                        let node_label = node_id.clone();
                        let res = DbPool::global()
                            .exec(path, move |conn| {
                                save_agent_checkpoint(
                                    conn,
                                    &session_id,
                                    &project_id,
                                    &node_id,
                                    &profile,
                                    &blackboard_json,
                                    &dag_snapshot_json,
                                )
                            })
                            .await;
                        if let Err(e) = res {
                            tracing::warn!(node = %node_label, "持久化 Agent 断点失败: {e}");
                        }
                    }
                    CheckpointMsg::Flush(ack) => {
                        let _ = ack.send(());
                    }
                }
            }
        });
        Self { tx }
    }

    fn enqueue(
        &self,
        session_id: &str,
        project_id: &str,
        node_id: &str,
        profile: &str,
        blackboard_json: &str,
        dag_snapshot_json: &str,
    ) {
        let _ = self.tx.send(CheckpointMsg::Save {
            session_id: session_id.to_string(),
            project_id: project_id.to_string(),
            node_id: node_id.to_string(),
            profile: profile.to_string(),
            blackboard_json: blackboard_json.to_string(),
            dag_snapshot_json: dag_snapshot_json.to_string(),
        });
    }

    async fn flush(&self) {
        let (tx, rx) = oneshot::channel();
        if self.tx.send(CheckpointMsg::Flush(tx)).is_ok() {
            let _ = rx.await;
        }
    }
}

fn record_snapshot(
    seq_gen: &AtomicU64,
    slot: &std::sync::RwLock<SnapshotSlot>,
    snapshot: DagSnapshot,
) {
    let seq = seq_gen.fetch_add(1, Ordering::SeqCst) + 1;
    if let Ok(mut guard) = slot.write() {
        if seq >= guard.seq {
            guard.seq = seq;
            guard.snapshot = Some(snapshot);
        }
    }
}

fn read_snapshot(slot: &std::sync::RwLock<SnapshotSlot>) -> Option<DagSnapshot> {
    slot.read().ok().and_then(|g| g.snapshot.clone())
}

/// 单项目隔离的 Multi-Agent 工作流会话
pub struct ProjectAgentSession {
    #[allow(dead_code)]
    pub session_id: String,
    pub db_path: PathBuf,
    pub dag: tokio::sync::Mutex<Option<DagOrchestrator>>,
    pub is_dag_running: AtomicBool,
    pub hitl_overrides: Arc<std::sync::RwLock<HashMap<String, bool>>>,
    pub pending_invalidations: Arc<std::sync::RwLock<Vec<String>>>,
    pub context: Arc<RwLock<AgentContext>>,
    pub cancel_token: CancelToken,
    latest_snapshot: Arc<std::sync::RwLock<SnapshotSlot>>,
    snapshot_seq: Arc<AtomicU64>,
    checkpoint_writer: CheckpointWriter,
}

impl ProjectAgentSession {
    fn create(
        ctx: AgentContext,
        profile: WorkflowProfile,
        runtime_deps: AgentRuntimeDeps,
        db_path: PathBuf,
        forward_emitter: Option<EventEmitter>,
    ) -> Self {
        let session_id = ctx.session_id.clone();
        let latest_snapshot = Arc::new(std::sync::RwLock::new(SnapshotSlot::default()));
        let snapshot_seq = Arc::new(AtomicU64::new(0));
        let checkpoint_writer = CheckpointWriter::spawn(db_path.clone());

        let seq_clone = Arc::clone(&snapshot_seq);
        let slot_clone = Arc::clone(&latest_snapshot);
        let emitter: EventEmitter = Arc::new(move |payload: AgentEventPayload| {
            if let AgentEventPayload::DagProgress { ref snapshot } = payload {
                record_snapshot(&seq_clone, &slot_clone, snapshot.clone());
            }
            if let Some(ref inner) = forward_emitter {
                inner(payload);
            }
        });

        let writer_clone = checkpoint_writer.clone();
        let checkpoint_hook = Arc::new(
            move |sid: &str, pid: &str, node_id: &str, prof: &str, bb: &str, snap: &str| {
                writer_clone.enqueue(sid, pid, node_id, prof, bb, snap);
            },
        );

        let dag = DagOrchestrator::with_profile(ctx, profile)
            .with_emitter(emitter)
            .with_checkpoint_hook(checkpoint_hook)
            .with_deps(Arc::new(runtime_deps));

        let context = dag.context.clone();
        let cancel_token = dag.cancel_token.clone();
        let hitl_overrides = dag.hitl_overrides.clone();
        let pending_invalidations = dag.pending_invalidations.clone();

        Self {
            session_id,
            db_path,
            dag: tokio::sync::Mutex::new(Some(dag)),
            is_dag_running: AtomicBool::new(false),
            hitl_overrides,
            pending_invalidations,
            context,
            cancel_token,
            latest_snapshot,
            snapshot_seq,
            checkpoint_writer,
        }
    }

    async fn run_dag(&self) -> Result<Option<BreakpointRequest>, DramaxisError> {
        let mut dag = {
            let mut lock = self.dag.lock().await;
            if self.is_dag_running.load(Ordering::SeqCst) {
                return Err(DramaxisError::Pipeline(
                    "DAG 智能体工作流正在执行中".to_string(),
                ));
            }
            let dag = lock
                .take()
                .ok_or_else(|| DramaxisError::Pipeline("DAG 智能体调度器尚未初始化".to_string()))?;
            self.is_dag_running.store(true, Ordering::SeqCst);
            dag
        };

        let result = dag.run_dag().await;
        let snap = dag.snapshot().await;
        record_snapshot(&self.snapshot_seq, &self.latest_snapshot, snap);
        *self.dag.lock().await = Some(dag);
        self.is_dag_running.store(false, Ordering::SeqCst);
        self.checkpoint_writer.flush().await;

        result.map_err(|e| DramaxisError::Pipeline(e.to_string()))
    }

    async fn resume_breakpoint(
        &self,
        action: &str,
        feedback: Option<String>,
    ) -> Result<Option<BreakpointRequest>, DramaxisError> {
        let mut dag = {
            let mut lock = self.dag.lock().await;
            if self.is_dag_running.load(Ordering::SeqCst) {
                return Err(DramaxisError::Pipeline(
                    "DAG 智能体工作流正在执行中".to_string(),
                ));
            }
            let dag = lock
                .take()
                .ok_or_else(|| DramaxisError::Pipeline("DAG 智能体调度器尚未初始化".to_string()))?;
            self.is_dag_running.store(true, Ordering::SeqCst);
            dag
        };

        let result = dag.resume_breakpoint(action, feedback).await;
        let snap = dag.snapshot().await;
        record_snapshot(&self.snapshot_seq, &self.latest_snapshot, snap);
        *self.dag.lock().await = Some(dag);
        self.is_dag_running.store(false, Ordering::SeqCst);
        self.checkpoint_writer.flush().await;

        result.map_err(|e| DramaxisError::Pipeline(e.to_string()))
    }

    async fn snapshot(&self) -> Option<DagSnapshot> {
        if let Some(snap) = read_snapshot(&self.latest_snapshot) {
            return Some(snap);
        }
        let lock = self.dag.lock().await;
        if let Some(dag) = lock.as_ref() {
            Some(dag.snapshot().await)
        } else {
            None
        }
    }

    fn set_hitl_gate(
        &self,
        node_id: &str,
        enabled: bool,
        dag_opt: Option<&mut DagOrchestrator>,
    ) -> bool {
        if let Some(dag) = dag_opt {
            return dag.set_node_hitl_gate(node_id, enabled);
        }
        if let Ok(mut map) = self.hitl_overrides.write() {
            map.insert(node_id.to_string(), enabled);
            return true;
        }
        false
    }

    async fn apply_edl_patch(&self, ops: &[EdlOp]) -> Result<usize, DramaxisError> {
        if !self.is_dag_running.load(Ordering::SeqCst) {
            let mut lock = self.dag.lock().await;
            if let Some(dag) = lock.as_mut() {
                let applied = dag.apply_edl_patch_and_invalidate(ops).await;
                let snap = dag.snapshot().await;
                record_snapshot(&self.snapshot_seq, &self.latest_snapshot, snap);
                return Ok(applied);
            }
        }

        let applied = {
            let mut ctx = self.context.write().await;
            ctx.blackboard.apply_edl_ops(ops)
        };
        if applied > 0 {
            if let Ok(mut queue) = self.pending_invalidations.write() {
                queue.push("timeline_compose".to_string());
            }
        }
        Ok(applied)
    }
}

/// 按项目 ID 隔离的多智能体会话管理器
pub struct AgentServiceState {
    pub sessions: RwLock<HashMap<String, Arc<ProjectAgentSession>>>,
    pub active_project_id: RwLock<Option<String>>,
}

impl Default for AgentServiceState {
    fn default() -> Self {
        Self::new()
    }
}

impl AgentServiceState {
    pub fn new() -> Self {
        Self {
            sessions: RwLock::new(HashMap::new()),
            active_project_id: RwLock::new(None),
        }
    }

    pub async fn start_session(
        &self,
        ctx: AgentContext,
        profile: WorkflowProfile,
        runtime_deps: AgentRuntimeDeps,
        db_path: PathBuf,
        forward_emitter: Option<EventEmitter>,
    ) -> Arc<ProjectAgentSession> {
        let project_id = ctx.project.id.clone();
        let session = Arc::new(ProjectAgentSession::create(
            ctx,
            profile,
            runtime_deps,
            db_path,
            forward_emitter,
        ));

        let init_snap = {
            let lock = session.dag.lock().await;
            if let Some(dag) = lock.as_ref() {
                Some(dag.snapshot().await)
            } else {
                None
            }
        };
        if let Some(snap) = init_snap {
            record_snapshot(&session.snapshot_seq, &session.latest_snapshot, snap);
        }

        let prev = {
            let mut map = self.sessions.write().await;
            map.insert(project_id.clone(), Arc::clone(&session))
        };
        if let Some(old_session) = prev {
            old_session.cancel_token.cancel();
        }
        *self.active_project_id.write().await = Some(project_id);
        session
    }

    pub async fn resolve_session(
        &self,
        project_id: Option<&str>,
    ) -> Option<Arc<ProjectAgentSession>> {
        let target_pid = match project_id {
            Some(pid) if !pid.trim().is_empty() => pid.to_string(),
            _ => self.active_project_id.read().await.clone()?,
        };
        self.sessions.read().await.get(&target_pid).cloned()
    }
}

fn require_session_err() -> DramaxisError {
    DramaxisError::Pipeline("DAG 智能体调度器尚未初始化".to_string())
}

/// 启动多智能体团队协同 (按项目创建独立会话与 `<proj>.dramaxis/project.db` 检查点写入通道)
#[tauri::command]
pub async fn agent_start(
    app_handle: tauri::AppHandle,
    project: Project,
    auto_mode: bool,
    workflow_profile: Option<WorkflowProfile>,
    bundle_path: Option<String>,
    app_ctx: State<'_, AppContext>,
    state: State<'_, AgentServiceState>,
) -> Result<AgentContext, DramaxisError> {
    let db_path = resolve_project_db_path(&app_handle, Some(&project.id), bundle_path.as_deref())?;
    let mut ctx = AgentContext::new(project, auto_mode);
    let mut runtime_deps = AgentRuntimeDeps::default();

    // 自动装配当前设置中的 LLM 与 TTS 凭证至 Rust 后端私有依赖容器 (绝不透传至前端 IPC)
    if let Ok(cfg_svc) = app_ctx.service::<ConfigService>().await {
        let snap: ConfigSnapshot = cfg_svc.snapshot().await;
        runtime_deps = AgentRuntimeDeps::from_config(&snap);
        if let Some(model) = snap.llm_model {
            ctx.memory.insert("llm_model".to_string(), model);
        }
        if let Some(base_url) = snap.llm_base_url {
            ctx.memory.insert("llm_base_url".to_string(), base_url);
        }
        if let Some(matrix) = snap.agent_model_matrix {
            let mut sanitized_matrix = matrix.clone();
            if let Some(ref mut vc) = sanitized_matrix.visual_critic {
                vc.api_key = None;
            }
            if let Some(ref mut sw) = sanitized_matrix.screenwriter {
                sw.api_key = None;
            }
            if let Some(ref mut qr) = sanitized_matrix.quality_reviewer {
                qr.api_key = None;
            }
            if let Some(ref mut dir) = sanitized_matrix.director {
                dir.api_key = None;
            }

            if let Ok(matrix_json) = serde_json::to_string(&sanitized_matrix) {
                ctx.memory
                    .insert("agent_model_matrix_json".to_string(), matrix_json);
            }
        }
        ctx.memory
            .insert("llm_provider".to_string(), snap.llm_provider.to_string());
    }

    let handle_clone = app_handle.clone();
    let forward_emitter: EventEmitter = Arc::new(move |payload: AgentEventPayload| {
        let _ = handle_clone.emit("agent://event", payload);
    });

    let sanitized = ctx.sanitized_for_ipc();
    state
        .start_session(
            ctx,
            workflow_profile.unwrap_or_default(),
            runtime_deps,
            db_path,
            Some(forward_emitter),
        )
        .await;

    Ok(sanitized)
}

/// 执行完整的 DAG 状态机编排推演 (按项目会话隔离执行)
#[tauri::command]
pub async fn agent_run_dag(
    project_id: Option<String>,
    state: State<'_, AgentServiceState>,
) -> Result<Option<BreakpointRequest>, DramaxisError> {
    let session = state
        .resolve_session(project_id.as_deref())
        .await
        .ok_or_else(require_session_err)?;
    session.run_dag().await
}

/// 恢复人机协同断点 (HITL) 并传入用户选择动作与可选自然语言靶向指令
#[tauri::command]
pub async fn agent_resume_breakpoint(
    action: String,
    feedback: Option<String>,
    project_id: Option<String>,
    state: State<'_, AgentServiceState>,
) -> Result<Option<BreakpointRequest>, DramaxisError> {
    let session = state
        .resolve_session(project_id.as_deref())
        .await
        .ok_or_else(require_session_err)?;
    session.resume_breakpoint(&action, feedback).await
}

/// 获取指定项目会话的 DAG 调度快照
#[tauri::command]
pub async fn agent_get_dag_snapshot(
    project_id: Option<String>,
    state: State<'_, AgentServiceState>,
) -> Result<Option<DagSnapshot>, DramaxisError> {
    let Some(session) = state.resolve_session(project_id.as_deref()).await else {
        return Ok(None);
    };
    Ok(session.snapshot().await)
}

/// 获取指定项目会话的多智能体上下文日志与思考流
#[tauri::command]
pub async fn agent_get_context(
    project_id: Option<String>,
    state: State<'_, AgentServiceState>,
) -> Result<Option<AgentContext>, DramaxisError> {
    let Some(session) = state.resolve_session(project_id.as_deref()).await else {
        return Ok(None);
    };
    let ctx = session.context.read().await;
    Ok(Some(ctx.sanitized_for_ipc()))
}

/// 获取指定项目会话的强类型版本化黑板总线快照
#[tauri::command]
pub async fn agent_get_blackboard(
    project_id: Option<String>,
    state: State<'_, AgentServiceState>,
) -> Result<Option<Blackboard>, DramaxisError> {
    let Some(session) = state.resolve_session(project_id.as_deref()).await else {
        return Ok(None);
    };
    let ctx = session.context.read().await;
    Ok(Some(ctx.blackboard.clone()))
}

/// 回滚指定项目会话的剧本文案至指定版本
#[tauri::command]
pub async fn agent_rollback_script(
    version: u32,
    project_id: Option<String>,
    state: State<'_, AgentServiceState>,
) -> Result<bool, DramaxisError> {
    let Some(session) = state.resolve_session(project_id.as_deref()).await else {
        return Ok(false);
    };
    let mut ctx = session.context.write().await;
    let success = ctx.blackboard.rollback_script_to_version(version);
    if success {
        let active_text = ctx.blackboard.active_script().map(|s| s.text.clone());
        if let Some(text) = active_text {
            ctx.memory.insert("script_text".into(), text);
        }
    }
    Ok(success)
}

/// 协作式安全中断指定项目正在运行的 Agent 工作流（不影响其他打开的项目）
#[tauri::command]
pub async fn agent_pause_workflow(
    project_id: Option<String>,
    state: State<'_, AgentServiceState>,
) -> Result<bool, DramaxisError> {
    let Some(session) = state.resolve_session(project_id.as_deref()).await else {
        return Ok(false);
    };
    session.cancel_token.cancel();
    Ok(true)
}

/// 动态配置指定 DAG 节点的 HITL 审核门禁
#[tauri::command]
pub async fn agent_set_hitl_gate(
    node_id: String,
    enabled: bool,
    project_id: Option<String>,
    state: State<'_, AgentServiceState>,
) -> Result<bool, DramaxisError> {
    let Some(session) = state.resolve_session(project_id.as_deref()).await else {
        return Ok(false);
    };
    if !session.is_dag_running.load(Ordering::SeqCst) {
        let mut lock = session.dag.lock().await;
        if let Some(dag) = lock.as_mut() {
            return Ok(session.set_hitl_gate(&node_id, enabled, Some(dag)));
        }
    }
    Ok(session.set_hitl_gate(&node_id, enabled, None))
}

/// 应用结构化 EDL 增量 Patch 并仅失效下游装配与终审节点
#[tauri::command]
pub async fn agent_apply_edl_patch(
    ops: Vec<EdlOp>,
    project_id: Option<String>,
    state: State<'_, AgentServiceState>,
) -> Result<usize, DramaxisError> {
    let session = state
        .resolve_session(project_id.as_deref())
        .await
        .ok_or_else(require_session_err)?;
    session.apply_edl_patch(&ops).await
}

async fn resolve_checkpoint_db(
    app_handle: &tauri::AppHandle,
    state: &AgentServiceState,
    project_id: Option<&str>,
    bundle_path: Option<&str>,
) -> Result<(PathBuf, Option<Arc<ProjectAgentSession>>), DramaxisError> {
    let session = state.resolve_session(project_id).await;
    if let Some(bp) = bundle_path {
        if !bp.trim().is_empty() {
            let db_path = resolve_project_db_path(app_handle, project_id, Some(bp))?;
            return Ok((db_path, session));
        }
    }
    if let Some(ref s) = session {
        return Ok((s.db_path.clone(), session));
    }
    let db_path = resolve_project_db_path(app_handle, project_id, None)?;
    Ok((db_path, None))
}

/// 列出指定会话的持久化检查点历史树（从 `<proj>.dramaxis/project.db` 读取）
#[tauri::command]
pub async fn agent_list_checkpoints(
    app_handle: tauri::AppHandle,
    session_id: String,
    project_id: Option<String>,
    bundle_path: Option<String>,
    state: State<'_, AgentServiceState>,
) -> Result<Vec<AgentCheckpointRecord>, DramaxisError> {
    let (db_path, session) = resolve_checkpoint_db(
        &app_handle,
        &state,
        project_id.as_deref(),
        bundle_path.as_deref(),
    )
    .await?;
    if let Some(s) = session {
        s.checkpoint_writer.flush().await;
    }
    DbPool::global()
        .exec(db_path, move |conn| {
            list_agent_checkpoints(conn, &session_id)
        })
        .await
}

/// Time-Travel 回退到指定历史检查点并生成分支快照，同时恢复活动黑板
#[tauri::command]
pub async fn agent_rollback_to_checkpoint(
    app_handle: tauri::AppHandle,
    checkpoint_id: String,
    human_patch_json: Option<String>,
    project_id: Option<String>,
    bundle_path: Option<String>,
    state: State<'_, AgentServiceState>,
) -> Result<Option<AgentCheckpointRecord>, DramaxisError> {
    let (db_path, session) = resolve_checkpoint_db(
        &app_handle,
        &state,
        project_id.as_deref(),
        bundle_path.as_deref(),
    )
    .await?;
    if let Some(ref s) = session {
        s.checkpoint_writer.flush().await;
    }

    let forked = DbPool::global()
        .exec(db_path, move |conn| {
            fork_from_checkpoint(conn, &checkpoint_id, human_patch_json.as_deref())
        })
        .await?;

    if let (Some(ref rec), Some(s)) = (&forked, session) {
        if let Ok(restored_bb) = serde_json::from_str::<Blackboard>(&rec.blackboard_json) {
            let mut ctx = s.context.write().await;
            ctx.blackboard = restored_bb;
        }
    }

    Ok(forked)
}

#[cfg(test)]
mod tests {
    use super::*;
    use dramaxis_storage::bundle::DramaxisBundle;

    fn temp_bundle(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "dramaxis_agent_session_test_{name}_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        ))
    }

    #[tokio::test]
    async fn test_per_project_session_isolation_and_bundle_checkpoints() {
        let dir_a = temp_bundle("proj_a.dramaxis");
        let dir_b = temp_bundle("proj_b.dramaxis");
        let db_a = DramaxisBundle::new(dir_a.clone()).db_path();
        let db_b = DramaxisBundle::new(dir_b.clone()).db_path();

        let state = AgentServiceState::new();

        let proj_a = Project {
            id: "proj-iso-a".into(),
            name: "项目 A".into(),
            ..Default::default()
        };

        let proj_b = Project {
            id: "proj-iso-b".into(),
            name: "项目 B".into(),
            ..Default::default()
        };

        let ctx_a = AgentContext::new(proj_a, true);
        let sid_a = ctx_a.session_id.clone();
        let ctx_b = AgentContext::new(proj_b, false);
        let sid_b = ctx_b.session_id.clone();

        let session_a = state
            .start_session(
                ctx_a,
                WorkflowProfile::StandardDrama,
                AgentRuntimeDeps::default(),
                db_a.clone(),
                None,
            )
            .await;
        let session_b = state
            .start_session(
                ctx_b,
                WorkflowProfile::StandardDrama,
                AgentRuntimeDeps::default(),
                db_b.clone(),
                None,
            )
            .await;

        // 即使活动焦点已切到 B，按 project_id 仍能精确解析各自会话且互不取消
        let resolved_a = state.resolve_session(Some("proj-iso-a")).await.unwrap();
        let resolved_b = state.resolve_session(Some("proj-iso-b")).await.unwrap();
        assert_eq!(resolved_a.session_id, sid_a);
        assert_eq!(resolved_b.session_id, sid_b);

        resolved_a.cancel_token.cancel();
        assert!(session_a.cancel_token.is_cancelled());
        assert!(!session_b.cancel_token.is_cancelled());

        // CheckpointWriter 无需 block_in_place 即可有序落盘到各自 .dramaxis/project.db
        session_a.checkpoint_writer.enqueue(
            &sid_a,
            "proj-iso-a",
            "director_plan",
            "standard_drama",
            "{}",
            "{}",
        );
        session_a.checkpoint_writer.flush().await;

        let sid_a_copy = sid_a.clone();
        let rows_a = DbPool::global()
            .exec(db_a.clone(), move |conn| {
                list_agent_checkpoints(conn, &sid_a_copy)
            })
            .await
            .unwrap();
        let sid_a_copy2 = sid_a.clone();
        let rows_in_b = DbPool::global()
            .exec(db_b.clone(), move |conn| {
                list_agent_checkpoints(conn, &sid_a_copy2)
            })
            .await
            .unwrap();

        assert_eq!(rows_a.len(), 1);
        assert_eq!(rows_a[0].project_id, "proj-iso-a");
        assert!(rows_in_b.is_empty());

        DbPool::global().evict_prefix(&dir_a);
        DbPool::global().evict_prefix(&dir_b);
        let _ = std::fs::remove_dir_all(&dir_a);
        let _ = std::fs::remove_dir_all(&dir_b);
    }
}
