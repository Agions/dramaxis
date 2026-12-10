/**
 * dramaxis v1.3.0 · 剧枢 — 4 大工坊分阶流转与响应式创作中心 (声明式总装路由)
 *
 * 工业级影视智能体创作全流程体系:
 * - W1: 素材与对白摄取工坊 (Asset Hub: 视频摄取 / 场景拆条 / 格式探测)
 * - W2: 编导剧本策划工坊 (Script Studio: 编导大纲 / 爆款剧本 / 6-Agent 闭环评审)
 * - W3: 毫秒级多轨精修工坊 (Timeline Studio: 5轨毫秒磁吸 / 声画对齐 / 智能避让)
 * - W4: 多平台母带定制与交付工坊 (Export Hub: 剪映草稿直出 / 多平台母带定制 / 批量导出)
 * - 纯声明式架构: 会话数据与快捷键下沉至 useProductionSession
 *
 * @author Agions
 * @copyright (c) 2026 Dramaxis. All rights reserved.
 */

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { BatchImportDialog } from "@components/dialogs/import";
import { ProductionHeader } from "@components/prod/header";
import { ProductionLeftSidebar } from "@components/prod/side";
import { ProductionWorkspace } from "@components/prod/work";
import { ProductionInspector } from "@components/prod/inspect";
import { useProductionSession } from "@hooks/session";

type StudioFocusMode = "balanced" | "storyboard" | "inspector";
type MobileStudioPane = "workspace" | "pipeline" | "inspector";

const DEFAULT_LEFT_WIDTH = 256;
const DEFAULT_RIGHT_WIDTH = 340;

export const Route = createFileRoute("/prod")({
  component: ProductionCinemaStudio,
});

