/**
 * soli-lume v1.3.0 · AppShell
 * - TopBar + Sidebar + 内容区
 * - 主题初始化 (data-theme 同步到根节点)
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import { lazy, Suspense, useEffect } from "react";
import { Outlet } from "@tanstack/react-router";
import { Sidebar } from "./side";
import { TopBar } from "./top";
import {
  useThemeStore,
  useSettingsStore,
  useUiStore,
  useUpdateStore,
} from "@soli-lume/core";
import { settingsIpc, updateIpc } from "@soli-lume/ipc";

const CommandPalette = lazy(() =>
  import("./cmd").then((m) => ({ default: m.CommandPalette })),
);
const FirstRunWizard = lazy(() =>
  import("./wizard").then((m) => ({ default: m.FirstRunWizard })),
);

export function AppShell() {
  const theme = useThemeStore((s) => s.theme);
  const commandPaletteOpen = useUiStore((s) => s.commandPaletteOpen);
  const firstRunWizardOpen = useUiStore((s) => s.firstRunWizardOpen);

  // 全局 ⌘K / Ctrl+K 快捷键监听，避免未打开前提前挂载 CommandPalette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const st = useUiStore.getState();
        if (st.commandPaletteOpen) st.closeCommandPalette();
        else st.openCommandPalette();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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

  // 挂载时后台静默巡检新版本（直接写入 updateStore，避免 AppShell 订阅下载轮询导致整树重渲染）
  useEffect(() => {
    void (async () => {
      try {
        const info = await updateIpc.check();
        useUpdateStore.getState().setAvailable(info);
      } catch {
        // 静默检查吞掉异常
      }
    })();
  }, []);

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
        <Sidebar />
        <main className="flex-1 min-h-0 overflow-y-auto scroll-touch">
          <Outlet />
        </main>
      </div>
      {/* 全局 ⌘K 命令面板 (按需懒加载) */}
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette />
        </Suspense>
      )}
      {/* 首次启动环境体检与工具链引导向导 (按需懒加载) */}
      {firstRunWizardOpen && (
        <Suspense fallback={null}>
          <FirstRunWizard />
        </Suspense>
      )}
    </div>
  );
}
