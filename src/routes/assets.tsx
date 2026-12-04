/**
 * dramaxis v1.3.0 · 项目与资产管理中心 (3 页签分层信息架构)
 *
 * - 页签 1 (library): 素材与工程库 (媒体网格 + 历史项目归档)
 * - 页签 2 (batch):   批量矩阵排产与持久化任务队列
 * - 页签 3 (studio):  连载设定集 (Story Bible) 与 NAS / FTS 工具
 */

import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { projectIpc } from "@dramaxis/ipc";
import { useProject } from "@hooks/project";
import { useAssetExplorer } from "@hooks/explore";
import { useSettingsStore, t } from "@dramaxis/core";
import {
  Button,
  IconClapper,
  IconFolder,
  IconLayers,
  IconZap,
  Tabs,
} from "@dramaxis/ui";
import { ProjectArchiveCard } from "@components/common/projcard";
import { BatchImportDialog } from "@components/dialogs/import";
import { AssetExplorerToolbar } from "@components/assets/tools";
import { AssetMediaGrid } from "@components/assets/grid";
import { StudioToolsPanel } from "@components/assets/studio";
import { BatchQueuePanel } from "@components/assets/batch";
import { SeriesManagerPanel } from "@components/assets/series";
import { toast } from "sonner";

type AssetsTabId = "library" | "batch" | "studio";

function readInitialAssetsTab(): AssetsTabId {
  if (typeof window === "undefined") return "library";
  const tab = new URLSearchParams(window.location.search).get("tab");
  if (tab === "batch" || tab === "studio") return tab;
  return "library";
}

export const Route = createFileRoute("/assets")({
  component: AssetsPage,
});

function AssetsPage() {
  const navigate = useNavigate();
  const locale = useSettingsStore((s) => s.locale);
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
    queryKey: ["assets-recent"],
    queryFn: projectIpc.listRecent,
  });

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

  const handleTabChange = (nextId: string) => {
    const id: AssetsTabId =
      nextId === "batch" || nextId === "studio" ? nextId : "library";
    setActiveTab(id);
  };

  const TAB_ITEMS = [
    {
      id: "library",
      label: "素材与工程库",
      icon: <IconFolder size={13} />,
      badge: `${totalCount}`,
    },
    {
      id: "batch",
      label: "批量排产队列",
      icon: <IconLayers size={13} />,
    },
    {
      id: "studio",
      label: "连载与工作室工具",
      icon: <IconClapper size={13} />,
    },
  ];

  return (
    <div className="h-full w-full overflow-y-auto bg-bg p-6 md:p-8 select-none">
      <div className="mx-auto max-w-6xl space-y-5 animate-fade-in">
        {/* 顶栏 */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-text-primary">
              {t("assets.title", locale)}
            </h1>
            <p className="text-xs text-text-secondary">
              管理当前工程媒体素材、历史项目归档、批量排产队列与 Story Bible 跨集设定
            </p>
          </div>
          <Button
            variant="primary"
            size="md"
            icon={<IconZap size={14} />}
            onClick={handleCreateBlank}
          >
            {t("action.create", locale)}
          </Button>
        </header>

        {/* 二级分段页签 */}
        <Tabs
          items={TAB_ITEMS}
          activeId={activeTab}
          onChange={handleTabChange}
        />

        {/* 页签 1：素材与工程库 */}
        {activeTab === "library" && (
          <div className="space-y-6">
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

            {recents && recents.length > 0 && (
              <section className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-text-primary tracking-tight">
                      历史项目归档 (Recent Projects)
                    </h2>
                    <span className="rounded-md border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold tabular-nums">
                      {recents.length}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {recents.map((path, idx) => (
                    <ProjectArchiveCard
                      key={path}
                      path={path}
                      index={idx}
                      onOpen={(p) => void handleOpenRecent(p)}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* 页签 2：批量矩阵排产与持久化队列 */}
        {activeTab === "batch" && <BatchQueuePanel />}

        {/* 页签 3：连载设定集与工作室 NAS / FTS 工具 */}
        {activeTab === "studio" && (
          <div className="space-y-5">
            <SeriesManagerPanel />
            <StudioToolsPanel />
          </div>
        )}

        <BatchImportDialog
          open={showBatchDialog}
          onClose={() => setShowBatchDialog(false)}
        />
      </div>
    </div>
  );
}
