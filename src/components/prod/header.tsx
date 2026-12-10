/**
 * soli-lume v1.3.0 · 生产工作台顶栏总控组件 (ProductionHeader)
 *
 * 核心功能:
 * - 工程标题展示与 SQLite 事务级撤销/重做 (Undo / Redo)
 * - 4 大工坊步进指示器 (Workshop Stepper) 与响应式脏标记 (Dirty State) 呼吸灯
 * - 一键启动 6-Agent 智能体闭环流水线
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import { memo, useEffect, useRef, useState, type ComponentType } from "react";
import {
  Button,
  IconClapper,
  IconExport,
  IconFilm,
  IconLayers,
  IconRedo,
  IconScissors,
  IconScript,
  IconSparkles,
  IconUndo,
  IconZap,
  type IconProps,
} from "@soli-lume/ui";
import { useSettingsStore, useWorkshopStore, type WorkshopKind } from "@soli-lume/core";
import type { WorkflowProfile } from "@soli-lume/ipc";

export const WORKFLOW_PROFILES: {
  id: WorkflowProfile;
  name: string;
  badge: string;
  Icon: ComponentType<IconProps>;
  desc: string;
}[] = [
  {
    id: "standard_drama",
    name: "微短剧精剪",
    badge: "9节点",
    Icon: IconClapper,
    desc: "全模态深度解析 + 编剧自反思 + 48kHz配音 + 5轨对齐吸附 + 终审质检",
  },
  {
    id: "fast_commentary",
    name: "极速解说",
    badge: "7节点",
    Icon: IconZap,
    desc: "关键帧 Hook 萃取 + 极速文案配音 + 动态字幕吸附",
  },
  {
    id: "pure_broll_montage",
    name: "高光混剪",
    badge: "4节点",
    Icon: IconScissors,
    desc: "免剧本配音，专注镜头场景硬切 + 情绪张力卡点混剪",
  },
];

export const WORKSHOP_STAGES: {
  id: WorkshopKind;
  step: string;
  name: string;
  Icon: ComponentType<IconProps>;
}[] = [
  { id: "assets", step: "W1", name: "素材工坊", Icon: IconFilm },
  { id: "script", step: "W2", name: "剧本工坊", Icon: IconScript },
  { id: "timeline", step: "W3", name: "声画精修", Icon: IconLayers },
  { id: "export", step: "W4", name: "交付工坊", Icon: IconExport },
];

interface ProductionHeaderProps {
  projectName?: string;
  hasUploadedVideo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onRenameProject?: (nextName: string) => void;
  onStartAgent: () => void;
  isAgentRunning: boolean;
}

export const ProductionHeader = memo(function ProductionHeader({
  projectName = "未命名项目",
  hasUploadedVideo,
  onUndo,
  onRedo,
  onRenameProject,
  onStartAgent,
  isAgentRunning,
}: ProductionHeaderProps) {
  const locale = useSettingsStore((s) => s.locale);
  const isEn = locale === "en-US";
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState(projectName);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isEditingName) {
      setDraftName(projectName);
    }
  }, [isEditingName, projectName]);

  useEffect(() => {
    if (isEditingName) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [isEditingName]);

  const commitRename = () => {
    const trimmed = draftName.trim();
    setIsEditingName(false);
    if (!trimmed || trimmed === projectName) {
      setDraftName(projectName);
      return;
    }
    onRenameProject?.(trimmed);
  };
  const activeWorkshop = useWorkshopStore((s) => s.activeWorkshop);
  const setActiveWorkshop = useWorkshopStore((s) => s.setActiveWorkshop);
  const setActiveTab = useWorkshopStore((s) => s.setActiveTab);
  const workflowProfile = useWorkshopStore((s) => s.workflowProfile);
  const setWorkflowProfile = useWorkshopStore((s) => s.setWorkflowProfile);
  const scriptText = useWorkshopStore((s) => s.scriptText);
  const voiceAudioPath = useWorkshopStore((s) => s.voiceAudioPath);
  const sceneCuts = useWorkshopStore((s) => s.sceneCuts);
  const dirtyState = useWorkshopStore((s) => s.dirtyState);

  const handleSelectWorkshop = (w: WorkshopKind) => {
    setActiveWorkshop(w);
    if (w === "script") setActiveTab("script");
    else if (w === "timeline") setActiveTab("voice");
    else if (w === "export") setActiveTab("export");
    else setActiveTab("agent");
  };

  const isW1Ready = hasUploadedVideo;
  const isW2Ready = Boolean(scriptText && scriptText.length > 20);
  const isW3Ready = Boolean(voiceAudioPath && sceneCuts.length > 0);
  const isW4Ready = Boolean(isW1Ready && (isW3Ready || isW2Ready));

  return (
    <header className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 border-b border-border bg-surface/90 px-3 py-1.5 z-20 backdrop-blur-md lg:h-11 lg:flex-nowrap lg:px-3.5 lg:py-0">
      {/* 左侧: 工程名（支持原地点击重命名） + SQLite 事务 Undo/Redo */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]" />
          {isEditingName ? (
            <input
              ref={nameInputRef}
              type="text"
              value={draftName}
              aria-label="编辑项目名称"
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitRename();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setDraftName(projectName);
                  setIsEditingName(false);
                }
              }}
              className="h-6 w-40 sm:w-48 rounded-md border border-gold/55 bg-bg px-2 text-xs font-bold tracking-tight text-text-primary focus:outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraftName(projectName);
                setIsEditingName(true);
              }}
              title="点击原地重命名项目"
              className="group flex items-center gap-1 min-w-0 rounded-md px-1.5 py-0.5 text-left transition-colors hover:bg-surface-elevated cursor-text"
            >
              <span className="truncate text-xs font-bold tracking-tight text-text-primary group-hover:text-gold">
                {projectName}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-0.5 rounded-lg border border-border bg-bg/80 p-0.5">
          <button
            type="button"
            onClick={onUndo}
            className="flex h-6 w-6 items-center justify-center rounded-md text-text-muted hover:bg-surface-elevated hover:text-gold transition-colors cursor-pointer"
            title="撤销 (⌘Z)"
          >
            <IconUndo size={13} />
          </button>
          <button
            type="button"
            onClick={onRedo}
            className="flex h-6 w-6 items-center justify-center rounded-md text-text-muted hover:bg-surface-elevated hover:text-gold transition-colors cursor-pointer"
            title="重做 (⇧⌘Z)"
          >
            <IconRedo size={13} />
          </button>
        </div>
      </div>

      {/* 中间: 4 大专业工坊分段步进器 (Workshop Stepper · 移动端可横向轻扫) */}
      <div className="order-3 flex w-full items-center gap-1 overflow-x-auto no-scrollbar rounded-xl border border-border bg-bg/90 p-1 shadow-[var(--studio-inset-highlight)] lg:order-2 lg:w-auto">
        {WORKSHOP_STAGES.map((s) => {
          const isCurrent = activeWorkshop === s.id;
          const isReady =
            s.id === "assets"
              ? isW1Ready
              : s.id === "script"
                ? isW2Ready
                : s.id === "timeline"
                  ? isW3Ready
                  : isW4Ready;

          const isDirty =
            s.id === "script" && dirtyState.scriptDirty
              ? true
              : s.id === "timeline" &&
                  (dirtyState.voiceDirty || dirtyState.timelineDirty)
                ? true
                : s.id === "export" && dirtyState.exportDirty;

          const IconComp = s.Icon;

          return (
            <button
              key={s.id}
              type="button"
              onClick={() => handleSelectWorkshop(s.id)}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11.5px] transition-all duration-150 cursor-pointer ${
                isCurrent
                  ? "border border-gold/40 bg-surface-elevated text-gold font-bold shadow-[var(--studio-inset-highlight)]"
                  : "border border-transparent text-text-secondary hover:text-text-primary hover:bg-surface-muted"
              }`}
            >
              <IconComp size={13} className={isCurrent ? "text-gold" : "text-text-muted"} />
              <span className="font-mono text-[10px] opacity-70 tabular-nums">
                {s.step}
              </span>
              <span>
                {isEn
                  ? s.id === "assets"
                    ? "Assets"
                    : s.id === "script"
                      ? "Script"
                      : s.id === "timeline"
                        ? "Timeline"
                        : "Export"
                  : s.name}
              </span>
              {isDirty ? (
                <span
                  className="h-1.5 w-1.5 rounded-full bg-amber animate-ping"
                  title="下游待同步重算"
                />
              ) : isReady ? (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* 右侧: 工作流模式切换 + 启动 Multi-Agent 协作流水线 */}
      <div className="order-2 flex items-center gap-1.5 sm:gap-2 lg:order-3">
        <select
          value={workflowProfile}
          onChange={(e) => setWorkflowProfile(e.target.value as WorkflowProfile)}
          disabled={isAgentRunning}
          aria-label="选择工作流模式"
          className="h-8 max-w-[116px] sm:max-w-none text-xs font-semibold"
          title={WORKFLOW_PROFILES.find((p) => p.id === workflowProfile)?.desc}
        >
          {WORKFLOW_PROFILES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.badge}
            </option>
          ))}
        </select>

        <Button
          variant="primary"
          size="sm"
          icon={<IconSparkles size={13} />}
          onClick={onStartAgent}
          disabled={isAgentRunning}
          loading={isAgentRunning}
        >
          <span className="hidden sm:inline">
            {isAgentRunning ? "智能体协同中..." : "启动 Multi-Agent 流水线"}
          </span>
          <span className="sm:hidden">
            {isAgentRunning ? "协同中..." : "启动 AI"}
          </span>
        </Button>
      </div>
    </header>
  );
});
