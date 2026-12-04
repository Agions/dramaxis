//! 跨工程/跨集台词 FTS5 trigram 全文检索引擎

use rusqlite::{params, Connection, Result as SqlResult};
use serde::{Deserialize, Serialize};

// ── 跨集与全文检索引擎 (P2-2) ──────────────────────────────────────────

/// 跨集台词与分段搜索命中条目 (P2-2)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScriptSegmentHit {
    pub segment_id: String,
    pub project_id: String,
    pub text: String,
    pub emotion: Option<String>,
    pub start_seconds: Option<f64>,
    pub end_seconds: Option<f64>,
    pub is_hook: bool,
}

/// 跨工程/跨集台词与剧本文本极速检索 (优先 FTS5 trigram 索引，短词 <3 字符自动回退 LIKE)
pub fn search_script_segments_fts(
    conn: &Connection,
    query: &str,
    project_id: Option<&str>,
    limit: usize,
) -> SqlResult<Vec<ScriptSegmentHit>> {
    let clean_query = query.trim();
    if clean_query.is_empty() {
        return Ok(Vec::new());
    }

    // FTS5 trigram 对 >= 3 字符词条走倒排索引；1-2 字符短词（如“龙王”）回退 LIKE
    if clean_query.chars().count() >= 3 {
        let fts_phrase = format!("\"{}\"", clean_query.replace('"', "\"\""));
        let sql = if project_id.is_some() {
            r#"
            SELECT s.id, s.project_id, s.text, s.emotion, s.start_seconds, s.end_seconds, s.is_hook
            FROM script_segments_fts f
            JOIN script_segments s ON s.id = f.segment_id
            WHERE script_segments_fts MATCH ?1 AND s.project_id = ?2
            ORDER BY s.segment_order ASC
            LIMIT ?3
            "#
        } else {
            r#"
            SELECT s.id, s.project_id, s.text, s.emotion, s.start_seconds, s.end_seconds, s.is_hook
            FROM script_segments_fts f
            JOIN script_segments s ON s.id = f.segment_id
            WHERE script_segments_fts MATCH ?1
            ORDER BY s.project_id, s.segment_order ASC
            LIMIT ?2
            "#
        };
        if let Ok(mut stmt) = conn.prepare(sql) {
            let rows = if let Some(pid) = project_id {
                stmt.query_map(
                    params![fts_phrase, pid, limit as i64],
                    parse_segment_hit_row,
                )?
            } else {
                stmt.query_map(params![fts_phrase, limit as i64], parse_segment_hit_row)?
            };
            return rows.collect();
        }
    }

    let pattern = format!("%{}%", clean_query);

    let mut stmt = if let Some(_pid) = project_id {
        conn.prepare(
            r#"
            SELECT id, project_id, text, emotion, start_seconds, end_seconds, is_hook
            FROM script_segments
            WHERE project_id = ?1 AND text LIKE ?2
            ORDER BY segment_order ASC
            LIMIT ?3
            "#,
        )?
    } else {
        conn.prepare(
            r#"
            SELECT id, project_id, text, emotion, start_seconds, end_seconds, is_hook
            FROM script_segments
            WHERE text LIKE ?1
            ORDER BY project_id, segment_order ASC
            LIMIT ?2
            "#,
        )?
    };

    let rows = if let Some(pid) = project_id {
        stmt.query_map(params![pid, pattern, limit as i64], parse_segment_hit_row)?
    } else {
        stmt.query_map(params![pattern, limit as i64], parse_segment_hit_row)?
    };

    rows.collect()
}

fn parse_segment_hit_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ScriptSegmentHit> {
    let is_hook_int: Option<i64> = row.get(6)?;
    Ok(ScriptSegmentHit {
        segment_id: row.get(0)?,
        project_id: row.get(1)?,
        text: row.get(2)?,
        emotion: row.get(3)?,
        start_seconds: row.get(4)?,
        end_seconds: row.get(5)?,
        is_hook: is_hook_int.unwrap_or(0) == 1,
    })
}
