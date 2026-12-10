//! src-tauri 命令 · project 完整 CRUD 与 .soli-lume 工程包持久化
//!
//! Tauri command 层: 将 SQLite WAL 存储与工程包管理器暴露为前端可调用的 IPC 指令。

use std::path::{Path, PathBuf};

use crate::path_guard::{
    allow_asset_dir, allow_asset_file, authorize_project_media, ensure_writable_target,
};
use soli_lume_core::domain::{Episode, MediaFile, Project, Series, StoryBible, Variant};
use soli_lume_core::error::SoliLumeError;
use soli_lume_core::services::ProjectService;
use soli_lume_core::AppContext;
use soli_lume_storage::bundle::{
    create_bundle, open_bundle, redo_bundle, save_bundle, undo_bundle,
};
use soli_lume_storage::db::{
    list_episodes, list_series, list_variants, load_story_bible, save_episode, save_series,
    save_story_bible, save_variant, search_script_segments_fts, ScriptSegmentHit,
};
use soli_lume_storage::remap::{NasPathRemapper, PathMappingRule};
use soli_lume_storage::DbPool;
use tauri::{Manager, State};

/// 列举最近项目 (真实从 ProjectService 取)
#[tauri::command]
pub async fn project_list_recent(
    state: State<'_, AppContext>,
) -> Result<Vec<String>, SoliLumeError> {
    let svc = state
        .service::<ProjectService>()
        .await
        .map_err(|e| SoliLumeError::Project(e.to_string()))?;
    let paths = svc.recent_projects().await;
    Ok(paths
        .into_iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect())
}

/// 创建空白 Project 并生成标准 .soli-lume 工程包容器。
/// 返回 (path, project) 元组: 前端用 path 记住文件位置。
#[tauri::command]
pub async fn project_create_blank(
    app: tauri::AppHandle,
    state: State<'_, AppContext>,
) -> Result<ProjectRecord, SoliLumeError> {
    let proj = Project {
        timeline: soli_lume_core::domain::Timeline::default_5tracks(),
        ..Default::default()
    };
    let base_dir = project_dir(&app).map_err(|e| SoliLumeError::Io(e.to_string()))?;
    let bundle_path = base_dir.join(format!("{}.soli-lume", proj.id));

    // 1. 创建标准 .soli-lume 工程包与 SQLite 数据库（在 blocking 线程池执行）
    let bundle_path_clone = bundle_path.clone();
    let proj_clone = proj.clone();
    tokio::task::spawn_blocking(move || create_bundle(&bundle_path_clone, &proj_clone))
        .await
        .map_err(|e| SoliLumeError::Project(format!("创建工程任务异常: {e}")))?
        .map_err(|e| SoliLumeError::Project(format!("创建 .soli-lume 工程包失败: {e}")))?;

    // 2. 建立工程包内 media 软链接目录骨架（权威数据单写至 project.db）
    let media_dir = bundle_path.join("media");
    let _ = tokio::fs::create_dir_all(&media_dir).await;

    let svc = state
        .service::<ProjectService>()
        .await
        .map_err(|e| SoliLumeError::Project(e.to_string()))?;
    svc.push_recent(bundle_path.clone()).await;

    Ok(ProjectRecord {
        path: bundle_path.to_string_lossy().into_owned(),
        project: proj,
    })
}

/// 从指定路径加载 Project (原生支持 .soli-lume 包、遗留 .json / .splicr 自动无损迁移)
#[tauri::command]
pub async fn project_load(
    app: tauri::AppHandle,
    path: String,
    state: State<'_, AppContext>,
) -> Result<ProjectRecord, SoliLumeError> {
    let p = PathBuf::from(&path);

    // 1. 优先尝试通过 .soli-lume 工程包加载（包含遗留 JSON 自动升级，在 blocking 线程池执行）
    let p_clone = p.clone();
    if let Ok(Ok((bundle, project))) =
        tokio::task::spawn_blocking(move || open_bundle(&p_clone)).await
    {
        allow_asset_dir(&app, &bundle.path, true);
        authorize_project_media(&app, &project);
        if let Ok(svc) = state.service::<ProjectService>().await {
            svc.push_recent(bundle.path.clone()).await;
        }
        return Ok(ProjectRecord {
            path: bundle.path.to_string_lossy().into_owned(),
            project,
        });
    }

    // 2. 回退：直接从单文件 JSON 反序列化
    let mut fallback_file = p.clone();
    if fallback_file.is_dir() {
        let candidate = fallback_file.join("project.soli-lume.json");
        if candidate.exists() {
            fallback_file = candidate;
        }
    }

    let bytes = tokio::fs::read(&fallback_file)
        .await
        .map_err(|e| SoliLumeError::Io(e.to_string()))?;
    let proj: Project = serde_json::from_slice(&bytes)
        .map_err(|e| SoliLumeError::Project(format!("解析项目文件失败: {e}")))?;

    authorize_project_media(&app, &proj);

    if let Ok(svc) = state.service::<ProjectService>().await {
        svc.push_recent(fallback_file.clone()).await;
    }

    Ok(ProjectRecord {
        path: fallback_file.to_string_lossy().into_owned(),
        project: proj,
    })
}

