/**
 * soli-lume v1.3.0 · ⌘K 全局命令面板 (M4)
 *
 * - 使用 cmdk 作为命令面板核心 (已在 deps)
 * - 4 个分类:
 *   · 页面 (navigate)
 *   · 项目 (recent projects from listRecent)
 *   · 动作 (新建/导入/检查更新/主题)
 *   · 流水线 (启动/取消/重置 — 依赖当前 Project 上下文)
 * - 全局快捷键:⌘K (mac) / Ctrl+K (others) 打开/关闭;Esc 关闭
 * - 视觉:遮罩 + 居中 modal + 渐变描边 + 命令行风格光标
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import { useEffect, useMemo, useState } from "react";
import { Command } from "cmdk";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useUiStore, useThemeStore } from "@soli-lume/core";
import {
  agentIpc,
  assetsIpc,
  updateIpc,
  projectIpc,
  type MediaFile,
} from "@soli-lume/ipc";
import {
  useProjectStore,
  useWorkshopStore,
  applyProbe,
  pathToMediaFileEmpty,
} from "@soli-lume/core";

interface ActionItem {
  id: string;
  label: string;
  hint?: string;
  icon: string;
  group: "pages" | "projects" | "actions" | "pipeline";
  shortcut?: string;
  keywords?: string;
  run: () => void | Promise<void>;
}

export function CommandPalette() {
  const open = useUiStore((s) => s.commandPaletteOpen);
  const close = useUiStore((s) => s.closeCommandPalette);
  const openPalette = useUiStore((s) => s.openCommandPalette);
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggle);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const setCurrentRecord = useProjectStore((s) => s.setCurrentRecord);
  const hydrateFromProject = useWorkshopStore((s) => s.hydrateFromProject);

  // recent projects (for dynamic group)
  const { data: recents } = useQuery<string[]>({
    queryKey: ["recent-projects"],
    queryFn: projectIpc.listRecent,
    enabled: open,
  });

  const checkUpdateRemote = async () => {
    const id = toast.loading("正在检查更新...");
    try {
      const info = await updateIpc.check();
      if (info?.version) {
        toast.success(`最新版本 v${info.version}`, { id });
      } else {
        toast.success("已是最新版本", { id });
      }
    } catch (e) {
      toast.error("检查更新失败", {
        id,
        description: e instanceof Error ? e.message : String(e),
      });
    }
  };

  const navigateTo = (path: string) => {
    void navigate({ to: path });
    close();
  };

  const handleImportMedia = async () => {
    close();
    try {
      const selected = await openDialog({
        multiple: true,
        filters: [
          {
            name: "视频文件",
            extensions: ["mp4", "mov", "avi", "mkv", "webm"],
          },
        ],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      if (paths.length === 0) return;

      const storeState = useProjectStore.getState();
      let proj = storeState.current;
      let path = storeState.currentPath;

      if (!proj || !path) {
        const recentsList = await projectIpc.listRecent();
        if (recentsList && recentsList.length > 0 && recentsList[0]) {
          const rec = await projectIpc.load(recentsList[0]);
          proj = rec.project;
          path = rec.path;
        } else {
          const rec = await projectIpc.createBlank();
          proj = rec.project;
          path = rec.path;
          void qc.invalidateQueries({ queryKey: ["recent-projects"] });
        }
        setCurrentRecord(path, proj);
        hydrateFromProject(proj);
      }

      const added: MediaFile[] = [];
      for (const p of paths) {
        let mf = pathToMediaFileEmpty(p);
        try {
          const probeRes = await assetsIpc.metadata(p);
          mf = applyProbe(mf, probeRes);
        } catch {
          // probe 失败不阻塞导入
        }
        proj = await projectIpc.addMedia(path, proj, mf);
        added.push(mf);
      }

      setCurrentRecord(path, proj);
      qc.setQueryData(["current-project"], { path, project: proj });
      toast.success(`已导入 ${added.length} 个素材至当前工程`, {
        description: "前往资产库或创作台查看",
      });
    } catch (e) {
      toast.error("导入失败", {
        description: e instanceof Error ? e.message : String(e),
      });
    }
  };

  const createBlank = async () => {
    close();
    try {
      const rec = await projectIpc.createBlank();
      qc.setQueryData(["current-project"], rec);
      setCurrentRecord(rec.path, rec.project);
      hydrateFromProject(rec.project);
      void qc.invalidateQueries({ queryKey: ["recent-projects"] });
      toast.success(`已创建空白项目 ${rec.project.name ?? rec.path}`);
      navigateTo("/prod");
    } catch (e) {
      toast.error("创建失败", {
        description: e instanceof Error ? e.message : String(e),
      });
    }
  };

  const cancelPipeline = async () => {
    close();
    try {
      await agentIpc.pauseWorkflow();
      toast.success("已请求暂停当前智能体流水线");
    } catch (e) {
      toast.error("暂停失败", {
        description: e instanceof Error ? e.message : String(e),
      });
    }
  };

  // 静态条目
  const staticItems: ActionItem[] = useMemo(
    () => [
      {
        id: "page-home",
        label: "首页",
        icon: "🏠",
        group: "pages",
        shortcut: "G H",
        keywords: "首页 home 工作台 dashboard",
        run: () => navigateTo("/"),
      },
      {
        id: "page-production",
        label: "制作流水线",
        icon: "🎬",
        group: "pages",
        shortcut: "G P",
        keywords: "流水线 pipeline 制作 production",
        run: () => navigateTo("/prod"),
      },
      {
        id: "page-assets",
        label: "项目管理",
        icon: "📁",
        group: "pages",
        shortcut: "G A",
        keywords: "项目 assets 资产 媒体 media",
        run: () => navigateTo("/assets"),
      },
      {
        id: "page-settings",
        label: "设置",
        icon: "⚙",
        group: "pages",
        shortcut: "G S",
        keywords: "设置 settings 配置 config",
        run: () => navigateTo("/settings"),
      },
      {
        id: "page-help",
        label: "快捷键帮助",
        icon: "❓",
        group: "pages",
        shortcut: "G ?",
        keywords: "帮助 help 快捷键 shortcut",
        run: () => navigateTo("/help"),
      },
      {
        id: "action-new-project",
        label: "新建空白项目",
        icon: "✨",
        group: "actions",
        shortcut: "⌘N",
        keywords: "新建 create new blank project",
        run: () => void createBlank(),
      },
      {
        id: "action-import-media",
        label: "导入媒体文件…",
        icon: "📥",
        group: "actions",
        keywords: "导入 import upload media 视频 video",
        run: () => void handleImportMedia(),
      },
      {
        id: "action-check-update",
        label: "检查更新…",
        icon: "🔄",
        group: "actions",
        keywords: "更新 update 检查 check",
        run: () => {
          close();
          void checkUpdateRemote();
        },
      },
      {
        id: "action-toggle-theme",
        label: `切换主题 (当前: ${theme})`,
        icon: theme === "dark" ? "🌙" : theme === "light" ? "☀️" : "🖥",
        group: "actions",
        keywords: "主题 theme 切换 dark light system",
        run: () => {
          toggleTheme();
          close();
        },
      },
      {
        id: "action-goto-settings",
        label: "管理 LLM / TTS 凭据",
        icon: "🔑",
        group: "actions",
        keywords: "凭据 credentials api key tts llm",
        run: () => navigateTo("/settings"),
      },
      {
        id: "action-goto-help",
        label: "查看快捷键与文档",
        icon: "📖",
        group: "actions",
        keywords: "文档 docs 帮助 help",
        run: () => navigateTo("/help"),
      },
      {
        id: "pipeline-cancel",
        label: "暂停当前智能体流水线",
        icon: "🛑",
        group: "pipeline",
        shortcut: "⌘.",
        keywords: "取消 cancel stop 中断 abort pause",
        run: () => void cancelPipeline(),
      },
      {
        id: "pipeline-go",
        label: "前往 AI 创作工作台",
        icon: "▶",
        group: "pipeline",
        shortcut: "⌘R",
        keywords: "启动 run start 流水线 制作",
        run: () => navigateTo("/prod"),
      },
    ],
    [theme, navigate],
  );

  const projectItems: ActionItem[] = useMemo(
    () =>
      (recents ?? []).slice(0, 6).map((path) => {
        const base = path.split(/[\\/]/).pop() ?? path;
        return {
          id: `proj-${path}`,
          label: `打开 ${base}`,
          icon: "🗂",
          group: "projects" as const,
          keywords: `${path} project open`,
          run: async () => {
            close();
            try {
              const full = await projectIpc.load(path);
              qc.setQueryData(["current-project"], full);
              setCurrentRecord(full.path, full.project);
              hydrateFromProject(full.project);
              toast.success(`已加载 ${full.project.name ?? base}`);
              navigateTo("/prod");
            } catch (e) {
              toast.error("加载失败", {
                description: e instanceof Error ? e.message : String(e),
              });
            }
          },
        };
      }),
    [recents, navigate, qc],
  );

  const allItems = useMemo(
    () => [...staticItems, ...projectItems],
    [staticItems, projectItems],
  );

  const grouped = useMemo(() => {
    const groups: Record<ActionItem["group"], ActionItem[]> = {
      pages: [],
      projects: [],
      actions: [],
      pipeline: [],
    };
    for (const item of allItems) groups[item.group].push(item);
    return groups;
  }, [allItems]);

  // ⌘K / Ctrl+K 全局开关 与 ESC 关闭
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && useUiStore.getState().commandPaletteOpen) {
        e.preventDefault();
        close();
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        if (useUiStore.getState().commandPaletteOpen) {
          close();
        } else {
          openPalette();
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openPalette, close]);

  // 打开时清空 query
  useEffect(() => {
    if (open) setSearch("");
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="命令面板"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      {/* 背景遮罩 */}
      <div className="absolute inset-0 bg-black/65 backdrop-blur-md" />

      <div className="relative w-full max-w-2xl px-4 z-10">
        <Command
          className="overflow-hidden rounded-3xl border border-gold bg-surface shadow-[0_0_36px_var(--color-gold-glow)] transition-all duration-300"
          shouldFilter
        >
          {/* Header Bar */}
          <div className="flex items-center gap-3 border-b border-border px-5 py-3.5 bg-surface-elevated/50">
            <span className="text-xl text-gold">🔍</span>
            <Command.Input
              autoFocus
              value={search}
              onValueChange={setSearch}
              placeholder="搜索 7 步解说步骤、工程、系统动作或全域命令..."
              className="flex-1 bg-transparent text-sm font-medium text-text-primary placeholder-text-muted outline-none"
            />
            <kbd
              onClick={close}
              className="cursor-pointer rounded-lg border border-border bg-bg px-2 py-1 text-[10px] font-mono font-bold text-text-secondary hover:border-gold hover:text-gold transition"
            >
              ESC
            </kbd>
          </div>

          <Command.List className="max-h-[55vh] overflow-y-auto px-3 py-3 space-y-2">
            <Command.Empty className="py-12 text-center text-xs text-text-muted">
              未搜索到匹配的命令，请输入关键词重试...
            </Command.Empty>

            {/* Pages */}
            {grouped.pages.length > 0 && (
              <Command.Group
                heading="核心页面路由"
                className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-bold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-gold"
              >
                {grouped.pages.map((item) => (
                  <PaletteItem key={item.id} item={item} />
                ))}
              </Command.Group>
            )}

            {/* Projects */}
            {grouped.projects.length > 0 && (
              <Command.Group
                heading="最近解说工程"
                className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-bold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-gold"
              >
                {grouped.projects.map((item) => (
                  <PaletteItem key={item.id} item={item} />
                ))}
              </Command.Group>
            )}

            {/* Actions */}
            {grouped.actions.length > 0 && (
              <Command.Group
                heading="快捷系统动作"
                className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-bold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-gold"
              >
                {grouped.actions.map((item) => (
                  <PaletteItem key={item.id} item={item} />
                ))}
              </Command.Group>
            )}

            {/* Pipeline */}
            {grouped.pipeline.length > 0 && (
              <Command.Group
                heading="多智能体工作台控制"
                className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-bold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-gold"
              >
                {grouped.pipeline.map((item) => (
                  <PaletteItem key={item.id} item={item} />
                ))}
              </Command.Group>
            )}
          </Command.List>

          <div className="flex items-center justify-between border-t border-border px-5 py-2.5 text-[11px] font-mono text-text-secondary bg-surface-elevated/40">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <kbd className="rounded-md border border-border bg-bg px-1.5 py-0.5 text-[10px] font-bold text-gold">
                  ↑↓
                </kbd>
                选择项目
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="rounded-md border border-border bg-bg px-1.5 py-0.5 text-[10px] font-bold text-gold">
                  ↵
                </kbd>
                执行跳转
              </span>
            </div>
            <span className="flex items-center gap-1.5">
              <kbd className="rounded-md border border-border bg-bg px-1.5 py-0.5 text-[10px] font-bold text-gold">
                ⌘K / Ctrl+K
              </kbd>
              隐藏面板
            </span>
          </div>
        </Command>
      </div>
    </div>
  );
}

function PaletteItem({ item }: { item: ActionItem }) {
  return (
    <Command.Item
      value={`${item.label} ${item.keywords ?? ""}`}
      onSelect={() => void item.run()}
      className="flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-xs text-text-primary transition-colors aria-selected:bg-gold-muted aria-selected:border aria-selected:border-gold/40 aria-selected:text-gold data-[selected=true]:bg-gold-muted data-[selected=true]:border data-[selected=true]:border-gold/40 data-[selected=true]:text-gold"
    >
      <div className="flex items-center gap-3 truncate">
        <span className="text-base">{item.icon}</span>
        <span className="truncate font-semibold">{item.label}</span>
      </div>
      {item.shortcut && (
        <kbd className="shrink-0 rounded-lg border border-gold/30 bg-gold-muted px-2 py-0.5 text-[10px] font-mono font-bold text-gold">
          {item.shortcut}
        </kbd>
      )}
    </Command.Item>
  );
}
