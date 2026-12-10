use soli_lume_agent::{AgentContext, AgentEventPayload, DagOrchestrator};
use soli_lume_core::domain::Project;
use soli_lume_core::error::SoliLumeError;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

#[tokio::test]
async fn test_dag_orchestrator_full_workflow() {
    let project = Project {
        name: "绝命逆袭之真相".into(),
        ..Default::default()
    };

    let context = AgentContext::new(project, true);
    let event_count = Arc::new(AtomicUsize::new(0));
    let ec = event_count.clone();
    let emitter = Arc::new(move |_payload: AgentEventPayload| {
        ec.fetch_add(1, Ordering::SeqCst);
    });

    let mut orchestrator = DagOrchestrator::new(context).with_emitter(emitter);
    let snap = orchestrator.snapshot().await;
    assert_eq!(snap.total_nodes, 10);

    // 不存在的媒体文件应明确失败，禁止返回 Mock 假数据
    let err = orchestrator
        .run_dag()
        .await
        .expect_err("nonexistent media should fail cleanly without mock data");
    assert!(matches!(err, SoliLumeError::Project(_)));
    assert!(event_count.load(Ordering::SeqCst) > 0);
}

#[tokio::test]
async fn test_dag_orchestrator_hitl_breakpoint() {
    let project = Project {
        name: "HITL测试工程".into(),
        ..Default::default()
    };
    let context = AgentContext::new(project, false);
    let mut orchestrator = DagOrchestrator::new(context);

    let snap = orchestrator.snapshot().await;
    assert_eq!(snap.total_nodes, 10);
    assert!(snap.nodes.iter().any(|n| n.id == "hitl_approval"));

    let bp = orchestrator.run_dag().await.expect("run dag");
    assert!(
        bp.is_some(),
        "auto_mode=false should pause on hitl_approval"
    );
    let err = orchestrator
        .resume_breakpoint("批准", None)
        .await
        .expect_err("missing script/TTS should fail cleanly without mock data");
    assert!(matches!(err, SoliLumeError::Tts(_)));
}
