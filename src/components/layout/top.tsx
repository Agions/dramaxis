/**
 * soli-lume v1.4.0 · 应用顶栏 — Obsidian Darkroom 电影调光室
 * - 极简 44px 玻璃态顶栏 + 居中 ⌘K 命令面板入口
 * - 一键暗/亮主题切换、中英文切换、后端心跳指示器
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useTauriQuery } from "@hooks/query";
import { useUiStore, useSettingsStore, useThemeStore, t } from "@soli-lume/core";
import { themeIpc } from "@soli-lume/ipc";
import {
  IconMoon,
  IconSearch,
  IconSettings,
  IconSun,
} from "@soli-lume/ui";
import { toast } from "sonner";
import { SoliLumeLogo } from "@components/common/logo";

export function TopBar() {
  const { data: version, isError } = useTauriQuery({
    command: "app_version",
    queryKeyPrefix: "topbar-version",
    args: {},
  });
  const openPalette = useUiStore((s) => s.openCommandPalette);
  const locale = useSettingsStore((s) => s.locale);
  const setLocale = useSettingsStore((s) => s.setLocale);
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggle);
  const connected = !isError && Boolean(version);
  const isLight = theme === "light";
  const inTauri = isTauri();
  const isMac =
    typeof navigator !== "undefined" &&
    /mac/i.test(navigator.platform || navigator.userAgent);
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (!inTauri || isMac) return;
    const win = getCurrentWindow();
    void win
      .isMaximized()
      .then(setIsMaximized)
      .catch(() => { });
  }, [inTauri, isMac]);

  const handleToggleMaximize = async () => {
    if (!inTauri) return;
    try {
      const win = getCurrentWindow();
      await win.toggleMaximize();
      setIsMaximized(await win.isMaximized());
    } catch {
      // ignore in non-tauri
    }
  };

  const handleToggleTheme = () => {
    toggleTheme();
    const next = useThemeStore.getState().theme;
    toast.success(
      next === "light" ? "已切换至珍珠浅色主题" : "已切换至曜石黑金调光室",
    );
  };

  return (
    <header
      data-tauri-drag-region
      onDoubleClick={(e) => {
        if (e.target === e.currentTarget) {
          void handleToggleMaximize();
        }
      }}
      className="glass-panel relative z-50 flex h-[44px] w-full shrink-0 items-center justify-between border-x-0 border-t-0 px-3 py-2 sm:px-3.5 [app-region:drag]"
    >
      {/* 左侧：macOS 交通灯 + 精致品牌标识与版本号 */}
      <div className="flex items-center gap-3 [app-region:no-drag]">
        {inTauri && isMac && (
          <div className="group/tl flex items-center gap-2 pr-1">
            <button
              type="button"
              aria-label="关闭窗口"
              onClick={() => void getCurrentWindow().close()}
              className="flex h-3 w-3 items-center justify-center rounded-full bg-[#FF5F57] text-[9px] font-bold leading-none text-black/70 ring-1 ring-black/15 transition-opacity hover:opacity-90 cursor-pointer"
            >
              <span className="opacity-0 group-hover/tl:opacity-100">×</span>
            </button>
            <button
              type="button"
              aria-label="最小化窗口"
              onClick={() => void getCurrentWindow().minimize()}
              className="flex h-3 w-3 items-center justify-center rounded-full bg-[#FEBC2E] text-[9px] font-bold leading-none text-black/70 ring-1 ring-black/15 transition-opacity hover:opacity-90 cursor-pointer"
            >
              <span className="opacity-0 group-hover/tl:opacity-100">−</span>
            </button>
            <button
              type="button"
              aria-label={isMaximized ? "还原窗口" : "最大化窗口"}
              onClick={() => void handleToggleMaximize()}
              className="flex h-3 w-3 items-center justify-center rounded-full bg-[#28C840] text-[9px] font-bold leading-none text-black/70 ring-1 ring-black/15 transition-opacity hover:opacity-90 cursor-pointer"
            >
              <span className="opacity-0 group-hover/tl:opacity-100">+</span>
            </button>
          </div>
        )}
        <Link
          to="/"
          className="group flex items-center gap-2 rounded-lg py-0.5 transition-opacity hover:opacity-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
          title="soli-lume 剧枢"
        >
          <SoliLumeLogo
            size={22}
            className="shrink-0 rounded-md shadow-[0_0_10px_-3px_var(--color-gold-glow)] transition-transform duration-150 group-hover:scale-105"
          />
          <div className="flex items-center gap-2">
            <span className="text-[13.5px] font-black tracking-tight leading-none text-text-primary">
              soli-lume
            </span>
            <span className="hidden xs:inline-flex items-center rounded-md border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none tracking-wider text-text-muted tabular-nums sm:inline-flex">
              {locale === "en-US" ? "Studio" : "剧枢"} · v{version ?? "1.3.0"}
            </span>
          </div>
        </Link>
      </div>

      {/* 居中：Linear 风格全局命令面板触发条 */}
      <div className="hidden md:flex flex-1 max-w-sm mx-4 [app-region:no-drag]">
        <button
          type="button"
          id="topbar-cmd-palette"
          onClick={() => openPalette()}
          className="group flex h-7 w-full items-center justify-between gap-2 rounded-lg border border-border bg-surface-elevated/90 px-3 text-xs text-text-muted shadow-[var(--studio-inset-highlight)] transition-all duration-150 hover:border-border-strong hover:bg-surface hover:text-text-secondary cursor-pointer"
          title={t("topbar.search_title", locale)}
        >
          <span className="flex items-center gap-2 truncate">
            <IconSearch
              size={13}
              className="text-text-muted transition-colors group-hover:text-gold"
            />
            <span className="truncate">
              {t("topbar.search_placeholder", locale)}
            </span>
          </span>
          <kbd className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] font-medium text-text-muted">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* 右侧：系统工具簇 */}
      <div className="flex items-center gap-1.5 [app-region:no-drag]">
        {/* 窄屏命令面板按钮 */}
        <button
          type="button"
          onClick={() => openPalette()}
          className="flex md:hidden h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-elevated text-text-secondary transition-colors hover:border-border-strong hover:text-gold cursor-pointer"
          aria-label={t("topbar.search_title", locale)}
        >
          <IconSearch size={14} />
        </button>

        {/* 暗/亮主题一键切换 */}
        <button
          type="button"
          onClick={handleToggleTheme}
          title={isLight ? "切换暗色调光室" : "切换浅色主题"}
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-elevated/80 text-text-secondary transition-all duration-150 hover:border-border-strong hover:text-gold cursor-pointer"
        >
          {isLight ? <IconMoon size={14} /> : <IconSun size={14} />}
        </button>

        {/* 语言分段切换器（中 / EN） */}
        <button
          type="button"
          onClick={async () => {
            const nextLoc = locale === "en-US" ? "zh-CN" : "en-US";
            setLocale(nextLoc);
            try {
              await themeIpc.setLocale(nextLoc);
            } catch {
              // fallback
            }
            toast.success(
              nextLoc === "en-US" ? "Language: English" : "语言：简体中文",
            );
          }}
          title="切换中英文 (Toggle Language)"
          className="inline-flex h-7 items-center gap-0.5 rounded-lg border border-border bg-surface-elevated/90 p-0.5 text-[10.5px] font-semibold shadow-[var(--studio-inset-highlight)] transition-colors hover:border-border-strong cursor-pointer"
        >
          <span
            className={`flex h-full items-center rounded-md px-2 transition-all ${
              locale !== "en-US"
                ? "bg-surface text-gold border border-gold/35 shadow-sm"
                : "border border-transparent text-text-muted"
            }`}
          >
            中
          </span>
          <span
            className={`flex h-full items-center rounded-md px-2 transition-all ${
              locale === "en-US"
                ? "bg-surface text-gold border border-gold/35 shadow-sm"
                : "border border-transparent text-text-muted"
            }`}
          >
            EN
          </span>
        </button>

        {/* 后端心跳状态胶囊 */}
        <div
          id="topbar-connection-status"
          className={`flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold tabular-nums ${connected
            ? "border-emerald-500/25 bg-emerald-500/8 text-emerald-400"
            : "border-red-500/25 bg-red-500/8 text-red-400"
            }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${connected
              ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]"
              : "bg-red-400 shadow-[0_0_6px_rgba(248,113,113,0.7)]"
              }`}
          />
          <span className="hidden sm:inline">
            {connected
              ? t("topbar.connected", locale)
              : t("topbar.disconnected", locale)}
          </span>
        </div>

        {/* 设置快捷入口 */}
        <Link
          to="/settings"
          id="topbar-settings"
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-elevated/80 text-text-secondary transition-all duration-150 hover:border-border-strong hover:text-gold cursor-pointer"
          title={t("nav.settings", locale)}
        >
          <IconSettings size={14} />
        </Link>

        {/* Windows / Linux 无边框窗口原生控制簇 */}
        {inTauri && !isMac && (
          <div className="ml-1.5 flex items-center gap-1 border-l border-border/70 pl-2">
            <button
              type="button"
              aria-label="最小化窗口"
              onClick={() => void getCurrentWindow().minimize()}
              className="flex h-7 w-7 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-elevated hover:text-text-primary cursor-pointer"
            >
              <span className="h-[1.5px] w-2.5 bg-current" />
            </button>
            <button
              type="button"
              aria-label={isMaximized ? "还原窗口" : "最大化窗口"}
              onClick={() => void handleToggleMaximize()}
              className="flex h-7 w-7 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-elevated hover:text-text-primary cursor-pointer"
            >
              <span className="h-2.5 w-2.5 rounded-[2px] border-[1.5px] border-current" />
            </button>
            <button
              type="button"
              aria-label="关闭窗口"
              onClick={() => void getCurrentWindow().close()}
              className="flex h-7 w-7 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-red-500/85 hover:text-white cursor-pointer"
            >
              <span className="text-xs leading-none">✕</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
