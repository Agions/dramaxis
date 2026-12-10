/**
 * soli-lume v1.4.0 · useExportController · 导出工坊状态与事件编排 Hook
 *
 * 从原 754 行单体 ExportStudioPanel 抽离而来：
 * - 将花字风格、BGM/环境音挂载与混音参数、8 维消重强度统一收口至 useWorkshopStore (SSOT)
 * - 负责剪映草稿 (.draft)、MP4 压制、批量母带变体、FCPXML 与 .soli-lume-pack 模板包 IPC 调度
 */

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  assetsIpc,
  exportIpc,
  type CapcutDraftResult,
  type DedupIntensity,
  type DedupOptions,
  type SoliLumePack,
  type FcpxmlOptions,
  type FissionProgressPayload,
  type PreFlightDedupReport,
  type ProjectRecord,
  type RenderProgressPayload,
} from "@soli-lume/ipc";
import { useWorkshopStore, type SubtitleStyleKind } from "@soli-lume/core";
import {
  basename,
  formatBytes,
  getErrorMessage,
  parseCutPoint,
} from "@soli-lume/utils";

export interface MasteringConfig {
  enableSpeed: boolean;
  speedRate: number;
  enableMirror: boolean;
  enableNoise: boolean;
  noiseStrength: number;
  enableFpsDrift: boolean;
  enablePitchShift: boolean;
  pitchShiftRate: number;
  enableBgmReverb: boolean;
  enableMetadataScrub: boolean;
  enableDynamicKenBurns: boolean;
  aiComplianceBadge: boolean;
}

export const DEFAULT_MASTERING_CONFIG: MasteringConfig = {
  enableSpeed: true,
  speedRate: 1.02,
  enableMirror: false,
  enableNoise: true,
  noiseStrength: 0.02,
  enableFpsDrift: true,
  enablePitchShift: true,
  pitchShiftRate: 1.015,
  enableBgmReverb: true,
  enableMetadataScrub: true,
  enableDynamicKenBurns: false,
  aiComplianceBadge: true,
};

const MASTERING_PRESETS: Partial<
  Record<
    DedupIntensity,
    { zoom: number; msg: string; patch: Partial<MasteringConfig> }
  >
> = {
  mild: {
    zoom: 1.02,
    msg: "已切换至【轻度扰动】防重模式",
    patch: {
      enableSpeed: true,
      speedRate: 1.01,
      enableMirror: false,
      enableNoise: true,
      noiseStrength: 0.01,
      enableFpsDrift: false,
      enablePitchShift: false,
      pitchShiftRate: 1.0,
      enableBgmReverb: false,
      enableMetadataScrub: true,
    },
  },
  standard: {
    zoom: 1.04,
    msg: "已切换至【工业标准】母带模式 (推荐)",
    patch: {
      enableSpeed: true,
      speedRate: 1.02,
      enableMirror: false,
      enableNoise: true,
      noiseStrength: 0.02,
      enableFpsDrift: true,
      enablePitchShift: true,
      pitchShiftRate: 1.015,
      enableBgmReverb: true,
      enableMetadataScrub: true,
    },
  },
  aggressive: {
    zoom: 1.06,
    msg: "已切换至【多渠道定制】母带微调模式",
    patch: {
      enableSpeed: true,
      speedRate: 1.035,
      enableMirror: true,
      enableNoise: true,
      noiseStrength: 0.035,
      enableFpsDrift: true,
      enablePitchShift: true,
      pitchShiftRate: 1.025,
      enableBgmReverb: true,
      enableMetadataScrub: true,
    },
  },
};

function mapSubtitlesForExport(
  subtitles: { id: string; text: string; start: number; duration: number }[],
) {
  return subtitles.map((s) => ({
    text: s.text,
    start: s.start,
    end: s.start + s.duration,
  }));
}

function extractCutPoints(
  sceneCuts: { id: number; time: string; tag: string; emotion: string }[],
): number[] {
  return sceneCuts.map((c) => parseCutPoint(c.time));
}

