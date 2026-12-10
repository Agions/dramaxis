/**
 * soli-lume v1.4.0 · 生产工作台左侧机架与切片栏 (ProductionLeftSidebar)
 *
 * 核心升级:
 * - 分区独立滚动 (DAG 拓扑区 max-h-[56%] + Scene-RAG 切片区 flex-1 min-h-[160px])，彻底解决内容溢出裁切
 * - 统一 1.8px Studio 矢量图标 + 实时执行进度条 + 等宽耗时指标
 * - 动态绑定 3 档 Multi-Agent 工作流模板与后端 DagSnapshot 1:1 映射
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import { memo, useMemo, useState, type ComponentType } from "react";
import { SceneCutsList } from "@components/prod/cuts";
import { usePlaybackStore, useWorkshopStore } from "@soli-lume/core";
import {
  IconClapper,
  IconFilm,
  IconLayers,
  IconMic,
  IconScissors,
  IconScript,
  IconSearch,
  IconSparkles,
  IconSplit,
  IconWave,
  type IconProps,
} from "@soli-lume/ui";
import type {
  AgentRole,
  DagNodeStatus,
  DagSnapshot,
  WorkflowProfile,
} from "@soli-lume/ipc";

interface SidebarDagNode {
  id: string;
  name: string;
  role: AgentRole;
  desc: string;
  isHitl?: boolean;
}

const PROFILE_TEMPLATES: Record<WorkflowProfile, SidebarDagNode[]> = {
  standard_drama: [
    {
      id: "director_plan",
      name: "总控导演",
      role: "director",
      desc: "统筹策划与任务派发",
    },
    {
      id: "visual_analysis",
      name: "视觉分析",
      role: "visual_critic",
      desc: "场景突变硬切与关键帧萃取",
    },
    {
      id: "dialogue_probe",
      name: "音频分析",
      role: "sound_engineer",
      desc: "原片对白与情绪节奏探测",
    },
    {
      id: "screenwriter_draft",
      name: "金牌编剧",
      role: "screenwriter",
      desc: "第一人称爆款独白撰写",
    },
    {
      id: "critic_review",
      name: "剧本质检",
      role: "quality_reviewer",
      desc: "节奏密度与前3秒评审闭环",
    },
    {
      id: "hitl_approval",
      name: "人机协同",
      role: "director",
      desc: "剧本精修与终版确认 (HITL)",
      isHitl: true,
    },
    {
      id: "voice_synthesis",
      name: "配音师",
      role: "voice_artist",
      desc: "48kHz 影视广播级人声合成",
    },
    {
      id: "timeline_compose",
      name: "调音剪辑",
      role: "sound_engineer",
      desc: "5 轨毫秒级磁吸与避让",
    },
    {
      id: "quality_gate",
      name: "终审守门",
      role: "quality_reviewer",
      desc: "视听合规与草稿质检验收",
    },
  ],
  fast_commentary: [
    {
      id: "director_plan",
      name: "总控导演",
      role: "director",
      desc: "极速解说策划与任务派发",
    },
    {
      id: "visual_analysis",
      name: "视觉分析",
      role: "visual_critic",
      desc: "高光关键帧快速萃取",
    },
    {
      id: "screenwriter_draft",
      name: "金牌编剧",
      role: "screenwriter",
      desc: "短剧快节奏解说文案",
    },
    {
      id: "hitl_approval",
      name: "人机协同",
      role: "director",
      desc: "解说文案确认 (HITL)",
      isHitl: true,
    },
    {
      id: "voice_synthesis",
      name: "配音师",
      role: "voice_artist",
      desc: "极速拟真语音合成",
    },
    {
      id: "timeline_compose",
      name: "混音剪辑",
      role: "sound_engineer",
      desc: "音画磁吸与动态字幕对齐",
    },
    {
      id: "quality_gate",
      name: "终审守门",
      role: "quality_reviewer",
      desc: "交付合规审查",
    },
  ],
  pure_broll_montage: [
    {
      id: "director_plan",
      name: "总控导演",
      role: "director",
      desc: "高光混剪结构规划",
    },
    {
      id: "visual_analysis",
      name: "视觉分析",
      role: "visual_critic",
      desc: "情绪卡点与硬切点识别",
    },
    {
      id: "timeline_compose",
      name: "混音剪辑",
      role: "sound_engineer",
      desc: "视听节奏对齐与 B-roll 卡点",
    },
    {
      id: "quality_gate",
      name: "终审守门",
      role: "quality_reviewer",
      desc: "混剪成片质量验收",
    },
  ],
  deterministic_linear: [
    {
      id: "director_plan",
      name: "总控导演",
      role: "director",
      desc: "确定性单向工业流水线规划",
    },
    {
      id: "visual_analysis",
      name: "视觉分析",
      role: "visual_critic",
      desc: "镜头硬切与画面特征抽取",
    },
    {
      id: "screenwriter_draft",
      name: "金牌编剧",
      role: "screenwriter",
      desc: "结构化台词解说脚本生成",
    },
    {
      id: "voice_synthesis",
      name: "配音师",
      role: "voice_artist",
      desc: "高拟真旁白人声合成",
    },
    {
      id: "timeline_compose",
      name: "混音剪辑",
      role: "sound_engineer",
      desc: "音画磁吸与智能花字字幕排布",
    },
    {
      id: "quality_gate",
      name: "终审守门",
      role: "quality_reviewer",
      desc: "母带规格与消重指数质检验收",
    },
  ],
};

function resolveNodeIcon(
  id: string,
  role: AgentRole,
  isHitl?: boolean,
): ComponentType<IconProps> {
  if (isHitl || id.includes("hitl")) return IconSplit;
  if (id === "dialogue_probe") return IconWave;
  switch (role) {
    case "director":
      return IconClapper;
    case "visual_critic":
      return IconFilm;
    case "screenwriter":
      return IconScript;
    case "rough_cut_editor":
      return IconScissors;
    case "voice_artist":
      return IconMic;
    case "sound_engineer":
      return IconLayers;
    case "quality_reviewer":
      return id === "quality_gate" ? IconSparkles : IconSearch;
  }
}

export interface ProductionLeftSidebarProps {
  currentStepIndex: number;
  mediaPath?: string | null;
  workflowProfile?: WorkflowProfile;
  dagSnapshot?: DagSnapshot | null;
  isAgentRunning?: boolean;
}

export const ProductionLeftSidebar = memo(function ProductionLeftSidebar({
  currentStepIndex,
  mediaPath,
  workflowProfile = "standard_drama",
  dagSnapshot = null,
  isAgentRunning = false,
}: ProductionLeftSidebarProps) {
  const [viewMode, setViewMode] = useState<"list" | "graph">("list");
  const sceneCuts = useWorkshopStore((s) => s.sceneCuts);
  const setSceneCuts = useWorkshopStore((s) => s.setSceneCuts);
  const markDirty = useWorkshopStore((s) => s.markDirty);
  const seek = usePlaybackStore((s) => s.seek);

  // 1. 解析当前拓扑节点
  const activeNodes = useMemo(() => {
    if (dagSnapshot && dagSnapshot.nodes && dagSnapshot.nodes.length > 0) {
      return dagSnapshot.nodes.map((n) => {
        const cleanName = n.name.includes(" ")
          ? n.name.replace(/^[^\s]+\s*/, "")
          : n.name;
        return {
          id: n.id,
          name: cleanName,
          role: n.role,
          desc: n.summary || `Agent: ${n.role}`,
          status: n.status,
          durationMs: n.durationMs,
          isHitl: n.id.includes("hitl"),
        };
      });
    }

    const template =
      PROFILE_TEMPLATES[workflowProfile] || PROFILE_TEMPLATES.standard_drama;
    return template.map((t, idx) => {
      let status: DagNodeStatus = "pending";
      if (currentStepIndex === idx) {
        status = "running";
      } else if (currentStepIndex > idx) {
        status = "completed";
      }
      return {
        ...t,
        status,
        durationMs: 0,
      };
    });
  }, [dagSnapshot, workflowProfile, currentStepIndex]);

  // 2. 状态文案与进度百分比
  const completedCount = dagSnapshot
    ? dagSnapshot.completedNodes
    : activeNodes.filter((n) => n.status === "completed").length;
  const totalCount = activeNodes.length;
  const progressPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <aside className="flex h-full flex-col border-r border-border bg-surface/95 p-3 gap-2.5 overflow-hidden">
      {/* ── 1. DAG 拓扑节点机架 (独立滚动区，为下方切片栏保留充足空间) ── */}
      <div className="flex flex-col min-h-0 max-h-[56%] gap-2">
        {/* 第一行：标题与运行状态徽章 */}
        <div className="flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-bold tracking-tight text-text-secondary tabular-nums truncate">
            DAG 流水线 ({completedCount}/{totalCount})
          </span>
          <span
            className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-tight ${
              dagSnapshot?.inCritiqueLoop
                ? "border-amber/40 bg-amber-muted text-amber"
                : isAgentRunning
                  ? "border-ai/40 bg-ai-muted text-ai"
                  : "border-border bg-surface-elevated text-gold"
            }`}
          >
            {dagSnapshot?.inCritiqueLoop
              ? `反思自愈 #${dagSnapshot.critiqueCount}`
              : isAgentRunning
                ? "RUNNING"
                : "READY"}
          </span>
        </div>

        {/* 第二行：执行进度条 + 列表/拓扑分段开关 */}
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-bg border border-border-subtle">
            <div
              className="h-full rounded-full bg-gradient-to-r from-gold to-amber transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex shrink-0 items-center rounded-lg bg-bg border border-border p-0.5 text-[10px] font-medium">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                viewMode === "list"
                  ? "bg-surface-elevated text-gold font-semibold border border-gold/30"
                  : "border border-transparent text-text-muted hover:text-text-primary"
              }`}
              title="列表视图"
            >
              列表
            </button>
            <button
              type="button"
              onClick={() => setViewMode("graph")}
              className={`px-2 py-0.5 rounded-md transition-all cursor-pointer ${
                viewMode === "graph"
                  ? "bg-surface-elevated text-gold font-semibold border border-gold/30"
                  : "border border-transparent text-text-muted hover:text-text-primary"
              }`}
              title="动态拓扑图"
            >
              拓扑
            </button>
          </div>
        </div>

        {/* 可滚动节点内容区 */}
        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
          {viewMode === "graph" ? (
            <div className="flex flex-col gap-1 p-2 rounded-xl bg-bg border border-border">
              <div className="flex items-center justify-between text-[10px] text-text-muted pb-1.5 border-b border-border-subtle font-mono">
                <span className="text-gold font-semibold">StateGraph 拓扑</span>
                <span>
                  {dagSnapshot?.inCritiqueLoop ? "自反思回路" : "顺序/并发流"}
                </span>
              </div>
              <div className="relative flex flex-col items-center py-1">
                {activeNodes.map((node, index) => {
                  const isRunning = node.status === "running";
                  const isCompleted = node.status === "completed";
                  const isFailed = node.status === "failed";
                  const IconComp = resolveNodeIcon(
                    node.id,
                    node.role,
                    node.isHitl,
                  );

                  return (
                    <div
                      key={node.id}
                      className="w-full flex flex-col items-center"
                    >
                      <div
                        className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg border text-xs transition-all ${
                          isRunning
                            ? "border-gold/60 bg-gold-muted text-gold shadow-[0_0_10px_-2px_var(--color-gold-glow)]"
                            : isCompleted
                              ? "border-emerald-500/35 bg-emerald-500/8 text-emerald-400"
                              : isFailed
                                ? "border-rose-500/40 bg-rose-500/10 text-rose-400"
                                : "border-border bg-surface text-text-secondary"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <IconComp size={12} className="shrink-0 opacity-90" />
                          <span className="font-semibold text-[11px] truncate">
                            {node.name}
                          </span>
                          {node.isHitl && (
                            <span className="rounded bg-amber-500/15 border border-amber-500/30 px-1 text-[8px] font-mono text-amber-400 shrink-0">
                              HITL
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono shrink-0 ml-1 tabular-nums">
                          {isCompleted ? "✓" : isRunning ? "●" : "○"}
                        </div>
                      </div>
                      {index < activeNodes.length - 1 && (
                        <div className="flex flex-col items-center my-0.5">
                          <div className="w-[1px] h-2 bg-gradient-to-b from-border to-gold/45" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {activeNodes.map((node) => {
                const isRunning = node.status === "running";
                const isCompleted = node.status === "completed";
                const isFailed = node.status === "failed";
                const isSkipped = node.status === "skipped";
                const IconComp = resolveNodeIcon(
                  node.id,
                  node.role,
                  node.isHitl,
                );

                return (
                  <div
                    key={node.id}
                    className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 transition-all duration-150 ${
                      isRunning
                        ? "border-gold/50 bg-gold-muted shadow-[var(--studio-inset-highlight)]"
                        : isCompleted
                          ? "border-emerald-500/30 bg-emerald-500/5"
                          : isFailed
                            ? "border-rose-500/40 bg-rose-500/10"
                            : isSkipped
                              ? "border-border-subtle bg-bg/50 opacity-50"
                              : "border-border bg-bg/85 hover:border-border-strong"
                    }`}
                  >
                    <div
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                        isRunning
                          ? "border-gold/40 bg-surface text-gold"
                          : isCompleted
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                            : isFailed
                              ? "border-rose-500/30 bg-rose-500/10 text-rose-400"
                              : "border-border bg-surface text-text-muted"
                      }`}
                    >
                      <IconComp size={12} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-[11.5px] font-semibold text-text-primary truncate">
                            {node.name}
                          </span>
                          {node.isHitl && (
                            <span className="rounded bg-amber-500/15 border border-amber-500/30 px-1 text-[8px] font-mono text-amber-400 font-bold shrink-0">
                              HITL
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[10px] shrink-0 tabular-nums">
                          {isCompleted ? (
                            <span className="text-emerald-400 font-semibold">
                              ✓ {node.durationMs ? `${node.durationMs}ms` : ""}
                            </span>
                          ) : isRunning ? (
                            <span className="text-gold animate-pulse font-semibold">
                              ● 运行中
                            </span>
                          ) : isFailed ? (
                            <span className="text-rose-400 font-semibold">
                              ✗ 失败
                            </span>
                          ) : isSkipped ? (
                            <span className="text-text-muted">— 跳过</span>
                          ) : (
                            <span className="text-text-muted">○</span>
                          )}
                        </span>
                      </div>
                      <div className="text-[10px] text-text-muted truncate leading-tight mt-0.5">
                        {node.desc}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="h-[1px] w-full shrink-0 bg-border" />

      {/* ── 2. 场景切片列表模块 (始终可见，独立滚动) ── */}
      <div className="flex-1 min-h-[150px] flex flex-col overflow-hidden">
        <SceneCutsList
          sceneCuts={sceneCuts}
          onSetSceneCuts={(cuts) => {
            setSceneCuts(cuts);
            markDirty("timelineDirty", true);
            markDirty("exportDirty", true);
          }}
          mediaPath={mediaPath}
          onSeek={seek}
        />
      </div>
    </aside>
  );
});
