//! soli-lume-storage::pool · 进程级 SQLite 连接池与异步阻塞隔离执行器
//!
//! 解决每次 IPC 命令重复 `Connection::open()` + 全量 `init_database()` DDL
//! 导致的锁竞争与 Tokio 异步工作线程阻塞问题。

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock, RwLock};

use soli_lume_core::error::SoliLumeError;
use rusqlite::{Connection, Result as SqlResult};

use crate::db::init_database;

/// 进程级 SQLite 连接池（按规范化 DB 文件路径缓存长连接）
#[derive(Debug, Clone, Default)]
pub struct DbPool {
    conns: Arc<RwLock<HashMap<PathBuf, Arc<Mutex<Connection>>>>>,
}

impl DbPool {
    /// 获取全局单例连接池
    pub fn global() -> &'static Self {
        static INSTANCE: OnceLock<DbPool> = OnceLock::new();
        INSTANCE.get_or_init(Self::new)
    }

    /// 创建独立连接池实例（适用于隔离测试）
    pub fn new() -> Self {
        Self::default()
    }

    /// 规范化数据库路径，防止相对路径/符号链接造成重复句柄与锁分裂
    fn normalize_path(path: &Path) -> PathBuf {
        if let Ok(canon) = path.canonicalize() {
            return canon;
        }
        if let (Some(parent), Some(name)) = (path.parent(), path.file_name()) {
            let parent_path = if parent.as_os_str().is_empty() {
                Path::new(".")
            } else {
                parent
            };
            if let Ok(parent_canon) = parent_path.canonicalize() {
                return parent_canon.join(name);
            }
        }
        path.to_path_buf()
    }

    /// 获取或初始化指定路径的 SQLite 长连接句柄
    pub fn connection(&self, db_path: &Path) -> SqlResult<Arc<Mutex<Connection>>> {
        if let Some(parent) = db_path.parent() {
            if !parent.as_os_str().is_empty() {
                let _ = std::fs::create_dir_all(parent);
            }
        }

        let key = Self::normalize_path(db_path);

        if let Ok(guard) = self.conns.read() {
            if let Some(conn) = guard.get(&key) {
                return Ok(Arc::clone(conn));
            }
        }

        let mut guard = self
            .conns
            .write()
            .map_err(|_| rusqlite::Error::InvalidQuery)?;

        // Double-checked locking
        if let Some(conn) = guard.get(&key) {
            return Ok(Arc::clone(conn));
        }

        let conn = Connection::open(&key)?;
        init_database(&conn)?;
        let handle = Arc::new(Mutex::new(conn));
        guard.insert(key, Arc::clone(&handle));
        Ok(handle)
    }

    /// 在同步上下文中借用指定数据库的独占连接执行操作
    pub fn with_conn<F, R>(&self, db_path: &Path, f: F) -> SqlResult<R>
    where
        F: FnOnce(&mut Connection) -> SqlResult<R>,
    {
        let handle = self.connection(db_path)?;
        let mut conn = handle.lock().map_err(|_| rusqlite::Error::InvalidQuery)?;
        f(&mut conn)
    }

    /// 在 Tokio `spawn_blocking` 线程池中异步执行 SQLite 操作，避免阻塞 async executor
    pub async fn exec<F, R>(&self, db_path: PathBuf, f: F) -> Result<R, SoliLumeError>
    where
        F: FnOnce(&mut Connection) -> SqlResult<R> + Send + 'static,
        R: Send + 'static,
    {
        let pool = self.clone();
        tokio::task::spawn_blocking(move || pool.with_conn(&db_path, f))
            .await
            .map_err(|e| SoliLumeError::Project(format!("SQLite 异步任务执行失败: {e}")))?
            .map_err(|e| SoliLumeError::Project(format!("SQLite 操作失败: {e}")))
    }

    /// 驱逐并关闭指定路径的缓存连接（删除数据库/工程包前调用）
    pub fn evict(&self, db_path: &Path) {
        let key = Self::normalize_path(db_path);
        if let Ok(mut guard) = self.conns.write() {
            guard.remove(&key);
            guard.remove(db_path);
        }
    }

    /// 驱逐指定目录前缀下的所有缓存连接（删除 `.soli-lume` 工程包前调用）
    pub fn evict_prefix(&self, dir: &Path) {
        let norm_dir = Self::normalize_path(dir);
        if let Ok(mut guard) = self.conns.write() {
            guard.retain(|k, _| !k.starts_with(&norm_dir) && !k.starts_with(dir));
        }
    }

    /// 当前缓存的活跃数据库句柄数量（诊断/测试用）
    pub fn len(&self) -> usize {
        self.conns.read().map(|g| g.len()).unwrap_or(0)
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{
        fetch_next_pending_job, load_project, save_batch_job, save_episode, save_project,
        save_series, search_script_segments_fts,
    };
    use chrono::Utc;
    use soli_lume_core::domain::{
        BatchJob, BatchJobStatus, BatchJobType, Episode, Project, ScriptSegment, Series,
    };
    use std::collections::HashSet;

    #[tokio::test]
    async fn test_db_pool_reuse_async_exec_and_evict() {
        let tmp_dir = std::env::temp_dir().join(format!(
            "soli_lume_pool_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let db_path = tmp_dir.join("test.db");
        let pool = DbPool::new();

        let proj = Project {
            id: "proj-pool-1".into(),
            name: "连接池并发测试".into(),
            ..Default::default()
        };

        let proj_clone = proj.clone();
        pool.exec(db_path.clone(), move |conn| save_project(conn, &proj_clone))
            .await
            .expect("async save");

        assert_eq!(pool.len(), 1);

        // 并发读取验证同一连接池安全共享
        let mut handles = Vec::new();
        for _ in 0..8 {
            let p = pool.clone();
            let path = db_path.clone();
            handles.push(tokio::spawn(async move {
                p.exec(path, |conn| load_project(conn, Some("proj-pool-1")))
                    .await
            }));
        }
        for h in handles {
            let loaded = h.await.unwrap().unwrap().unwrap();
            assert_eq!(loaded.name, "连接池并发测试");
        }
        assert_eq!(pool.len(), 1);

        pool.evict(&db_path);
        assert!(pool.is_empty());

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }

    #[tokio::test]
    async fn test_high_load_100_episodes_and_concurrent_batch_claims() {
        let tmp_dir = std::env::temp_dir().join(format!(
            "soli_lume_stress_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let db_path = tmp_dir.join("stress.db");
        let pool = DbPool::new();

        // 1. 构造 100 集短剧与 100 条台词分段 + 20 个并发裂变任务
        let mut proj = Project {
            id: "proj-stress-100".into(),
            name: "百集短剧高并发压测工程".into(),
            ..Default::default()
        };
        for i in 0..100 {
            proj.scripts.push(ScriptSegment {
                id: format!("seg-stress-{i}"),
                step_index: (i % 5) as u8,
                text: format!("第{i}集高燃反转：龙王身份曝光瞬间逆袭全场"),
                is_hook: Some(i % 10 == 0),
                ..Default::default()
            });
        }

        let db_seed = db_path.clone();
        let proj_seed = proj.clone();
        pool.exec(db_seed, move |conn| {
            save_project(conn, &proj_seed)?;
            save_series(
                conn,
                &Series {
                    id: "ser-stress".into(),
                    title: "百集压测系列".into(),
                    genre: "都市".into(),
                    default_style: "悬疑".into(),
                    created_at: Utc::now(),
                    updated_at: Utc::now(),
                },
            )?;
            for ep_num in 1..=100 {
                save_episode(
                    conn,
                    &Episode {
                        id: format!("ep-{ep_num:03}"),
                        series_id: "ser-stress".into(),
                        episode_number: ep_num,
                        title: format!("第{ep_num}集"),
                        source_paths: Vec::new(),
                        created_at: Utc::now(),
                    },
                )?;
            }
            for j in 0..20 {
                save_batch_job(
                    conn,
                    &BatchJob {
                        id: format!("job-stress-{j:02}"),
                        job_type: BatchJobType::FullFission,
                        status: BatchJobStatus::Pending,
                        payload_json: format!(r#"{{"index":{j}}}"#),
                        result_json: None,
                        error_message: None,
                        progress: 0.0,
                        retry_count: 0,
                        max_retries: 1,
                        created_at: Utc::now(),
                        updated_at: Utc::now(),
                    },
                )?;
            }
            Ok(())
        })
        .await
        .expect("seed 100 episodes and 20 batch jobs");

        // 2. 增量更新单条台词后保存，校验分片完整性与 FTS5 检索
        let mut updated = proj.clone();
        updated.scripts[50].text = "第50集终极绝杀：身份曝光震慑百亿财团".into();
        let db_update = db_path.clone();
        let search_hits = pool
            .exec(db_update, move |conn| {
                save_project(conn, &updated)?;
                let loaded = load_project(conn, Some("proj-stress-100"))?.unwrap();
                assert_eq!(loaded.scripts.len(), 100);
                assert!(loaded.scripts[50].text.contains("百亿财团"));
                search_script_segments_fts(conn, "百亿财团", Some("proj-stress-100"), 10)
            })
            .await
            .expect("incremental update & fts search");
        assert_eq!(search_hits.len(), 1);
        assert_eq!(search_hits[0].segment_id, "seg-stress-50");

        // 3. 20 个异步协程同时抢占 20 个 pending 任务，验证原子租约无重抢、无遗漏
        let mut join_handles = Vec::with_capacity(20);
        for _ in 0..20 {
            let p = pool.clone();
            let path = db_path.clone();
            join_handles.push(tokio::spawn(async move {
                p.exec(path, |conn| fetch_next_pending_job(conn)).await
            }));
        }

        let mut claimed_ids = HashSet::new();
        for h in join_handles {
            if let Some(job) = h.await.unwrap().unwrap() {
                assert!(
                    claimed_ids.insert(job.id.clone()),
                    "duplicate job claim detected: {}",
                    job.id
                );
            }
        }
        assert_eq!(claimed_ids.len(), 20);

        let extra = pool
            .exec(db_path.clone(), |conn| fetch_next_pending_job(conn))
            .await
            .expect("queue drain check");
        assert!(extra.is_none());

        pool.evict(&db_path);
        let _ = std::fs::remove_dir_all(&tmp_dir);
    }
}
