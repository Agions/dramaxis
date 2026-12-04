/**
 * dramaxis v1.4.0 · ToolchainManagerPanel · 托管工具链探测与一键下载面板
 *
 * 在 `/settings` 环境页与 `FirstRunWizard` 首次启动向导之间复用同一套逻辑与状态：
 * - 实时探测 FFmpeg / FFprobe / Whisper-CLI / Whisper Base 离线模型就绪状态
 * - 支持一键流式下载至 `<appDataDir>/tools/{bin,models}`、自定义镜像覆盖与进度条取消
 */

import { useState } from "react";
import { Badge, Button, Card } from "@dramaxis/ui";
import type { ToolEntryStatus, ToolchainComponent } from "@dramaxis/ipc";
import { useToolchain } from "@hooks/toolchain";

const HF_MIRROR_BASE_URL =
  "https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/ggml-base.bin";

interface ToolSpec {
  id: ToolchainComponent;
  title: string;
  subtitle: string;
  required?: boolean;
}

const TOOL_SPECS: ToolSpec[] = [
  {
    id: "ffmpeg",
    title: "FFmpeg + FFprobe 引擎",
    subtitle: "负责抽帧、音频分离、混音闪避与成片压制（必需）",
    required: true,
  },
  {
    id: "whisper_cli",
    title: "Whisper.cpp CLI (whisper-cli)",
    subtitle: "零费用本地离线高速语音转写可执行程序（可选，可用云端 API 替代）",
  },
  {
    id: "whisper_model",
    title: "Whisper Base 离线模型 (~142 MB)",
    subtitle: "中英双语原片对白抽取模型 ggml-base.bin（搭配 whisper-cli 使用）",
  },
];

function formatSize(bytes?: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

function renderStatusBadge(entry: ToolEntryStatus | undefined) {
  if (!entry) return <Badge variant="zinc">待探测</Badge>;
  if (!entry.ready) return <Badge variant="gold">未安装</Badge>;
  return entry.managed ? (
    <Badge variant="emerald">✓ 已托管</Badge>
  ) : (
    <Badge variant="emerald">✓ 系统 PATH</Badge>
  );
}

export interface ToolchainManagerPanelProps {
  compact?: boolean;
}

export function ToolchainManagerPanel({
  compact = false,
}: ToolchainManagerPanelProps) {
  const {
    status,
    isLoading,
    refetch,
    progressByComponent,
    downloadingComponent,
    downloadComponent,
    cancelDownload,
    openToolsDir,
  } = useToolchain();

  const [customUrls, setCustomUrls] = useState<
    Partial<Record<ToolchainComponent, string>>
  >({});
  const [expandedCustom, setExpandedCustom] = useState<
    Partial<Record<ToolchainComponent, boolean>>
  >({});

  const entryFor = (id: ToolchainComponent): ToolEntryStatus | undefined => {
    if (!status) return undefined;
    if (id === "ffmpeg") {
      if (!status.ffmpeg.ready || !status.ffprobe.ready) {
        return {
          ...status.ffmpeg,
          ready: false,
          version: status.ffmpeg.ready
            ? `${status.ffmpeg.version ?? "ffmpeg"}（缺少 ffprobe）`
            : status.ffmpeg.version,
        };
      }
      return status.ffmpeg;
    }
    if (id === "whisper_cli") return status.whisperCli;
    return status.whisperModel;
  };

  const defaultUrlFor = (id: ToolchainComponent): string => {
    if (!status) return "";
    if (id === "ffmpeg") return status.recommendedUrls.ffmpeg;
    if (id === "whisper_cli") return status.recommendedUrls.whisperCli;
    return status.recommendedUrls.whisperModel;
  };

  return (
    <Card className={compact ? "space-y-3 p-4" : "space-y-4"}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-text-primary">
              AppData 托管媒体工具链
            </h3>
            {status?.platform && (
              <Badge variant="zinc" size="sm">
                {status.platform}
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-text-secondary">
            {status?.toolsDir
              ? `托管目录：${status.toolsDir}`
              : "无需污染系统 PATH，下载即用且支持离线手动放入"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void refetch()}
            disabled={isLoading}
          >
            {isLoading ? "探测中..." : "刷新探测"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void openToolsDir()}
          >
            打开目录
          </Button>
        </div>
      </div>

      <div className="space-y-2.5">
        {TOOL_SPECS.map((spec) => {
          const entry = entryFor(spec.id);
          const progress = progressByComponent[spec.id];
          const isBusy = downloadingComponent === spec.id;
          const customUrl = customUrls[spec.id] ?? "";
          const showCustom = Boolean(expandedCustom[spec.id]);
          const sizeLabel = formatSize(entry?.sizeBytes);

          return (
            <div
              key={spec.id}
              className="rounded-xl border border-border bg-surface-elevated p-3 space-y-2"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-text-primary">
                      {spec.title}
                    </span>
                    {renderStatusBadge(entry)}
                    {spec.required && !entry?.ready && (
                      <Badge variant="gold" size="sm">
                        建议安装
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-text-secondary">
                    {spec.subtitle}
                  </p>
                  {entry?.path && (
                    <p
                      className="truncate font-mono text-[10px] text-text-tertiary"
                      title={entry.path}
                    >
                      {entry.path}
                      {entry.version ? ` · ${entry.version}` : ""}
                      {sizeLabel ? ` · ${sizeLabel}` : ""}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {isBusy ? (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => void cancelDownload(spec.id)}
                    >
                      取消下载
                    </Button>
                  ) : (
                    <Button
                      variant={entry?.ready ? "secondary" : "primary"}
                      size="sm"
                      disabled={downloadingComponent !== null}
                      onClick={() =>
                        void downloadComponent(
                          spec.id,
                          customUrl.trim() || null,
                        )
                      }
                    >
                      {entry?.ready ? "重新安装" : "一键下载"}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setExpandedCustom((prev) => ({
                        ...prev,
                        [spec.id]: !prev[spec.id],
                      }))
                    }
                  >
                    镜像
                  </Button>
                </div>
              </div>

              {(isBusy || progress?.phase === "error") && progress && (
                <div className="space-y-1 rounded-lg bg-surface p-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span
                      className={
                        progress.phase === "error"
                          ? "text-red-400"
                          : "text-text-secondary"
                      }
                    >
                      {progress.message}
                    </span>
                    {progress.percent !== null && (
                      <span className="font-mono text-gold">
                        {progress.percent}%
                      </span>
                    )}
                  </div>
                  {isBusy && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                      <div
                        className="h-full bg-gold transition-all duration-200"
                        style={{
                          width: `${progress.percent ?? 35}%`,
                        }}
                      />
                    </div>
                  )}
                </div>
              )}

              {showCustom && (
                <div className="space-y-1.5 border-t border-border/60 pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[10px] font-bold text-text-secondary">
                      自定义下载地址 / 国内镜像（留空则使用官方默认源）
                    </label>
                    {spec.id === "whisper_model" && (
                      <button
                        type="button"
                        onClick={() =>
                          setCustomUrls((prev) => ({
                            ...prev,
                            whisper_model: HF_MIRROR_BASE_URL,
                          }))
                        }
                        className="text-[10px] font-bold text-gold hover:underline"
                      >
                        填入 HF-Mirror 加速源
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={customUrl}
                    onChange={(e) =>
                      setCustomUrls((prev) => ({
                        ...prev,
                        [spec.id]: e.target.value,
                      }))
                    }
                    placeholder={defaultUrlFor(spec.id) || "https://..."}
                    className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px] text-text-primary focus:border-gold focus:outline-none"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
