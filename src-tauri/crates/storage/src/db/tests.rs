use super::*;
use chrono::Utc;
use soli_lume_core::domain::{
    BatchJob, BatchJobStatus, BatchJobType, Clip, Episode, MediaFile, PlatformId, Project,
    ScriptSegment, Series, StoryBible, Timeline, Variant,
};
use rusqlite::{params, Connection};
use std::path::PathBuf;

#[test]
fn test_sqlite_schema_init_and_crud() {
    let mut conn = Connection::open_in_memory().expect("open memory db");
    init_database(&conn).expect("init db schema");

    let mut project = Project {
        id: "proj-test-101".into(),
        name: "爆款电影解说测试".into(),
        settings: soli_lume_core::domain::ProjectSettings {
            resolution: "1080x1920".into(),
            target_platform: Some(PlatformId::Douyin),
            ..Default::default()
        },
        ..Default::default()
    };

    project.media_files.push(MediaFile {
        path: PathBuf::from("/tmp/video1.mp4"),
        duration_seconds: 120.5,
        resolution: Some("1920x1080".into()),
        codec: Some("h264".into()),
        file_size_bytes: 10485760,
        import_time: Utc::now(),
    });

    project.scripts.push(ScriptSegment {
        id: "seg-1".into(),
        step_index: 1,
        text: "注意看，这个男人叫小帅，此刻正被神秘人围堵在小巷中。".into(),
        emotion: Some("紧张".into()),
        start_seconds: Some(0.0),
        end_seconds: Some(3.5),
        is_hook: Some(true),
        hook_style: Some("黄金3秒悬念".into()),
        visual_cut_ref: Some("cut-01".into()),
        score: Some(92.5),
        ..Default::default()
    });

    project.timeline = Timeline::default_5tracks();
    project.timeline.tracks[0].clips.push(Clip {
        id: "clip-1".into(),
        media_ref: PathBuf::from("/tmp/video1.mp4"),
        start_seconds: 0.0,
        in_seconds: 10.0,
        out_seconds: 13.5,
        volume: Some(1.0),
    });

    // 1. 保存测试
    save_project(&mut conn, &project).expect("save project");

    // 2. 读取测试
    let loaded = load_project(&conn, Some("proj-test-101"))
        .expect("load project")
        .expect("should exist");

    assert_eq!(loaded.id, "proj-test-101");
    assert_eq!(loaded.name, "爆款电影解说测试");
    assert_eq!(loaded.settings.target_platform, Some(PlatformId::Douyin));
    assert_eq!(loaded.media_files.len(), 1);
    assert_eq!(loaded.scripts.len(), 1);
    assert_eq!(
        loaded.scripts[0].text,
        "注意看，这个男人叫小帅，此刻正被神秘人围堵在小巷中。"
    );
    assert_eq!(loaded.scripts[0].is_hook, Some(true));
    assert_eq!(loaded.timeline.tracks.len(), 5);
    assert_eq!(loaded.timeline.tracks[0].clips.len(), 1);

    // 3. Undo / Redo 测试
    save_checkpoint(&mut conn, &project, "初始创建").expect("save checkpoint 1");

    // 修改台词
    let mut modified = project.clone();
    modified.scripts[0].text =
        "谁也没想到，这个看似平凡的普通人，竟然隐藏着足以改变战局的秘密。".into();
    save_project(&mut conn, &modified).expect("save modified");
    save_checkpoint(&mut conn, &modified, "修改第一句台词").expect("save checkpoint 2");

    // 执行 Undo
    let undone = undo(&mut conn, "proj-test-101")
        .expect("undo")
        .expect("undone project");
    assert_eq!(
        undone.scripts[0].text,
        "注意看，这个男人叫小帅，此刻正被神秘人围堵在小巷中。"
    );

    // 执行 Redo
    let redone = redo(&mut conn, "proj-test-101")
        .expect("redo")
        .expect("redone project");
    assert_eq!(
        redone.scripts[0].text,
        "谁也没想到，这个看似平凡的普通人，竟然隐藏着足以改变战局的秘密。"
    );
}

