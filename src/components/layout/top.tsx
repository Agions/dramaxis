/**
 * dramaxis v1.4.0 · 应用顶栏 — Obsidian Darkroom 电影调光室
 * - 极简 44px 玻璃态顶栏 + 居中 ⌘K 命令面板入口
 * - 一键暗/亮主题切换、中英文切换、后端心跳指示器
 *
 * @author Agions
 * @copyright (c) 2026 Dramaxis. All rights reserved.
 */

import { Link } from "@tanstack/react-router";
import { useTauriQuery } from "@hooks/query";
import { useUiStore, useSettingsStore, useThemeStore, t } from "@dramaxis/core";
import { themeIpc } from "@dramaxis/ipc";
import {
  IconGlobe,
  IconMoon,
  IconSearch,
  IconSettings,
  IconSun,
} from "@dramaxis/ui";
import { toast } from "sonner";
import { DramaxisLogo } from "@components/common/logo";

export function TopBar() {
  const { data: version, isError } = useTauriQuery({
    command: "app_version",
    queryKeyPrefix: "topbar-version",
    args: {},
  });
  const openPalette = useUiStore((s) => s.openCommandPalette);
  const { locale, setLocale } = useSettingsStore();
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const connected = !isError && Boolean(version);
  const isLight = theme === "light";

  const handleToggleTheme = () => {
    const next = isLight ? "dark" : "light";
    setTheme(next);
    toast.success(
      next === "light" ? "已切换至珍珠浅色主题" : "已切换至曜石黑金调光室",
    );
  };

  return (
    <header className="glass-panel relative z-50 flex min-h-[46px] w-full shrink-0 items-center justify-between border-x-0 border-t-0 px-2.5 sm:px-3.5 pt-[env(safe-area-inset-top)] [app-region:drag]">
      {/* 左侧：精致品牌标识与版本号 */}
      <div className="flex items-center gap-2 sm:gap-2.5 [app-region:no-drag]">
        <Link
          to="/"
          className="group flex items-center gap-2 rounded-lg px-1 py-0.5 transition-opacity hover:opacity-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold/50"
          title="Dramaxis 剧枢"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-gold/30 bg-surface-elevated shadow-[var(--studio-inset-highlight),0_0_12px_-3px_var(--color-gold-glow)] transition-transform duration-150 group-hover:scale-105">
            <DramaxisLogo size={19} />
          </div>
          <div className="flex items-baseline gap-2 leading-none">
            <span className="text-[13.5px] font-black tracking-tight text-text-primary">
              Dramaxis
            </span>
            <span className="hidden xs:inline rounded-md border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-text-muted tabular-nums sm:inline">
              剧枢 · v{version ?? "1.3.0"}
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
          className="group flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-surface-elevated/90 px-3 py-1.5 text-xs text-text-muted shadow-[var(--studio-inset-highlight)] transition-all duration-150 hover:border-border-strong hover:bg-surface hover:text-text-secondary cursor-pointer"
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

        {/* 语言切换 */}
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
          className="flex h-7 items-center gap-1 rounded-lg border border-border bg-surface-elevated/80 px-2 text-[11px] font-semibold text-text-secondary transition-all duration-150 hover:border-border-strong hover:text-text-primary cursor-pointer"
        >
          <IconGlobe size={13} className="text-text-muted" />
          <span>{locale === "en-US" ? "EN" : "中"}</span>
        </button>

        {/* 后端心跳状态胶囊 */}
        <div
          id="topbar-connection-status"
          className={`flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold tabular-nums ${
            connected
              ? "border-emerald-500/25 bg-emerald-500/8 text-emerald-400"
              : "border-red-500/25 bg-red-500/8 text-red-400"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              connected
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
      </div>
    </header>
  );
}
