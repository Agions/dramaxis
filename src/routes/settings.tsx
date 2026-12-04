/**
 * dramaxis v1.3.0 · 设置与模型引擎中心 (深度模块化与组件化架构)
 *
 * @author Agions
 * @copyright (c) 2026 Dramaxis. All rights reserved.
 */

import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { settingsIpc, type ConfigSnapshot } from "@dramaxis/ipc";
import { useSettingsStore, t } from "@dramaxis/core";
import {
  Button,
  IconCpu,
  IconKeyboard,
  IconMic,
  IconSave,
  IconServer,
  IconSparkles,
  IconWave,
  Tabs,
} from "@dramaxis/ui";
import { toast } from "sonner";
import { LlmProvidersSection } from "@components/settings/llm";
import { TtsVoicesSection } from "@components/settings/tts";
import { AsrSection } from "@components/settings/asr";
import { ComputeNodesSection } from "@components/settings/compute";
import { EnvironmentSection } from "@components/settings/env";
import { KeybindingsSection } from "@components/settings/keys";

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

function SettingsPage() {
  const qc = useQueryClient();
  const locale = useSettingsStore((s) => s.locale);
  const [activeTab, setActiveTab] = useState<string>("llm");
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

  const saveMutation = useMutation({
    mutationFn: (snap: ConfigSnapshot) => settingsIpc.set(snap),
    onSuccess: (_, variables) => {
      useSettingsStore.getState().syncFromSnapshot(variables);
      void qc.invalidateQueries({ queryKey: ["settings-snapshot"] });
      void qc.invalidateQueries({ queryKey: ["app-config-settings"] });
      toast.success(t("settings.saved", locale) || "设置保存成功");
    },
    onError: (e) => {
      toast.error(t("settings.save_failed", locale) || "保存设置失败", {
        description: e instanceof Error ? e.message : String(e),
      });
    },
  });

  const handleSave = () => {
    saveMutation.mutate(form);
  };

  const TAB_ITEMS = [
    { id: "llm", label: "大语言模型", icon: <IconSparkles size={13} />, badge: "10" },
    { id: "tts", label: "TTS 配音引擎", icon: <IconMic size={13} />, badge: "4" },
    { id: "asr", label: "ASR 语音转写", icon: <IconWave size={13} />, badge: "Local" },
    { id: "compute", label: "算力集群", icon: <IconServer size={13} />, badge: "LAN" },
    { id: "env", label: "系统与硬件加速", icon: <IconCpu size={13} /> },
    { id: "keys", label: "快捷键字典", icon: <IconKeyboard size={13} /> },
  ];

  return (
    <div className="h-full w-full overflow-y-auto bg-bg p-6 md:p-8 select-none">
      <div className="mx-auto max-w-5xl space-y-6 animate-fade-in">
        {/* 顶部标题与保存按钮 */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-border pb-5">
          <div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-text-primary">
              全局设置与引擎配置
            </h1>
            <p className="mt-1 text-xs text-text-secondary">
              管理 10 大 LLM 大模型、48kHz 配音合成、GPU 硬件加速与快捷键
            </p>
          </div>
          <Button
            variant="primary"
            size="md"
            loading={saveMutation.isPending}
            icon={<IconSave size={14} />}
            onClick={handleSave}
          >
            {saveMutation.isPending ? "正在保存..." : "保存全局配置"}
          </Button>
        </div>

        {/* 导航 Tabs */}
        <Tabs items={TAB_ITEMS} activeId={activeTab} onChange={setActiveTab} />

        {/* Tab 内容区 */}
        <div className="pt-2">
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
        </div>
      </div>
    </div>
  );
}
