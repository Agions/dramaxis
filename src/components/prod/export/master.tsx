/**
 * dramaxis v1.3.0 · 多平台母带处理与规格定制组件 (MasteringOptionsCard / DedupMatrixCard)
 *
 * @author Agions
 * @copyright (c) 2026 Dramaxis. All rights reserved.
 */

import { memo } from "react";
import { IconLayers, IconSparkles } from "@dramaxis/ui";
import type { DedupIntensity, PreFlightDedupReport, SubtitleMaskMode } from "@dramaxis/ipc";

export interface DedupMatrixCardProps {
  antiDupZoom: number;
  onAntiDupZoomChange: (val: number) => void;
  enableAmbientBlur: boolean;
  onEnableAmbientBlurChange: (val: boolean) => void;
  dedupIntensity: DedupIntensity;
  onApplyPreset: (preset: DedupIntensity) => void;
  showAdvancedDedup: boolean;
  onToggleAdvancedDedup: () => void;
  enableSpeed: boolean;
  onEnableSpeedChange: (val: boolean) => void;
  speedRate: number;
  onSpeedRateChange: (val: number) => void;
  enableMirror: boolean;
  onEnableMirrorChange: (val: boolean) => void;
  enableNoise: boolean;
  onEnableNoiseChange: (val: boolean) => void;
  noiseStrength: number;
  onNoiseStrengthChange: (val: number) => void;
  enableFpsDrift: boolean;
  onEnableFpsDriftChange: (val: boolean) => void;
  enablePitchShift: boolean;
  onEnablePitchShiftChange: (val: boolean) => void;
  pitchShiftRate: number;
  onPitchShiftRateChange: (val: number) => void;
  enableBgmReverb: boolean;
  onEnableBgmReverbChange: (val: boolean) => void;
  enableMetadataScrub: boolean;
  onEnableMetadataScrubChange: (val: boolean) => void;
  subtitleMaskMode?: SubtitleMaskMode;
  onSubtitleMaskModeChange?: (mode: SubtitleMaskMode) => void;
  enableDynamicKenBurns?: boolean;
  onEnableDynamicKenBurnsChange?: (val: boolean) => void;
  aiComplianceBadge?: boolean;
  onAiComplianceBadgeChange?: (val: boolean) => void;
  preflightReport?: PreFlightDedupReport | null;
  isEvaluatingPreflight?: boolean;
  onRunPreflight?: () => void;
  isFissioning: boolean;
  isRendering: boolean;
  fissionCount: number;
  onFissionCountChange: (val: number) => void;
  fissionProgress: number;
  fissionMessage: string;
  onBatchFission: () => Promise<void>;
}

