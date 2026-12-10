/**
 * soli-lume v1.4.0 · 单视频分镜与解说联动卡片流 (SceneScriptStrip)
 *
 * - 将左侧 Scene-RAG 镜头切片与右侧编剧/字幕分段汇总至中栏中心舞台
 * - 点击任意分镜或解说卡片即刻驱动 CinemaMonitor 跳转对应时间点
 * - 实时高亮当前播放区间对应卡片，形成「监看台 ↔ 卡片流」双向互动
 */

import { memo, useMemo } from "react";
import {
  Button,
  IconFilm,
  IconMic,
  IconPlay,
  IconPlus,
  IconScript,
  IconSparkles,
} from "@soli-lume/ui";
import {
  usePlaybackStore,
  useWorkshopStore,
  type WorkshopSceneCut,
} from "@soli-lume/core";
import { formatTime } from "@soli-lume/utils";

export interface SceneScriptStripProps {
  hasUploadedVideo: boolean;
  onImportVideo: () => void;
}

function parseStartSeconds(cut: WorkshopSceneCut): number {
  if (typeof cut.cutSec === "number") return cut.cutSec;
  if (cut.rawFeature?.startTime !== undefined) return cut.rawFeature.startTime;
  const match = /^(\d+):(\d+)/.exec(cut.time);
  if (match && match[1] && match[2]) {
    return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
  }
  return 0;
}

