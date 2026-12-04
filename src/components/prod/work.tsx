/**
 * dramaxis v1.4.0 · 单视频 6-Agent 中心创作舞台 (ProductionWorkspace)
 *
 * 核心定位 (P0-1):
 * - 默认聚焦「单视频生产主干」：顶部常驻大画幅 CinemaMonitor 实时监看台 + 下方 SceneScriptStrip 分镜/字幕联动卡片流
 * - 多集无时间线合集编排保留为顶部可选实验入口，不喧宾夺主
 * - 通过 ConnectedCinemaMonitor 叶子容器严格隔离 60fps 播放时钟订阅
 */

import { memo, useCallback, useMemo, useState, useEffect } from "react";
import { CinemaMonitor, type SubtitleStylePreset } from "@components/prod/monitor";
import { CompilationStoryboard } from "@components/prod/compilation";
import { SceneScriptStrip } from "@components/prod/strip";
import { usePlaybackStore, useWorkshopStore } from "@dramaxis/core";
import type { EpisodeSource, MediaFile } from "@dramaxis/ipc";
import { useTimelineDerivedClips } from "@hooks/clips";
import {
  Button,
  IconClapper,
  IconFilm,
  IconLayers,
  IconPlus,
} from "@dramaxis/ui";

interface ProductionWorkspaceProps {
  hasUploadedVideo: boolean;
  mediaPath?: string | null;
  mediaDuration?: number;
  mediaFiles?: MediaFile[];
  onImportVideo: () => void;
}

function fileBasename(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
}

const ConnectedCinemaMonitor = memo(function ConnectedCinemaMonitor({
  hasUploadedVideo,
  mediaPath,
  voiceAudioPath,
  voiceDuration,
  bgmAudioPath,
  bgmVolume,
  bgmDuckingLevel,
  enableAudioDucking,
  subtitles,
  subtitleStyle,
  sceneCuts,
  duration,
  onImportVideo,
  onDurationChange,
}: {
  hasUploadedVideo: boolean;
  mediaPath: string | null;
  voiceAudioPath: string | null;
  voiceDuration: number;
  bgmAudioPath: string | null;
  bgmVolume: number;
  bgmDuckingLevel: number;
  enableAudioDucking: boolean;
  subtitles: { id: string; text: string; start: number; duration: number }[];
  subtitleStyle: SubtitleStylePreset;
  sceneCuts: number[];
  duration: number;
  onImportVideo: () => void;
  onDurationChange: (duration: number) => void;
}) {
  const currentTime = usePlaybackStore((s) => s.currentTime);
  const isPlaying = usePlaybackStore((s) => s.isPlaying);
  const setCurrentTime = usePlaybackStore((s) => s.setCurrentTime);
  const setIsPlaying = usePlaybackStore((s) => s.setIsPlaying);
  const togglePlay = usePlaybackStore((s) => s.togglePlay);

  return (
    <div className="shrink-0 overflow-hidden rounded-2xl">
      <CinemaMonitor
        hasUploadedVideo={hasUploadedVideo}
        mediaPath={mediaPath}
        voiceAudioPath={voiceAudioPath}
        voiceDuration={voiceDuration}
        bgmAudioPath={bgmAudioPath}
        bgmVolume={bgmVolume}
        bgmDuckingLevel={bgmDuckingLevel}
        enableAudioDucking={enableAudioDucking}
        subtitles={subtitles}
        subtitleStyle={subtitleStyle}
        sceneCuts={sceneCuts}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        onTogglePlay={togglePlay}
        onImportVideo={onImportVideo}
        onTimeUpdate={setCurrentTime}
        onDurationChange={onDurationChange}
        onEnded={() => setIsPlaying(false)}
      />
    </div>
  );
});