function ProductionCinemaStudio() {
  const {
    currentProject,
    hasUploadedVideo,
    mediaPath,
    mediaDuration,
    showImport,
    setShowImport,
    isAgentRunning,
    agentAutoMode,
    setAgentAutoMode,
    currentStepIndex,
    dagSnapshot,
    workflowProfile,
    agentMessages,
    breakpoint,
    blackboard,
    undoProject,
    redoProject,
    handleStartMultiAgent,
    handleDirectImportVideo,
    handleApproveBreakpoint,
    handleScriptGenerate,
  } = useProductionSession();

  const [leftWidth, setLeftWidth] = useState(DEFAULT_LEFT_WIDTH);
  const [rightWidth, setRightWidth] = useState(DEFAULT_RIGHT_WIDTH);
  const [focusMode, setFocusMode] = useState<StudioFocusMode>("balanced");
  const [mobilePane, setMobilePane] = useState<MobileStudioPane>("workspace");
  const dragSideRef = useRef<"left" | "right" | null>(null);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (dragSideRef.current === "left") {
      setLeftWidth(Math.min(380, Math.max(200, e.clientX)));
    } else if (dragSideRef.current === "right") {
      setRightWidth(
        Math.min(480, Math.max(290, window.innerWidth - e.clientX)),
      );
    }
  }, []);

  const handleMouseUp = useCallback(() => {
    dragSideRef.current = null;
    document.body.style.cursor = "";
  }, []);

  useEffect(() => {
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  const startResize = (side: "left" | "right") => {
    dragSideRef.current = side;
    document.body.style.cursor = "col-resize";
  };

  const applyFocusMode = (mode: StudioFocusMode) => {
    setFocusMode(mode);
    if (mode === "balanced") {
      setLeftWidth(DEFAULT_LEFT_WIDTH);
      setRightWidth(DEFAULT_RIGHT_WIDTH);
    } else if (mode === "storyboard") {
      setLeftWidth(216);
      setRightWidth(290);
    } else if (mode === "inspector") {
      setLeftWidth(216);
      setRightWidth(420);
    }
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-bg select-none font-sans">
      {/* ── 1. 顶部 4 大工坊分阶流转与响应式脏标记总控栏 ── */}
      <ProductionHeader
        projectName={currentProject?.project?.name}
        hasUploadedVideo={hasUploadedVideo}
        onUndo={() =>
          void undoProject().then(() => toast.info("已撤销 (Undo)"))
        }
        onRedo={() =>
          void redoProject().then(() => toast.info("已重做 (Redo)"))
        }
        onStartAgent={() => void handleStartMultiAgent(agentAutoMode)}
        isAgentRunning={isAgentRunning}
      />

      {/* ── 1b. 轻量布局聚焦模式切换条（桌面端显示三栏视角，iOS/窄屏切换单栏视图） ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface/75 px-3 py-1.5 text-[11px] text-text-muted lg:px-3.5">
        <span className="hidden lg:inline-flex items-center gap-1.5 font-mono text-[10px] text-text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-gold/80" />
          <span>单视频 6-Agent 闭环 · 48kHz 声画磁吸工作台</span>
        </span>

        {/* iPhone / iPad 竖屏分段面板切换器 */}
        <div
          className="grid w-full grid-cols-3 gap-1 rounded-lg border border-border bg-bg p-0.5 lg:hidden"
          role="tablist"
          aria-label="移动端工作区视图切换"
        >
          {(
            [
              ["workspace", "监看与分镜"],
              ["pipeline", "Agent 队列"],
              ["inspector", "工坊控制台"],
            ] as const
          ).map(([pane, label]) => (
            <button
              key={pane}
              type="button"
              role="tab"
              aria-selected={mobilePane === pane}
              onClick={() => setMobilePane(pane)}
              className={`rounded-md py-1 text-[11px] font-medium transition-all ${
                mobilePane === pane
                  ? "border border-gold/35 bg-surface text-gold font-semibold"
                  : "border border-transparent text-text-secondary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="ml-auto hidden lg:flex items-center gap-2">
          <span className="text-[10.5px] font-medium text-text-muted">工作区视角</span>
          <div className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-bg p-0.5 shadow-[var(--studio-inset-highlight)]">
            {(
              [
                ["balanced", "三栏标准"],
                ["storyboard", "分镜聚焦"],
                ["inspector", "配音与导出"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => applyFocusMode(mode)}
                className={`rounded-md px-2.5 py-0.5 text-[11px] transition-all duration-150 cursor-pointer ${
                  focusMode === mode
                    ? "bg-surface text-gold border border-gold/35 font-semibold shadow-[var(--studio-inset-highlight)]"
                    : "border border-transparent text-text-secondary hover:text-text-primary hover:bg-surface-muted"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── 2. 中间可拖拽三栏主体架构（< lg 自动切换单栏全宽视窗） ── */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* ── 左栏: Multi-Agent 动态 DAG 机架 & 场景切片 ── */}
        <div
          style={{ "--left-w": `${leftWidth}px` } as CSSProperties}
          className={`${
            mobilePane === "pipeline" ? "flex w-full" : "hidden"
          } h-full min-h-0 shrink-0 overflow-hidden lg:flex lg:w-[var(--left-w)]`}
        >
          <ProductionLeftSidebar
            currentStepIndex={currentStepIndex}
            mediaPath={mediaPath}
            workflowProfile={workflowProfile}
            dagSnapshot={dagSnapshot}
            isAgentRunning={isAgentRunning}
          />
        </div>

        {/* 左分隔拖拽条（桌面端） */}
        <div
          role="separator"
          aria-orientation="vertical"
          title="拖拽调整左栏宽度，双击重置"
          onMouseDown={() => startResize("left")}
          onDoubleClick={() => setLeftWidth(DEFAULT_LEFT_WIDTH)}
          className="hidden lg:block w-1 shrink-0 cursor-col-resize bg-border-subtle hover:bg-gold/50 transition-colors"
        />

        {/* ── 中栏: CinemaMonitor + 剧本/分镜联动条 ── */}
        <div
          className={`${
            mobilePane === "workspace" ? "flex w-full" : "hidden"
          } h-full min-h-0 min-w-0 flex-1 overflow-hidden lg:flex`}
        >
          <ProductionWorkspace
            hasUploadedVideo={hasUploadedVideo}
            mediaPath={mediaPath}
            mediaDuration={mediaDuration}
            mediaFiles={currentProject?.project?.media_files ?? []}
            onImportVideo={handleDirectImportVideo}
          />
        </div>

        {/* 右分隔拖拽条（桌面端） */}
        <div
          role="separator"
          aria-orientation="vertical"
          title="拖拽调整右栏宽度，双击重置"
          onMouseDown={() => startResize("right")}
          onDoubleClick={() => setRightWidth(DEFAULT_RIGHT_WIDTH)}
          className="hidden lg:block w-1 shrink-0 cursor-col-resize bg-border-subtle hover:bg-gold/50 transition-colors"
        />

        {/* ── 右栏: Multi-Agent 控制台与创作工坊 ── */}
        <div
          style={{ "--right-w": `${rightWidth}px` } as CSSProperties}
          className={`${
            mobilePane === "inspector" ? "flex w-full" : "hidden"
          } h-full min-h-0 shrink-0 overflow-hidden lg:flex lg:w-[var(--right-w)]`}
        >
          <ProductionInspector
            currentProject={currentProject}
            currentStepIndex={currentStepIndex}
            isAgentRunning={isAgentRunning}
            agentAutoMode={agentAutoMode}
            onToggleAutoMode={setAgentAutoMode}
            onStartAgent={() => void handleStartMultiAgent(agentAutoMode)}
            agentMessages={agentMessages}
            breakpoint={breakpoint}
            blackboard={blackboard}
            onApproveBreakpoint={handleApproveBreakpoint}
            onGenerateScript={handleScriptGenerate}
          />
        </div>
      </div>

      <BatchImportDialog
        open={showImport}
        onClose={() => setShowImport(false)}
      />
    </div>
  );
}
