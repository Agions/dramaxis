//! 工程主实体增量保存与读取

use chrono::{DateTime, Utc};
use soli_lume_core::domain::{
    Clip, ExportRecord, ExportStrategy, MediaFile, Project, ProjectSettings, ScriptSegment,
    Timeline, Track, TrackKind,
};
use rusqlite::{params, Connection, Result as SqlResult};
use serde::Serialize;
use std::path::PathBuf;

fn section_hash<T: Serialize>(value: &T) -> String {
    let bytes = serde_json::to_vec(value).unwrap_or_default();
    let digest = ring::digest::digest(&ring::digest::SHA256, &bytes);
    let mut hex = String::with_capacity(digest.as_ref().len() * 2);
    for b in digest.as_ref() {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{b:02x}");
    }
    hex
}

/// 原子化保存整个 Project 状态到 SQLite（分片哈希增量对比，避免未改动表的写放大）
pub fn save_project(conn: &mut Connection, project: &Project) -> SqlResult<()> {
    let tx = conn.transaction()?;

    let settings_json = serde_json::to_string(&project.settings).unwrap_or_default();
    let version_str = project.version.to_string();
    let created_at_str = project.created_at.to_rfc3339();
    let updated_at_str = Utc::now().to_rfc3339();

    // 1. 插入或更新 Project 主表
    tx.execute(
        r#"
        INSERT INTO projects (id, name, version, created_at, updated_at, settings_json)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            version = excluded.version,
            updated_at = excluded.updated_at,
            settings_json = excluded.settings_json;
        "#,
        params![
            project.id,
            project.name,
            version_str,
            created_at_str,
            updated_at_str,
            settings_json,
        ],
    )?;

    // 读取现有分片摘要哈希
    let mut existing_hashes: std::collections::HashMap<String, String> =
        std::collections::HashMap::new();
    {
        let mut stmt =
            tx.prepare("SELECT section, hash FROM project_section_hashes WHERE project_id = ?1")?;
        let rows = stmt.query_map(params![project.id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })?;
        for r in rows {
            let (sec, h) = r?;
            existing_hashes.insert(sec, h);
        }
    }

    let media_hash = section_hash(&project.media_files);
    let timeline_hash = section_hash(&project.timeline);
    let scripts_hash = section_hash(&project.scripts);
    let exports_hash = section_hash(&project.exports);

    // 2. 仅当媒体列表变更时重写 media_assets
    if existing_hashes.get("media").map(String::as_str) != Some(media_hash.as_str()) {
        tx.execute(
            "DELETE FROM media_assets WHERE project_id = ?1",
            params![project.id],
        )?;
        for (idx, m) in project.media_files.iter().enumerate() {
            let asset_id = format!("{}-asset-{}", project.id, idx);
            tx.execute(
                r#"
                INSERT INTO media_assets (id, project_id, path, duration_seconds, resolution, codec, file_size_bytes, import_time)
                VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                "#,
                params![
                    asset_id,
                    project.id,
                    m.path.to_string_lossy().to_string(),
                    m.duration_seconds,
                    m.resolution,
                    m.codec,
                    m.file_size_bytes as i64,
                    m.import_time.to_rfc3339(),
                ],
            )?;
        }
        tx.execute(
            "INSERT INTO project_section_hashes (project_id, section, hash) VALUES (?1, 'media', ?2) ON CONFLICT(project_id, section) DO UPDATE SET hash = excluded.hash",
            params![project.id, media_hash],
        )?;
    }

    // 3. 仅当时间轴轨道/片段变更时重写 timeline_tracks & timeline_clips
    if existing_hashes.get("timeline").map(String::as_str) != Some(timeline_hash.as_str()) {
        tx.execute(
            "DELETE FROM timeline_clips WHERE project_id = ?1",
            params![project.id],
        )?;
        tx.execute(
            "DELETE FROM timeline_tracks WHERE project_id = ?1",
            params![project.id],
        )?;
        for (t_idx, track) in project.timeline.tracks.iter().enumerate() {
            let kind_str = match track.kind {
                TrackKind::Video => "video",
                TrackKind::Voice => "voice",
                TrackKind::Ambient => "ambient",
                TrackKind::Bgm => "bgm",
                TrackKind::Subtitle => "subtitle",
                TrackKind::Audio => "audio",
            };

            tx.execute(
                r#"
                INSERT INTO timeline_tracks (id, project_id, track_order, kind)
                VALUES (?1, ?2, ?3, ?4)
                "#,
                params![track.id, project.id, t_idx as i64, kind_str],
            )?;

            for (c_idx, clip) in track.clips.iter().enumerate() {
                tx.execute(
                    r#"
                    INSERT INTO timeline_clips (id, project_id, track_id, clip_order, media_ref, start_seconds, in_seconds, out_seconds, volume)
                    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                    "#,
                    params![
                        clip.id,
                        project.id,
                        track.id,
                        c_idx as i64,
                        clip.media_ref.to_string_lossy().to_string(),
                        clip.start_seconds,
                        clip.in_seconds,
                        clip.out_seconds,
                        clip.volume.map(|v| v as f64),
                    ],
                )?;
            }
        }
        tx.execute(
            "INSERT INTO project_section_hashes (project_id, section, hash) VALUES (?1, 'timeline', ?2) ON CONFLICT(project_id, section) DO UPDATE SET hash = excluded.hash",
            params![project.id, timeline_hash],
        )?;
    }

    // 4. 仅当剧本分段变更时同步 script_segments
    if existing_hashes.get("scripts").map(String::as_str) != Some(scripts_hash.as_str()) {
        tx.execute(
            "DELETE FROM script_segments WHERE project_id = ?1",
            params![project.id],
        )?;
        for (s_idx, seg) in project.scripts.iter().enumerate() {
            tx.execute(
                r#"
                INSERT INTO script_segments (
                    id, project_id, segment_order, step_index, text, emotion,
                    start_seconds, end_seconds, is_hook, hook_style, visual_cut_ref, score
                )
                VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
                "#,
                params![
                    seg.id,
                    project.id,
                    s_idx as i64,
                    seg.step_index as i64,
                    seg.text,
                    seg.emotion,
                    seg.start_seconds,
                    seg.end_seconds,
                    seg.is_hook.map(|b| if b { 1 } else { 0 }),
                    seg.hook_style,
                    seg.visual_cut_ref,
                    seg.score.map(|s| s as f64),
                ],
            )?;
        }
        tx.execute(
            "INSERT INTO project_section_hashes (project_id, section, hash) VALUES (?1, 'scripts', ?2) ON CONFLICT(project_id, section) DO UPDATE SET hash = excluded.hash",
            params![project.id, scripts_hash],
        )?;
    }

    // 5. 仅当导出记录变更时重写 exports
    if existing_hashes.get("exports").map(String::as_str) != Some(exports_hash.as_str()) {
        tx.execute(
            "DELETE FROM exports WHERE project_id = ?1",
            params![project.id],
        )?;
        for exp in &project.exports {
            let strategy_str = match exp.strategy {
                ExportStrategy::Single => "single",
                ExportStrategy::Concat => "concat",
                ExportStrategy::Batch => "batch",
                ExportStrategy::Series => "series",
            };

            tx.execute(
                r#"
                INSERT INTO exports (id, project_id, strategy, output_path, started_at, finished_at, success)
                VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                "#,
                params![
                    exp.id,
                    project.id,
                    strategy_str,
                    exp.output_path.to_string_lossy().to_string(),
                    exp.started_at.to_rfc3339(),
                    exp.finished_at.map(|d| d.to_rfc3339()),
                    if exp.success { 1 } else { 0 },
                ],
            )?;
        }
        tx.execute(
            "INSERT INTO project_section_hashes (project_id, section, hash) VALUES (?1, 'exports', ?2) ON CONFLICT(project_id, section) DO UPDATE SET hash = excluded.hash",
            params![project.id, exports_hash],
        )?;
    }

    tx.commit()?;
    Ok(())
}

