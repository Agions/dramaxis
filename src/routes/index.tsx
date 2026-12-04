/**
 * dramaxis v1.4.0 · 首页 调光室工作台 Dashboard (全景多智能体态势与工程中枢)
 *
 * @author Agions
 * @copyright (c) 2026 Dramaxis. All rights reserved.
 */

import type { ComponentType } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BatchImportDialog } from "@components/dialogs/import";
import { useSettingsStore } from "@dramaxis/core";
import { useProject } from "@hooks/project";
import { toast } from "sonner";
import { projectIpc } from "@dramaxis/ipc";
import {
  Button,
  EmptyState,
  IconArrowRight,
  IconClapper,
  IconFilm,
  IconFolder,
  IconLayers,
  IconMic,
  IconPlus,
  IconScript,
  IconSparkles,
  IconZap,
  type IconProps,
} from "@dramaxis/ui";
import { DramaxisLogo } from "@components/common/logo";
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
    role: "全局任务规划与流水线分发",
    tag: "Orchestrator",
  },
  {
    id: "02",
    name: "视觉分析",
    en: "VisualCritic",
    Icon: IconFilm,
    role: "多模态关键帧与情绪反转",
    tag: "Vision AI",
  },
  {
    id: "03",
    name: "金牌编剧",
    en: "Screenwriter",
    Icon: IconScript,
    role: "0~3s Hook 与高能独白",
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
    role: "违禁词与剪映草稿质检",
    tag: "Quality QA",
  },
];

const PIPELINE_STEPS = [
  "多模态分镜切片",
  "6-Agent 叙事编剧",
  "48kHz 情感配音",
  "剪映草稿原生直出",
];

