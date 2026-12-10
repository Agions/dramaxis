/**
 * soli-lume v1.4.0 · 单视频 6-Agent 闭环端到端测试 (E2E)
 *
 * 完整覆盖真实创作闭环链路：
 * 新建空白工程 → 导入本地原片 → 生成第一人称独白脚本 → 启动 Multi-Agent DAG
 * → HITL 断点拦截与批准恢复 → 黑板产物水合分镜/配音/字幕 → 800ms 防抖保存至 Project.settings.workshop
 * → Tauri v2 Channel 流式成片压制渲染
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useProjectStore, useWorkshopStore } from "@soli-lume/core";
import {
  agentIpc,
  assetsIpc,
  exportIpc,
  projectIpc,
  scriptIpc,
  type AgentContext,
  type Blackboard,
  type Project,
} from "@soli-lume/ipc";
import { useProductionSession } from "./session";
import { useExportController } from "./export";

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
  save: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock("@soli-lume/ipc", async () => {
  const actual =
    await vi.importActual<Record<string, unknown>>("@soli-lume/ipc");
  return {
    ...actual,
    projectIpc: {
      listRecent: vi.fn(),
      createBlank: vi.fn(),
      load: vi.fn(),
      save: vi.fn().mockResolvedValue(undefined),
      addMedia: vi.fn(),
      undo: vi.fn(),
      redo: vi.fn(),
    },
    assetsIpc: {
      metadata: vi.fn(),
      thumbnail: vi.fn(),
      authorizePath: vi.fn().mockResolvedValue("/tmp/final_douyin.mp4"),
    },
    scriptIpc: {
      generate: vi.fn(),
    },
    agentIpc: {
      start: vi.fn(),
      runDag: vi.fn(),
      resumeBreakpoint: vi.fn(),
      getContext: vi.fn(),
      getBlackboard: vi.fn(),
      rollbackScript: vi.fn(),
      pauseWorkflow: vi.fn(),
      setHitlGate: vi.fn(),
      applyEdlPatch: vi.fn(),
      getDagSnapshot: vi.fn(),
      listCheckpoints: vi.fn(),
      rollbackToCheckpoint: vi.fn(),
    },
    exportIpc: {
      renderVideo: vi.fn(),
      capcutDraft: vi.fn(),
      batchFission: vi.fn(),
      getDedupPreset: vi.fn(),
      evaluatePreflight: vi.fn(),
      openFolder: vi.fn(),
      launchJianying: vi.fn(),
      fcpxml: vi.fn(),
      exportPack: vi.fn(),
      importPack: vi.fn(),
    },
  };
});

function createBlankProject(): Project {
  return {
    id: "proj-e2e-001",
    name: "单视频闭环工程",
    created_at: "2026-12-04T00:00:00Z",
    updated_at: "2026-12-04T00:00:00Z",
    version: "1.3.0",
    settings: {
      resolution: "1080x1920",
      fps: 30,
      bitrate: "8000k",
      container: "mp4",
      codec: "libx264",
      four_strategy: "single",
      workshop: null,
    },
    media_files: [],
    timeline: { tracks: [] },
    scripts: [],
    exports: [],
  };
}

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

describe("单视频 6-Agent 闭环端到端测试", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useProjectStore.getState().clear();
    useWorkshopStore.getState().resetAllDirty();
    useWorkshopStore.setState({
      hydratedProjectId: null,
      sceneCuts: [],
      scriptText: "",
      voiceAudioPath: null,
      voiceDuration: 0,
      subtitleSegments: [],
    });
  });

  it("完整走通 空白工程 -> 导入原片 -> 脚本 -> 6-Agent HITL -> 自动落盘 -> Channel 压制导出", async () => {
    const blank = createBlankProject();
    const withMedia: Project = {
      ...blank,
      media_files: [
        {
          path: "/media/ep01.mp4",
          duration_seconds: 90,
          resolution: "1080x1920",
          codec: "h264",
          file_size_bytes: 24_000_000,
          import_time: "2026-12-04T00:00:00Z",
        },
      ],
    };

    vi.mocked(projectIpc.listRecent).mockResolvedValue([]);
    vi.mocked(projectIpc.createBlank).mockResolvedValue({
      path: "/tmp/proj-e2e-001.soli-lume",
      project: blank,
    });
    vi.mocked(openDialog).mockResolvedValueOnce(["/media/ep01.mp4"]);
    vi.mocked(assetsIpc.metadata).mockResolvedValue({
      durationSeconds: 90,
      width: 1080,
      height: 1920,
      videoCodec: "h264",
      sizeBytes: 24_000_000,
    });
    vi.mocked(assetsIpc.thumbnail).mockResolvedValue({
      source: "/media/ep01.mp4",
      thumbnailPath: "/tmp/thumb.jpg",
      width: 320,
      height: 180,
    });
    vi.mocked(projectIpc.addMedia).mockResolvedValue(withMedia);
    vi.mocked(scriptIpc.generate).mockResolvedValue({
      text: "开篇三秒直击反转真相！",
      wordCount: 11,
      estimatedDurationSec: 4.5,
    });

    const partialBoard: Blackboard = {
      sessionId: "sess-e2e",
      createdAt: 1700000000,
      visualBrief: {
        totalDurationSec: 90.0,
        sceneCutsSec: [12.5, 38.0, 72.0],
        keyframePaths: ["/tmp/kf1.jpg"],
        visualSummary: "高冲突开场",
        shots: [],
      },
      audioBrief: null,
      scriptVersions: [
        {
          version: 1,
          authorAgent: "screenwriter",
          promptUsed: "爆款解说",
          text: "三秒高能开场，主角身份彻底曝光！",
          hookType: "悬念逆转",
          hookText: "开头留白",
          estimatedRetention: 92.0,
          critiqueFeedback: null,
          critiqueSuggestions: [],
          createdAt: 1000,
        },
      ],
      activeScriptIndex: 0,
      voiceArtifact: null,
      timelineArtifact: null,
      qualityReport: null,
    };

    const completedBoard: Blackboard = {
      ...partialBoard,
      voiceArtifact: {
        audioPath: "/tmp/voice_e2e.mp3",
        durationSeconds: 6.2,
        sampleRate: 44100,
        provider: "edge",
        voiceId: "zh-CN-YunxiNeural",
      },
      qualityReport: {
        hookScore: 95,
        syncToleranceMs: 25,
        pacingScore: 92,
        compliancePassed: true,
        overallScore: 94,
        suggestions: [],
      },
    };

    vi.mocked(agentIpc.start).mockResolvedValue({
      session_id: "sess-e2e",
      project: withMedia,
      status: "idle",
      current_role: "director",
      auto_mode: false,
      messages: [],
      memory: {},
      blackboard: partialBoard,
    } as AgentContext);
    vi.mocked(agentIpc.runDag).mockResolvedValue({
      agent: "screenwriter",
      step_title: "剧本审核",
      content: "请审核独白脚本",
      options: ["批准定稿", "打回重拟"],
    });
    vi.mocked(agentIpc.getBlackboard)
      .mockResolvedValueOnce(partialBoard)
      .mockResolvedValue(completedBoard);
    vi.mocked(agentIpc.getContext).mockResolvedValue({
      session_id: "sess-e2e",
      project: withMedia,
      status: "completed",
      current_role: "director",
      auto_mode: false,
      messages: [],
      memory: {},
      blackboard: completedBoard,
    } as AgentContext);
    vi.mocked(agentIpc.resumeBreakpoint).mockResolvedValue(null);

    vi.mocked(exportIpc.renderVideo).mockImplementation(
      async (_params, onProgress) => {
        onProgress?.({
          percent: 55,
          timeSeconds: 3.4,
          phase: "rendering",
        });
        onProgress?.({
          percent: 100,
          timeSeconds: 6.2,
          phase: "completed",
        });
        return {
          outputPath: "/tmp/final_douyin.mp4",
          durationSeconds: 6.2,
          sizeBytes: 4_800_000,
        };
      },
    );

    const wrapper = makeWrapper();
    const { result } = renderHook(
      () => {
        const session = useProductionSession();
        const exporter = useExportController({
          currentProject: session.currentProject,
          antiDupZoom: 1.03,
          enableAmbientBlur: true,
          onAntiDupZoomChange: vi.fn(),
          onEnableAmbientBlurChange: vi.fn(),
          sceneCuts: useWorkshopStore((s) => s.sceneCuts),
          voiceAudioPath: useWorkshopStore((s) => s.voiceAudioPath),
          voiceDuration: useWorkshopStore((s) => s.voiceDuration),
          subtitles: useWorkshopStore((s) => s.subtitleSegments),
        });
        return { session, exporter };
      },
      { wrapper },
    );

    // 1. 冷启动自动创建空白工程
    await waitFor(() => {
      expect(result.current.session.currentProject?.project.id).toBe(
        "proj-e2e-001",
      );
    });

    // 2. 导入原片（经由 openDialog + projectIpc.addMedia 写入工程）
    await act(async () => {
      await result.current.session.handleDirectImportVideo();
    });
    expect(result.current.session.hasUploadedVideo).toBe(true);
    expect(result.current.session.mediaPath).toBe("/media/ep01.mp4");

    // 3. 触发单视频剧本生成
    await act(async () => {
      await result.current.session.handleScriptGenerate();
    });
    expect(useWorkshopStore.getState().scriptText).toBe(
      "开篇三秒直击反转真相！",
    );

    // 4. 启动 Multi-Agent 并在 HITL 断点暂停，批准后回填黑板最终产物
    await act(async () => {
      await result.current.session.handleStartMultiAgent();
    });
    expect(result.current.session.breakpoint?.step_title).toBe("剧本审核");

    await act(async () => {
      await result.current.session.handleApproveBreakpoint(true);
    });
    expect(useWorkshopStore.getState().voiceAudioPath).toBe(
      "/tmp/voice_e2e.mp3",
    );
    expect(useWorkshopStore.getState().sceneCuts.length).toBe(3);

    // 5. 等待 800ms 防抖自动落盘触发 projectIpc.save，验证 WorkshopPersistedState 已持久化
    await waitFor(
      () => {
        expect(projectIpc.save).toHaveBeenCalledWith(
          "/tmp/proj-e2e-001.soli-lume",
          expect.objectContaining({
            settings: expect.objectContaining({
              workshop: expect.objectContaining({
                voiceAudioPath: "/tmp/voice_e2e.mp3",
                scriptText: "三秒高能开场，主角身份彻底曝光！",
              }),
            }),
          }),
        );
      },
      { timeout: 2500 },
    );

    // 6. Tauri v2 Channel 流式压制导出
    await act(async () => {
      await result.current.exporter.handleRenderVideo("抖音 / TikTok (9:16)");
    });
    expect(result.current.exporter.renderedVideoPath).toBe(
      "/tmp/final_douyin.mp4",
    );
    expect(result.current.exporter.renderProgress).toBe(100);
    expect(assetsIpc.authorizePath).toHaveBeenCalledWith(
      "/tmp/final_douyin.mp4",
    );
  });
});
