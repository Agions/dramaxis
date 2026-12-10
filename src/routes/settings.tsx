/**
 * soli-lume v1.4.0 · 设置与模型引擎中心 (Master-Detail 专业工作台布局)
 *
 * - 桌面端采用 macOS System Settings / DaVinci Preferences 风格左右分栏
 * - 分组导航（AI 创作引擎 / 算力与系统 / 效率与交互）+ 实时激活引擎摘要卡
 * - 吸顶玻璃态操作栏 + 脏状态检测（支持 ⌘S / Ctrl+S 快捷保存与一键还原）
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { settingsIpc, type ConfigSnapshot } from "@soli-lume/ipc";
import { useSettingsStore, t } from "@soli-lume/core";
import {
  Button,
  IconCpu,
  IconKeyboard,
  IconMic,
  IconSave,
  IconServer,
  IconSettings,
  IconSparkles,
  IconWave,
  Skeleton,
} from "@soli-lume/ui";
import { toast } from "sonner";
import { LlmProvidersSection } from "@components/settings/llm";

const TtsVoicesSection = lazy(() =>
  import("@components/settings/tts").then((m) => ({ default: m.TtsVoicesSection })),
);
const AsrSection = lazy(() =>
  import("@components/settings/asr").then((m) => ({ default: m.AsrSection })),
);
const ComputeNodesSection = lazy(() =>
  import("@components/settings/compute").then((m) => ({ default: m.ComputeNodesSection })),
);
const EnvironmentSection = lazy(() =>
  import("@components/settings/env").then((m) => ({ default: m.EnvironmentSection })),
);
const KeybindingsSection = lazy(() =>
  import("@components/settings/keys").then((m) => ({ default: m.KeybindingsSection })),
);

export const Route = createFileRoute("/settings")({
  component: SettingsPage,
});

const DEFAULT_SNAPSHOT: ConfigSnapshot = {
  theme: "dark",
  language: "zh-CN",
  llm_provider: "open-ai",
  auto_update: true,
  first_run: true,
  llm_api_key: null,
  llm_base_url: null,
  llm_model: null,
  tts_provider: "edge",
  tts_api_key: null,
  tts_base_url: null,
  tts_voice: null,
  tts_ref_audio_path: null,
  tts_prompt_text: null,
  asr_provider: "auto",
  asr_whisper_cli_path: null,
  asr_whisper_model_path: null,
  asr_api_base_url: null,
  asr_api_model: null,
  asr_api_key: null,
  asr_language: "zh",
};

type SettingsTabId = "llm" | "tts" | "asr" | "compute" | "env" | "keys";

interface NavItem {
  id: SettingsTabId;
  label: string;
  desc: string;
  icon: ReactNode;
  badge?: string;
}

interface NavGroup {
  groupLabel: string;
  items: NavItem[];
}

function SettingsSectionSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-24 w-full rounded-2xl" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
      </div>
    </div>
  );
}

function SettingsPage() {
  const qc = useQueryClient();
  const locale = useSettingsStore((s) => s.locale);
  const isEn = locale === "en-US";
  const [activeTab, setActiveTab] = useState<SettingsTabId>("llm");
  const [form, setForm] = useState<ConfigSnapshot>(DEFAULT_SNAPSHOT);

  const { data: snapshot } = useQuery({
    queryKey: ["settings-snapshot"],
    queryFn: () => settingsIpc.get(),
  });

  useEffect(() => {
    if (snapshot) {
      setForm(snapshot);
      useSettingsStore.getState().syncFromSnapshot(snapshot);
    }
  }, [snapshot]);

  const baseline = snapshot ?? DEFAULT_SNAPSHOT;
  const isDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(baseline),
    [form, baseline],
  );

  const saveMutation = useMutation({
    mutationFn: (snap: ConfigSnapshot) => settingsIpc.set(snap),
    onSuccess: (_, variables) => {
      useSettingsStore.getState().syncFromSnapshot(variables);
      void qc.invalidateQueries({ queryKey: ["settings-snapshot"] });
      toast.success(t("settings.saved", locale) || "设置保存成功");
    },
    onError: (e) => {
      toast.error(t("settings.save_failed", locale) || "保存设置失败", {
        description: e instanceof Error ? e.message : String(e),
      });
    },
  });

  const handleSave = useCallback(() => {
    saveMutation.mutate(form);
  }, [form, saveMutation]);

  const handleReset = useCallback(() => {
    setForm(baseline);
    toast.info("已还原未保存的更改");
  }, [baseline]);

  // ⌘S / Ctrl+S 快捷保存
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (isDirty && !saveMutation.isPending) {
          handleSave();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave, isDirty, saveMutation.isPending]);

  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        groupLabel: isEn ? "AI Engines" : "AI 创作引擎",
        items: [
          {
            id: "llm",
            label: isEn ? "LLM Providers" : "大语言模型",
            desc: isEn
              ? "Configure 10+ cloud & local LLM inference providers"
              : "配置 10 大云端与本地 LLM 推理路由",
            icon: <IconSparkles size={14} />,
            badge: "10",
          },
          {
            id: "tts",
            label: isEn ? "TTS Voice Engine" : "TTS 配音引擎",
            desc: isEn
              ? "48kHz narration synthesis & zero-shot voice cloning"
              : "48kHz 旁白合成与声音克隆参数",
            icon: <IconMic size={14} />,
            badge: "4",
          },
          {
            id: "asr",
            label: isEn ? "ASR Transcription" : "ASR 语音转写",
            desc: isEn
              ? "Local Whisper & cloud speech alignment"
              : "Whisper 本地模型与云端对齐识别",
            icon: <IconWave size={14} />,
            badge: "Local",
          },
        ],
      },
      {
        groupLabel: isEn ? "Compute & System" : "算力与系统",
        items: [
          {
            id: "compute",
            label: isEn ? "Compute Cluster" : "算力集群",
            desc: isEn
              ? "LAN multi-node inference & render scheduling"
              : "局域网多节点推理与渲染调度",
            icon: <IconServer size={14} />,
            badge: "LAN",
          },
          {
            id: "env",
            label: isEn ? "System & Hardware" : "系统与硬件加速",
            desc: isEn
              ? "GPU acceleration, FFmpeg toolchain & updates"
              : "GPU 编解码探测、FFmpeg 工具链与更新",
            icon: <IconCpu size={14} />,
          },
        ],
      },
      {
        groupLabel: isEn ? "Productivity" : "效率与交互",
        items: [
          {
            id: "keys",
            label: isEn ? "Keybindings" : "快捷键字典",
            desc: isEn
              ? "Full studio keyboard shortcuts reference"
              : "查看全工作台键盘映射与剪辑热键",
            icon: <IconKeyboard size={14} />,
          },
        ],
      },
    ],
    [isEn],
  );
  const allItems = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups]);
  const activeMeta = allItems.find((item) => item.id === activeTab) ?? allItems[0]!;

  return (
    <div className="flex h-full w-full flex-col lg:flex-row overflow-hidden bg-bg select-none">
      {/* ── 桌面端左侧分组导航栏 ── */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between border-r border-border bg-surface/55 p-4">
        <div className="space-y-5 overflow-y-auto pr-0.5">
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-gold/30 bg-gold-muted text-gold shadow-[var(--studio-inset-highlight)]">
              <IconSettings size={15} />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-black tracking-tight text-text-primary truncate">
                {isEn ? "Settings & Engines" : "全局设置与引擎"}
              </h1>
              <p className="text-[10.5px] text-text-muted truncate">
                Preferences & Engines
              </p>
            </div>
          </div>

          <nav className="space-y-4" aria-label="设置分类导航">
            {navGroups.map((group) => (
              <div key={group.groupLabel} className="space-y-1">
                <div className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  {group.groupLabel}
                </div>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveTab(item.id)}
                        className={`group flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-all duration-150 cursor-pointer ${
                          active
                            ? "border border-gold/35 bg-surface-elevated text-text-primary font-semibold shadow-[var(--studio-inset-highlight)]"
                            : "border border-transparent text-text-secondary hover:bg-surface-elevated/60 hover:text-text-primary"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                              active
                                ? "border-gold/35 bg-gold-muted text-gold"
                                : "border-border bg-surface text-text-muted group-hover:text-text-primary"
                            }`}
                          >
                            {item.icon}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badge && (
                          <span
                            className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                              active
                                ? "bg-gold-muted text-gold font-bold"
                                : "bg-surface text-text-muted border border-border"
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* 底部：当前激活引擎与配置同步状态卡 */}
        <div className="mt-4 rounded-xl border border-border bg-surface-elevated/75 p-3 space-y-2 shadow-[var(--studio-inset-highlight)]">
          <div className="flex items-center justify-between text-[10.5px]">
            <span className="font-semibold text-text-secondary">
              {isEn ? "Sync Status" : "配置状态"}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold ${
                isDirty ? "text-amber-400" : "text-emerald-400"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isDirty ? "bg-amber-400 animate-pulse" : "bg-emerald-400"
                }`}
              />
              {isDirty
                ? isEn
                  ? "Unsaved"
                  : "未保存修改"
                : isEn
                  ? "Synced"
                  : "已同步"}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 border-t border-border-subtle pt-2 font-mono text-[10px]">
            <div className="rounded-lg bg-surface px-1.5 py-1 truncate">
              <div className="text-[9px] text-text-muted">LLM</div>
              <div className="text-text-primary truncate">{form.llm_provider}</div>
            </div>
            <div className="rounded-lg bg-surface px-1.5 py-1 truncate">
              <div className="text-[9px] text-text-muted">TTS</div>
              <div className="text-text-primary truncate">{form.tts_provider}</div>
            </div>
            <div className="rounded-lg bg-surface px-1.5 py-1 truncate">
              <div className="text-[9px] text-text-muted">ASR</div>
              <div className="text-text-primary truncate">{form.asr_provider}</div>
            </div>
          </div>
        </div>
      </aside>

      {/* ── 移动端 / 窄屏顶部横向导航条 ── */}
      <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto border-b border-border bg-surface/70 px-4 py-2.5 shrink-0">
        {allItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                active
                  ? "border-gold/40 bg-gold-muted text-gold font-semibold"
                  : "border-border bg-surface-elevated text-text-secondary"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── 右侧独立滚动主内容区 ── */}
      <main className="flex flex-1 min-w-0 flex-col overflow-hidden">
        {/* 吸顶玻璃态操作栏 */}
        <header className="glass-panel z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 border-x-0 border-t-0 px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold/30 bg-gold-muted text-gold">
              {activeMeta.icon}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black tracking-tight text-text-primary truncate">
                  {activeMeta.label}
                </h2>
                {isDirty && (
                  <span className="rounded-md border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                    {isEn ? "Modified" : "已修改"}
                  </span>
                )}
              </div>
              <p className="text-xs text-text-secondary truncate">
                {activeMeta.desc}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isDirty && (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleReset}
                disabled={saveMutation.isPending}
              >
                {isEn ? "Discard" : "还原更改"}
              </Button>
            )}
            <Button
              variant="primary"
              size="md"
              loading={saveMutation.isPending}
              icon={<IconSave size={14} />}
              onClick={handleSave}
            >
              <span>
                {saveMutation.isPending
                  ? isEn
                    ? "Saving..."
                    : "正在保存..."
                  : isEn
                    ? "Save Settings"
                    : "保存全局配置"}
              </span>
              <kbd className="ml-1 hidden sm:inline rounded border border-zinc-950/20 bg-zinc-950/15 px-1 py-0.5 font-mono text-[10px]">
                ⌘S
              </kbd>
            </Button>
          </div>
        </header>

        {/* 分区内容滚动容器 */}
        <div className="flex-1 overflow-y-auto px-6 py-6 md:px-8">
          <div className="mx-auto max-w-4xl animate-fade-in">
            <Suspense fallback={<SettingsSectionSkeleton />}>
              {activeTab === "llm" && (
                <LlmProvidersSection form={form} setForm={setForm} />
              )}
              {activeTab === "tts" && (
                <TtsVoicesSection form={form} setForm={setForm} />
              )}
              {activeTab === "asr" && (
                <AsrSection form={form} setForm={setForm} />
              )}
              {activeTab === "compute" && <ComputeNodesSection />}
              {activeTab === "env" && (
                <EnvironmentSection form={form} setForm={setForm} />
              )}
              {activeTab === "keys" && <KeybindingsSection />}
            </Suspense>
          </div>
        </div>
      </main>
    </div>
  );
}