function HomePage() {
  const navigate = useNavigate();
  const locale = useSettingsStore((s) => s.locale);
  const { createBlank, open } = useProject();
  const [isCreating, setIsCreating] = useState(false);
  const [showImport, setShowImport] = useState(false);

  const { data: recentPaths, isLoading: loadingRecents } = useQuery({
    queryKey: ["home-recent-projects"],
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
          : "三栏解说工作台已就绪",
      );
    } catch (e) {
      toast.error("创建工程失败", {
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
      toast.error("加载项目失败", {
        description: e instanceof Error ? e.message : String(e),
      });
    }
  };

  const hasProjects = recentPaths && recentPaths.length > 0;

  return (
    <div className="h-full w-full overflow-y-auto bg-bg p-6 md:p-8 select-none">
      <div className="mx-auto max-w-6xl space-y-6 animate-fade-in">
        {/* 1. 旗舰 Hero 态势看板 */}
        <section className="studio-panel studio-grid-bg relative overflow-hidden rounded-2xl p-6 sm:p-8">
          {/* 顶部 1px 琥珀高光线与柔和环境光晕 */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-gold/45 to-transparent" />
          <div
            className="pointer-events-none absolute -top-28 -right-20 h-72 w-96 rounded-full opacity-45 blur-3xl"
            style={{
              background:
                "radial-gradient(circle, var(--color-gold-glow) 0%, transparent 70%)",
            }}
          />

          <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start sm:items-center gap-5">
              <div className="hidden sm:flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-gold/25 bg-surface-elevated p-2 shadow-[var(--studio-inset-highlight),0_10px_28px_-8px_var(--color-gold-glow)] transition-transform duration-200 hover:scale-105">
                <DramaxisLogo size={46} />
              </div>

              <div className="space-y-2.5">
                <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-elevated/90 px-3 py-1 text-[11px] font-semibold text-text-secondary shadow-[var(--studio-inset-highlight)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                  <span className="font-mono text-gold">v1.3.0 Studio</span>
                  <span className="text-border-strong">·</span>
                  <span>电影级桌面端多智能体短剧叙事工作台</span>
                </div>

                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-text-primary flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>Dramaxis 剧枢</span>
                  <span className="text-gradient-gold">短剧 AI 叙事工厂</span>
                </h1>

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {PIPELINE_STEPS.map((step, i) => (
                    <span
                      key={step}
                      className="inline-flex items-center gap-1.5 text-[11.5px] text-text-secondary"
                    >
                      <span className="rounded-md border border-border bg-surface-elevated/85 px-2 py-0.5 font-medium text-text-primary">
                        {step}
                      </span>
                      {i < PIPELINE_STEPS.length - 1 && (
                        <IconArrowRight size={11} className="text-text-muted" />
                      )}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <Button
                variant="secondary"
                size="md"
                icon={<IconFolder size={15} className="text-text-secondary" />}
                onClick={() => setShowImport(true)}
              >
                批量扫描素材
              </Button>
              <Button
                variant="primary"
                size="md"
                loading={isCreating}
                icon={<IconZap size={15} />}
                onClick={handleCreateBlank}
              >
                {isCreating ? "正在创建..." : "新建创作工程"}
              </Button>
            </div>
          </div>
        </section>

        {/* 2. 6 大 Multi-Agent 专家团队协同矩阵 */}
        <section className="studio-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-border-subtle pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-gold/25 bg-gold-muted text-gold">
                <IconSparkles size={15} />
              </div>
              <div>
                <h3 className="text-[13px] font-bold text-text-primary tracking-tight">
                  6 大 Multi-Agent 专家团队协作矩阵
                </h3>
                <p className="text-[11px] text-text-muted font-mono">
                  Director · VisualCritic · Screenwriter · VoiceArtist ·
                  SoundEngineer · QualityReviewer
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void navigate({ to: "/prod" })}
              className="group flex items-center gap-1.5 rounded-lg border border-border bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-text-primary transition-all hover:border-gold/40 hover:text-gold cursor-pointer"
            >
              <span>进入三栏创作工作台</span>
              <IconArrowRight
                size={13}
                className="transition-transform group-hover:translate-x-0.5"
              />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {AGENT_PIPELINE.map((s) => {
              const IconComp = s.Icon;
              return (
                <div
                  key={s.id}
                  onClick={() => void navigate({ to: "/prod" })}
                  className="glass-card group relative flex flex-col justify-between overflow-hidden rounded-xl p-3.5 cursor-pointer"
                >
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-gold/65 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-surface-elevated text-text-secondary transition-colors group-hover:border-gold/40 group-hover:bg-gold-muted group-hover:text-gold">
                        <IconComp size={15} />
                      </div>
                      <span className="font-mono text-[10px] font-semibold text-text-muted tabular-nums">
                        {s.id}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-text-primary group-hover:text-gold transition-colors">
                      {s.name}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-1">
                      <span className="text-[10px] text-text-muted font-mono truncate">
                        {s.en}
                      </span>
                      <span className="rounded border border-border bg-surface-elevated px-1.5 py-0.5 text-[9px] font-mono text-gold">
                        {s.tag}
                      </span>
                    </div>
                  </div>
                  <div className="text-[11px] text-text-secondary mt-2.5 line-clamp-2 leading-relaxed">
                    {s.role}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. 本地创作工程卡片网格 */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-[13px] font-bold text-text-primary tracking-tight">
                本地创作工程
              </h2>
              <span className="text-[11px] font-mono text-text-muted">
                Narrative Projects
              </span>
              <span className="rounded-md bg-surface-elevated border border-border px-1.5 py-0.5 text-[10px] font-mono font-bold text-gold tabular-nums">
                {recentPaths?.length ?? 0}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void navigate({ to: "/assets" })}
              className="group flex items-center gap-1 text-xs font-semibold text-text-secondary hover:text-gold transition-colors cursor-pointer"
            >
              <span>查看项目资产库</span>
              <IconArrowRight
                size={13}
                className="transition-transform group-hover:translate-x-0.5"
              />
            </button>
          </div>

          {loadingRecents ? (
            <div className="flex h-32 items-center justify-center rounded-2xl border border-border bg-surface text-xs text-text-muted font-mono">
              <span>正在检索本地工程库...</span>
            </div>
          ) : hasProjects ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {recentPaths.slice(0, 6).map((p, idx) => (
                <ProjectArchiveCard
                  key={p}
                  path={p}
                  index={idx}
                  actionLabel="进入剪辑工作台"
                  onOpen={(target) => void handleOpenProject(target)}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<IconFilm size={22} />}
              title="暂无历史解说工程"
              description="点击「创建空白工程」或批量扫描本地短剧素材，开启 AI 多智能体剪辑流"
              action={
                <Button
                  variant="primary"
                  size="sm"
                  icon={<IconPlus size={13} />}
                  loading={isCreating}
                  onClick={handleCreateBlank}
                >
                  创建空白工程
                </Button>
              }
            />
          )}
        </section>

        {/* 4. 底栏硬件与集群遥测状态条 */}
        <footer className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-[11px] text-text-muted font-mono shadow-[var(--studio-inset-highlight)]">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-gold shadow-[0_0_6px_var(--color-gold-glow)]" />
            <span>Engine: Rust Native Core · Metal / VideoToolbox · FFmpeg 7 · SQLite WAL</span>
          </div>
          <span className="text-text-secondary">
            ⌘K 打开全局命令面板 · ⌥1~4 快速切换工坊
          </span>
        </footer>
      </div>

      <BatchImportDialog
        open={showImport}
        onClose={() => setShowImport(false)}
      />
    </div>
  );
}
