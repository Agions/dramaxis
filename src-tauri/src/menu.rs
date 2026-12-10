//! soli-lume · 桌面端原生菜单栏（全中文 + 常用创作与导航操作）

use tauri::{
    menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu},
    AppHandle, Emitter, Manager, Wry,
};

/// 构建桌面端原生菜单栏（macOS 顶部系统菜单 + 跨平台菜单）
pub fn build_app_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let icon = app.default_window_icon().cloned();
    let about_meta = AboutMetadata {
        name: Some("soli-lume".to_string()),
        version: Some(env!("CARGO_PKG_VERSION").to_string()),
        copyright: Some("© 2026 Agions · soli-lume 剧枢\nagions.qq@gmail.com".to_string()),
        comments: Some("电影级多智能体影视叙事与智能解说创作平台".to_string()),
        icon,
        ..Default::default()
    };

    let open_settings =
        MenuItem::with_id(app, "nav_settings", "偏好设置…", true, Some("CmdOrCtrl+,"))?;

    let app_menu = Submenu::with_items(
        app,
        "soli-lume",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("关于 soli-lume"), Some(about_meta))?,
            &PredefinedMenuItem::separator(app)?,
            &open_settings,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::services(app, Some("服务"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, Some("隐藏 soli-lume"))?,
            &PredefinedMenuItem::hide_others(app, Some("隐藏其他"))?,
            &PredefinedMenuItem::show_all(app, Some("显示全部"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, Some("退出 soli-lume"))?,
        ],
    )?;

    let file_new = MenuItem::with_id(app, "file_new", "新建工程", true, Some("CmdOrCtrl+N"))?;
    let file_assets = MenuItem::with_id(
        app,
        "nav_assets",
        "打开资产库与历史工程…",
        true,
        Some("CmdOrCtrl+O"),
    )?;
    let file_save = MenuItem::with_id(
        app,
        "file_save",
        "保存配置 / 工程",
        true,
        Some("CmdOrCtrl+S"),
    )?;
    let file_export = MenuItem::with_id(
        app,
        "nav_prod",
        "前往 Agent 创作与导出",
        true,
        Some("CmdOrCtrl+E"),
    )?;

    let file_menu = Submenu::with_items(
        app,
        "文件",
        true,
        &[
            &file_new,
            &file_assets,
            &PredefinedMenuItem::separator(app)?,
            &file_save,
            &file_export,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, Some("关闭窗口"))?,
        ],
    )?;

    let edit_menu = Submenu::with_items(
        app,
        "编辑",
        true,
        &[
            &PredefinedMenuItem::undo(app, Some("撤销"))?,
            &PredefinedMenuItem::redo(app, Some("重做"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, Some("剪切"))?,
            &PredefinedMenuItem::copy(app, Some("复制"))?,
            &PredefinedMenuItem::paste(app, Some("粘贴"))?,
            &PredefinedMenuItem::select_all(app, Some("全选"))?,
        ],
    )?;

    let view_palette = MenuItem::with_id(
        app,
        "cmd_palette",
        "打开全局命令面板…",
        true,
        Some("CmdOrCtrl+K"),
    )?;
    let view_home = MenuItem::with_id(app, "nav_home", "工作台", true, Some("CmdOrCtrl+1"))?;
    let view_prod = MenuItem::with_id(
        app,
        "nav_prod_view",
        "Agent 创作",
        true,
        Some("CmdOrCtrl+2"),
    )?;
    let view_assets = MenuItem::with_id(
        app,
        "nav_assets_view",
        "项目与资产中心",
        true,
        Some("CmdOrCtrl+3"),
    )?;

    let view_menu = Submenu::with_items(
        app,
        "视图",
        true,
        &[
            &view_palette,
            &PredefinedMenuItem::separator(app)?,
            &view_home,
            &view_prod,
            &view_assets,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::fullscreen(app, Some("切换全屏"))?,
        ],
    )?;

    let window_menu = Submenu::with_items(
        app,
        "窗口",
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some("最小化"))?,
            &PredefinedMenuItem::maximize(app, Some("最大化 / 还原"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, Some("关闭窗口"))?,
        ],
    )?;

    let help_docs = MenuItem::with_id(app, "nav_help", "帮助与技术架构指南", true, None::<&str>)?;
    let help_focus = MenuItem::with_id(app, "help_open_main", "回到主工作台", true, None::<&str>)?;
    let help_menu = Submenu::with_items(app, "帮助", true, &[&help_docs, &help_focus])?;

    Menu::with_items(
        app,
        &[
            &app_menu,
            &file_menu,
            &edit_menu,
            &view_menu,
            &window_menu,
            &help_menu,
        ],
    )
}

/// 处理自定义菜单项点击事件，转发至前端路由或窗口控制
pub fn handle_menu_event(app: &AppHandle, id: &str) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.show();
        let _ = main.set_focus();
    }

    let action = match id {
        "nav_home" => Some("nav:/"),
        "nav_prod" | "nav_prod_view" => Some("nav:/prod"),
        "nav_assets" | "nav_assets_view" => Some("nav:/assets"),
        "nav_settings" => Some("nav:/settings"),
        "nav_help" => Some("nav:/help"),
        "cmd_palette" => Some("cmd:palette"),
        "file_new" => Some("cmd:new_project"),
        "file_save" => Some("cmd:save"),
        _ => None,
    };

    if let Some(payload) = action {
        let _ = app.emit("menu://action", payload);
    }
}