/// 把 Project 落盘到指定工程包或路径 (写入 SQLite WAL 事务并保存 Checkpoint)
#[tauri::command]
pub async fn project_save(path: String, project: Project) -> Result<(), SoliLumeError> {
    let p = ensure_writable_target(Path::new(&path))?;

    // 1. 若为 .soli-lume 工程包或包含 project.db 的目录，使用 SQLite WAL 保存
    let is_bundle = p.extension().and_then(|ext| ext.to_str()) == Some("soli-lume")
        || p.join("project.db").exists();

    if is_bundle {
        let p_clone = p.clone();
        let proj_clone = project.clone();
        tokio::task::spawn_blocking(move || save_bundle(&p_clone, &proj_clone, Some("手动保存")))
            .await
            .map_err(|e| SoliLumeError::Project(format!("保存工程任务调度失败: {e}")))?
            .map_err(|e| SoliLumeError::Project(format!("写入 project.db 失败: {e}")))?;
        return Ok(());
    }

    // 2. 否则按单文件或普通目录保存
    write_project(&p, &project)
        .await
        .map_err(|e| SoliLumeError::Io(e.to_string()))
}

/// 执行工程包内的撤销操作 (Undo)，还原上一历史检查点
#[tauri::command]
pub async fn project_undo(
    path: String,
    project_id: String,
) -> Result<Option<Project>, SoliLumeError> {
    let p = PathBuf::from(&path);
    tokio::task::spawn_blocking(move || undo_bundle(&p, &project_id))
        .await
        .map_err(|e| SoliLumeError::Project(format!("撤销任务异常: {e}")))?
        .map_err(|e| SoliLumeError::Project(format!("撤销失败: {e}")))
}

/// 执行工程包内的重做操作 (Redo)，重做前向历史检查点
#[tauri::command]
pub async fn project_redo(
    path: String,
    project_id: String,
) -> Result<Option<Project>, SoliLumeError> {
    let p = PathBuf::from(&path);
    tokio::task::spawn_blocking(move || redo_bundle(&p, &project_id))
        .await
        .map_err(|e| SoliLumeError::Project(format!("重做任务异常: {e}")))?
        .map_err(|e| SoliLumeError::Project(format!("重做失败: {e}")))
}

/// 删除指定路径的 Project 文件或工程包，并同步从最近工程列表中注销 (带严格路径边界安全校验)
#[tauri::command]
pub async fn project_delete(
    state: State<'_, AppContext>,
    path: String,
) -> Result<(), SoliLumeError> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        if let Ok(svc) = state.service::<ProjectService>().await {
            svc.remove_recent(&p).await;
        }
        return Ok(());
    }

    // 安全检查：坚决禁止删除系统根目录、主目录或桌面系统文件夹
    if let Ok(canonical) = p.canonicalize() {
        if canonical.parent().is_none() {
            return Err(SoliLumeError::InvalidInput("拒绝删除根目录".into()));
        }
        if let Some(home) = dirs::home_dir() {
            if let Ok(home_can) = home.canonicalize() {
                if canonical == home_can {
                    return Err(SoliLumeError::InvalidInput("拒绝删除用户主目录".into()));
                }
            }
        }
        if let Some(desktop) = dirs::desktop_dir() {
            if let Ok(desktop_can) = desktop.canonicalize() {
                if canonical == desktop_can {
                    return Err(SoliLumeError::InvalidInput("拒绝删除桌面目录".into()));
                }
            }
        }
    }

    if p.is_file() {
        DbPool::global().evict(&p);
        let _ = tokio::fs::remove_file(&p).await;
        // 仅当父目录确为 .soli-lume 或 .splicr 工程包时，才级联清理包目录
        if let Some(parent) = p.parent() {
            let is_bundle = parent
                .extension()
                .and_then(|ext| ext.to_str())
                .map(|ext| ext == "soli-lume" || ext == "splicr")
                .unwrap_or(false);
            if is_bundle {
                DbPool::global().evict_prefix(parent);
                let _ = tokio::fs::remove_dir_all(parent).await;
            }
        }
    } else if p.is_dir() {
        let is_bundle = p
            .extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| ext == "soli-lume" || ext == "splicr")
            .unwrap_or(false)
            || p.join("project.db").exists()
            || p.join("project.soli-lume.json").exists();

        if is_bundle {
            DbPool::global().evict_prefix(&p);
            let _ = tokio::fs::remove_dir_all(&p).await;
        } else {
            return Err(SoliLumeError::InvalidInput(
                "指定的目录并非合法的 soli-lume 工程包，已拒绝执行级联删除".into(),
            ));
        }
    }

    if let Ok(svc) = state.service::<ProjectService>().await {
        svc.remove_recent(&p).await;
    }
    Ok(())
}