export const ProductionWorkspace = memo(function ProductionWorkspace({
  hasUploadedVideo,
  mediaPath,
  mediaDuration,
  mediaFiles = [],
  onImportVideo,
}: ProductionWorkspaceProps) {
  const duration = usePlaybackStore((s) => s.duration);
  const setDuration = usePlaybackStore((s) => s.setDuration);

  useEffect(() => {
    if (mediaDuration && mediaDuration > 0) {
      setDuration(mediaDuration);
    }
  }, [mediaDuration, setDuration]);

  const sceneCuts = useWorkshopStore((s) => s.sceneCuts);
  const subtitleSegments = useWorkshopStore((s) => s.subtitleSegments);
  const voiceAudioPath = useWorkshopStore((s) => s.voiceAudioPath);
  const voiceDuration = useWorkshopStore((s) => s.voiceDuration);
  const bgmPath = useWorkshopStore((s) => s.bgmPath);
  const bgmVolume = useWorkshopStore((s) => s.bgmVolume);
  const bgmDuckingLevel = useWorkshopStore((s) => s.bgmDuckingLevel);
  const enableAudioDucking = useWorkshopStore((s) => s.enableAudioDucking);
  const subtitleStyle = useWorkshopStore((s) => s.subtitleStyle);
  const alignmentPlan = useWorkshopStore((s) => s.alignmentPlan);

  const { parsedSceneCuts } = useTimelineDerivedClips({
    sceneCuts,
    alignmentPlan,
    voiceAudioPath,
    voiceDuration,
    subtitleSegments,
    duration,
    hasUploadedVideo,
  });

  // 默认常驻显示主监视台；支持收起或切换至实验性多集合集视图
  const [stageMode, setStageMode] = useState<"single" | "compilation">("single");
  const [monitorVisible, setMonitorVisible] = useState<boolean>(true);
  const [excludedPaths, setExcludedPaths] = useState<Record<string, boolean>>(
    {},
  );

  const activeMedia = mediaFiles[0];
  const selectedEpisodes: EpisodeSource[] = useMemo(() => {
    return mediaFiles
      .filter((m) => !excludedPaths[m.path])
      .map((m, idx) => ({
        episodeId: `ep-${idx + 1}`,
        episodeIndex: idx + 1,
        title: fileBasename(m.path),
        filePath: m.path,
        durationMs: Math.max(
          10_000,
          Math.round((m.duration_seconds || 60) * 1000),
        ),
      }));
  }, [mediaFiles, excludedPaths]);

  const toggleEpisode = useCallback((path: string) => {
    setExcludedPaths((prev) => ({
      ...prev,
      [path]: !prev[path],
    }));
  }, []);

  return (
    <main className="relative flex flex-col h-full bg-bg p-3.5 gap-3 overflow-hidden">
      {/* 顶部控制栏：单视频主摄状态 + 视图模式切换 */}
      <div className="studio-panel flex flex-wrap items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-gold/25 bg-gold-muted text-gold">
            <IconClapper size={13} />
          </span>
          <span className="text-xs font-bold text-text-primary shrink-0">
            主创片源
          </span>

          {activeMedia ? (
            <div className="flex items-center gap-2 min-w-0">
              <span
                title={activeMedia.path}
                className="max-w-[200px] truncate rounded-lg border border-border bg-surface-elevated px-2.5 py-0.5 text-[11px] font-semibold text-text-primary"
              >
                {fileBasename(activeMedia.path)}
              </span>
              {activeMedia.resolution && (
                <span className="hidden sm:inline-block rounded border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] text-text-muted tabular-nums">
                  {activeMedia.resolution}
                </span>
              )}
              {mediaFiles.length > 1 && (
                <span className="rounded border border-gold/30 bg-gold-muted px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold tabular-nums">
                  共 {mediaFiles.length} 集
                </span>
              )}
            </div>
          ) : (
            <span className="text-[11px] text-text-muted">
              暂未导入原片素材
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="secondary"
            size="xs"
            icon={<IconPlus size={12} />}
            onClick={onImportVideo}
          >
            {hasUploadedVideo ? "追加/更换素材" : "导入视频素材"}
          </Button>

          <button
            type="button"
            onClick={() => setMonitorVisible((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
              monitorVisible
                ? "border-gold/45 bg-gold-muted text-gold shadow-[var(--studio-inset-highlight)]"
                : "border-border bg-surface-elevated text-text-secondary hover:text-text-primary"
            }`}
          >
            <IconFilm size={12} />
            <span>{monitorVisible ? "收起监看台" : "显示监看台"}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setStageMode((m) => (m === "single" ? "compilation" : "single"))
            }
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
              stageMode === "compilation"
                ? "border-ai/45 bg-ai-muted text-ai"
                : "border-border bg-surface-elevated text-text-secondary hover:text-text-primary"
            }`}
            title="切换至实验性多集聚合合集解说工作区"
          >
            <IconLayers size={12} />
            <span>
              {stageMode === "compilation" ? "返回单视频主干" : "实验: 多集合集"}
            </span>
          </button>
        </div>
      </div>

      {/* 常驻大画幅专业监看台 */}
      {monitorVisible && (
        <ConnectedCinemaMonitor
          hasUploadedVideo={hasUploadedVideo}
          mediaPath={mediaPath ?? null}
          voiceAudioPath={voiceAudioPath}
          voiceDuration={voiceDuration}
          bgmAudioPath={bgmPath}
          bgmVolume={bgmVolume}
          bgmDuckingLevel={bgmDuckingLevel}
          enableAudioDucking={enableAudioDucking}
          subtitles={subtitleSegments}
          subtitleStyle={subtitleStyle}
          sceneCuts={parsedSceneCuts}
          duration={duration}
          onImportVideo={onImportVideo}
          onDurationChange={setDuration}
        />
      )}

      {/* 下方视口：默认单视频分镜/字幕联动流；切入实验多集模式才显示多集池与合集面板 */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-3">
        {stageMode === "single" ? (
          <SceneScriptStrip
            hasUploadedVideo={hasUploadedVideo}
            onImportVideo={onImportVideo}
          />
        ) : (
          <>
            {mediaFiles.length > 0 && (
              <div className="studio-panel flex flex-wrap items-center gap-1.5 rounded-2xl p-3">
                <span className="text-[11px] font-semibold text-text-secondary mr-1">
                  参与合集 ({selectedEpisodes.length}/{mediaFiles.length}):
                </span>
                {mediaFiles.map((m, idx) => {
                  const checked = !excludedPaths[m.path];
                  return (
                    <button
                      key={m.path}
                      type="button"
                      onClick={() => toggleEpisode(m.path)}
                      className={`rounded-lg border px-2 py-0.5 text-[11px] transition-all cursor-pointer ${
                        checked
                          ? "border-gold/45 bg-gold-muted text-gold font-semibold"
                          : "border-border bg-surface-elevated text-text-muted opacity-65"
                      }`}
                    >
                      第 {idx + 1} 集 · {fileBasename(m.path)}
                    </button>
                  );
                })}
              </div>
            )}
            <CompilationStoryboard episodes={selectedEpisodes} />
          </>
        )}
      </div>
    </main>
  );
});