#[test]
fn test_incremental_patch_undo_across_keyframes_and_size_savings() {
    let mut conn = Connection::open_in_memory().expect("open memory db");
    init_database(&conn).expect("init db schema");

    let mut project = Project {
        id: "proj-patch-test".into(),
        name: "长篇短剧增量撤销测试".into(),
        ..Default::default()
    };
    for i in 0..30 {
        project.scripts.push(ScriptSegment {
            id: format!("seg-{i}"),
            step_index: 2,
            text: format!("第 {i} 段影视解说初始文案内容，包含足够多的文本用于验证增量差分体积。"),
            ..Default::default()
        });
    }
    save_project(&mut conn, &project).expect("save initial");
    save_checkpoint(&mut conn, &project, "基准快照").expect("ckpt 0");

    let full_size = serde_json::to_string(&project).unwrap().len();

    // 连续做 24 次小改（跨越 UNDO_KEYFRAME_INTERVAL = 20）
    for step in 1..=24 {
        project.scripts[0].text = format!("第 0 段经过第 {step} 次精修");
        save_checkpoint(&mut conn, &project, &format!("精修 #{step}")).expect("ckpt");
    }

    // 验证中间步使用了增量 Patch（is_keyframe = 0）且体积远小于全量快照
    let (patch_rows, avg_patch_len): (i64, f64) = conn
            .query_row(
                "SELECT COUNT(*), AVG(LENGTH(patch_json)) FROM undo_redo_log WHERE project_id = ?1 AND is_keyframe = 0",
                params![project.id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .expect("query patch stats");
    assert!(patch_rows >= 20, "应至少有 20 条增量 Patch 记录");
    assert!(
        (avg_patch_len as usize) * 5 < full_size,
        "增量 Patch 体积应显著小于全量快照: avg={avg_patch_len}, full={full_size}"
    );

    // 连续 Undo 6 次，验证精准回退到 step 18（跨越第 20 步关键帧）
    let mut last = None;
    for _ in 0..6 {
        last = undo(&mut conn, "proj-patch-test").expect("undo");
    }
    assert_eq!(last.unwrap().scripts[0].text, "第 0 段经过第 18 次精修");

    // 连续 Redo 3 次，验证精准前进到 step 21
    let mut redone = None;
    for _ in 0..3 {
        redone = redo(&mut conn, "proj-patch-test").expect("redo");
    }
    assert_eq!(redone.unwrap().scripts[0].text, "第 0 段经过第 21 次精修");
}

#[test]
fn test_agent_checkpoints_persistence_and_recovery() {
    let conn = Connection::open_in_memory().expect("open memory db");
    init_database(&conn).expect("init db schema");

    let id1 = save_agent_checkpoint(
        &conn,
        "sess-001",
        "proj-001",
        "visual_analysis",
        "standard_drama",
        r#"{"visualBrief":{"totalDurationSec":60.0}}"#,
        r#"{"completedNodes":2}"#,
    )
    .expect("save ckpt 1");
    let id2 = save_agent_checkpoint(
        &conn,
        "sess-001",
        "proj-001",
        "hitl_approval",
        "standard_drama",
        r#"{"visualBrief":{"totalDurationSec":60.0},"scriptVersions":[{"version":1}]}"#,
        r#"{"completedNodes":5}"#,
    )
    .expect("save ckpt 2");
    assert!(id2 > id1);

    let latest = load_latest_agent_checkpoint(&conn, "sess-001")
        .expect("load latest")
        .expect("should exist");
    assert_eq!(latest.node_id, "hitl_approval");
    assert_eq!(latest.project_id, "proj-001");

    let by_proj = load_latest_project_checkpoint(&conn, "proj-001")
        .expect("load by project")
        .expect("should exist");
    assert_eq!(by_proj.session_id, "sess-001");

    let all = list_agent_checkpoints(&conn, "sess-001").expect("list");
    assert_eq!(all.len(), 2);

    let deleted = clear_agent_checkpoints(&conn, "sess-001").expect("clear");
    assert_eq!(deleted, 2);
    assert!(load_latest_agent_checkpoint(&conn, "sess-001")
        .expect("after clear")
        .is_none());
}

#[test]
fn test_agent_checkpoint_v2_time_travel_fork() {
    let conn = Connection::open_in_memory().expect("open memory db");
    init_database(&conn).expect("init db schema");

    let root = save_agent_checkpoint_v2(
        &conn,
        &AgentCheckpointInput {
            checkpoint_id: None,
            parent_checkpoint_id: None,
            session_id: "sess-tt-1".to_string(),
            project_id: "proj-tt-1".to_string(),
            node_id: "rough_cut_edl".to_string(),
            workflow_profile: "standard_drama".to_string(),
            status: CheckpointStatus::Interrupted,
            blackboard_json: r#"{"edl":{"version":1}}"#.to_string(),
            dag_snapshot_json: r#"{"completedNodes":6}"#.to_string(),
            interrupt_payload_json: Some(r#"{"gate":"hitl_edl_gate"}"#.to_string()),
            human_patch_json: None,
        },
    )
    .expect("save root interrupted ckpt");

    assert_eq!(root.status, "interrupted");
    assert!(!root.checkpoint_id.is_empty());

    let loaded = load_agent_checkpoint_by_id(&conn, &root.checkpoint_id)
        .expect("load by id")
        .expect("exists");
    assert_eq!(
        loaded.interrupt_payload_json.as_deref(),
        Some(r#"{"gate":"hitl_edl_gate"}"#)
    );

    let forked = fork_from_checkpoint(
        &conn,
        &root.checkpoint_id,
        Some(r#"{"op":"trim_clip","clipId":"c1"}"#),
    )
    .expect("fork")
    .expect("target exists");

    assert_eq!(
        forked.parent_checkpoint_id.as_deref(),
        Some(root.checkpoint_id.as_str())
    );
    assert_eq!(forked.status, "rolled_back");
    assert_eq!(
        forked.human_patch_json.as_deref(),
        Some(r#"{"op":"trim_clip","clipId":"c1"}"#)
    );
}

#[test]
fn test_series_episode_variant_and_story_bible_crud() {
    use soli_lume_core::domain::{CharacterProfile, EpisodeRecap};

    let conn = Connection::open_in_memory().expect("open memory db");
    init_database(&conn).expect("init db schema");

    let series = Series {
        id: "ser-001".into(),
        title: "龙王归来80集微短剧".into(),
        genre: "都市逆袭".into(),
        default_style: "悬疑强反转".into(),
        created_at: Utc::now(),
        updated_at: Utc::now(),
    };
    save_series(&conn, &series).expect("save series");
    assert_eq!(list_series(&conn).unwrap().len(), 1);

    let bible = StoryBible {
        series_id: "ser-001".into(),
        worldview: "现代商战豪门".into(),
        core_conflict: "隐忍三年的上门女婿真实身份是千亿财团继承人".into(),
        narrator_persona: "第一人称爽文解说".into(),
        characters: vec![CharacterProfile {
            id: "ch-1".into(),
            name: "林峰".into(),
            alias: Some("龙王男主".into()),
            role_type: "主角".into(),
            traits: "隐忍霸气".into(),
            relationships: "苏婉晴丈夫".into(),
        }],
        rolling_recaps: vec![EpisodeRecap {
            episode_number: 1,
            summary: "寿宴上遭岳母当众羞辱并逼签离婚协议".into(),
            unresolved_hook: Some("神秘黑衣管家突然闯入下跪".into()),
        }],
    };
    save_story_bible(&conn, &bible).expect("save bible");
    let loaded_bible = load_story_bible(&conn, "ser-001").unwrap().unwrap();
    assert_eq!(loaded_bible.characters[0].name, "林峰");
    assert!(loaded_bible.to_prompt_context().contains("神秘黑衣管家"));

    let ep = Episode {
        id: "ep-001".into(),
        series_id: "ser-001".into(),
        episode_number: 1,
        title: "第1-3集 寿宴羞辱".into(),
        source_paths: vec![PathBuf::from("/nas/ep01.mp4")],
        created_at: Utc::now(),
    };
    save_episode(&conn, &ep).expect("save episode");
    assert_eq!(list_episodes(&conn, "ser-001").unwrap().len(), 1);

    let var = Variant {
        id: "var-dy".into(),
        episode_id: "ep-001".into(),
        project_id: "proj-dy-01".into(),
        label: "抖音悬疑Hook版".into(),
        style_preset: "suspense".into(),
        target_platform: Some(PlatformId::Douyin),
        created_at: Utc::now(),
    };
    save_variant(&conn, &var).expect("save variant");
    let vars = list_variants(&conn, "ep-001").unwrap();
    assert_eq!(vars.len(), 1);
    assert_eq!(vars[0].target_platform, Some(PlatformId::Douyin));
}

#[test]
fn test_batch_jobs_queue_lifecycle() {
    let conn = Connection::open_in_memory().expect("open memory db");
    init_database(&conn).expect("init db");

    let job = BatchJob {
        id: "job-001".into(),
        job_type: BatchJobType::FullFission,
        status: BatchJobStatus::Pending,
        payload_json: r#"{"count": 5}"#.into(),
        result_json: None,
        error_message: None,
        progress: 0.0,
        retry_count: 0,
        max_retries: 2,
        created_at: Utc::now(),
        updated_at: Utc::now(),
    };

    save_batch_job(&conn, &job).expect("save job");
    let list = list_batch_jobs(&conn, Some("pending"), 10).expect("list jobs");
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].id, "job-001");

    // 队列原子消费
    let next = fetch_next_pending_job(&conn)
        .expect("fetch next")
        .expect("job");
    assert_eq!(next.id, "job-001");
    assert_eq!(next.status, BatchJobStatus::Running);

    // 再次抓取为空
    assert!(fetch_next_pending_job(&conn)
        .expect("fetch empty")
        .is_none());

    // 进度更新
    update_batch_job_progress(&conn, "job-001", 50.0).expect("progress");
    let fetched = get_batch_job(&conn, "job-001").expect("get").unwrap();
    assert_eq!(fetched.progress, 50.0);

    // 任务完成
    complete_batch_job(&conn, "job-001", r#"{"done": true}"#).expect("complete");
    let done_job = get_batch_job(&conn, "job-001").expect("get").unwrap();
    assert_eq!(done_job.status, BatchJobStatus::Completed);
    assert_eq!(done_job.progress, 100.0);

    // 僵尸租约回收测试：模拟一个超时的 running 任务，应被自动回退至 pending
    let stale_job = BatchJob {
        id: "job-stale".into(),
        job_type: BatchJobType::SceneAnalysis,
        status: BatchJobStatus::Running,
        payload_json: r#"{"videoPath": "/tmp/v.mp4"}"#.into(),
        result_json: None,
        error_message: None,
        progress: 10.0,
        retry_count: 0,
        max_retries: 3,
        created_at: Utc::now(),
        updated_at: Utc::now(),
    };
    save_batch_job(&conn, &stale_job).expect("save stale");
    conn.execute(
        "UPDATE batch_jobs SET locked_at = '2020-01-01T00:00:00Z' WHERE id = 'job-stale'",
        [],
    )
    .expect("backdate lock");

    let reclaimed = reclaim_stale_running_jobs(&conn, "2025-01-01T00:00:00Z").expect("reclaim");
    assert_eq!(reclaimed, 1);
    let recovered = get_batch_job(&conn, "job-stale").expect("get").unwrap();
    assert_eq!(recovered.status, BatchJobStatus::Pending);
    assert_eq!(recovered.retry_count, 1);
}

#[test]
fn test_search_script_segments_fts() {
    let mut conn = Connection::open_in_memory().expect("open memory db");
    init_database(&conn).expect("init db");

    let mut proj = Project {
        id: "proj-fts-01".into(),
        name: "全城首富测试".into(),
        ..Default::default()
    };
    proj.scripts.push(ScriptSegment {
        id: "seg-10".into(),
        step_index: 1,
        text: "三年之期已到，恭迎龙王回归！".into(),
        emotion: Some("震撼".into()),
        start_seconds: Some(0.0),
        end_seconds: Some(3.5),
        is_hook: Some(true),
        hook_style: Some("黄金三秒".into()),
        ..Default::default()
    });
    save_project(&mut conn, &proj).expect("save proj");

    // 短词回退 (2 chars)
    let hits = search_script_segments_fts(&conn, "龙王", None, 10).expect("search");
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].segment_id, "seg-10");
    assert!(hits[0].is_hook);

    // 长词走 FTS5 trigram 索引 (>= 3 chars)，并验证特殊符号转义不报语法错
    let fts_hits =
        search_script_segments_fts(&conn, "龙王回归", Some("proj-fts-01"), 10).expect("fts5");
    assert_eq!(fts_hits.len(), 1);
    assert_eq!(fts_hits[0].segment_id, "seg-10");

    let empty = search_script_segments_fts(&conn, "外星人", None, 10).expect("search");
    assert!(empty.is_empty());

    // 增量 save_project 验证：未更改字段再次保存不破坏数据且分片哈希已记录
    save_project(&mut conn, &proj).expect("idempotent incremental save");
    let hash_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM project_section_hashes WHERE project_id = ?1",
            params!["proj-fts-01"],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(hash_count, 4);
}