export interface UseExportControllerArgs {
  currentProject: ProjectRecord | null;
  antiDupZoom: number;
  onAntiDupZoomChange: (val: number) => void;
  enableAmbientBlur: boolean;
  onEnableAmbientBlurChange: (val: boolean) => void;
  voiceAudioPath?: string | null;
  voiceDuration?: number;
  subtitles?: { id: string; text: string; start: number; duration: number }[];
  sceneCuts?: { id: number; time: string; tag: string; emotion: string }[];
}

export function useExportController({
  currentProject,
  antiDupZoom,
  onAntiDupZoomChange,
  enableAmbientBlur,
  voiceAudioPath,
  voiceDuration = 0,
  subtitles = [],
  sceneCuts = [],
}: UseExportControllerArgs) {
  // SSOT 工坊共享状态 (即时联动 CinemaMonitor 并随工程自动保存)
  const subtitleStyle = useWorkshopStore((s) => s.subtitleStyle);
  const setSubtitleStyle = useWorkshopStore((s) => s.setSubtitleStyle);
  const enableAudioDucking = useWorkshopStore((s) => s.enableAudioDucking);
  const setEnableAudioDucking = useWorkshopStore((s) => s.setEnableAudioDucking);
  const ambientPath = useWorkshopStore((s) => s.ambientPath);
  const setAmbientPath = useWorkshopStore((s) => s.setAmbientPath);
  const ambientVolume = useWorkshopStore((s) => s.ambientVolume);
  const setAmbientVolume = useWorkshopStore((s) => s.setAmbientVolume);
  const bgmPath = useWorkshopStore((s) => s.bgmPath);
  const setBgmPath = useWorkshopStore((s) => s.setBgmPath);
  const bgmVolume = useWorkshopStore((s) => s.bgmVolume);
  const setBgmVolume = useWorkshopStore((s) => s.setBgmVolume);
  const bgmDuckingLevel = useWorkshopStore((s) => s.bgmDuckingLevel);
  const setBgmDuckingLevel = useWorkshopStore((s) => s.setBgmDuckingLevel);
  const dedupIntensity = useWorkshopStore((s) => s.dedupIntensity);
  const setDedupIntensity = useWorkshopStore((s) => s.setDedupIntensity);
  const subtitleMaskMode = useWorkshopStore((s) => s.subtitleMaskMode);
  const setSubtitleMaskMode = useWorkshopStore((s) => s.setSubtitleMaskMode);

  // 本地瞬态导出任务状态
  const [isExportingDraft, setIsExportingDraft] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderPhase, setRenderPhase] = useState("");
  const [activePreset, setActivePreset] = useState<string | null>(null);

  const [mastering, setMastering] = useState<MasteringConfig>(
    DEFAULT_MASTERING_CONFIG,
  );
  const patchMastering = useCallback((patch: Partial<MasteringConfig>) => {
    setMastering((prev) => ({ ...prev, ...patch }));
  }, []);
  const [showAdvancedDedup, setShowAdvancedDedup] = useState(false);
  const [preflightReport, setPreflightReport] =
    useState<PreFlightDedupReport | null>(null);
  const [isEvaluatingPreflight, setIsEvaluatingPreflight] = useState(false);

  const [isFissioning, setIsFissioning] = useState(false);
  const [fissionCount, setFissionCount] = useState(3);
  const [fissionProgress, setFissionProgress] = useState(0);
  const [fissionMessage, setFissionMessage] = useState("");

  const [exportedDraft, setExportedDraft] = useState<CapcutDraftResult | null>(
    null,
  );
  const [renderedVideoPath, setRenderedVideoPath] = useState<string | null>(
    null,
  );

  const [isExportingFcpxml, setIsExportingFcpxml] = useState(false);
  const [exportedFcpxmlPath, setExportedFcpxmlPath] = useState<string | null>(
    null,
  );
  const [isExportingPack, setIsExportingPack] = useState(false);
  const [isImportingPack, setIsImportingPack] = useState(false);
  const [importedPackName, setImportedPackName] = useState<string | null>(null);

  const ambientLabel = ambientPath ? basename(ambientPath) || "未挂载" : "未挂载";
  const bgmLabel = bgmPath ? basename(bgmPath) || "未挂载" : "未挂载";

  const buildDedupOptions = useCallback(
    (forPreflight = false): DedupOptions => ({
      intensity: dedupIntensity,
      enableZoom: forPreflight
        ? antiDupZoom > 1.0
        : antiDupZoom - 1.0 > 0.001,
      zoomRate: antiDupZoom,
      enableSpeed: mastering.enableSpeed,
      speedRate: mastering.speedRate,
      enableMirror: mastering.enableMirror,
      enableNoise: mastering.enableNoise,
      noiseStrength: mastering.noiseStrength,
      enableFpsDrift: mastering.enableFpsDrift,
      fpsDriftVal: forPreflight ? 0.002 : 30.05,
      enablePitchShift: mastering.enablePitchShift,
      pitchShiftRate: mastering.pitchShiftRate,
      enableBgmReverb: mastering.enableBgmReverb,
      reverbDecay: forPreflight ? 0.15 : 0.3,
      enableMetadataScrub: mastering.enableMetadataScrub,
      subtitleMaskMode,
      enableDynamicKenBurns: forPreflight
        ? mastering.enableDynamicKenBurns
        : false,
      aiComplianceBadge: forPreflight ? mastering.aiComplianceBadge : true,
    }),
    [dedupIntensity, antiDupZoom, mastering, subtitleMaskMode],
  );

  const handleRunPreflight = useCallback(async () => {
    setIsEvaluatingPreflight(true);
    try {
      const report = await exportIpc.evaluatePreflight(
        buildDedupOptions(true),
        false,
        false,
      );
      setPreflightReport(report);
      toast.info(`原创度评估完成: ${Math.round(report.originalityScore)} 分`);
    } catch (e: unknown) {
      toast.error(`体检失败: ${getErrorMessage(e)}`);
    } finally {
      setIsEvaluatingPreflight(false);
    }
  }, [buildDedupOptions]);

  const handleApplyPreset = useCallback(
    (preset: DedupIntensity) => {
      setDedupIntensity(preset);
      const spec = MASTERING_PRESETS[preset] ?? MASTERING_PRESETS.aggressive;
      if (!spec) return;
      onAntiDupZoomChange(spec.zoom);
      patchMastering(spec.patch);
      toast.info(spec.msg);
    },
    [onAntiDupZoomChange, setDedupIntensity, patchMastering],
  );

  const handleSelectAudioTrack = useCallback(
    async (kind: "ambient" | "bgm") => {
      try {
        const selected = await openDialog({
          multiple: false,
          filters: [
            {
              name: kind === "ambient" ? "环境音效 (Audio)" : "背景配乐 (BGM)",
              extensions: ["wav", "mp3", "flac", "m4a"],
            },
          ],
        });
        if (!selected) return;
        const path = Array.isArray(selected) ? selected[0] : selected;
        if (!path) return;
        if (kind === "ambient") {
          setAmbientPath(path);
          toast.success(
            `已载入 A2 环境音效轨: ${basename(path) || "自定义音效"}`,
          );
        } else {
          setBgmPath(path);
          toast.success(
            `已载入 A3 背景配乐轨: ${basename(path) || "自定义配乐"}`,
          );
        }
      } catch {
        toast.error(kind === "ambient" ? "选择环境音效失败" : "选择背景配乐失败");
      }
    },
    [setAmbientPath, setBgmPath],
  );

  const handleExportJianying = useCallback(async () => {
    const mediaFile = currentProject?.project?.media_files?.[0]?.path;
    const mediaDuration =
      currentProject?.project?.media_files?.[0]?.duration_seconds;
    if (!mediaFile) {
      toast.error("未检测到主摄视频素材，请先导入素材");
      return;
    }

    setIsExportingDraft(true);
    try {
      const cutPoints = extractCutPoints(sceneCuts);
      const res = await exportIpc.capcutDraft({
        projectName: currentProject.project.name || "soli-lume 电影工程",
        videoPath: mediaFile,
        videoDurationSeconds: mediaDuration || 60,
        voicePath: voiceAudioPath ?? null,
        voiceDurationSeconds: voiceDuration || 0,
        antiDupZoom,
        enableAmbientBlur,
        subtitles: mapSubtitlesForExport(subtitles),
        sceneCuts: cutPoints,
        ambientPath: ambientPath ?? null,
        ambientVolume,
        bgmPath: bgmPath ?? null,
        bgmVolume,
        enableAudioDucking,
        bgmDuckingLevel,
        subtitleStyle,
      });

      setExportedDraft(res);
      toast.success("剪映草稿工程已直接同步至剪映首页！", {
        description: `草稿目录: ${res.draftFolder}`,
      });
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error("导出剪映工程草稿失败", {
        description: err?.message ?? "请检查本地剪映安装路径与权限",
      });
    } finally {
      setIsExportingDraft(false);
    }
  }, [
    currentProject,
    sceneCuts,
    voiceAudioPath,
    voiceDuration,
    antiDupZoom,
    enableAmbientBlur,
    subtitles,
    ambientPath,
    ambientVolume,
    bgmPath,
    bgmVolume,
    enableAudioDucking,
    bgmDuckingLevel,
    subtitleStyle,
  ]);

  const handleRenderVideo = useCallback(
    async (presetName: string) => {
      const mediaFile = currentProject?.project?.media_files?.[0]?.path;
      if (!mediaFile) {
        toast.error("未检测到主摄视频素材，请先导入素材");
        return;
      }

      setIsRendering(true);
      setActivePreset(presetName);
      setRenderProgress(0);
      setRenderPhase("启动 FFmpeg 硬件加速压制引擎...");

      try {
        const cutPoints = extractCutPoints(sceneCuts);
        const res = await exportIpc.renderVideo(
          {
            videoPath: mediaFile,
            voicePath: voiceAudioPath ?? null,
            subtitles: mapSubtitlesForExport(subtitles),
            platformPreset: presetName,
            antiDupZoom,
            enableAmbientBlur,
            dedup: buildDedupOptions(false),
            outputPath: null,
            sceneCuts: cutPoints,
            bgmPath: bgmPath ?? null,
            bgmVolume,
            enableAudioDucking,
            subtitleStyle,
          },
          (progress: RenderProgressPayload) => {
            setRenderProgress(Math.round(progress.percent));
            setRenderPhase(
              progress.phase === "completed"
                ? "压制合成已完成"
                : `正在渲染 (${progress.timeSeconds.toFixed(1)}s)`,
            );
          },
        );
        void assetsIpc.authorizePath(res.outputPath).catch(() => {});

        setRenderedVideoPath(res.outputPath);
        toast.success(`${presetName} 格式压制渲染成功！`, {
          description: `成片已保存至: ${res.outputPath} (文件大小: ${formatBytes(res.sizeBytes)})`,
        });
      } catch (e: unknown) {
        const err = e as { message?: string };
        toast.error("视频压制渲染失败", {
          description: err?.message ?? "请检查 FFmpeg 与素材参数",
        });
      } finally {
        setIsRendering(false);
        setActivePreset(null);
      }
    },
    [
      currentProject,
      sceneCuts,
      voiceAudioPath,
      subtitles,
      antiDupZoom,
      enableAmbientBlur,
      buildDedupOptions,
      bgmPath,
      bgmVolume,
      enableAudioDucking,
      subtitleStyle,
    ],
  );

  const handleBatchFission = useCallback(async () => {
    const mediaFile = currentProject?.project?.media_files?.[0]?.path;
    if (!mediaFile) {
      toast.error("未检测到主摄视频素材，请先导入素材");
      return;
    }

    setIsFissioning(true);
    setFissionProgress(0);
    setFissionMessage(`启动 ${fissionCount} 份多版本母带导出流水线...`);

    try {
      const cutPoints = extractCutPoints(sceneCuts);
      const res = await exportIpc.batchFission(
        {
          videoPath: mediaFile,
          voicePath: voiceAudioPath ?? null,
          subtitles: mapSubtitlesForExport(subtitles),
          platformPreset: "抖音 / TikTok (9:16)",
          baseDedup: buildDedupOptions(false),
          count: fissionCount,
          outputDir: null,
          sceneCuts: cutPoints,
          bgmPath: bgmPath ?? null,
          bgmVolume,
          enableAudioDucking,
          subtitleStyle,
        },
        (progress: FissionProgressPayload) => {
          setFissionProgress(Math.round(progress.percent));
          setFissionMessage(progress.message);
        },
      );

      toast.success(`成功批量导出 ${res.variants.length} 份定制母带！`, {
        description: "各版本参数差异化适配，可直接分发各平台渠道",
      });
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error("批量导出失败", {
        description: err?.message ?? "请检查 FFmpeg 与素材参数",
      });
    } finally {
      setIsFissioning(false);
    }
  }, [
    currentProject,
    fissionCount,
    sceneCuts,
    voiceAudioPath,
    subtitles,
    buildDedupOptions,
    bgmPath,
    bgmVolume,
    enableAudioDucking,
    subtitleStyle,
  ]);

  const handleExportFcpxml = useCallback(async () => {
    if (!currentProject) {
      toast.error("请先打开或创建一个解说工程");
      return;
    }
    try {
      const target = await saveDialog({
        title: "导出 FCPXML 1.10 专业时间线",
        defaultPath: `${currentProject.project.name || "soli-lume"}.fcpxml`,
        filters: [{ name: "Final Cut Pro XML", extensions: ["fcpxml"] }],
      });
      if (!target) return;

      setIsExportingFcpxml(true);
      const options: FcpxmlOptions = {
        projectName: currentProject.project.name || "soli-lume Project",
        fps: currentProject.project.settings?.fps ?? 30,
        width: 1080,
        height: 1920,
      };
      const savedPath = await exportIpc.fcpxml(
        currentProject.project.timeline,
        currentProject.project.media_files,
        options,
        target,
      );
      setExportedFcpxmlPath(savedPath);
      toast.success("FCPXML 1.10 工程导出成功！", {
        description: `可在 DaVinci Resolve / Final Cut Pro / Premiere 中导入：${savedPath}`,
      });
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error("导出 FCPXML 失败", {
        description: err?.message ?? String(e),
      });
    } finally {
      setIsExportingFcpxml(false);
    }
  }, [currentProject]);

  const handleExportPack = useCallback(async () => {
    try {
      const target = await saveDialog({
        title: "导出创作者资产模板包",
        defaultPath: `${currentProject?.project.name || "studio-style"}.soli-lume-pack`,
        filters: [{ name: "soli-lume Pack", extensions: ["soli-lume-pack", "json"] }],
      });
      if (!target) return;

      setIsExportingPack(true);
      const hooks =
        currentProject?.project.scripts
          ?.filter((s) => s.is_hook)
          .map((s) => s.text) ?? [];
      const pack: SoliLumePack = {
        schemaVersion: "1.0",
        name: currentProject?.project.name
          ? `${currentProject.project.name} 风格包`
          : "工作室短剧模板包",
        author: "soli-lume Studio",
        version: "1.0.0",
        description: "包含当前工程的爆款 Hook 模版、花字样式与多维母带消重参数",
        tags: ["短剧", "解说", "模板包"],
        createdAt: new Date().toISOString(),
        scriptPromptTemplate: null,
        hookTemplates:
          hooks.length > 0
            ? hooks
            : ["注意看，眼前这个被退婚的男人，竟掌握着整座城市的命脉！"],
        subtitleStylePreset: subtitleStyle,
        masterOptions: buildDedupOptions(false),
      };
      const saved = await exportIpc.exportPack(pack, target);
      toast.success("模板包打包成功！", { description: saved });
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error("打包模板失败", { description: err?.message ?? String(e) });
    } finally {
      setIsExportingPack(false);
    }
  }, [currentProject, subtitleStyle, buildDedupOptions]);

  const handleImportPack = useCallback(async () => {
    try {
      const selected = await openDialog({
        title: "选择创作者资产模板包 (.soli-lume-pack)",
        multiple: false,
        filters: [{ name: "soli-lume Pack", extensions: ["soli-lume-pack", "json"] }],
      });
      if (!selected || typeof selected !== "string") return;

      setIsImportingPack(true);
      const pack = await exportIpc.importPack(selected);
      if (
        pack.subtitleStylePreset &&
        ["cinema_amber", "yellow_black", "retro_red", "minimal_white"].includes(
          pack.subtitleStylePreset,
        )
      ) {
        setSubtitleStyle(pack.subtitleStylePreset as SubtitleStyleKind);
      }
      if (pack.masterOptions) {
        const m = pack.masterOptions;
        setDedupIntensity(m.intensity);
        onAntiDupZoomChange(m.zoomRate);
        setSubtitleMaskMode(m.subtitleMaskMode);
        patchMastering({
          enableSpeed: m.enableSpeed,
          speedRate: m.speedRate,
          enableMirror: m.enableMirror,
          enableNoise: m.enableNoise,
          noiseStrength: m.noiseStrength,
          enableFpsDrift: m.enableFpsDrift,
          enablePitchShift: m.enablePitchShift,
          pitchShiftRate: m.pitchShiftRate,
          enableBgmReverb: m.enableBgmReverb,
          enableMetadataScrub: m.enableMetadataScrub,
          enableDynamicKenBurns: m.enableDynamicKenBurns,
          aiComplianceBadge: m.aiComplianceBadge,
        });
      }
      setImportedPackName(`${pack.name} (v${pack.version})`);
      toast.success(`已成功导入并应用模板包「${pack.name}」`);
    } catch (e: unknown) {
      toast.error("导入模板包失败", { description: getErrorMessage(e) });
    } finally {
      setIsImportingPack(false);
    }
  }, [
    onAntiDupZoomChange,
    patchMastering,
    setDedupIntensity,
    setSubtitleMaskMode,
    setSubtitleStyle,
  ]);

  const openFolderSafe = useCallback(async (path: string | null, okMsg: string, errPrefix: string) => {
    if (!path) return;
    try {
      await exportIpc.openFolder(path);
      toast.success(okMsg);
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(`${errPrefix}: ${err?.message || String(e)}`);
    }
  }, []);

  const handleOpenDraftFolder = useCallback(
    () => openFolderSafe(exportedDraft?.draftFolder ?? null, "已在文件资源管理器中定位草稿文件夹", "打开草稿目录失败"),
    [exportedDraft, openFolderSafe],
  );

  const handleOpenVideoFolder = useCallback(
    () => openFolderSafe(renderedVideoPath, "已在文件资源管理器中定位成片文件", "定位成片文件失败"),
    [renderedVideoPath, openFolderSafe],
  );

  const handleLaunchJianying = useCallback(async () => {
    try {
      await exportIpc.launchJianying();
      toast.success("已尝试唤起剪映 PC 端");
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(`唤起剪映失败: ${err?.message || String(e)}`);
    }
  }, []);

  const handleSelectAmbientAudio = useCallback(
    () => handleSelectAudioTrack("ambient"),
    [handleSelectAudioTrack],
  );
  const handleSelectBgmAudio = useCallback(
    () => handleSelectAudioTrack("bgm"),
    [handleSelectAudioTrack],
  );

  return {
    subtitleStyle,
    setSubtitleStyle,
    enableAudioDucking,
    setEnableAudioDucking,
    ambientLabel,
    ambientPath,
    ambientVolume,
    setAmbientVolume,
    bgmLabel,
    bgmPath,
    bgmVolume,
    setBgmVolume,
    bgmDuckingLevel,
    setBgmDuckingLevel,
    dedupIntensity,
    subtitleMaskMode,
    setSubtitleMaskMode,
    isExportingDraft,
    exportedDraft,
    isRendering,
    activePreset,
    renderProgress,
    renderPhase,
    renderedVideoPath,
    mastering,
    patchMastering,
    showAdvancedDedup,
    setShowAdvancedDedup,
    preflightReport,
    isEvaluatingPreflight,
    isFissioning,
    fissionCount,
    setFissionCount,
    fissionProgress,
    fissionMessage,
    isExportingFcpxml,
    exportedFcpxmlPath,
    isExportingPack,
    isImportingPack,
    importedPackName,
    handleRunPreflight,
    handleApplyPreset,
    handleSelectAmbientAudio,
    handleSelectBgmAudio,
    handleExportJianying,
    handleOpenDraftFolder,
    handleLaunchJianying,
    handleRenderVideo,
    handleOpenVideoFolder,
    handleBatchFission,
    handleExportFcpxml,
    handleExportPack,
    handleImportPack,
  };
}
