/**
 * soli-lume v1.3.0 · 剪映工程草稿直出组件 (CapcutDraftCard)
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import { memo } from "react";
import {
  Button,
  IconClapper,
  IconExport,
  IconFolder,
  IconWave,
  IconZap,
} from "@soli-lume/ui";
import type { CapcutDraftResult } from "@soli-lume/ipc";

export interface CapcutDraftCardProps {
  isExportingDraft: boolean;
  exportedDraft: CapcutDraftResult | null;
  onExportJianying: () => Promise<void>;
  onOpenDraftFolder: () => Promise<void>;
  onLaunchJianying: () => Promise<void>;
  ambientLabel: string;
  ambientPath: string | null;
  ambientVolume: number;
  onSelectAmbientAudio: () => Promise<void>;
  onAmbientVolumeChange: (vol: number) => void;
  bgmLabel: string;
  bgmPath: string | null;
  bgmVolume: number;
  onSelectBgmAudio: () => Promise<void>;
  onBgmVolumeChange: (vol: number) => void;
  subtitleStyle: "cinema_amber" | "yellow_black" | "retro_red" | "minimal_white";
  onSubtitleStyleChange: (
    style: "cinema_amber" | "yellow_black" | "retro_red" | "minimal_white",
  ) => void;
  enableAudioDucking: boolean;
  onEnableAudioDuckingChange: (val: boolean) => void;
  bgmDuckingLevel: number;
  onBgmDuckingLevelChange: (val: number) => void;
}

export const CapcutDraftCard = memo(function CapcutDraftCard({
  isExportingDraft,
  exportedDraft,
  onExportJianying,
  onOpenDraftFolder,
  onLaunchJianying,
  ambientLabel,
  ambientPath,
  ambientVolume,
  onSelectAmbientAudio,
  onAmbientVolumeChange,
  bgmLabel,
  bgmPath,
  bgmVolume,
  onSelectBgmAudio,
  onBgmVolumeChange,
  subtitleStyle,
  onSubtitleStyleChange,
  enableAudioDucking,
  onEnableAudioDuckingChange,
  bgmDuckingLevel,
  onBgmDuckingLevelChange,
}: CapcutDraftCardProps) {
  return (
    <div className="rounded-2xl border border-gold/45 bg-gold-muted p-3.5 space-y-3 shadow-[var(--studio-inset-highlight)]">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-gold/35 bg-surface text-gold shadow-[var(--studio-inset-highlight)]">
            <IconClapper size={16} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-gold leading-snug">
              剪映 PC 原生工程草稿 (.draft)
            </div>
            <div className="text-[10px] text-text-secondary truncate mt-0.5">
              首选推荐 · 100% 保留多轨、字幕与音效
            </div>
          </div>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-surface border border-gold/40 px-2 py-0.5 text-[10px] font-bold text-gold">
          原生互通
        </span>
      </div>

      <p className="text-[11px] text-text-secondary leading-relaxed">
        直接将已对齐的 5 轨工程生成为剪映原生草稿，包含时间轴切片、48kHz 配音、动态字幕样式与防重微缩放。
      </p>

      {/* 音频外挂轨挂载配置 (A2 环境音 / A3 BGM) */}
      <div className="rounded-xl border border-border bg-surface/90 p-2.5 space-y-2 shadow-[var(--studio-inset-highlight)]">
        <div className="text-[10.5px] font-semibold text-text-muted flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <IconWave size={12} className="text-gold" />
            <span>音频多轨增强配置</span>
          </span>
          <span className="text-[9.5px] font-mono text-gold shrink-0 whitespace-nowrap">
            自动混流与侧链避让
          </span>
        </div>

        {/* A2 环境音效轨 */}
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-text-secondary font-medium flex items-center gap-1.5 min-w-0 flex-1">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
            <span className="shrink-0 whitespace-nowrap">A2 环境音效轨:</span>
            <span className="font-mono text-sky-400 font-semibold truncate">
              {ambientLabel}
            </span>
          </span>
          <button
            type="button"
            onClick={onSelectAmbientAudio}
            className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded-md bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 font-semibold text-[10px] border border-sky-500/25 transition-colors cursor-pointer"
          >
            {ambientPath ? "更换音效" : "+ 载入音效"}
          </button>
        </div>
        {ambientPath && (
          <div className="flex items-center gap-2 text-[10px] text-text-muted">
            <span className="shrink-0 whitespace-nowrap">音量:</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={ambientVolume}
              onChange={(e) => onAmbientVolumeChange(parseFloat(e.target.value))}
              className="flex-1 accent-sky-400"
            />
            <span className="shrink-0 whitespace-nowrap font-mono text-sky-400 w-9 text-right tabular-nums">
              {Math.round(ambientVolume * 100)}%
            </span>
          </div>
        )}

        {/* A3 背景配乐轨 */}
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-text-secondary font-medium flex items-center gap-1.5 min-w-0 flex-1">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" />
            <span className="shrink-0 whitespace-nowrap">A3 背景配乐轨:</span>
            <span className="font-mono text-violet-400 font-semibold truncate">
              {bgmLabel}
            </span>
          </span>
          <button
            type="button"
            onClick={onSelectBgmAudio}
            className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded-md bg-violet-500/10 hover:bg-violet-500/20 text-violet-400 font-semibold text-[10px] border border-violet-500/25 transition-colors cursor-pointer"
          >
            {bgmPath ? "更换配乐" : "+ 载入配乐"}
          </button>
        </div>
        {bgmPath && (
          <div className="flex items-center gap-2 text-[10px] text-text-muted">
            <span className="shrink-0 whitespace-nowrap">音量:</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={bgmVolume}
              onChange={(e) => onBgmVolumeChange(parseFloat(e.target.value))}
              className="flex-1 accent-violet-400"
            />
            <span className="shrink-0 whitespace-nowrap font-mono text-violet-400 w-9 text-right tabular-nums">
              {Math.round(bgmVolume * 100)}%
            </span>
          </div>
        )}
      </div>

      {/* 花字风格预设 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-medium text-text-secondary whitespace-nowrap">
            爆款字幕花字风格
          </span>
          <span className="text-[10px] font-mono text-gold font-semibold whitespace-nowrap">
            {subtitleStyle === "cinema_amber"
              ? "琥珀金 (影院调光)"
              : subtitleStyle === "yellow_black"
              ? "爆款黄黑边"
              : subtitleStyle === "retro_red"
              ? "悬疑醒目红"
              : "极简纯白"}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {[
            { id: "cinema_amber", label: "琥珀金" },
            { id: "yellow_black", label: "黄黑边" },
            { id: "retro_red", label: "悬疑红" },
            { id: "minimal_white", label: "极简白" },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() =>
                onSubtitleStyleChange(
                  s.id as
                    | "cinema_amber"
                    | "yellow_black"
                    | "retro_red"
                    | "minimal_white",
                )
              }
              className={`min-w-0 rounded-lg py-1.5 text-[10.5px] font-semibold whitespace-nowrap transition-all border cursor-pointer ${
                subtitleStyle === s.id
                  ? "border-gold/55 bg-surface text-gold shadow-[var(--studio-inset-highlight)]"
                  : "border-border bg-surface/80 text-text-secondary hover:border-border-strong hover:text-text-primary"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* 智能闪避开关与衰减深度 (顶行显示标签与数值，底行全宽滑块，避免窄栏折行) */}
      <div className="space-y-1.5 pt-0.5">
        <label className="flex items-center justify-between gap-2 text-[11px] text-text-secondary cursor-pointer">
          <span className="leading-snug">BGM 智能响度自动闪避 (独白发声时动态衰减)</span>
          <input
            type="checkbox"
            checked={enableAudioDucking}
            onChange={(e) => onEnableAudioDuckingChange(e.target.checked)}
            className="shrink-0 accent-gold cursor-pointer"
          />
        </label>
        {enableAudioDucking && (
          <div className="rounded-lg border border-border bg-surface/80 px-2.5 py-2 space-y-1">
            <div className="flex items-center justify-between text-[10.5px]">
              <span className="text-text-muted whitespace-nowrap">衰减深度</span>
              <span className="font-mono font-semibold text-gold tabular-nums whitespace-nowrap">
                {Math.round(20 * Math.log10(bgmDuckingLevel))} dB
              </span>
            </div>
            <input
              type="range"
              min={0.08}
              max={0.35}
              step={0.01}
              value={bgmDuckingLevel}
              onChange={(e) => onBgmDuckingLevelChange(parseFloat(e.target.value))}
              className="w-full accent-gold cursor-pointer"
            />
          </div>
        )}
      </div>

      <Button
        variant="primary"
        size="md"
        icon={<IconExport size={14} />}
        disabled={isExportingDraft}
        loading={isExportingDraft}
        onClick={onExportJianying}
        className="w-full"
      >
        {isExportingDraft ? "正在导出多轨草稿..." : "一键导出至剪映草稿库"}
      </Button>

      {/* 导出成功后的系统联动操作 */}
      {exportedDraft && (
        <div className="flex flex-col gap-1.5 pt-2 border-t border-border">
          <div className="flex items-center justify-between gap-2 text-[10px] text-text-muted">
            <span className="text-emerald-400 font-semibold flex items-center gap-1 min-w-0 truncate">
              <span>✓</span>
              <span className="truncate">草稿就绪: {exportedDraft.draftId}</span>
            </span>
            <span className="font-mono shrink-0 tabular-nums opacity-80">
              {exportedDraft.totalDurationSeconds.toFixed(1)}s
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onOpenDraftFolder}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-text-primary hover:border-border-strong hover:text-gold whitespace-nowrap transition-colors cursor-pointer"
              title="在文件资源管理器中打开草稿工程文件夹"
            >
              <IconFolder size={13} />
              <span>打开草稿目录</span>
            </button>
            <button
              type="button"
              onClick={onLaunchJianying}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-gold/40 bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-gold hover:bg-gold-muted whitespace-nowrap transition-colors cursor-pointer"
              title="尝试唤起本机安装的剪映 PC 端"
            >
              <IconZap size={13} />
              <span>启动剪映</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