/// 给现有 Project 追加一个素材 (前端素材页拖拽后调用，自动建立 Local-First 媒体软链接并授权 asset 协议访问)
#[tauri::command]
pub async fn project_add_media(
    app: tauri::AppHandle,
    path: String,
    project: Project,
    media: MediaFile,
) -> Result<Project, SoliLumeError> {
    allow_asset_file(&app, &media.path);
    let p = PathBuf::from(&path);
    let mut proj = project;

    // 如果处于工程包目录内，在 media/ 目录下建立软链接
    let media_dir = if p.is_dir() {
        p.join("media")
    } else if let Some(parent) = p.parent() {
        parent.join("media")
    } else {
        PathBuf::from("media")
    };

    if media_dir.is_dir() {
        if let Some(file_name) = media.path.file_name() {
            #[cfg(unix)]
            {
                let link_dest = media_dir.join(file_name);
                if !link_dest.exists() {
                    let _ = std::os::unix::fs::symlink(&media.path, &link_dest);
                }
            }
            #[cfg(windows)]
            {
                let link_dest = media_dir.join(file_name);
                if !link_dest.exists() {
                    let _ = std::os::windows::fs::symlink_file(&media.path, &link_dest);
                }
            }
        }
    }

    proj.media_files.push(media);
    proj.updated_at = chrono::Utc::now();

    // 保存到工程包 project.db（或单文件兼容路径）
    let is_bundle = p.extension().and_then(|ext| ext.to_str()) == Some("soli-lume")
        || p.join("project.db").exists();
    if is_bundle {
        let p_clone = p.clone();
        let proj_clone = proj.clone();
        tokio::task::spawn_blocking(move || save_bundle(&p_clone, &proj_clone, Some("添加素材")))
            .await
            .map_err(|e| SoliLumeError::Project(format!("保存素材任务调度失败: {e}")))?
            .map_err(|e| SoliLumeError::Project(format!("写入 project.db 失败: {e}")))?;
    } else {
        write_project(&p, &proj)
            .await
            .map_err(|e| SoliLumeError::Io(e.to_string()))?;
    }

    Ok(proj)
}

pub(crate) fn resolve_db_path(
    app: &tauri::AppHandle,
    bundle_path: Option<&str>,
) -> Result<PathBuf, SoliLumeError> {
    if let Some(bp) = bundle_path {
        let p = PathBuf::from(bp);
        if p.file_name().and_then(|n| n.to_str()) == Some("project.soli-lume.json") {
            if let Some(parent) = p.parent() {
                return Ok(
                    soli_lume_storage::bundle::SoliLumeBundle::new(parent.to_path_buf()).db_path(),
                );
            }
        }
        Ok(soli_lume_storage::bundle::SoliLumeBundle::new(p).db_path())
    } else {
        let base_dir = project_dir(app).map_err(|e| SoliLumeError::Io(e.to_string()))?;
        Ok(base_dir.join("library.db"))
    }
}

/// 解析单项目数据库路径（用于 Agent 断点落盘与恢复）：
/// 优先使用显式 `bundle_path`；否则按 `project_id` 定位 `<projects>/<id>.soli-lume/project.db`；
/// 仅当项目尚未包化时回退至全局索引 `library.db`。
pub(crate) fn resolve_project_db_path(
    app: &tauri::AppHandle,
    project_id: Option<&str>,
    bundle_path: Option<&str>,
) -> Result<PathBuf, SoliLumeError> {
    if let Some(bp) = bundle_path {
        if !bp.trim().is_empty() {
            return resolve_db_path(app, Some(bp));
        }
    }
    if let Some(pid) = project_id {
        if !pid.trim().is_empty() {
            let base_dir = project_dir(app).map_err(|e| SoliLumeError::Io(e.to_string()))?;
            let candidate = base_dir.join(format!("{pid}.soli-lume"));
            if candidate.is_dir() || candidate.join("project.db").exists() {
                return Ok(soli_lume_storage::bundle::SoliLumeBundle::new(candidate).db_path());
            }
        }
    }
    resolve_db_path(app, None)
}

