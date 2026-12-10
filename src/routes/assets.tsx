/**
 * soli-lume v1.4.0 · 项目与资产管理中心 (Master-Detail 专业 DAM 资产工作台)
 *
 * - 桌面端采用左右分栏：左侧分组导航 + 实时资产概览卡，右侧吸顶命令栏 + 独立滚动内容区
 * - 四大专业视图：媒体素材库 (library) / 历史项目归档 (projects) / 批量排产队列 (batch) / 连载与工作室工具 (studio)
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import { lazy, Suspense, useState, type ReactNode } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { projectIpc } from "@soli-lume/ipc";
import { useProject } from "@hooks/project";
import { useAssetExplorer } from "@hooks/explore";
import { useProjectStore, useSettingsStore, t } from "@soli-lume/core";
import {
  Button,
  EmptyState,
  IconClapper,
  IconFilm,
  IconFolder,
  IconLayers,
  IconPlus,
  IconZap,
  Skeleton,
} from "@soli-lume/ui";
import { ProjectArchiveCard } from "@components/common/projcard";
import { BatchImportDialog } from "@components/dialogs/import";
import { AssetExplorerToolbar } from "@components/assets/tools";
import { AssetMediaGrid } from "@components/assets/grid";
import { toast } from "sonner";

const StudioToolsPanel = lazy(() =>
  import("@components/assets/studio").then((m) => ({ default: m.StudioToolsPanel })),
);
const BatchQueuePanel = lazy(() =>
  import("@components/assets/batch").then((m) => ({ default: m.BatchQueuePanel })),
);
const SeriesManagerPanel = lazy(() =>
  import("@components/assets/series").then((m) => ({ default: m.SeriesManagerPanel })),
);

type AssetsTabId = "library" | "projects" | "batch" | "studio";

function readInitialAssetsTab(): AssetsTabId {
  if (typeof window === "undefined") return "library";
  const tab = new URLSearchParams(window.location.search).get("tab");
  if (tab === "projects" || tab === "batch" || tab === "studio") return tab;
  return "library";
}

export const Route = createFileRoute("/assets")({
  component: AssetsPage,
});

interface NavItem {
  id: AssetsTabId;
  label: string;
  desc: string;
  icon: ReactNode;
  badge?: string;
}

interface NavGroup {
  groupLabel: string;
  items: NavItem[];
}

function AssetsSectionSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-24 w-full rounded-2xl" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
      </div>
    </div>
  );
}

function AssetsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const locale = useSettingsStore((s) => s.locale);
  const isEn = locale === "en-US";
  const { open, createBlank } = useProject();
  const [activeTab, setActiveTab] = useState<AssetsTabId>(readInitialAssetsTab);

  const {
    displayedMedia,
    totalCount,
    searchQuery,
    showBatchDialog,
    setShowBatchDialog,
    handleSearch,
    handleImportMedia,
    handleRemoveMedia,
  } = useAssetExplorer();

  const { data: recents } = useQuery({
    queryKey: ["recent-projects"],
    queryFn: projectIpc.listRecent,
  });

  const recentCount = recents?.length ?? 0;

  const handleCreateBlank = async () => {
    try {
      const rec = await createBlank();
      toast.success(`已创建空白解说工程: ${rec.project.name}`);
      void navigate({ to: "/prod" });
    } catch (e) {
      toast.error("创建空白项目失败", {
        description: e instanceof Error ? e.message : String(e),
      });
    }
  };

  const handleOpenRecent = async (path: string) => {
    try {
      await open(path);
      void navigate({ to: "/prod" });
    } catch (e) {
      toast.error("加载项目失败", {
        description: e instanceof Error ? e.message : String(e),
      });
    }
  };

  const handleDeleteRecent = async (path: string) => {
    try {
      await projectIpc.remove(path);
      if (useProjectStore.getState().currentPath === path) {
        useProjectStore.getState().clear();
        void qc.invalidateQueries({ queryKey: ["current-project"] });
      }
      await qc.invalidateQueries({ queryKey: ["recent-projects"] });
      toast.success(isEn ? "Project deleted" : "已删除工程");
    } catch (e) {
      toast.error(isEn ? "Failed to delete project" : "删除工程失败", {
        description: e instanceof Error ? e.message : String(e),
      });
    }
  };

  const navGroups: NavGroup[] = [
    {
      groupLabel: isEn ? "Projects & Media" : "工程与媒体库",
      items: [
        {
          id: "library",
          label: isEn ? "Media Library" : "媒体素材库",
          desc: isEn
            ? "Manage imported source videos, proxies, and media index"
            : "管理当前工程导入的原片视频、代理与媒体索引",
          icon: <IconFilm size={14} />,
          badge: `${totalCount}`,
        },
        {
          id: "projects",
          label: isEn ? "Project Archive" : "历史项目归档",
          desc: isEn
            ? "Browse and reopen recent narrative projects"
            : "快速检索并打开近期创作的解说工程文件",
          icon: <IconFolder size={14} />,
          badge: `${recentCount}`,
        },
      ],
    },
    {
      groupLabel: isEn ? "Batch & Series" : "矩阵与连载生产",
      items: [
        {
          id: "batch",
          label: isEn ? "Batch Queue" : "批量排产队列",
          desc: isEn
            ? "Multi-episode job scheduling, leases, and checkpoints"
            : "多集短剧矩阵任务调度、租约回收与断点续传",
          icon: <IconLayers size={14} />,
        },
        {
          id: "studio",
          label: isEn ? "Series & Studio Tools" : "连载与工作室工具",
          desc: isEn
            ? "Story Bible, NAS path remapping, and full-text search"
            : "Story Bible 跨集设定集、NAS 路径重映射与 FTS 全文检索",
          icon: <IconClapper size={14} />,
        },
      ],
    },
  ];

  const allItems = navGroups.flatMap((g) => g.items);
  const activeMeta = allItems.find((item) => item.id === activeTab) ?? allItems[0]!;

  return (
    <div className="flex h-full w-full flex-col lg:flex-row overflow-hidden bg-bg select-none">
      {/* ── 桌面端左侧资产导航栏 ── */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between border-r border-border bg-surface/55 p-4">
        <div className="space-y-5 overflow-y-auto pr-0.5">
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-gold/30 bg-gold-muted text-gold shadow-[var(--studio-inset-highlight)]">
              <IconFolder size={15} />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-black tracking-tight text-text-primary truncate">
                {t("assets.title", locale)}
              </h1>
              <p className="text-[10.5px] text-text-muted truncate">
                Media & Project Hub
              </p>
            </div>
          </div>

          <nav className="space-y-4" aria-label="资产中心导航">
            {navGroups.map((group) => (
              <div key={group.groupLabel} className="space-y-1">
                <div className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  {group.groupLabel}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className={`group flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-all duration-150 cursor-pointer ${
                          active
                            ? "border border-gold/35 bg-surface-elevated text-text-primary font-semibold shadow-[var(--studio-inset-highlight)]"
                            : "border border-transparent text-text-secondary hover:bg-surface-elevated/60 hover:text-text-primary"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                              active
                                ? "border-gold/35 bg-gold-muted text-gold"
                                : "border-border bg-surface text-text-muted group-hover:text-text-primary"
                            }`}
                          >
                            {item.icon}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badge !== undefined && (
                          <span
                            className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                              active
                                ? "bg-gold-muted text-gold font-bold"
                                : "bg-surface text-text-muted border border-border"
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* 底部：资产库统计与快捷导入卡 */}
        <div className="mt-4 rounded-xl border border-border bg-surface-elevated/75 p-3 space-y-2.5 shadow-[var(--studio-inset-highlight)]">
          <div className="flex items-center justify-between text-[10.5px]">
            <span className="font-semibold text-text-secondary">
              {isEn ? "Workspace" : "工作区概览"}
            </span>
            <span className="font-mono text-[10px] text-gold">Local-First</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 border-t border-border-subtle pt-2 font-mono">
            <div className="rounded-lg bg-surface px-2 py-1.5">
              <div className="text-[9.5px] text-text-muted">
                {isEn ? "Media" : "当前素材"}
              </div>
              <div className="text-xs font-bold text-text-primary tabular-nums">
                {isEn ? `${totalCount}` : `${totalCount} 项`}
              </div>
            </div>
            <div className="rounded-lg bg-surface px-2 py-1.5">
              <div className="text-[9.5px] text-text-muted">
                {isEn ? "Archived" : "历史归档"}
              </div>
              <div className="text-xs font-bold text-text-primary tabular-nums">
                {isEn ? `${recentCount}` : `${recentCount} 个`}
              </div>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="w-full"
            icon={<IconPlus size={12} />}
            onClick={handleImportMedia}
          >
            {isEn ? "Import Media" : "快速导入媒体"}
          </Button>
        </div>
      </aside>

      {/* ── 移动端 / 窄屏顶部横向导航条 ── */}
      <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto border-b border-border bg-surface/70 px-4 py-2.5 shrink-0">
        {allItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                active
                  ? "border-gold/40 bg-gold-muted text-gold font-semibold"
                  : "border-border bg-surface-elevated text-text-secondary"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span className="font-mono text-[10px] opacity-80">
                  ({item.badge})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── 右侧独立滚动主内容区 ── */}
      <main className="flex flex-1 min-w-0 flex-col overflow-hidden">
        {/* 吸顶玻璃态命令栏 */}
        <header className="glass-panel z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 border-x-0 border-t-0 px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold/30 bg-gold-muted text-gold">
              {activeMeta.icon}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black tracking-tight text-text-primary truncate">
                  {activeMeta.label}
                </h2>
                {activeMeta.badge !== undefined && (
                  <span className="rounded-md border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold tabular-nums">
                    {activeMeta.badge}
                  </span>
                )}
              </div>
              <p className="text-xs text-text-secondary truncate">
                {activeMeta.desc}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={<IconPlus size={13} />}
              onClick={handleImportMedia}
            >
              {isEn ? "Import Media" : "导入素材"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<IconLayers size={13} />}
              onClick={() => setShowBatchDialog(true)}
            >
              {isEn ? "Batch Import" : "批量导入"}
            </Button>
            <Button
              variant="primary"
              size="md"
              icon={<IconZap size={14} />}
              onClick={handleCreateBlank}
            >
              {t("action.create", locale)}
            </Button>
          </div>
        </header>

        {/* 分区内容滚动容器 */}
        <div className="flex-1 overflow-y-auto px-6 py-6 md:px-8">
          <div className="mx-auto max-w-5xl space-y-6 animate-fade-in">
            {/* 视图 1：媒体素材库 */}
            {activeTab === "library" && (
              <div className="space-y-5">
                <AssetExplorerToolbar
                  searchQuery={searchQuery}
                  onSearchChange={handleSearch}
                  onImportMedia={handleImportMedia}
                  onOpenBatchDialog={() => setShowBatchDialog(true)}
                  mediaCount={totalCount}
                />

                <AssetMediaGrid
                  mediaList={displayedMedia}
                  onRemoveMedia={handleRemoveMedia}
                />
              </div>
            )}

            {/* 视图 2：历史项目归档 */}
            {activeTab === "projects" && (
              <section className="space-y-4">
                {recents && recents.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                    {recents.map((path, idx) => (
                      <ProjectArchiveCard
                        key={path}
                        path={path}
                        index={idx}
                        onOpen={(p) => void handleOpenRecent(p)}
                        onDelete={(p) => void handleDeleteRecent(p)}
                      />
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    icon={<IconFolder size={22} />}
                    title="暂无历史项目归档"
                    description="点击右上角「新建空白工程」或导入媒体素材后，工程将自动持久化至本地工作区"
                    action={
                      <Button
                        variant="primary"
                        size="sm"
                        icon={<IconZap size={13} />}
                        onClick={handleCreateBlank}
                      >
                        {t("action.create", locale)}
                      </Button>
                    }
                  />
                )}
              </section>
            )}

            {/* 视图 3：批量矩阵排产与持久化队列 */}
            {activeTab === "batch" && (
              <Suspense fallback={<AssetsSectionSkeleton />}>
                <BatchQueuePanel />
              </Suspense>
            )}

            {/* 视图 4：连载设定集与工作室 NAS / FTS 工具 */}
            {activeTab === "studio" && (
              <Suspense fallback={<AssetsSectionSkeleton />}>
                <div className="space-y-5">
                  <SeriesManagerPanel />
                  <StudioToolsPanel />
                </div>
              </Suspense>
            )}
          </div>
        </div>
      </main>

      <BatchImportDialog
        open={showBatchDialog}
        onClose={() => setShowBatchDialog(false)}
      />
    </div>
  );
}
