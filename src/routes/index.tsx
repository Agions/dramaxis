/**
 * soli-lume v1.4.0 · 工作台 (Studio Workbench)
 *
 * - 专业 Bento 双栏工作台布局：顶部紧凑指挥台 + 左侧「最近创作工程」主舞台 + 右侧「6-Agent 协同引擎」态势卡
 * - 统一全站产品术语：新建工程 / 批量导入素材 / 进入 Agent 创作 / 打开工程 / 项目与资产中心
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import type { ComponentType } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BatchImportDialog } from "@components/dialogs/import";
import { useProjectStore, useSettingsStore } from "@soli-lume/core";
import { useProject } from "@hooks/project";
import { toast } from "sonner";
import { projectIpc } from "@soli-lume/ipc";
import {
  Button,
  EmptyState,
  IconArrowRight,
  IconClapper,
  IconFilm,
  IconFolder,
  IconLayers,
  IconMic,
  IconScript,
  IconSparkles,
  IconZap,
  Skeleton,
  type IconProps,
} from "@soli-lume/ui";
import { SoliLumeLogo } from "@components/common/logo";
import { ProjectArchiveCard } from "@components/common/projcard";

export const Route = createFileRoute("/")({
  component: HomePage,
});

const AGENT_PIPELINE: {
  id: string;
  name: string;
  en: string;
  Icon: ComponentType<IconProps>;
  role: string;
  tag: string;
}[] = [
  {
    id: "01",
    name: "总控导演",
    en: "Director",
    Icon: IconClapper,
    role: "全局任务规划与流水线调度",
    tag: "Orchestrator",
  },
  {
    id: "02",
    name: "视觉分析",
    en: "VisualCritic",
    Icon: IconFilm,
    role: "多模态关键帧与情绪反转识别",
    tag: "Vision AI",
  },
  {
    id: "03",
    name: "金牌编剧",
    en: "Screenwriter",
    Icon: IconScript,
    role: "黄金 3 秒 Hook 与高能独白撰写",
    tag: "Story LLM",
  },
  {
    id: "04",
    name: "声乐调音",
    en: "VoiceArtist",
    Icon: IconMic,
    role: "48kHz 情感配音与音色克隆",
    tag: "Neural TTS",
  },
  {
    id: "05",
    name: "混音剪辑",
    en: "SoundEngineer",
    Icon: IconLayers,
    role: "5 轨毫秒级对齐与 BGM 闪避",
    tag: "5-Track Mix",
  },
  {
    id: "06",
    name: "质量验收",
    en: "QualityReviewer",
    Icon: IconSparkles,
    role: "违禁词核验与剪映草稿质检",
    tag: "Quality QA",
  },
];

const PIPELINE_STEPS = [
  "多模态分镜切片",
  "6-Agent 叙事编剧",
  "48kHz 情感配音",
  "剪映草稿原生导出",
];

function HomePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const locale = useSettingsStore((s) => s.locale);
  const isEn = locale === "en-US";
  const { createBlank, open } = useProject();
  const [isCreating, setIsCreating] = useState(false);
  const [showImport, setShowImport] = useState(false);

  const pipelineSteps = isEn
    ? [
        "Multimodal Scene Cut",
        "6-Agent Scriptwriting",
        "48kHz Emotional TTS",
        "Native CapCut Draft",
      ]
    : PIPELINE_STEPS;

  const { data: recentPaths, isLoading: loadingRecents } = useQuery({
    queryKey: ["recent-projects"],
    queryFn: () => projectIpc.listRecent(),
  });

  const handleCreateBlank = async () => {
    setIsCreating(true);
    try {
      await createBlank();
      void navigate({ to: "/prod" });
      toast.success(
        locale === "en-US"
          ? "New Studio Project Created"
          : "已新建工程并进入 Agent 创作",
      );
    } catch (e) {
      toast.error("新建工程失败", {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleOpenProject = async (p: string) => {
    try {
      await open(p);
      void navigate({ to: "/prod" });
    } catch (e) {
      toast.error("打开工程失败", {
        description: e instanceof Error ? e.message : String(e),
      });
    }
  };

  const handleDeleteProject = async (p: string) => {
    try {
      await projectIpc.remove(p);
      if (useProjectStore.getState().currentPath === p) {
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

  const hasProjects = recentPaths && recentPaths.length > 0;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-bg select-none">
      {/* ── 主滚动区 ── */}
      <div className="flex-1 overflow-y-auto p-5 md:p-7">
        <div className="mx-auto max-w-6xl space-y-5 animate-fade-in">
          {/* 1. 紧凑旗舰 Hero 指挥台 */}
          <section className="studio-panel studio-grid-bg relative overflow-hidden rounded-2xl p-5 sm:p-6">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-gold/45 to-transparent" />
            <div
              className="pointer-events-none absolute -top-24 -right-16 h-60 w-80 rounded-full opacity-40 blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, var(--color-gold-glow) 0%, transparent 70%)",
              }}
            />

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="flex items-start sm:items-center gap-4">
                <div className="hidden sm:flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-gold/25 bg-surface-elevated p-2 shadow-[var(--studio-inset-highlight),0_10px_28px_-8px_var(--color-gold-glow)]">
                  <SoliLumeLogo size={40} />
                </div>

                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-elevated/90 px-2.5 py-0.5 text-[10.5px] font-semibold text-text-secondary">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                    <span className="font-mono text-gold">v1.3.0 Studio</span>
                    <span className="text-border-strong">·</span>
                    <span>
                      {isEn
                        ? "Multi-Agent AI Cinema & Narration Studio"
                        : "多智能体影视叙事与智能解说工作台"}
                    </span>
                  </div>

                  <h1 className="text-xl sm:text-2xl font-black tracking-tight text-text-primary flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span>{isEn ? "soli-lume" : "soli-lume 剧枢"}</span>
                    <span className="text-gradient-gold">
                      {isEn ? "AI Film Studio" : "AI 影视创作工作台"}
                    </span>
                  </h1>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {pipelineSteps.map((step, i) => (
                      <span
                        key={step}
                        className="inline-flex items-center gap-1.5 text-[11px] text-text-secondary"
                      >
                        <span className="rounded-md border border-border bg-surface-elevated/85 px-2 py-0.5 font-medium text-text-primary">
                          {step}
                        </span>
                        {i < pipelineSteps.length - 1 && (
                          <IconArrowRight size={10} className="text-text-muted" />
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Button
                  variant="secondary"
                  size="md"
                  icon={<IconFolder size={14} className="text-text-secondary" />}
                  onClick={() => setShowImport(true)}
                >
                  {isEn ? "Batch Import" : "批量导入素材"}
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  loading={isCreating}
                  icon={<IconZap size={14} />}
                  onClick={handleCreateBlank}
                >
                  {isCreating
                    ? isEn
                      ? "Creating..."
                      : "正在创建..."
                    : isEn
                      ? "New Project"
                      : "新建工程"}
                </Button>
              </div>
            </div>
          </section>

          {/* 2. Bento 双栏主工作区：左侧最近工程（8列） + 右侧 6-Agent 引擎矩阵（4列） */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* 左栏（主舞台）：最近创作工程 */}
            <section className="xl:col-span-8 studio-panel rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-gold/25 bg-gold-muted text-gold">
                    <IconFolder size={15} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-[13px] font-bold text-text-primary tracking-tight">
                        {isEn ? "Recent Projects" : "最近创作工程"}
                      </h2>
                      <span className="rounded-md bg-surface-elevated border border-border px-1.5 py-0.5 text-[10px] font-mono font-bold text-gold tabular-nums">
                        {recentPaths?.length ?? 0}
                      </span>
                    </div>
                    <p className="text-[11px] text-text-muted">
                      {isEn
                        ? "Resume an existing project or create a new one above"
                        : "选择工程继续剪辑，或通过右上角新建空白工程"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void navigate({ to: "/assets" })}
                  className="group flex items-center gap-1 rounded-lg border border-border bg-surface-elevated px-2.5 py-1.5 text-xs font-semibold text-text-secondary transition-all hover:border-gold/40 hover:text-gold cursor-pointer"
                >
                  <span>{isEn ? "Assets Hub" : "项目与资产中心"}</span>
                  <IconArrowRight
                    size={12}
                    className="transition-transform group-hover:translate-x-0.5"
                  />
                </button>
              </div>

              {loadingRecents ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Skeleton className="h-28 w-full rounded-xl" />
                  <Skeleton className="h-28 w-full rounded-xl" />
                </div>
              ) : hasProjects ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {recentPaths.slice(0, 6).map((p, idx) => (
                    <ProjectArchiveCard
                      key={p}
                      path={p}
                      index={idx}
                      actionLabel={isEn ? "Open" : "打开工程"}
                      onOpen={(target) => void handleOpenProject(target)}
                      onDelete={(target) => void handleDeleteProject(target)}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={<IconFilm size={22} />}
                  title={isEn ? "No Recent Projects" : "暂无最近创作工程"}
                  description={
                    isEn
                      ? 'Click "New Project" or "Batch Import" above to start your first AI project'
                      : "通过上方「新建工程」或「批量导入素材」创建第一个工程，完成后将自动归档于此"
                  }
                />
              )}
            </section>

            {/* 右栏（引擎态势）：6-Agent 协同引擎矩阵 */}
            <section className="xl:col-span-4 studio-panel rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-gold/25 bg-gold-muted text-gold">
                    <IconSparkles size={15} />
                  </div>
                  <div>
                    <h3 className="text-[13px] font-bold text-text-primary tracking-tight">
                      {isEn ? "6-Agent Pipeline" : "6-Agent 协同引擎"}
                    </h3>
                    <p className="text-[10.5px] text-text-muted">
                      {isEn
                        ? "Autonomous multi-agent orchestration"
                        : "多智能体全流程自动协同"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void navigate({ to: "/prod" })}
                  className="group flex items-center gap-1 rounded-lg border border-border bg-surface-elevated px-2.5 py-1.5 text-xs font-semibold text-text-primary transition-all hover:border-gold/40 hover:text-gold cursor-pointer"
                >
                  <span>{isEn ? "Open Studio" : "进入 Agent 创作"}</span>
                  <IconArrowRight
                    size={12}
                    className="transition-transform group-hover:translate-x-0.5"
                  />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2">
                {AGENT_PIPELINE.map((s) => {
                  const IconComp = s.Icon;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => void navigate({ to: "/prod" })}
                      className="glass-card group flex items-center gap-3 rounded-xl p-2.5 text-left transition-all hover:border-gold/45 cursor-pointer"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-elevated text-text-secondary transition-colors group-hover:border-gold/40 group-hover:bg-gold-muted group-hover:text-gold">
                        <IconComp size={14} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-text-primary group-hover:text-gold truncate">
                            {isEn ? s.en : s.name}
                          </span>
                          <span className="rounded border border-border bg-surface-elevated px-1.5 py-0.5 text-[9px] font-mono text-gold shrink-0">
                            {s.tag}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-text-secondary truncate mt-0.5">
                          {isEn ? s.tag : s.role}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* ── 贴底系统引擎遥测条 ── */}
      <footer className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface/85 px-5 py-2 text-[11px] text-text-muted font-mono backdrop-blur-md">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-gold shadow-[0_0_6px_var(--color-gold-glow)]" />
          <span>
            {isEn
              ? "Engine: Rust Native Core · Metal / VideoToolbox · FFmpeg 7 · SQLite WAL"
              : "引擎内核：Rust Native Core · Metal / VideoToolbox · FFmpeg 7 · SQLite WAL"}
          </span>
        </div>
        <span className="text-text-secondary">
          {isEn
            ? "⌘K Command Palette · ⌥1~4 Switch Workshops"
            : "⌘K 命令面板 · ⌥1~4 快速切换工坊"}
        </span>
      </footer>

      <BatchImportDialog
        open={showImport}
        onClose={() => setShowImport(false)}
      />
    </div>
  );
}