/// 重映射工程内的 NAS / 局域网素材路径
#[tauri::command]
pub async fn project_remap_nas_paths(
    project: Project,
    rules: Vec<PathMappingRule>,
    candidate_roots: Vec<String>,
) -> Result<Project, SoliLumeError> {
    let mut project = project;
    let candidate_paths: Vec<PathBuf> = candidate_roots.into_iter().map(PathBuf::from).collect();
    let mut remapper = NasPathRemapper::new();
    remapper.rules = rules;
    remapper.remap_project(&mut project, &candidate_paths);
    Ok(project)
}

/// 全局或按项目检索台词与黄金 Hook (FTS 检索)
#[tauri::command]
pub async fn project_search_script_segments(
    app: tauri::AppHandle,
    query: String,
    project_id: Option<String>,
    limit: Option<usize>,
    bundle_path: Option<String>,
) -> Result<Vec<ScriptSegmentHit>, SoliLumeError> {
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    let limit_val = limit.unwrap_or(50);
    DbPool::global()
        .exec(db_path, move |conn| {
            search_script_segments_fts(conn, &query, project_id.as_deref(), limit_val)
        })
        .await
}

/// 保存/更新剧集总括 (Series)
#[tauri::command]
pub async fn project_series_save(
    app: tauri::AppHandle,
    series: Series,
    bundle_path: Option<String>,
) -> Result<(), SoliLumeError> {
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    DbPool::global()
        .exec(db_path, move |conn| save_series(conn, &series))
        .await
}

/// 列出所有剧集 (Series)
#[tauri::command]
pub async fn project_series_list(
    app: tauri::AppHandle,
    bundle_path: Option<String>,
) -> Result<Vec<Series>, SoliLumeError> {
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    DbPool::global()
        .exec(db_path, |conn| list_series(conn))
        .await
}

/// 保存/更新设定集 (StoryBible)
#[tauri::command]
pub async fn project_story_bible_save(
    app: tauri::AppHandle,
    bible: StoryBible,
    bundle_path: Option<String>,
) -> Result<(), SoliLumeError> {
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    DbPool::global()
        .exec(db_path, move |conn| save_story_bible(conn, &bible))
        .await
}

/// 加载指定剧集的设定集 (StoryBible)
#[tauri::command]
pub async fn project_story_bible_load(
    app: tauri::AppHandle,
    series_id: String,
    bundle_path: Option<String>,
) -> Result<Option<StoryBible>, SoliLumeError> {
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    DbPool::global()
        .exec(db_path, move |conn| load_story_bible(conn, &series_id))
        .await
}

/// 保存/更新单集分集拆条 (Episode)
#[tauri::command]
pub async fn project_episode_save(
    app: tauri::AppHandle,
    episode: Episode,
    bundle_path: Option<String>,
) -> Result<(), SoliLumeError> {
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    DbPool::global()
        .exec(db_path, move |conn| save_episode(conn, &episode))
        .await
}

/// 列出指定剧集下的所有分集 (Episode)
#[tauri::command]
pub async fn project_episode_list(
    app: tauri::AppHandle,
    series_id: String,
    bundle_path: Option<String>,
) -> Result<Vec<Episode>, SoliLumeError> {
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    DbPool::global()
        .exec(db_path, move |conn| list_episodes(conn, &series_id))
        .await
}

/// 保存/更新解说变体分支 (Variant)
#[tauri::command]
pub async fn project_variant_save(
    app: tauri::AppHandle,
    variant: Variant,
    bundle_path: Option<String>,
) -> Result<(), SoliLumeError> {
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    DbPool::global()
        .exec(db_path, move |conn| save_variant(conn, &variant))
        .await
}

/// 列出指定单集下的所有解说变体分支 (Variant)
#[tauri::command]
pub async fn project_variant_list(
    app: tauri::AppHandle,
    episode_id: String,
    bundle_path: Option<String>,
) -> Result<Vec<Variant>, SoliLumeError> {
    let db_path = resolve_db_path(&app, bundle_path.as_deref())?;
    DbPool::global()
        .exec(db_path, move |conn| list_variants(conn, &episode_id))
        .await
}

// ── IPC 类型 ──────────────────────────────────────────────────────────

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRecord {
    pub path: String,
    pub project: Project,
}

// ── helpers ───────────────────────────────────────────────────────────

pub fn project_dir(app: &tauri::AppHandle) -> Result<PathBuf, tauri::Error> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| tauri::Error::Anyhow(anyhow::anyhow!("无法获取 app data 目录: {e}")))?;
    Ok(dir.join("projects"))
}

async fn write_project(path: &Path, proj: &Project) -> Result<(), std::io::Error> {
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    let bytes = serde_json::to_vec_pretty(proj)
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
    tokio::fs::write(path, bytes).await
}