export const SceneScriptStrip = memo(function SceneScriptStrip({
  hasUploadedVideo,
  onImportVideo,
}: SceneScriptStripProps) {
  const sceneCuts = useWorkshopStore((s) => s.sceneCuts);
  const subtitleSegments = useWorkshopStore((s) => s.subtitleSegments);
  const scriptText = useWorkshopStore((s) => s.scriptText);
  const voiceAudioPath = useWorkshopStore((s) => s.voiceAudioPath);
  const setActiveTab = useWorkshopStore((s) => s.setActiveTab);
  const setActiveWorkshop = useWorkshopStore((s) => s.setActiveWorkshop);

  const setCurrentTime = usePlaybackStore((s) => s.setCurrentTime);

  const cutRanges = useMemo(
    () =>
      sceneCuts.map((cut, idx) => {
        const startSec = parseStartSeconds(cut);
        const nextCut = sceneCuts[idx + 1];
        const nextSec = nextCut ? parseStartSeconds(nextCut) : startSec + 8;
        return { startSec, nextSec };
      }),
    [sceneCuts],
  );

  // 仅在跨越分镜或字幕边界时触发重渲染，避免毫秒级播放时钟驱动整组卡片重绘
  const activeCutIndex = usePlaybackStore((s) => {
    const t = s.currentTime;
    return cutRanges.findIndex((r) => t >= r.startSec && t < r.nextSec);
  });

  const activeSubtitleIndex = usePlaybackStore((s) => {
    const t = s.currentTime;
    return subtitleSegments.findIndex(
      (sub) => t >= sub.start && t < sub.start + sub.duration,
    );
  });

  const scriptLines = useMemo(
    () =>
      scriptText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    [scriptText],
  );

  const handleSeek = (sec: number) => {
    setCurrentTime(Math.max(0, sec));
  };

  if (!hasUploadedVideo) {
    return (
      <div className="studio-grid-bg relative flex flex-1 min-h-[200px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-border-strong bg-surface/80 p-6 text-center shadow-[var(--studio-inset-highlight)]">
        <div className="max-w-md space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-gold/30 bg-gold-muted text-gold">
            <IconSparkles size={22} />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-text-primary">
              导入单集短剧原片，开启 6-Agent 全自动创作闭环
            </h3>
            <p className="text-xs text-text-secondary leading-relaxed">
              导入后可直接在上方大画幅监看台预览，并由 AI 自动完成 Scene-RAG 镜头拆条、爆款独白撰写、48kHz 配音与剪映草稿导出
            </p>
          </div>
          <Button
            variant="primary"
            size="md"
            icon={<IconPlus size={14} />}
            onClick={onImportVideo}
          >
            导入原片视频素材
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* 1. 单视频分镜切片网格 (Scene-RAG Storyboard Strip) */}
      <section className="studio-panel rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-gold/25 bg-gold-muted text-gold">
              <IconFilm size={12} />
            </span>
            <h4 className="text-xs font-bold text-text-primary">
              镜头分镜切片流 (点击即刻预览)
            </h4>
            <span className="rounded-md border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold tabular-nums">
              {sceneCuts.length} 镜
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveWorkshop("script");
              setActiveTab("script");
            }}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-elevated px-2 py-1 text-[10.5px] font-semibold text-text-secondary hover:border-gold/40 hover:text-gold transition-colors cursor-pointer"
          >
            <IconScript size={11} />
            <span>前往剧本工坊</span>
          </button>
        </div>

        {sceneCuts.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
            {sceneCuts.map((cut, idx) => {
              const startSec = cutRanges[idx]?.startSec ?? parseStartSeconds(cut);
              const isActive = idx === activeCutIndex;
              const matchedNarration =
                subtitleSegments[idx]?.text || scriptLines[idx] || "";

              return (
                <button
                  key={cut.id}
                  type="button"
                  onClick={() => handleSeek(startSec)}
                  className={`glass-card group flex min-w-0 flex-col justify-between gap-1.5 rounded-xl p-2.5 text-left cursor-pointer ${
                    isActive
                      ? "border-gold/55 bg-gold-muted/60 shadow-[0_0_16px_-6px_var(--color-gold-glow)]"
                      : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="rounded bg-surface-elevated border border-border px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold tabular-nums">
                        #{cut.id}
                      </span>
                      <span className="rounded bg-surface-elevated border border-border px-1.5 py-0.5 text-[10px] text-text-secondary truncate">
                        {cut.emotion}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-text-muted group-hover:text-gold tabular-nums shrink-0">
                      <IconPlay size={9} />
                      <span>{formatTime(startSec)}</span>
                    </span>
                  </div>

                  <div className="text-[11.5px] font-semibold text-text-primary line-clamp-1">
                    {cut.tag}
                  </div>

                  {matchedNarration && (
                    <p className="text-[10.5px] text-text-secondary line-clamp-2 leading-snug border-t border-border-subtle pt-1">
                      {matchedNarration}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-surface-elevated/45 px-4 py-4 text-center text-[11px] text-text-muted">
            尚未提取镜头切片，可在左侧执行「视听感知分析」或直接启动右侧 Multi-Agent 流水线
          </div>
        )}
      </section>

      {/* 2. 声画字幕卡片流 / 剧本段落概览 */}
      <section className="studio-panel rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-ai/25 bg-ai-muted text-ai">
              <IconMic size={12} />
            </span>
            <h4 className="text-xs font-bold text-text-primary">
              解说文案与时间轴字幕卡
            </h4>
            <span className="rounded-md border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] font-bold text-text-secondary tabular-nums">
              {subtitleSegments.length > 0
                ? `${subtitleSegments.length} 句对齐`
                : `${scriptLines.length} 段文案`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {voiceAudioPath && (
              <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-400">
                48kHz 配音已就绪
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setActiveWorkshop("timeline");
                setActiveTab("voice");
              }}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-elevated px-2 py-1 text-[10.5px] font-semibold text-text-secondary hover:border-gold/40 hover:text-gold transition-colors cursor-pointer"
            >
              <IconMic size={11} />
              <span>配音与声画精修</span>
            </button>
          </div>
        </div>

        {subtitleSegments.length > 0 ? (
          <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
            {subtitleSegments.map((sub, i) => {
              const active = i === activeSubtitleIndex;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => handleSeek(sub.start)}
                  className={`flex w-full items-start justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-all cursor-pointer ${
                    active
                      ? "border-gold/50 bg-gold-muted text-text-primary shadow-[var(--studio-inset-highlight)]"
                      : "border-border bg-surface-elevated/60 text-text-secondary hover:border-border-strong hover:text-text-primary"
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="mt-0.5 font-mono text-[10px] font-bold text-gold tabular-nums shrink-0">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="text-xs leading-relaxed">{sub.text}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-text-muted tabular-nums">
                    {formatTime(sub.start)}–{formatTime(sub.start + sub.duration)}
                  </span>
                </button>
              );
            })}
          </div>
        ) : scriptLines.length > 0 ? (
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
            {scriptLines.map((line, i) => (
              <div
                key={`${i}-${line.slice(0, 12)}`}
                className="flex items-start gap-2 rounded-xl border border-border bg-surface-elevated/60 px-3 py-2 text-xs text-text-primary"
              >
                <span className="font-mono text-[10px] font-bold text-gold tabular-nums shrink-0 mt-0.5">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="leading-relaxed">{line}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-surface-elevated/45 px-4 py-4 text-center text-[11px] text-text-muted">
            暂无解说词或字幕段落，可在右侧「剧本 / Agent」工坊生成第一人称爆款文案
          </div>
        )}
      </section>
    </div>
  );
});
