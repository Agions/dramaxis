//! SQLite 表结构初始化与 Schema 版本迁移

use rusqlite::{Connection, Result as SqlResult};

pub const CURRENT_SCHEMA_VERSION: i32 = 4;

/// 初始化数据库 Schema 与性能 Pragma
pub fn init_database(conn: &Connection) -> SqlResult<()> {
    conn.execute_batch(
        r#"
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA foreign_keys = ON;
        PRAGMA busy_timeout = 5000;
        "#,
    )?;

    let user_version: i32 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if user_version >= CURRENT_SCHEMA_VERSION {
        return Ok(());
    }

    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            version TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            settings_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS media_assets (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            path TEXT NOT NULL,
            duration_seconds REAL NOT NULL,
            resolution TEXT,
            codec TEXT,
            file_size_bytes INTEGER NOT NULL,
            import_time TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS timeline_tracks (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            track_order INTEGER NOT NULL,
            kind TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS timeline_clips (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            track_id TEXT NOT NULL REFERENCES timeline_tracks(id) ON DELETE CASCADE,
            clip_order INTEGER NOT NULL,
            media_ref TEXT NOT NULL,
            start_seconds REAL NOT NULL,
            in_seconds REAL NOT NULL,
            out_seconds REAL NOT NULL,
            volume REAL
        );

        CREATE TABLE IF NOT EXISTS script_segments (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            segment_order INTEGER NOT NULL,
            step_index INTEGER NOT NULL,
            text TEXT NOT NULL,
            emotion TEXT,
            start_seconds REAL,
            end_seconds REAL,
            is_hook INTEGER,
            hook_style TEXT,
            visual_cut_ref TEXT,
            score REAL,
            dirty_flag INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS exports (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            strategy TEXT NOT NULL,
            output_path TEXT NOT NULL,
            started_at TEXT NOT NULL,
            finished_at TEXT,
            success INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS undo_redo_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            action_name TEXT NOT NULL,
            snapshot_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            is_undone INTEGER DEFAULT 0,
            is_keyframe INTEGER NOT NULL DEFAULT 1,
            patch_json TEXT
        );

        CREATE TABLE IF NOT EXISTS agent_checkpoints (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            checkpoint_id TEXT NOT NULL DEFAULT '',
            parent_checkpoint_id TEXT,
            session_id TEXT NOT NULL,
            project_id TEXT NOT NULL,
            node_id TEXT NOT NULL,
            workflow_profile TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'completed',
            blackboard_json TEXT NOT NULL,
            dag_snapshot_json TEXT NOT NULL,
            interrupt_payload_json TEXT,
            human_patch_json TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS series (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            genre TEXT NOT NULL,
            default_style TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS story_bibles (
            series_id TEXT PRIMARY KEY REFERENCES series(id) ON DELETE CASCADE,
            bible_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS episodes (
            id TEXT PRIMARY KEY,
            series_id TEXT NOT NULL REFERENCES series(id) ON DELETE CASCADE,
            episode_number INTEGER NOT NULL,
            title TEXT NOT NULL,
            source_paths_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS variants (
            id TEXT PRIMARY KEY,
            episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
            project_id TEXT NOT NULL,
            label TEXT NOT NULL,
            style_preset TEXT NOT NULL,
            target_platform TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS batch_jobs (
            id TEXT PRIMARY KEY,
            job_type TEXT NOT NULL,
            status TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            result_json TEXT,
            error_message TEXT,
            progress REAL NOT NULL DEFAULT 0.0,
            retry_count INTEGER NOT NULL DEFAULT 0,
            max_retries INTEGER NOT NULL DEFAULT 3,
            locked_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_media_project ON media_assets(project_id);
        CREATE INDEX IF NOT EXISTS idx_tracks_project ON timeline_tracks(project_id, track_order);
        CREATE INDEX IF NOT EXISTS idx_clips_track ON timeline_clips(track_id, clip_order);
        CREATE INDEX IF NOT EXISTS idx_clips_project ON timeline_clips(project_id);
        CREATE INDEX IF NOT EXISTS idx_exports_project ON exports(project_id);
        CREATE INDEX IF NOT EXISTS idx_scripts_project ON script_segments(project_id, segment_order);
        CREATE INDEX IF NOT EXISTS idx_undo_project ON undo_redo_log(project_id, id);
        CREATE INDEX IF NOT EXISTS idx_agent_ckpt_session ON agent_checkpoints(session_id, id DESC);
        CREATE INDEX IF NOT EXISTS idx_agent_ckpt_project ON agent_checkpoints(project_id, id DESC);
        CREATE INDEX IF NOT EXISTS idx_episodes_series ON episodes(series_id, episode_number);
        CREATE INDEX IF NOT EXISTS idx_variants_episode ON variants(episode_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_batch_jobs_status ON batch_jobs(status, created_at);
        "#,
    )?;

    // 幂等列迁移：兼容旧版无 is_keyframe / patch_json 列的数据库文件
    let _ = conn.execute(
        "ALTER TABLE undo_redo_log ADD COLUMN is_keyframe INTEGER NOT NULL DEFAULT 1",
        [],
    );
    let _ = conn.execute("ALTER TABLE undo_redo_log ADD COLUMN patch_json TEXT", []);

    // 幂等列迁移：兼容旧版无分叉树与 HITL 负载列的 agent_checkpoints 表
    let _ = conn.execute(
        "ALTER TABLE agent_checkpoints ADD COLUMN checkpoint_id TEXT NOT NULL DEFAULT ''",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE agent_checkpoints ADD COLUMN parent_checkpoint_id TEXT",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE agent_checkpoints ADD COLUMN status TEXT NOT NULL DEFAULT 'completed'",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE agent_checkpoints ADD COLUMN interrupt_payload_json TEXT",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE agent_checkpoints ADD COLUMN human_patch_json TEXT",
        [],
    );
    let _ = conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_agent_ckpt_id ON agent_checkpoints(checkpoint_id)",
        [],
    );
    let _ = conn.execute("ALTER TABLE batch_jobs ADD COLUMN locked_at TEXT", []);
    let _ = conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_batch_jobs_status_locked ON batch_jobs(status, locked_at, created_at)",
        [],
    );

    // P1-3: 工程分片哈希表（避免 save_project 全量 DELETE+INSERT 写放大）
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS project_section_hashes (
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            section TEXT NOT NULL,
            hash TEXT NOT NULL,
            PRIMARY KEY (project_id, section)
        );

        CREATE VIRTUAL TABLE IF NOT EXISTS script_segments_fts USING fts5(
            segment_id UNINDEXED,
            project_id UNINDEXED,
            text,
            tokenize = 'trigram'
        );

        CREATE TRIGGER IF NOT EXISTS trg_script_segments_ai AFTER INSERT ON script_segments BEGIN
            INSERT INTO script_segments_fts(segment_id, project_id, text)
            VALUES (new.id, new.project_id, new.text);
        END;

        CREATE TRIGGER IF NOT EXISTS trg_script_segments_ad AFTER DELETE ON script_segments BEGIN
            DELETE FROM script_segments_fts WHERE segment_id = old.id;
        END;

        CREATE TRIGGER IF NOT EXISTS trg_script_segments_au AFTER UPDATE OF text ON script_segments BEGIN
            DELETE FROM script_segments_fts WHERE segment_id = old.id;
            INSERT INTO script_segments_fts(segment_id, project_id, text)
            VALUES (new.id, new.project_id, new.text);
        END;

        INSERT INTO script_segments_fts(segment_id, project_id, text)
        SELECT id, project_id, text FROM script_segments
        WHERE id NOT IN (SELECT segment_id FROM script_segments_fts);
        "#,
    )?;

    conn.execute_batch(&format!("PRAGMA user_version = {CURRENT_SCHEMA_VERSION};"))?;

    Ok(())
}
