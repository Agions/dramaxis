/**
 * dramaxis v1.4.0 · export/index.tsx · 剪映原生工程草稿与多平台交付工坊
 *
 * 状态与 IPC 编排已下沉至 `@hooks/export` (`useExportController`)，视图保持纯粹聚合。
 */

import { memo } from "react";
import type { ProjectRecord } from "@dramaxis/ipc";
import { useExportController } from "@hooks/export";
import { CapcutDraftCard } from "./draft";
import { DedupMatrixCard } from "./master";
import { PlatformRenderCard } from "./render";
import { ProExportCard } from "./pro";

export interface ExportStudioPanelProps {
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

export const ExportStudioPanel = memo(function ExportStudioPanel(
  props: ExportStudioPanelProps,
) {
  const ctrl = useExportController(props);

  return (
    <div className="flex flex-col gap-3">
      {/* 剪映原生草稿卡片 */}
      <CapcutDraftCard
        isExportingDraft={ctrl.isExportingDraft}
        exportedDraft={ctrl.exportedDraft}
        onExportJianying={ctrl.handleExportJianying}
        onOpenDraftFolder={ctrl.handleOpenDraftFolder}
        onLaunchJianying={ctrl.handleLaunchJianying}
        ambientLabel={ctrl.ambientLabel}
        ambientPath={ctrl.ambientPath}
        ambientVolume={ctrl.ambientVolume}
        onSelectAmbientAudio={ctrl.handleSelectAmbientAudio}
        onAmbientVolumeChange={ctrl.setAmbientVolume}
        bgmLabel={ctrl.bgmLabel}
        bgmPath={ctrl.bgmPath}
        bgmVolume={ctrl.bgmVolume}
        onSelectBgmAudio={ctrl.handleSelectBgmAudio}
        onBgmVolumeChange={ctrl.setBgmVolume}
        subtitleStyle={ctrl.subtitleStyle}
        onSubtitleStyleChange={ctrl.setSubtitleStyle}
        enableAudioDucking={ctrl.enableAudioDucking}
        onEnableAudioDuckingChange={ctrl.setEnableAudioDucking}
        bgmDuckingLevel={ctrl.bgmDuckingLevel}
        onBgmDuckingLevelChange={ctrl.setBgmDuckingLevel}
      />

      {/* 多平台母带定制与参数矩阵卡片 */}
      <DedupMatrixCard
        antiDupZoom={props.antiDupZoom}
        onAntiDupZoomChange={props.onAntiDupZoomChange}
        enableAmbientBlur={props.enableAmbientBlur}
        onEnableAmbientBlurChange={props.onEnableAmbientBlurChange}
        dedupIntensity={ctrl.dedupIntensity}
        onApplyPreset={ctrl.handleApplyPreset}
        showAdvancedDedup={ctrl.showAdvancedDedup}
        onToggleAdvancedDedup={() =>
          ctrl.setShowAdvancedDedup(!ctrl.showAdvancedDedup)
        }
        enableSpeed={ctrl.enableSpeed}
        onEnableSpeedChange={ctrl.setEnableSpeed}
        speedRate={ctrl.speedRate}
        onSpeedRateChange={ctrl.setSpeedRate}
        enableMirror={ctrl.enableMirror}
        onEnableMirrorChange={ctrl.setEnableMirror}
        enableNoise={ctrl.enableNoise}
        onEnableNoiseChange={ctrl.setEnableNoise}
        noiseStrength={ctrl.noiseStrength}
        onNoiseStrengthChange={ctrl.setNoiseStrength}
        enableFpsDrift={ctrl.enableFpsDrift}
        onEnableFpsDriftChange={ctrl.setEnableFpsDrift}
        enablePitchShift={ctrl.enablePitchShift}
        onEnablePitchShiftChange={ctrl.setEnablePitchShift}
        pitchShiftRate={ctrl.pitchShiftRate}
        onPitchShiftRateChange={ctrl.setPitchShiftRate}
        enableBgmReverb={ctrl.enableBgmReverb}
        onEnableBgmReverbChange={ctrl.setEnableBgmReverb}
        enableMetadataScrub={ctrl.enableMetadataScrub}
        onEnableMetadataScrubChange={ctrl.setEnableMetadataScrub}
        subtitleMaskMode={ctrl.subtitleMaskMode}
        onSubtitleMaskModeChange={ctrl.setSubtitleMaskMode}
        enableDynamicKenBurns={ctrl.enableDynamicKenBurns}
        onEnableDynamicKenBurnsChange={ctrl.setEnableDynamicKenBurns}
        aiComplianceBadge={ctrl.aiComplianceBadge}
        onAiComplianceBadgeChange={ctrl.setAiComplianceBadge}
        preflightReport={ctrl.preflightReport}
        isEvaluatingPreflight={ctrl.isEvaluatingPreflight}
        onRunPreflight={ctrl.handleRunPreflight}
        isFissioning={ctrl.isFissioning}
        isRendering={ctrl.isRendering}
        fissionCount={ctrl.fissionCount}
        onFissionCountChange={ctrl.setFissionCount}
        fissionProgress={ctrl.fissionProgress}
        fissionMessage={ctrl.fissionMessage}
        onBatchFission={ctrl.handleBatchFission}
      />

      {/* 多平台直导与硬件加速压制卡片 */}
      <PlatformRenderCard
        isRendering={ctrl.isRendering}
        activePreset={ctrl.activePreset}
        renderProgress={ctrl.renderProgress}
        renderPhase={ctrl.renderPhase}
        renderedVideoPath={ctrl.renderedVideoPath}
        onRenderPreset={ctrl.handleRenderVideo}
        onOpenVideoFolder={ctrl.handleOpenVideoFolder}
      />

      {/* 专业 NLE 交接 (FCPXML 1.10) 与创作者资产模板包 (.dramaxis-pack) */}
      <ProExportCard
        isExportingFcpxml={ctrl.isExportingFcpxml}
        exportedFcpxmlPath={ctrl.exportedFcpxmlPath}
        onExportFcpxml={ctrl.handleExportFcpxml}
        onOpenFcpxmlFolder={ctrl.handleOpenVideoFolder}
        isExportingPack={ctrl.isExportingPack}
        isImportingPack={ctrl.isImportingPack}
        importedPackName={ctrl.importedPackName}
        onExportPack={ctrl.handleExportPack}
        onImportPack={ctrl.handleImportPack}
      />
    </div>
  );
});

export { CapcutDraftCard } from "./draft";
export { MasteringOptionsCard, DedupMatrixCard } from "./master";
export { PlatformRenderCard } from "./render";
export { ProExportCard } from "./pro";