/// 从 SQLite 还原整个 Project 领域对象
pub fn load_project(conn: &Connection, project_id: Option<&str>) -> SqlResult<Option<Project>> {
    let mut stmt = if project_id.is_some() {
        conn.prepare(
            "SELECT id, name, version, created_at, updated_at, settings_json FROM projects WHERE id = ?1",
        )?
    } else {
        conn.prepare(
            "SELECT id, name, version, created_at, updated_at, settings_json FROM projects ORDER BY updated_at DESC LIMIT 1",
        )?
    };

    let project_row = if let Some(pid) = project_id {
        stmt.query_row(params![pid], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
                row.get::<_, String>(5)?,
            ))
        })
    } else {
        stmt.query_row([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
                row.get::<_, String>(5)?,
            ))
        })
    };

    let (id, name, version_str, created_at_str, updated_at_str, settings_json) = match project_row {
        Ok(data) => data,
        Err(rusqlite::Error::QueryReturnedNoRows) => return Ok(None),
        Err(e) => return Err(e),
    };

    let version =
        semver::Version::parse(&version_str).unwrap_or_else(|_| semver::Version::new(1, 0, 1));
    let created_at = DateTime::parse_from_rfc3339(&created_at_str)
        .map(|dt| dt.with_timezone(&Utc))
        .unwrap_or_else(|_| Utc::now());
    let updated_at = DateTime::parse_from_rfc3339(&updated_at_str)
        .map(|dt| dt.with_timezone(&Utc))
        .unwrap_or_else(|_| Utc::now());
    let settings: ProjectSettings = serde_json::from_str(&settings_json).unwrap_or_default();

    // 1. 读取媒体文件
    let mut media_stmt = conn.prepare(
        r#"
        SELECT path, duration_seconds, resolution, codec, file_size_bytes, import_time
        FROM media_assets WHERE project_id = ?1
        "#,
    )?;
    let media_rows = media_stmt.query_map(params![id], |row| {
        let path_str: String = row.get(0)?;
        let duration_seconds: f64 = row.get(1)?;
        let resolution: Option<String> = row.get(2)?;
        let codec: Option<String> = row.get(3)?;
        let file_size_bytes: i64 = row.get(4)?;
        let import_time_str: String = row.get(5)?;
        let import_time = DateTime::parse_from_rfc3339(&import_time_str)
            .map(|dt| dt.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now());

        Ok(MediaFile {
            path: PathBuf::from(path_str),
            duration_seconds,
            resolution,
            codec,
            file_size_bytes: file_size_bytes as u64,
            import_time,
        })
    })?;

    let mut media_files = Vec::new();
    for m in media_rows {
        media_files.push(m?);
    }

    // 2. 读取时间线轨道与片段
    let mut track_stmt = conn.prepare(
        "SELECT id, kind FROM timeline_tracks WHERE project_id = ?1 ORDER BY track_order ASC",
    )?;
    let track_rows = track_stmt.query_map(params![id], |row| {
        let track_id: String = row.get(0)?;
        let kind_str: String = row.get(1)?;
        let kind = match kind_str.as_str() {
            "video" => TrackKind::Video,
            "voice" => TrackKind::Voice,
            "ambient" => TrackKind::Ambient,
            "bgm" => TrackKind::Bgm,
            "subtitle" => TrackKind::Subtitle,
            _ => TrackKind::Audio,
        };
        Ok((track_id, kind))
    })?;

    let mut tracks = Vec::new();
    for t in track_rows {
        let (track_id, kind) = t?;
        let mut clip_stmt = conn.prepare(
            r#"
            SELECT id, media_ref, start_seconds, in_seconds, out_seconds, volume
            FROM timeline_clips
            WHERE track_id = ?1
            ORDER BY clip_order ASC
            "#,
        )?;
        let clip_rows = clip_stmt.query_map(params![track_id], |row| {
            let clip_id: String = row.get(0)?;
            let media_ref_str: String = row.get(1)?;
            let start_seconds: f64 = row.get(2)?;
            let in_seconds: f64 = row.get(3)?;
            let out_seconds: f64 = row.get(4)?;
            let volume: Option<f64> = row.get(5)?;

            Ok(Clip {
                id: clip_id,
                media_ref: PathBuf::from(media_ref_str),
                start_seconds,
                in_seconds,
                out_seconds,
                volume: volume.map(|v| v as f32),
            })
        })?;

        let mut clips = Vec::new();
        for c in clip_rows {
            clips.push(c?);
        }

        tracks.push(Track {
            id: track_id,
            kind,
            clips,
        });
    }

    // 3. 读取剧本分段
    let mut script_stmt = conn.prepare(
        r#"
        SELECT id, step_index, text, emotion, start_seconds, end_seconds, is_hook, hook_style, visual_cut_ref, score
        FROM script_segments
        WHERE project_id = ?1
        ORDER BY segment_order ASC
        "#,
    )?;
    let script_rows = script_stmt.query_map(params![id], |row| {
        let seg_id: String = row.get(0)?;
        let step_index: i64 = row.get(1)?;
        let text: String = row.get(2)?;
        let emotion: Option<String> = row.get(3)?;
        let start_seconds: Option<f64> = row.get(4)?;
        let end_seconds: Option<f64> = row.get(5)?;
        let is_hook_int: Option<i64> = row.get(6)?;
        let hook_style: Option<String> = row.get(7)?;
        let visual_cut_ref: Option<String> = row.get(8)?;
        let score: Option<f64> = row.get(9)?;

        Ok(ScriptSegment {
            id: seg_id,
            step_index: step_index as u8,
            text,
            emotion,
            start_seconds,
            end_seconds,
            is_hook: is_hook_int.map(|i| i != 0),
            hook_style,
            visual_cut_ref,
            score: score.map(|s| s as f32),
            ..Default::default()
        })
    })?;

    let mut scripts = Vec::new();
    for s in script_rows {
        scripts.push(s?);
    }

    // 4. 读取导出记录
    let mut exp_stmt = conn.prepare(
        r#"
        SELECT id, strategy, output_path, started_at, finished_at, success
        FROM exports WHERE project_id = ?1 ORDER BY started_at DESC
        "#,
    )?;
    let exp_rows = exp_stmt.query_map(params![id], |row| {
        let exp_id: String = row.get(0)?;
        let strategy_str: String = row.get(1)?;
        let output_path_str: String = row.get(2)?;
        let started_at_str: String = row.get(3)?;
        let finished_at_str: Option<String> = row.get(4)?;
        let success_int: i64 = row.get(5)?;

        let strategy = match strategy_str.as_str() {
            "concat" => ExportStrategy::Concat,
            "batch" => ExportStrategy::Batch,
            "series" => ExportStrategy::Series,
            _ => ExportStrategy::Single,
        };
        let started_at = DateTime::parse_from_rfc3339(&started_at_str)
            .map(|dt| dt.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now());
        let finished_at = finished_at_str.and_then(|s| {
            DateTime::parse_from_rfc3339(&s)
                .map(|dt| dt.with_timezone(&Utc))
                .ok()
        });

        Ok(ExportRecord {
            id: exp_id,
            strategy,
            output_path: PathBuf::from(output_path_str),
            started_at,
            finished_at,
            success: success_int != 0,
        })
    })?;

    let mut exports = Vec::new();
    for e in exp_rows {
        exports.push(e?);
    }

    Ok(Some(Project {
        id,
        name,
        created_at,
        updated_at,
        version,
        settings,
        media_files,
        timeline: Timeline { tracks },
        scripts,
        exports,
    }))
}
