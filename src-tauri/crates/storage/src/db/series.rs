//! 剧集三层内容模型 (Series / Episode / Variant) & Story Bible CRUD

use chrono::{DateTime, Utc};
use soli_lume_core::domain::{Episode, PlatformId, Series, StoryBible, Variant};
use rusqlite::{params, Connection, OptionalExtension, Result as SqlResult};

// ════════════════════════════════════════════════════════════════════════
// P1-1: 剧集三层内容模型 (Series / Episode / Variant) & Story Bible CRUD
// ════════════════════════════════════════════════════════════════════════

/// 保存或更新剧集空间
pub fn save_series(conn: &Connection, series: &Series) -> SqlResult<()> {
    conn.execute(
        r#"
        INSERT INTO series (id, title, genre, default_style, created_at, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            genre = excluded.genre,
            default_style = excluded.default_style,
            updated_at = excluded.updated_at
        "#,
        params![
            series.id,
            series.title,
            series.genre,
            series.default_style,
            series.created_at.to_rfc3339(),
            Utc::now().to_rfc3339()
        ],
    )?;
    Ok(())
}

/// 列出全部剧集空间（按更新时间倒序）
pub fn list_series(conn: &Connection) -> SqlResult<Vec<Series>> {
    let mut stmt = conn.prepare(
        "SELECT id, title, genre, default_style, created_at, updated_at FROM series ORDER BY updated_at DESC",
    )?;
    let rows = stmt.query_map([], |row| {
        let created_s: String = row.get(4)?;
        let updated_s: String = row.get(5)?;
        Ok(Series {
            id: row.get(0)?,
            title: row.get(1)?,
            genre: row.get(2)?,
            default_style: row.get(3)?,
            created_at: DateTime::parse_from_rfc3339(&created_s)
                .map(|d| d.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
            updated_at: DateTime::parse_from_rfc3339(&updated_s)
                .map(|d| d.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
        })
    })?;
    rows.collect()
}

/// 保存或更新剧集 Story Bible（人物档案 + 滚动前情提要）
pub fn save_story_bible(conn: &Connection, bible: &StoryBible) -> SqlResult<()> {
    let json = serde_json::to_string(bible).unwrap_or_else(|_| "{}".into());
    conn.execute(
        r#"
        INSERT INTO story_bibles (series_id, bible_json, updated_at)
        VALUES (?1, ?2, ?3)
        ON CONFLICT(series_id) DO UPDATE SET
            bible_json = excluded.bible_json,
            updated_at = excluded.updated_at
        "#,
        params![bible.series_id, json, Utc::now().to_rfc3339()],
    )?;
    Ok(())
}

/// 读取剧集 Story Bible
pub fn load_story_bible(conn: &Connection, series_id: &str) -> SqlResult<Option<StoryBible>> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT bible_json FROM story_bibles WHERE series_id = ?1",
            params![series_id],
            |r| r.get(0),
        )
        .optional()?;
    Ok(raw.and_then(|s| serde_json::from_str::<StoryBible>(&s).ok()))
}

/// 保存或更新分集单元
pub fn save_episode(conn: &Connection, ep: &Episode) -> SqlResult<()> {
    let paths_json = serde_json::to_string(&ep.source_paths).unwrap_or_else(|_| "[]".into());
    conn.execute(
        r#"
        INSERT INTO episodes (id, series_id, episode_number, title, source_paths_json, created_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        ON CONFLICT(id) DO UPDATE SET
            episode_number = excluded.episode_number,
            title = excluded.title,
            source_paths_json = excluded.source_paths_json
        "#,
        params![
            ep.id,
            ep.series_id,
            ep.episode_number as i64,
            ep.title,
            paths_json,
            ep.created_at.to_rfc3339()
        ],
    )?;
    Ok(())
}

/// 列出指定剧集下的全部分集（按集数升序）
pub fn list_episodes(conn: &Connection, series_id: &str) -> SqlResult<Vec<Episode>> {
    let mut stmt = conn.prepare(
        "SELECT id, series_id, episode_number, title, source_paths_json, created_at FROM episodes WHERE series_id = ?1 ORDER BY episode_number ASC",
    )?;
    let rows = stmt.query_map(params![series_id], |row| {
        let paths_s: String = row.get(4)?;
        let created_s: String = row.get(5)?;
        Ok(Episode {
            id: row.get(0)?,
            series_id: row.get(1)?,
            episode_number: row.get::<_, i64>(2)? as u32,
            title: row.get(3)?,
            source_paths: serde_json::from_str(&paths_s).unwrap_or_default(),
            created_at: DateTime::parse_from_rfc3339(&created_s)
                .map(|d| d.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
        })
    })?;
    rows.collect()
}

/// 保存分集下的矩阵变体工程
pub fn save_variant(conn: &Connection, v: &Variant) -> SqlResult<()> {
    let plat_s = v
        .target_platform
        .and_then(|p| serde_json::to_string(&p).ok());
    conn.execute(
        r#"
        INSERT INTO variants (id, episode_id, project_id, label, style_preset, target_platform, created_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
        ON CONFLICT(id) DO UPDATE SET
            label = excluded.label,
            style_preset = excluded.style_preset,
            target_platform = excluded.target_platform
        "#,
        params![
            v.id,
            v.episode_id,
            v.project_id,
            v.label,
            v.style_preset,
            plat_s,
            v.created_at.to_rfc3339()
        ],
    )?;
    Ok(())
}

/// 列出指定分集下的全部矩阵变体
pub fn list_variants(conn: &Connection, episode_id: &str) -> SqlResult<Vec<Variant>> {
    let mut stmt = conn.prepare(
        "SELECT id, episode_id, project_id, label, style_preset, target_platform, created_at FROM variants WHERE episode_id = ?1 ORDER BY created_at ASC",
    )?;
    let rows = stmt.query_map(params![episode_id], |row| {
        let plat_s: Option<String> = row.get(5)?;
        let created_s: String = row.get(6)?;
        Ok(Variant {
            id: row.get(0)?,
            episode_id: row.get(1)?,
            project_id: row.get(2)?,
            label: row.get(3)?,
            style_preset: row.get(4)?,
            target_platform: plat_s.and_then(|s| serde_json::from_str::<PlatformId>(&s).ok()),
            created_at: DateTime::parse_from_rfc3339(&created_s)
                .map(|d| d.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now()),
        })
    })?;
    rows.collect()
}
