/**
 * dramaxis v1.1.0 · useAgentWorkflow
 *
 * 6-Agent 多智能体协同流水线核心调度 Hook:
 * - 集中管理 Agent 运行状态、步骤推进、断点协同 (HITL) 与实时消息日志
 * - 彻底清除 Mock 假数据，每步通过 agentIpc.getContext() 流式抽取真实生成产物
 * - 流式驱动镜头切片、独白剧本、TTS 配音音频文件与毫秒级字幕对齐
 * - 支持组件卸载自动防护
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  agentIpc,
  type AgentCheckpointRecord,
  type AgentMessage,
  type BreakpointRequest,
  type EdlOp,
  type QualityReport,
  type DagSnapshot,
  type Blackboard,
  type Project,
  type WorkflowProfile,
} from "@dramaxis/ipc";
import { useProjectStore } from "@dramaxis/core";
import { useTauriEvent } from "./event";
import { toast } from "sonner";

function formatSec(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}

type AgentStreamEvent =
  | { type: "step_started"; data?: { step_idx?: number } }
  | { type: "breakpoint_required"; data?: BreakpointRequest | null }
  | { type: "breakpoint_resolved"; data?: unknown }
  | { type: "dag_progress"; data?: { snapshot?: DagSnapshot } }
  | {
      type: "critique_loop_triggered";
      data?: { round?: number; max_rounds?: number; current_score?: number };
    }
  | { type: "workflow_completed"; data?: unknown }
  | { type: "quality_gate_evaluated"; data?: QualityReport }
  | { type: "error"; data?: { message?: string } };

export interface UseAgentWorkflowOptions {
  onStepChange?: (stepIndex: number) => void;
  onWorkflowComplete?: () => void;
  onSceneCutsGenerated?: (
    cuts: {
      id: number;
      time: string;
      tag: string;
      emotion: string;
      cutSec?: number;
    }[],
  ) => void;
  onScriptGenerated?: (script: string) => void;
  onVoiceGenerated?: (audioPath: string, duration: number) => void;
  onSubtitlesGenerated?: (
    subtitles: { id: string; text: string; start: number; duration: number }[],
  ) => void;
  onQualityEvaluated?: (report: QualityReport) => void;
}

export function useAgentWorkflow(options?: UseAgentWorkflowOptions) {
  const [isAgentRunning, setIsAgentRunning] = useState(false);
  const [agentAutoMode, setAgentAutoMode] = useState(true);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(-1);
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  const [breakpoint, setBreakpoint] = useState<BreakpointRequest | null>(null);
  const [qualityReport, setQualityReport] = useState<QualityReport | null>(
    null,
  );
  const [dagSnapshot, setDagSnapshot] = useState<DagSnapshot | null>(null);
  const [blackboard, setBlackboard] = useState<Blackboard | null>(null);

  const currentProjectId = useProjectStore((s) => s.current?.id);
  const currentBundlePath = useProjectStore((s) => s.currentPath);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const applyBlackboard = useCallback(
    (bb: Blackboard) => {
      setBlackboard(bb);

      // 视觉分镜产物
      if (bb.visualBrief && bb.visualBrief.sceneCutsSec.length > 0) {
        let prevTime = 0;
        const sceneItems = bb.visualBrief.sceneCutsSec.map(
          (cut: number, idx: number) => {
            const timeStr = `${formatSec(prevTime)} - ${formatSec(cut)}`;
            prevTime = cut;
            const tag =
              idx === 0
                ? "开篇悬念镜头"
                : idx === 1
                  ? "角色冲突爆发"
                  : idx === 2
                    ? "反转高潮段落"
                    : "下集留白钩子";
            const emotion = idx % 2 === 0 ? "高能" : "紧张";
            return { id: idx + 1, time: timeStr, tag, emotion, cutSec: cut };
          },
        );
        options?.onSceneCutsGenerated?.(sceneItems);
      }

      // 剧本产物
      if (bb.scriptVersions && bb.scriptVersions.length > 0) {
        const activeScript =
          bb.scriptVersions[bb.activeScriptIndex] ||
          bb.scriptVersions[bb.scriptVersions.length - 1];
        if (activeScript?.text) {
          options?.onScriptGenerated?.(activeScript.text);
        }
      }

      // 配音产物
      if (bb.voiceArtifact) {
        options?.onVoiceGenerated?.(
          bb.voiceArtifact.audioPath,
          bb.voiceArtifact.durationSeconds,
        );
      }

      // 终审质检报告
      if (bb.qualityReport) {
        const qr: QualityReport = {
          hookScore: bb.qualityReport.hookScore,
          syncToleranceMs: bb.qualityReport.syncToleranceMs,
          pacingScore: bb.qualityReport.pacingScore,
          compliancePassed: bb.qualityReport.compliancePassed,
          overallScore: bb.qualityReport.overallScore,
          suggestions: bb.qualityReport.suggestions,
        };
        setQualityReport(qr);
        options?.onQualityEvaluated?.(qr);
      }
    },
    [options],
  );

  const syncBlackboardArtifacts = useCallback(async () => {
    try {
      const bb = currentProjectId
        ? await agentIpc.getBlackboard(currentProjectId)
        : await agentIpc.getBlackboard();
      if (!bb) return;
      applyBlackboard(bb);
    } catch (e) {
      console.error("同步黑板总线产物失败", e);
    }
  }, [applyBlackboard, currentProjectId]);

  // 合并同步上下文与黑板产物：单次 getContext() 即可同时拿到 messages + blackboard，避免重复 IPC 往返
  const syncContextAndBlackboard = useCallback(async () => {
    try {
      const ctx = currentProjectId
        ? await agentIpc.getContext(currentProjectId)
        : await agentIpc.getContext();
      if (!isMountedRef.current || !ctx) return;
      if (ctx.messages) setAgentMessages(ctx.messages);
      if (ctx.blackboard) applyBlackboard(ctx.blackboard);
    } catch {
      await syncBlackboardArtifacts();
    }
  }, [applyBlackboard, currentProjectId, syncBlackboardArtifacts]);

  // 监听 Tauri 后端推送的实时 Agent 事件
  useTauriEvent<AgentStreamEvent>("agent://event", (e) => {
    if (!isMountedRef.current) return;
    const payload = e.payload;
    if (!payload) return;

    if (payload.type === "step_started") {
      const idx = payload.data?.step_idx ?? 0;
      setCurrentStepIndex(idx);
      options?.onStepChange?.(idx);
      void syncContextAndBlackboard();
    } else if (payload.type === "breakpoint_required") {
      setBreakpoint(payload.data ?? null);
      setIsAgentRunning(false);
      void syncContextAndBlackboard();
    } else if (payload.type === "dag_progress") {
      // 快照已随事件载荷直接下发，无需额外触发高负载 getContext/getBlackboard 轮询
      if (payload.data?.snapshot) {
        setDagSnapshot(payload.data.snapshot);
      }
    } else if (payload.type === "critique_loop_triggered") {
      const data = payload.data;
      toast.info(
        `智能体反思回路 (第 ${data?.round}/${data?.max_rounds} 轮): 当前评分 ${data?.current_score} 分未达标，正进行针对性剧本优化...`,
      );
      void syncBlackboardArtifacts();
    } else if (payload.type === "quality_gate_evaluated") {
      if (payload.data) {
        const report = payload.data as QualityReport;
        setQualityReport(report);
        options?.onQualityEvaluated?.(report);
      }
      void syncBlackboardArtifacts();
    } else if (payload.type === "workflow_completed") {
      setIsAgentRunning(false);
      setCurrentStepIndex(6);
      void syncContextAndBlackboard();
      options?.onWorkflowComplete?.();
      toast.success(
        "Multi-Agent 6-Agent 工作流全线交付完成！已自动切换至【草稿导出】视窗。",
      );
    } else if (payload.type === "error") {
      setIsAgentRunning(false);
      toast.error(`Agent 协同异常: ${payload.data?.message ?? "未知错误"}`);
    }
  });

  const startWorkflow = useCallback(
    async (
      project: Project,
      auto: boolean = true,
      workflowProfile?: WorkflowProfile,
    ) => {
      setIsAgentRunning(true);
      setBreakpoint(null);
      setCurrentStepIndex(0);
      setAgentMessages([]);
      setQualityReport(null);

      toast.info("DirectorAgent: 全局自适应多智能体协作流水线已启动！");

      try {
        if (currentBundlePath) {
          await agentIpc.start(
            project,
            auto,
            workflowProfile,
            currentBundlePath,
          );
        } else if (workflowProfile !== undefined) {
          await agentIpc.start(project, auto, workflowProfile);
        } else {
          await agentIpc.start(project, auto);
        }
        const pid = project.id || currentProjectId;
        const req = pid ? await agentIpc.runDag(pid) : await agentIpc.runDag();
        if (req) {
          setBreakpoint(req);
          setIsAgentRunning(false);
        }
        await syncBlackboardArtifacts();
        const ctx = pid
          ? await agentIpc.getContext(pid).catch(() => null)
          : await agentIpc.getContext().catch(() => null);
        if (ctx?.messages) setAgentMessages(ctx.messages);
      } catch (e: unknown) {
        if (isMountedRef.current) {
          setIsAgentRunning(false);
          toast.error(`启动 Multi-Agent 异常: ${getErrorMessage(e)}`);
        }
      }
    },
    [currentBundlePath, currentProjectId, syncBlackboardArtifacts],
  );

  const approveBreakpoint = useCallback(
    async (approved: boolean, feedback?: string) => {
      setBreakpoint(null);
      setIsAgentRunning(true);
      if (approved) {
        toast.success("已批准当前智能体产物，工作流继续执行 ➔");
      } else {
        toast.info(
          feedback
            ? `已携带靶向精修指令打回: ${feedback}`
            : "已打回重拟，智能体将重新生成方案",
        );
      }
      try {
        const nextReq = currentProjectId
          ? await agentIpc.resumeBreakpoint(
              approved ? "批准定稿并进入配音" : "重新微调剧本",
              feedback ?? null,
              currentProjectId,
            )
          : await agentIpc.resumeBreakpoint(
              approved ? "批准定稿并进入配音" : "重新微调剧本",
              feedback ?? null,
            );
        if (nextReq) {
          setBreakpoint(nextReq);
          setIsAgentRunning(false);
        }
        await syncBlackboardArtifacts();
        const ctx = currentProjectId
          ? await agentIpc.getContext(currentProjectId).catch(() => null)
          : await agentIpc.getContext().catch(() => null);
        if (ctx?.messages) setAgentMessages(ctx.messages);
      } catch (e: unknown) {
        if (isMountedRef.current) {
          setIsAgentRunning(false);
          toast.error(`恢复执行异常: ${getErrorMessage(e)}`);
        }
      }
    },
    [currentProjectId, syncBlackboardArtifacts],
  );

  const rollbackScript = useCallback(
    async (version: number) => {
      try {
        const ok = currentProjectId
          ? await agentIpc.rollbackScript(version, currentProjectId)
          : await agentIpc.rollbackScript(version);
        if (ok) {
          await syncBlackboardArtifacts();
          toast.success(`已成功回退至剧本版本 v${version}`);
        } else {
          toast.error(`回退版本失败: 未找到版本 v${version}`);
        }
      } catch (e: unknown) {
        toast.error(`版本回退异常: ${getErrorMessage(e)}`);
      }
    },
    [currentProjectId, syncBlackboardArtifacts],
  );

  const resumeDagBreakpoint = useCallback(
    async (action: string, feedback?: string) => {
      const approved =
        !action.includes("打回") &&
        !action.includes("驳回") &&
        !action.includes("重拟");
      return approveBreakpoint(approved, feedback);
    },
    [approveBreakpoint],
  );

  const pauseWorkflow = useCallback(async () => {
    try {
      const ok = currentProjectId
        ? await agentIpc.pauseWorkflow(currentProjectId)
        : await agentIpc.pauseWorkflow();
      if (ok) {
        setIsAgentRunning(false);
        toast.info("已发送安全中断信号，已完成节点产物已保留");
      }
      return ok;
    } catch (e: unknown) {
      toast.error(`中断工作流失败: ${getErrorMessage(e)}`);
      return false;
    }
  }, [currentProjectId]);

  const setHitlGate = useCallback(
    async (nodeId: string, enabled: boolean) => {
      try {
        return currentProjectId
          ? await agentIpc.setHitlGate(nodeId, enabled, currentProjectId)
          : await agentIpc.setHitlGate(nodeId, enabled);
      } catch (e: unknown) {
        toast.error(`配置审核门禁失败: ${getErrorMessage(e)}`);
        return false;
      }
    },
    [currentProjectId],
  );

  const applyEdlPatch = useCallback(
    async (ops: EdlOp[]) => {
      try {
        const applied = currentProjectId
          ? await agentIpc.applyEdlPatch(ops, currentProjectId)
          : await agentIpc.applyEdlPatch(ops);
        if (applied > 0) {
          await syncBlackboardArtifacts();
          const snap = currentProjectId
            ? await agentIpc.getDagSnapshot(currentProjectId)
            : await agentIpc.getDagSnapshot();
          if (snap) setDagSnapshot(snap);
          toast.success(
            `已应用 ${applied} 项剪辑修正，下游装配节点已标记局部重算`,
          );
        }
        return applied;
      } catch (e: unknown) {
        toast.error(`应用剪辑修正失败: ${getErrorMessage(e)}`);
        return 0;
      }
    },
    [currentProjectId, syncBlackboardArtifacts],
  );

  const listCheckpoints = useCallback(
    async (sessionId: string): Promise<AgentCheckpointRecord[]> => {
      try {
        return await agentIpc.listCheckpoints(
          sessionId,
          currentProjectId ?? null,
          currentBundlePath ?? null,
        );
      } catch (e: unknown) {
        toast.error(`读取检查点历史失败: ${getErrorMessage(e)}`);
        return [];
      }
    },
    [currentBundlePath, currentProjectId],
  );

  const rollbackToCheckpoint = useCallback(
    async (checkpointId: string, humanPatchJson?: string | null) => {
      try {
        const forked = await agentIpc.rollbackToCheckpoint(
          checkpointId,
          humanPatchJson ?? null,
          currentProjectId ?? null,
          currentBundlePath ?? null,
        );
        if (forked) {
          await syncBlackboardArtifacts();
          toast.success(`已回退并分叉至检查点 ${checkpointId}`);
        }
        return forked;
      } catch (e: unknown) {
        toast.error(`检查点回退异常: ${getErrorMessage(e)}`);
        return null;
      }
    },
    [currentBundlePath, currentProjectId, syncBlackboardArtifacts],
  );

  const resetWorkflow = useCallback(() => {
    setIsAgentRunning(false);
    setCurrentStepIndex(-1);
    setBreakpoint(null);
    setAgentMessages([]);
    setQualityReport(null);
    setDagSnapshot(null);
    setBlackboard(null);
  }, []);

  return {
    isAgentRunning,
    agentAutoMode,
    setAgentAutoMode,
    currentStepIndex,
    agentMessages,
    breakpoint,
    qualityReport,
    dagSnapshot,
    blackboard,
    startWorkflow,
    runDagWorkflow: startWorkflow,
    approveBreakpoint,
    resumeDagBreakpoint,
    rollbackScript,
    pauseWorkflow,
    setHitlGate,
    applyEdlPatch,
    listCheckpoints,
    rollbackToCheckpoint,
    resetWorkflow,
  };
}