export const MasteringOptionsCard = memo(function MasteringOptionsCard({
  antiDupZoom,
  onAntiDupZoomChange,
  enableAmbientBlur,
  onEnableAmbientBlurChange,
  dedupIntensity,
  onApplyPreset,
  showAdvancedDedup,
  onToggleAdvancedDedup,
  enableSpeed,
  onEnableSpeedChange,
  speedRate,
  onSpeedRateChange,
  enableMirror,
  onEnableMirrorChange,
  enableNoise,
  onEnableNoiseChange,
  noiseStrength,
  onNoiseStrengthChange,
  enableFpsDrift,
  onEnableFpsDriftChange,
  enablePitchShift,
  onEnablePitchShiftChange,
  pitchShiftRate,
  onPitchShiftRateChange,
  enableBgmReverb,
  onEnableBgmReverbChange,
  enableMetadataScrub,
  onEnableMetadataScrubChange,
  subtitleMaskMode = "none",
  onSubtitleMaskModeChange,
  enableDynamicKenBurns = false,
  onEnableDynamicKenBurnsChange,
  aiComplianceBadge = true,
  onAiComplianceBadgeChange,
  preflightReport,
  isEvaluatingPreflight = false,
  onRunPreflight,
  isFissioning,
  isRendering,
  fissionCount,
  onFissionCountChange,
  fissionProgress,
  fissionMessage,
  onBatchFission,
}: DedupMatrixCardProps) {
  const presets = [
    { id: "mild" as const, label: "自然原生", desc: "画质优先" },
    { id: "standard" as const, label: "工业标准", desc: "推荐平衡" },
    { id: "aggressive" as const, label: "多渠道定制", desc: "平台微调" },
  ];

  return (
    <>
      {/* 多平台母带定制与微调参数 */}
      <div className="rounded-xl border border-border bg-bg p-3 space-y-3 shadow-[var(--studio-inset-highlight)]">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-text-primary leading-snug min-w-0">
              多平台母带定制与微调 (Mastering)
            </span>
            <span className="shrink-0 whitespace-nowrap rounded-md border border-gold/30 bg-gold-muted px-1.5 py-0.5 text-[9.5px] font-mono font-semibold text-gold">
              AI 自动应用
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="shrink-0 whitespace-nowrap rounded bg-surface-elevated border border-border px-1.5 py-0.5 text-[9px] font-mono text-text-secondary font-semibold">
              8 项音画微调
            </span>
          </div>
        </div>

        {/* 预设方案切换 */}
        <div className="grid grid-cols-3 gap-1.5">
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyPreset(preset.id)}
              className={`min-w-0 rounded-lg border p-1.5 text-center transition-all cursor-pointer ${
                dedupIntensity === preset.id
                  ? "border-gold/55 bg-gold-muted text-gold font-bold shadow-[var(--studio-inset-highlight)]"
                  : "border-border bg-surface text-text-secondary hover:border-border-strong hover:text-text-primary"
              }`}
            >
              <div className="text-[10.5px] font-semibold whitespace-nowrap truncate">{preset.label}</div>
              <div className="text-[9px] opacity-75 whitespace-nowrap truncate mt-0.5">{preset.desc}</div>
            </button>
          ))}
        </div>

        {/* 1. 画面动态微缩放 */}
        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-text-secondary">
              画面动态微缩放 (1.00x ~ 1.08x)
            </span>
            <span className="font-mono text-gold">
              {antiDupZoom.toFixed(2)}x
            </span>
          </div>
          <input
            type="range"
            aria-label="画面动态微缩放"
            min={1.0}
            max={1.08}
            step={0.01}
            value={antiDupZoom}
            onChange={(e) => onAntiDupZoomChange(parseFloat(e.target.value))}
            className="w-full accent-gold"
          />
        </div>

        {/* 环境底衬 */}
        <label className="flex items-center justify-between text-[11px] text-text-secondary cursor-pointer">
          <span>9:16 竖屏高斯模糊环境底衬</span>
          <input
            type="checkbox"
            checked={enableAmbientBlur}
            onChange={(e) => onEnableAmbientBlurChange(e.target.checked)}
            className="accent-gold cursor-pointer"
          />
        </label>

        {/* 展开/收起 8 维高级母带微调算子 */}
        <div className="pt-1">
          <button
            type="button"
            onClick={onToggleAdvancedDedup}
            className="w-full flex items-center justify-between text-[10px] text-text-muted hover:text-gold transition-colors py-1 cursor-pointer"
          >
            <span>8 维音画混淆算子精细调节</span>
            <span>{showAdvancedDedup ? "收起 ▲" : "展开 ▼"}</span>
          </button>

          {showAdvancedDedup && (
            <div className="mt-2 space-y-2.5 rounded-lg border border-border/70 bg-surface/50 p-2 text-[10px]">
              {/* 2. 帧率微变速 */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableSpeed}
                      onChange={(e) => onEnableSpeedChange(e.target.checked)}
                      className="accent-gold cursor-pointer"
                    />
                    <span>帧率微变速</span>
                  </label>
                  <span className="font-mono text-gold">{speedRate.toFixed(3)}x</span>
                </div>
                {enableSpeed && (
                  <input
                    type="range"
                    min={1.005}
                    max={1.05}
                    step={0.005}
                    value={speedRate}
                    onChange={(e) => onSpeedRateChange(parseFloat(e.target.value))}
                    className="w-full accent-gold"
                  />
                )}
              </div>

              {/* 3. 智能镜像翻转 */}
              <label className="flex items-center justify-between cursor-pointer">
                <span>画面水平翻转 (Smart Mirror)</span>
                <input
                  type="checkbox"
                  checked={enableMirror}
                  onChange={(e) => onEnableMirrorChange(e.target.checked)}
                  className="accent-gold cursor-pointer"
                />
              </label>

              {/* 4. 胶片噪点 */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableNoise}
                      onChange={(e) => onEnableNoiseChange(e.target.checked)}
                      className="accent-gold cursor-pointer"
                    />
                    <span>胶片颗粒高斯噪点</span>
                  </label>
                  <span className="font-mono text-gold">{Math.round(noiseStrength * 100)}%</span>
                </div>
                {enableNoise && (
                  <input
                    type="range"
                    min={0.01}
                    max={0.05}
                    step={0.005}
                    value={noiseStrength}
                    onChange={(e) => onNoiseStrengthChange(parseFloat(e.target.value))}
                    className="w-full accent-gold"
                  />
                )}
              </div>

              {/* 5. 抽插帧与帧率漂移 */}
              <label className="flex items-center justify-between cursor-pointer">
                <span>抽插帧与帧率微漂移 (防帧哈希对碰)</span>
                <input
                  type="checkbox"
                  checked={enableFpsDrift}
                  onChange={(e) => onEnableFpsDriftChange(e.target.checked)}
                  className="accent-gold cursor-pointer"
                />
              </label>

              {/* 6. 音频微调音高 */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enablePitchShift}
                      onChange={(e) => onEnablePitchShiftChange(e.target.checked)}
                      className="accent-gold cursor-pointer"
                    />
                    <span>人声音高微偏移 (防声纹对碰)</span>
                  </label>
                  <span className="font-mono text-gold">
                    {pitchShiftRate >= 1.0 ? `+${((pitchShiftRate - 1.0) * 100).toFixed(1)}%` : `${((pitchShiftRate - 1.0) * 100).toFixed(1)}%`}
                  </span>
                </div>
                {enablePitchShift && (
                  <input
                    type="range"
                    min={0.98}
                    max={1.03}
                    step={0.005}
                    value={pitchShiftRate}
                    onChange={(e) => onPitchShiftRateChange(parseFloat(e.target.value))}
                    className="w-full accent-gold"
                  />
                )}
              </div>

              {/* 7. BGM空间微混响 */}
              <label className="flex items-center justify-between cursor-pointer">
                <span>BGM 空间微混响滤波</span>
                <input
                  type="checkbox"
                  checked={enableBgmReverb}
                  onChange={(e) => onEnableBgmReverbChange(e.target.checked)}
                  className="accent-gold cursor-pointer"
                />
              </label>

              {/* 8. 母带标准元数据封装 */}
              <label className="flex items-center justify-between cursor-pointer">
                <span>封装 Dramaxis 工业标准母带元数据</span>
                <input
                  type="checkbox"
                  checked={enableMetadataScrub}
                  onChange={(e) => onEnableMetadataScrubChange(e.target.checked)}
                  className="accent-gold cursor-pointer"
                />
              </label>

              {/* 9. 原片硬字幕遮罩模式 (P1-4) */}
              <div className="space-y-1 pt-1 border-t border-border/50">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-text-secondary">原片硬字幕遮罩模式</span>
                  <select
                    value={subtitleMaskMode}
                    onChange={(e) => onSubtitleMaskModeChange?.(e.target.value as SubtitleMaskMode)}
                    className="rounded border border-border bg-bg px-2 py-0.5 text-[10px] text-text-primary focus:border-gold focus:outline-none"
                  >
                    <option value="none">不处理 (None)</option>
                    <option value="blur-box">高斯模糊抹除 (BlurBox)</option>
                    <option value="crop-bottom">底部裁切14%放大 (CropBottom)</option>
                    <option value="gradient-bar">深色渐变垫底条 (GradientBar)</option>
                  </select>
                </div>
              </div>

              {/* 10. 动态 Ken Burns 非均匀微变焦 (P1-4) */}
              <label className="flex items-center justify-between cursor-pointer">
                <span>动态 Ken Burns 非均匀呼吸式变焦</span>
                <input
                  type="checkbox"
                  checked={enableDynamicKenBurns}
                  onChange={(e) => onEnableDynamicKenBurnsChange?.(e.target.checked)}
                  className="accent-gold cursor-pointer"
                />
              </label>

              {/* 11. AI 合规元数据标识 (P1-4) */}
              <label className="flex items-center justify-between cursor-pointer">
                <span>保留 AI 合成内容法规合规标识</span>
                <input
                  type="checkbox"
                  checked={aiComplianceBadge}
                  onChange={(e) => onAiComplianceBadgeChange?.(e.target.checked)}
                  className="accent-gold cursor-pointer"
                />
              </label>
            </div>
          )}
        </div>

        {/* 发布前原创度与平台合规自检 Preflight 报告卡片 */}
        <div className="rounded-lg border border-border bg-surface/75 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <IconSparkles size={13} className="shrink-0 text-gold" />
              <span className="text-[11px] font-semibold text-text-primary leading-snug">
                发布前原创度与合规体检 (Preflight Check)
              </span>
            </div>
            {onRunPreflight && (
              <button
                type="button"
                disabled={isEvaluatingPreflight}
                onClick={onRunPreflight}
                className="shrink-0 whitespace-nowrap rounded-md border border-border bg-surface-elevated px-2 py-1 text-[10px] font-semibold text-text-primary transition hover:border-gold hover:text-gold active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {isEvaluatingPreflight ? "评估中..." : "🔍 立即体检"}
              </button>
            )}
          </div>

          {preflightReport && (
            <div className="space-y-1.5 pt-1 text-[10px]">
              <div className="flex items-center justify-between">
                <span className="text-text-secondary">原创度评分:</span>
                <span
                  className={`font-mono font-bold text-xs ${
                    preflightReport.originalityScore >= 80
                      ? "text-emerald-400"
                      : preflightReport.originalityScore >= 60
                      ? "text-amber-400"
                      : "text-rose-400"
                  }`}
                >
                  {Math.round(preflightReport.originalityScore)} 分
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-text-secondary">平台搬运风险:</span>
                <span
                  className={`rounded px-1.5 py-0.2 font-bold uppercase text-[9px] ${
                    preflightReport.riskLevel === "low"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : preflightReport.riskLevel === "medium"
                      ? "bg-amber-500/20 text-amber-300"
                      : "bg-rose-500/20 text-rose-300"
                  }`}
                >
                  {preflightReport.riskLevel}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-text-secondary">硬字幕遮罩安全:</span>
                <span>{preflightReport.hardSubtitleSafe ? "✅ 达标" : "⚠️ 有打架风险"}</span>
              </div>
              {preflightReport.recommendations.length > 0 && (
                <div className="mt-1 space-y-0.5 rounded bg-bg/50 p-1.5 text-text-muted">
                  {preflightReport.recommendations.map((rec, idx) => (
                    <div key={idx} className="flex items-start gap-1">
                      <span className="text-gold">•</span>
                      <span>{rec}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 多版本母带批量渲染任务池 */}
      <div className="rounded-xl border border-gold/40 bg-surface p-3 space-y-2.5 shadow-[var(--studio-inset-highlight)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <IconLayers size={14} className="shrink-0 text-gold" />
            <span className="text-xs font-bold text-text-primary truncate">
              多版本母带批量导出 (Multi-Variant Export)
            </span>
          </div>
          <span className="shrink-0 whitespace-nowrap text-[9.5px] font-mono text-gold font-semibold">
            多渠道差异微调
          </span>
        </div>
        <p className="text-[10.5px] text-text-muted leading-relaxed">
          基于当前工程自动生成多份针对不同发布渠道微调的母带成品，分别适配微缩放构图、声调微调与胶片质感。
        </p>

        {isFissioning && (
          <div className="rounded-lg border border-gold/30 bg-bg p-2 space-y-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-bold text-gold">{fissionMessage || "正在批量导出多版本母带..."}</span>
              <span className="font-mono font-bold text-gold tabular-nums">{fissionProgress}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-surface-elevated overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-gold to-amber transition-all duration-150"
                style={{ width: `${fissionProgress}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1 text-[10px] text-text-secondary shrink-0">
            <span className="whitespace-nowrap">份数:</span>
            {[3, 5, 10].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => onFissionCountChange(num)}
                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold border whitespace-nowrap tabular-nums transition-all cursor-pointer ${
                  fissionCount === num
                    ? "border-gold/55 bg-gold-muted text-gold"
                    : "border-border bg-bg text-text-muted hover:border-border-strong"
                }`}
              >
                {num}份
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={isFissioning || isRendering}
            onClick={onBatchFission}
            className="btn-gold shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[11px] font-bold disabled:opacity-50 cursor-pointer"
          >
            {isFissioning ? "母带批量压制中..." : `批量导出 ${fissionCount} 份母带`}
          </button>
        </div>
      </div>
    </>
  );
});

export const DedupMatrixCard = MasteringOptionsCard;
