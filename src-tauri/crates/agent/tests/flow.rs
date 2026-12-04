use dramaxis_agent::{AgentContext, AgentEventPayload, AgentRole, AgentStatus, DagOrchestrator};
use dramaxis_core::domain::{MediaFile, Project};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::Arc;

#[tokio::test]
async fn test_dag_orchestrator_full_workflow() {
    let mut project = Project {
        name: "绝命逆袭之真相".into(),
        ..Default::default()
    };
    project.media_files.push(MediaFile {
        path: std::path::PathBuf::from("/tmp/sample_test.mp4"),
        duration_seconds: 45.0,
        resolution: Some("1080x1920".into()),
        codec: Some("h264".into()),
        file_size_bytes: 1024 * 1024 * 5,
        import_time: chrono::Utc::now(),
    });

    let context = AgentContext::new(project, true);
    let event_count = Arc::new(AtomicUsize::new(0));
    let quality_evaluated_fired = Arc::new(AtomicBool::new(false));

    let ec = event_count.clone();
    let qf = quality_evaluated_fired.clone();
    let emitter = Arc::new(move |payload: AgentEventPayload| {
        ec.fetch_add(1, Ordering::SeqCst);
        if let AgentEventPayload::QualityGateEvaluated(report) = payload {
            assert!(report.overall_score >= 80.0);
            assert!(report.hook_score >= 80.0);
            assert!(report.sync_tolerance_ms <= 100.0);
            qf.store(true, Ordering::SeqCst);
        }
    });

    let mut orchestrator = DagOrchestrator::new(context).with_emitter(emitter);
    let bp = orchestrator.run_dag().await.unwrap();
    assert!(bp.is_none(), "全自动模式下不应该产生阻断断点");

    let guard = orchestrator.context.read().await;

    // 1. 验证总状态
    assert_eq!(guard.status, AgentStatus::Completed);

    // 2. 验证核心产物 Memory 数据
    assert!(guard.memory.contains_key("scene_count"));
    assert!(guard.memory.contains_key("script_text"));
    assert!(guard.memory.contains_key("voice_duration"));
    assert!(guard.memory.contains_key("subtitles_json"));
    assert!(guard.memory.contains_key("quality_score"));
    assert!(guard.memory.contains_key("quality_report_json"));

    // 3. 验证 SoundEngineer 挂载的 5 轨时间线
    assert_eq!(guard.project.timeline.tracks.len(), 5);
    assert_eq!(guard.project.timeline.tracks[0].clips.len(), 1);
    assert!(!guard.project.timeline.tracks[4].clips.is_empty());

    // 4. 验证 ScriptSegment 质量评分被 QualityReviewer 回写
    assert!(!guard.project.scripts.is_empty());
    let first_seg = &guard.project.scripts[0];
    assert_eq!(first_seg.is_hook, Some(true));
    assert!(first_seg.score.is_some());
    assert!(first_seg.score.unwrap() >= 80.0);

    // 5. 验证 QualityGateEvaluated 与 DAG 进度事件触发
    assert!(quality_evaluated_fired.load(Ordering::SeqCst));
    assert!(event_count.load(Ordering::SeqCst) >= 10);
}

#[tokio::test]
async fn test_dag_orchestrator_hitl_breakpoint() {
    let project = Project {
        name: "HITL 人机协作测试".into(),
        ..Default::default()
    };

    // auto_mode = false，触发人工协同断点
    let context = AgentContext::new(project, false);
    let mut orchestrator = DagOrchestrator::new(context);

    let bp = orchestrator.run_dag().await.unwrap();
    assert!(bp.is_some(), "非自动模式下应在 HITL 审批节点挂起");
    let req = bp.unwrap();
    assert_eq!(req.agent, AgentRole::Director);
    assert!(!req.content.is_empty());
    assert!(!req.options.is_empty());

    let resumed = orchestrator
        .resume_breakpoint("批准定稿", None)
        .await
        .unwrap();
    assert!(resumed.is_none());
    assert_eq!(
        orchestrator.context.read().await.status,
        AgentStatus::Completed
    );
}
