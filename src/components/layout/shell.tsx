/**
 * dramaxis v1.3.0 · AppShell
 * - TopBar + Sidebar + 内容区
 * - 主题初始化 (data-theme 同步到根节点)
 *
 * @author Agions
 * @copyright (c) 2026 Dramaxis. All rights reserved.
 */

import { useEffect } from "react";
import { Outlet, useRouterState } from "@tanstack/react-router";
import { Sidebar } from "./side";
import { TopBar } from "./top";
import { CommandPalette } from "./cmd";
import { FirstRunWizard } from "./wizard";
import { useThemeStore, useSettingsStore, useUiStore } from "@dramaxis/core";
import { settingsIpc } from "@dramaxis/ipc";
import { useUpdate } from "@hooks/update";

export function AppShell() {
  const theme = useThemeStore((s) => s.theme);
  const { location } = useRouterState();
  const { silentCheck } = useUpdate();

  // 挂载时从桌面原生持久化配置 config.json 单向水合 settingsStore
  useEffect(() => {
    void (async () => {
      try {
        const snap = await settingsIpc.get();
        if (snap) {
          useSettingsStore.getState().syncFromSnapshot(snap);
          if (snap.first_run) {
            useUiStore.getState().openFirstRunWizard();
          }
        }
      } catch {
        // 非 Tauri / 测试环境静默回退
      }
    })();
  }, []);

  // 挂载时后台静默巡检新版本
  useEffect(() => {
    void silentCheck();
  }, [silentCheck]);

  // 同步主题到 <html data-theme="...">
  useEffect(() => {
    const root = document.documentElement;
    const effective =
      theme === "system"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : theme;
    root.dataset.theme = effective;
  }, [theme]);

  return (
    <div
      className="flex h-[100dvh] flex-col overflow-hidden"
      style={{
        background: "var(--color-bg)",
        color: "var(--color-text-primary)",
        transition: "background 200ms ease, color 200ms ease",
      }}
    >
      <TopBar />
      <div className="flex flex-1 min-h-0 flex-col-reverse md:flex-row overflow-hidden">
        <Sidebar currentPath={location.pathname} />
        <main className="flex-1 min-h-0 overflow-y-auto scroll-touch">
          <Outlet />
        </main>
      </div>
      {/* 全局 ⌘K 命令面板 (cmdk) */}
      <CommandPalette />
      {/* 首次启动环境体检与工具链引导向导 */}
      <FirstRunWizard />
    </div>
  );
}
