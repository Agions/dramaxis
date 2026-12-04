/**
 * dramaxis v1.4.0 · useProductionSession
 *
 * 核心生产工作台会话领域 Hook:
 * - 工程生命周期自动管理 (最近打开工程 / 空白工程自初始化)
 * - Project.settings.workshop <-> useWorkshopStore 双向 SSOT 同步 (加载回填 + 800ms 防抖自动落盘)
 * - 5 轨 SSOT 标准时间轴响应式固化 (deriveStandardTimeline)
 * - Multi-Agent 编排与人机决策中断点审批驱动
 * - 全局快捷键 (⌘Z / ⇧⌘Z 撤销重做)
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import { projectIpc, scriptIpc, type Project, type ProjectRecord } from "@dramaxis/ipc";
import { useAssets } from "@hooks/assets";
import { useAgentWorkflow } from "@hooks/agent";
import { useProject } from "@hooks/project";
import {
  useProjectStore,
  useWorkshopStore,
  usePlaybackStore,
  deriveStandardTimeline,
  type WorkshopSceneCut,
} from "@dramaxis/core";

const AUTO_SAVE_DEBOUNCE_MS = 800;

export function useProductionSession() {
  const qc = useQueryClient();
  const setCurrentRecord = useProjectStore((s) => s.setCurrentRecord);
  const storeProject = useProjectStore((s) => s.current);
  const storePath = useProjectStore((s) => s.currentPath);
  const { importFromPaths, items: mediaItems } = useAssets();
  const { undo: undoProject, redo: redoProject } = useProject();

  const [showImport, setShowImport] = useState(false);

  // 工坊领域 Store 状态
  const hydratedProjectId = useWorkshopStore((s) => s.hydratedProjectId);
  const hydrateFromProject = useWorkshopStore((s) => s.hydrateFromProject);
  const setActiveWorkshop = useWorkshopStore((s) => s.setActiveWorkshop);
  const setActiveTab = useWorkshopStore((s) => s.setActiveTab);
  const sceneCuts = useWorkshopStore((s) => s.sceneCuts);
  const setSceneCuts = useWorkshopStore((s) => s.setSceneCuts);
  const scriptText = useWorkshopStore((s) => s.scriptText);
  const setScriptText = useWorkshopStore((s) => s.setScriptText);
  const voiceEngine = useWorkshopStore((s) => s.voiceEngine);
  const voiceAudioPath = useWorkshopStore((s) => s.voiceAudioPath);
  const setVoiceAudioPath = useWorkshopStore((s) => s.setVoiceAudioPath);
  const voiceDuration = useWorkshopStore((s) => s.voiceDuration);
  const setVoiceDuration = useWorkshopStore((s) => s.setVoiceDuration);
  const subtitleSegments = useWorkshopStore((s) => s.subtitleSegments);
  const setSubtitleSegments = useWorkshopStore((s) => s.setSubtitleSegments);
  const setIsGeneratingScript = useWorkshopStore(
    (s) => s.setIsGeneratingScript,
  );
  const markDirty = useWorkshopStore((s) => s.markDirty);
  const resetAllDirty = useWorkshopStore((s) => s.resetAllDirty);

  const userPrompt = useWorkshopStore((s) => s.userPrompt);
  const scriptStyle = useWorkshopStore((s) => s.scriptStyle);
  const llmProvider = useWorkshopStore((s) => s.llmProvider);
  const workflowProfile = useWorkshopStore((s) => s.workflowProfile);
  const bgmPath = useWorkshopStore((s) => s.bgmPath);
  const bgmVolume = useWorkshopStore((s) => s.bgmVolume);
  const ambientPath = useWorkshopStore((s) => s.ambientPath);
  const ambientVolume = useWorkshopStore((s) => s.ambientVolume);
  const enableAudioDucking = useWorkshopStore((s) => s.enableAudioDucking);
  const bgmDuckingLevel = useWorkshopStore((s) => s.bgmDuckingLevel);
  const subtitleStyle = useWorkshopStore((s) => s.subtitleStyle);
  const antiDupZoom = useWorkshopStore((s) => s.antiDupZoom);
  const enableAmbientBlur = useWorkshopStore((s) => s.enableAmbientBlur);
  const dedupIntensity = useWorkshopStore((s) => s.dedupIntensity);
  const subtitleMaskMode = useWorkshopStore((s) => s.subtitleMaskMode);

  // 真实工程数据同步
  const cachedRecord = qc.getQueryData<ProjectRecord>(["current-project"]);
  const currentProject: ProjectRecord | null = useMemo(() => {
    if (storeProject && storePath) {
      return { path: storePath, project: storeProject };
    }
    return cachedRecord ?? null;
  }, [storeProject, storePath, cachedRecord]);

  const lastSavedSigRef = useRef<string>("");

  // 初始化最近打开工程或空白工程
  useEffect(() => {
    if (!currentProject) {
      void projectIpc.listRecent().then(async (recents) => {
        if (recents && recents.length > 0 && recents[0]) {
          try {
            const rec = await projectIpc.load(recents[0]);
            qc.setQueryData(["current-project"], rec);
            setCurrentRecord(rec.path, rec.project);
            hydrateFromProject(rec.project);
          } catch {
            // ignore
          }
        } else {
          try {
            const blank = await projectIpc.createBlank();
            qc.setQueryData(["current-project"], blank);
            setCurrentRecord(blank.path, blank.project);
            hydrateFromProject(blank.project);
          } catch {
            // ignore
          }
        }
      });
    }
  }, [currentProject, qc, setCurrentRecord, hydrateFromProject]);

  // 当切换工程 ID 时回填工坊持久化状态，并记录基线签名避免冷启动误写盘
  useEffect(() => {
    const proj = currentProject?.project;
    if (!proj) return;
    if (hydratedProjectId !== proj.id) {
      hydrateFromProject(proj);
      const syncedState = useWorkshopStore.getState().toWorkshopPersistedState();
      lastSavedSigRef.current = `${proj.id}::${JSON.stringify(syncedState)}`;
    }
  }, [currentProject?.project, hydratedProjectId, hydrateFromProject]);

  // 提取主视频路径与时长
  const mediaPath = useMemo(() => {
    if (
      currentProject?.project?.media_files &&
      currentProject.project.media_files.length > 0
    ) {
      return currentProject.project.media_files[0]?.path ?? null;
    }
    if (mediaItems && mediaItems.length > 0) {
      return mediaItems[0]?.path ?? null;
    }
    return null;
  }, [currentProject?.project?.media_files, mediaItems]);

  const hasUploadedVideo = Boolean(mediaPath);

  const mediaDuration = useMemo(() => {
    const dur =
      currentProject?.project?.media_files?.[0]?.duration_seconds ??
      mediaItems?.[0]?.duration_seconds;
    return typeof dur === "number" && dur > 0 ? dur : 0;
  }, [currentProject?.project?.media_files, mediaItems]);

  useEffect(() => {
    if (mediaDuration > 0) {
      usePlaybackStore.getState().setDuration(mediaDuration);
    }
  }, [mediaDuration]);

  // Multi-Agent 智能体编排工作流
  const {
    isAgentRunning,
    agentAutoMode,
    setAgentAutoMode,
    currentStepIndex,
    dagSnapshot,
    agentMessages,
    breakpoint,
    blackboard,
    startWorkflow,
    approveBreakpoint,
  } = useAgentWorkflow({
    onWorkflowComplete: () => {
      setActiveWorkshop("export");
      setActiveTab("export");
      resetAllDirty();
      toast.success("Multi-Agent 全流程生产完成，已直通矩阵交付工坊！");
    },
    onSceneCutsGenerated: (cuts) => {
      const workshopCuts: WorkshopSceneCut[] = cuts.map((c) => ({
        id: c.id,
        time: c.time,
        tag: c.tag,
        emotion: c.emotion,
        cutSec: c.cutSec,
      }));
      setSceneCuts(workshopCuts);
      markDirty("scenesDirty", false);
      markDirty("timelineDirty", true);
      markDirty("exportDirty", true);
    },
    onScriptGenerated: (script) => {
      setScriptText(script);
      markDirty("scriptDirty", false);
      markDirty("voiceDirty", true);
      markDirty("exportDirty", true);
    },
    onVoiceGenerated: (audioPath, dur) => {
      setVoiceAudioPath(audioPath);
      setVoiceDuration(dur);
      markDirty("voiceDirty", false);
      markDirty("timelineDirty", true);
      markDirty("exportDirty", true);
    },
    onSubtitlesGenerated: (subs) => {
      setSubtitleSegments(subs);
      markDirty("timelineDirty", false);
      markDirty("exportDirty", true);
    },
  });

  // 工坊状态防抖 800ms 自动落盘至 .dramaxis/project.db（同步固化 5 轨 Timeline + settings.workshop）
  const workshopSnapshotSig = useMemo(
    () =>
      JSON.stringify({
        workflowProfile,
        llmProvider,
        scriptStyle,
        userPrompt,
        scriptText,
        voiceEngine,
        voiceAudioPath,
        voiceDuration,
        bgmPath,
        bgmVolume,
        ambientPath,
        ambientVolume,
        enableAudioDucking,
        bgmDuckingLevel,
        subtitleStyle,
        antiDupZoom,
        enableAmbientBlur,
        dedupIntensity,
        subtitleMaskMode,
        sceneCuts,
        subtitleSegments,
      }),
    [
      workflowProfile,
      llmProvider,
      scriptStyle,
      userPrompt,
      scriptText,
      voiceEngine,
      voiceAudioPath,
      voiceDuration,
      bgmPath,
      bgmVolume,
      ambientPath,
      ambientVolume,
      enableAudioDucking,
      bgmDuckingLevel,
      subtitleStyle,
      antiDupZoom,
      enableAmbientBlur,
      dedupIntensity,
      subtitleMaskMode,
      sceneCuts,
      subtitleSegments,
    ],
  );

  useEffect(() => {
    const rec = currentProject;
    if (!rec?.path || !rec.project || hydratedProjectId !== rec.project.id) {
      return;
    }

    const fullSig = `${rec.project.id}::${workshopSnapshotSig}`;
    if (lastSavedSigRef.current === fullSig) {
      return;
    }

    const timer = setTimeout(() => {
      const workshopPersisted =
        useWorkshopStore.getState().toWorkshopPersistedState();
      const cutsSecs = sceneCuts
        .map((sc) => sc.cutSec)
        .filter((n): n is number => typeof n === "number");
      const activeMedia = rec.project.media_files?.[0];
      const vidDur = activeMedia?.duration_seconds ?? 60.0;
      const stdTimeline = deriveStandardTimeline({
        videoPath: activeMedia?.path,
        videoDuration: vidDur,
        sceneCuts: cutsSecs,
        voicePath: voiceAudioPath,
        voiceDuration,
        subtitles: subtitleSegments,
        bgmPath,
        ambientPath,
      });

      const nextProject: Project = {
        ...rec.project,
        timeline:
          stdTimeline.tracks.some((t) => t.clips.length > 0)
            ? stdTimeline
            : rec.project.timeline,
        settings: {
          ...rec.project.settings,
          workshop: workshopPersisted,
        },
      };

      lastSavedSigRef.current = `${rec.project.id}::${JSON.stringify(workshopPersisted)}`;
      setCurrentRecord(rec.path, nextProject);
      qc.setQueryData(["current-project"], {
        path: rec.path,
        project: nextProject,
      });
      void projectIpc.save(rec.path, nextProject).catch(() => {
        // 测试或离线临时路径静默忽略自动落盘错误
      });
    }, AUTO_SAVE_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [
    currentProject,
    hydratedProjectId,
    workshopSnapshotSig,
    sceneCuts,
    voiceAudioPath,
    voiceDuration,
    subtitleSegments,
    bgmPath,
    ambientPath,
    setCurrentRecord,
    qc,
  ]);

  const handleStartMultiAgent = useCallback(
    async (auto: boolean = true) => {
      if (!currentProject?.project) return;
      setActiveWorkshop("script");
      setActiveTab("agent");
      const currentProfile = useWorkshopStore.getState().workflowProfile;
      await startWorkflow(currentProject.project, auto, currentProfile);
    },
    [currentProject, startWorkflow, setActiveWorkshop, setActiveTab],
  );

  // 导入本地视频素材
  const handleDirectImportVideo = useCallback(async () => {
    try {
      const selected = await openDialog({
        multiple: true,
        filters: [
          {
            name: "短剧/视频素材 (Video)",
            extensions: ["mp4", "mov", "mkv", "avi", "webm"],
          },
        ],
      });
      if (selected) {
        const paths = Array.isArray(selected) ? selected : [selected];
        if (paths.length > 0) {
          const added = await importFromPaths(paths);
          if (
            added &&
            added[0]?.duration_seconds &&
            added[0].duration_seconds > 0
          ) {
            usePlaybackStore.getState().setDuration(added[0].duration_seconds);
          }
          markDirty("scenesDirty", true);
          markDirty("scriptDirty", true);
          markDirty("timelineDirty", true);
          markDirty("exportDirty", true);
          toast.success(`已导入 ${paths.length} 条视频素材至工作台`);
        }
      }
    } catch {
      toast.error("选择视频素材失败");
    }
  }, [importFromPaths, markDirty]);

  const handleApproveBreakpoint = useCallback(
    async (approved: boolean, feedback?: string) => {
      await approveBreakpoint(approved, feedback);
    },
    [approveBreakpoint],
  );

  const handleScriptGenerate = useCallback(async () => {
    setIsGeneratingScript(true);
    try {
      const activeMedia = currentProject?.project?.media_files?.[0];
      const videoDuration = activeMedia?.duration_seconds || 30.0;
      const targetWords = Math.max(40, Math.round(videoDuration * 4.3));

      const resp = await scriptIpc.generate({
        prompt: userPrompt || "短剧第一人称独白反转",
        style: scriptStyle,
        provider: llmProvider,
        apiKey: null,
        baseUrl: null,
        model: null,
        emotionDensity: null,
        wordCountTarget: targetWords,
        videoDurationSec: videoDuration,
        videoPath: mediaPath,
        hookStyle: "conflict",
        includeHook: true,
        imagesBase64: null,
      });
      setScriptText(resp.text);
      markDirty("voiceDirty", true);
      markDirty("exportDirty", true);
      toast.success(
        `ScreenwriterAgent: AI 独白脚本生成完成（精准适配 ${videoDuration.toFixed(1)}s 画面，约 ${resp.wordCount} 字）！`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`剧本文案生成失败: ${msg}`, {
        description: "请在设置中心检查大模型 API 密钥或网络连通性",
      });
    } finally {
      setIsGeneratingScript(false);
    }
  }, [
    userPrompt,
    scriptStyle,
    llmProvider,
    currentProject?.project?.media_files,
    mediaPath,
    setIsGeneratingScript,
    setScriptText,
    markDirty,
  ]);

  // 全局键盘快捷键: Undo (⌘Z) + Redo (⇧⌘Z)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInput =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        activeEl?.getAttribute("contenteditable") === "true";

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (!isInput) {
          e.preventDefault();
          if (e.shiftKey) {
            void redoProject().then(() => toast.info("已重做 (Redo)"));
          } else {
            void undoProject().then(() => toast.info("已撤销 (Undo)"));
          }
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [undoProject, redoProject]);

  return {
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
  };
}
