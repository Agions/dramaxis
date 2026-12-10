// soli-lume v1.1.0 · Tauri 入口
//
// 业务覆盖:
//! - app: app_version / app_started_at / app_system_info
//! - project: project_list_recent / project_create_blank / project_load /
//!   project_save / project_delete / project_add_media
//! - settings: settings_get / settings_set
//! - update: update_get_state / update_check / update_download /
//!   update_install / update_reset
//! - assets: assets_scan / assets_metadata / assets_thumbnail /
//!   assets_search
//! - export: export_plan / export_validate_params / export_render_subtitles /
//!   video_build_plans / export_capcut_draft / export_render_video /
//!   export_preview_dedup / export_batch_fission
//! - help: help_topics / help_topic_get / help_search
//! - theme: i18n_get_locale / i18n_set_locale / i18n_translate
//
// UpdateService + AssetService 在 AppContext::new() 后注册进 ServiceContainer。
// Translator + HelpRegistry 通过 .manage() 直注,提供轻量全局状态。

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod batch_worker;
mod commands;
mod menu;
mod path_guard;

use std::sync::Arc;

use soli_lume_core::AppContext;
use soli_lume_core::HelpRegistry;
use soli_lume_core::Translator;
use soli_lume_storage::AssetService;
use soli_lume_update::UpdateService;
use tauri::Manager;

/// Tauri 入口（mobile 端另开 entry point）
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // 初始化 logging (OnceLock idem-potent 调度)
    soli_lume_core::init_logging();

    // 复用 Tauri 内置异步运行时初始化 AppContext，避免创建并丢弃额外 Tokio Runtime
    let (ctx, services_count) = tauri::async_runtime::block_on(async {
        let ctx = AppContext::new().await;
        // 注入 UpdateService
        ctx.services
            .register(Arc::new(UpdateService::new(
                ctx.version.to_string(),
                "Agions/soli-lume",
            )))
            .await;
        // 注入 AssetService
        ctx.services.register(Arc::new(AssetService::new())).await;
        // 在 async 上下文里拿到注册计数 (留给 sync 入口打 log 用)
        let count = ctx.services.len().await;
        (ctx, count)
    });

    tracing::info!(
        version = %ctx.version,
        debug = ctx.debug,
        services = services_count,
        "soli-lume starting"
    );

    tauri::Builder::default()
        .menu(menu::build_app_menu)
        .on_menu_event(|app, event| menu::handle_menu_event(app, event.id().as_ref()))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(ctx)
        // 轻量全局状态
        .manage(Translator::with_backend_defaults())
        .manage(HelpRegistry::with_defaults())
        .manage(commands::agent::AgentServiceState::new())
        .manage(commands::compilation::CompilationState::new())
        .manage(commands::toolchain::ToolchainState::new())
        .manage(batch_worker::BatchWorkerState::new())
        .setup(|app| {
            let handle = app.handle().clone();

            // 非首屏关键初始化异步化，避免阻塞 WebView 首帧上屏
            tauri::async_runtime::spawn(async move {
                if let Ok(app_dir) = handle.path().app_data_dir() {
                    soli_lume_core::tools::register_tool_bin_dir(app_dir.join("tools").join("bin"));
                }
                handle
                    .state::<batch_worker::BatchWorkerState>()
                    .ensure_started(handle.clone());
            });

            // 兜底定时器：若前端未在 3.5s 内触发 app_ready，自动展示主窗口防止卡死在 Splash
            let fallback_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_millis(3500)).await;
                commands::app::reveal_main_window(&fallback_handle);
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::app_ready,
            commands::app::app_version,
            commands::app::app_started_at,
            commands::app::app_system_info,
            commands::project::project_list_recent,
            commands::project::project_create_blank,
            commands::project::project_load,
            commands::project::project_save,
            commands::project::project_delete,
            commands::project::project_add_media,
            commands::project::project_undo,
            commands::project::project_redo,
            commands::project::project_series_save,
            commands::project::project_series_list,
            commands::project::project_story_bible_save,
            commands::project::project_story_bible_load,
            commands::project::project_episode_save,
            commands::project::project_episode_list,
            commands::project::project_variant_save,
            commands::project::project_variant_list,
            commands::settings::settings_get,
            commands::settings::settings_set,
            commands::settings::settings_test_llm,
            commands::settings::settings_test_asr,
            commands::update::update_get_state,
            commands::update::update_check,
            commands::update::update_download,
            commands::update::update_install,
            commands::update::update_reset,
            commands::assets::assets_scan,
            commands::assets::assets_metadata,
            commands::assets::assets_thumbnail,
            commands::assets::assets_search,
            commands::assets::assets_generate_proxy,
            commands::assets::assets_get_waveform_peaks,
            commands::assets::assets_authorize_path,
            commands::export::export_plan,
            commands::export::export_validate_params,
            commands::export::export_render_subtitles,
            commands::export::video_build_plans,
            commands::help::help_topics,
            commands::help::help_topic_get,
            commands::help::help_search,
            commands::theme::i18n_get_locale,
            commands::theme::i18n_set_locale,
            commands::theme::i18n_translate,
            commands::voice::voice_preview,
            commands::voice::voice_synthesize,
            commands::script::script_generate,
            commands::script::script_generate_hooks,
            commands::script::script_deconstruct_reference,
            commands::script::script_calculate_retention_arc,
            commands::detect::detect_scenes,
            commands::detect::detect_hardware_acceleration,
            commands::detect::detect_analyze_scenes_rag,
            commands::pipeline::compose_align_script_with_scenes,
            commands::subtitle::subtitle_generate,
            commands::subtitle::subtitle_asr_transcribe,
            commands::export::export_capcut_draft,
            commands::export::export_get_dedup_preset,
            commands::export::export_evaluate_preflight,
            commands::export::export_render_video,
            commands::export::export_batch_fission,
            commands::export::export_open_folder,
            commands::export::export_launch_jianying,
            commands::export::export_fcpxml_timeline,
            commands::export::export_template_pack,
            commands::export::import_template_pack,
            commands::batch::batch_create_job,
            commands::batch::batch_list_jobs,
            commands::batch::batch_get_job,
            commands::batch::batch_cancel_job,
            commands::batch::batch_process_next,
            commands::project::project_remap_nas_paths,
            commands::project::project_search_script_segments,
            commands::batch::compute_check_health,
            commands::agent::agent_start,
            commands::agent::agent_run_dag,
            commands::agent::agent_resume_breakpoint,
            commands::agent::agent_get_dag_snapshot,
            commands::agent::agent_get_context,
            commands::agent::agent_get_blackboard,
            commands::agent::agent_rollback_script,
            commands::agent::agent_pause_workflow,
            commands::agent::agent_set_hitl_gate,
            commands::agent::agent_apply_edl_patch,
            commands::agent::agent_list_checkpoints,
            commands::agent::agent_rollback_to_checkpoint,
            commands::compilation::compilation_build_plan,
            commands::compilation::compilation_update_card,
            commands::compilation::compilation_get_plan,
            commands::compilation::compilation_to_edl,
            commands::toolchain::toolchain_status,
            commands::toolchain::toolchain_download,
            commands::toolchain::toolchain_cancel,
            commands::toolchain::toolchain_open_dir,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
