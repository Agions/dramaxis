/**
 * soli-lume v1.4.0 · FirstRunWizard · 首次启动初始化向导
 *
 * 轻量安装包落地后的 3 步冷启动体验：
 * 1. 环境自检与 AppData 托管工具链按需下载（复用 ToolchainManagerPanel）
 * 2. 快速配置核心 AI 剧本大模型与免费免密钥 Edge-TTS
 * 3. 确认就绪并持久化 `first_run: false` 至 config.json + Vault
 */

import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Badge, Button, Modal } from "@soli-lume/ui";
import { useSettingsStore, useUiStore } from "@soli-lume/core";
import {
  settingsIpc,
  type ConfigSnapshot,
  type LlmTestResult,
} from "@soli-lume/ipc";
import { toast } from "sonner";
import { LLM_OPTIONS } from "@components/settings/llm/opt";
import { ToolchainManagerPanel } from "@components/settings/tools";
import { useToolchain } from "@hooks/toolchain";

const WIZARD_LLM_IDS = new Set([
  "deepseek",
  "qwen",
  "open-ai",
  "glm5",
  "local",
]);

const WIZARD_STEPS = [
  { id: 0, title: "1 · 工具链体检" },
  { id: 1, title: "2 · AI 大脑配置" },
  { id: 2, title: "3 · 开始创作" },
] as const;

const FALLBACK_CONFIG: ConfigSnapshot = {
  theme: "dark",
  language: "zh-CN",
  llm_provider: "deepseek",
  auto_update: true,
  first_run: false,
  llm_api_key: null,
  llm_base_url: null,
  llm_model: "deepseek-v4-pro",
  tts_provider: "edge",
  tts_api_key: null,
  tts_base_url: null,
  tts_voice: null,
  tts_model: null,
  tts_ref_audio_path: null,
  tts_prompt_text: null,
  agent_model_matrix: null,
  asr_provider: "auto",
  asr_whisper_cli_path: null,
  asr_whisper_model_path: null,
  asr_api_base_url: null,
  asr_api_model: null,
  asr_api_key: null,
  asr_language: "zh",
};

export function FirstRunWizard() {
  const qc = useQueryClient();
  const open = useUiStore((s) => s.firstRunWizardOpen);
  const close = useUiStore((s) => s.closeFirstRunWizard);
  const { status: toolchain } = useToolchain();

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [testingLlm, setTestingLlm] = useState(false);
  const [testResult, setTestResult] = useState<LlmTestResult | null>(null);
  const [form, setForm] = useState<ConfigSnapshot>(FALLBACK_CONFIG);

  const featuredLlms = useMemo(
    () => LLM_OPTIONS.filter((opt) => WIZARD_LLM_IDS.has(opt.id)),
    [],
  );

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setTestResult(null);
    void settingsIpc
      .get()
      .then((snap) => {
        if (snap) {
          setForm({
            ...FALLBACK_CONFIG,
            ...snap,
            tts_provider: snap.tts_provider || "edge",
          });
        }
      })
      .catch(() => {
        // 测试/非 Tauri 环境保留默认值
      });
  }, [open]);

  const selectedLlmMeta =
    featuredLlms.find((l) => l.id === form.llm_provider) ?? featuredLlms[0];

  const handleTestLlm = async () => {
    setTestingLlm(true);
    setTestResult(null);
    try {
      const res = await settingsIpc.testLlm({
        provider: form.llm_provider,
        apiKey: form.llm_api_key ?? "",
        model: form.llm_model ?? selectedLlmMeta?.defaultModel ?? null,
        baseUrl: form.llm_base_url ?? null,
      });
      setTestResult(res);
      if (res.success) {
        toast.success(`连通性测试通过 (${res.latencyMs}ms)`);
      } else {
        toast.error(res.message);
      }
    } catch (e) {
      toast.error(
        `连通性测试失败: ${e instanceof Error ? e.message : String(e)}`,
      );
    } finally {
      setTestingLlm(false);
    }
  };

  const finalizeWizard = async (saveChanges: boolean) => {
    setSaving(true);
    try {
      const latest = await settingsIpc.get().catch(() => null);
      const nextSnap: ConfigSnapshot = saveChanges
        ? {
            ...(latest ?? FALLBACK_CONFIG),
            ...form,
            first_run: false,
            llm_model:
              form.llm_model || selectedLlmMeta?.defaultModel || "deepseek-v4-pro",
          }
        : {
            ...(latest ?? form),
            first_run: false,
          };

      await settingsIpc.set(nextSnap);
      useSettingsStore.getState().syncFromSnapshot(nextSnap);
      qc.setQueryData(["settings-snapshot"], nextSnap);
      void qc.invalidateQueries({ queryKey: ["settings-snapshot"] });
      close();
      if (saveChanges) {
        toast.success("初始化向导已完成，欢迎进入 soli-lume 创作工坊！");
      }
    } catch {
      close();
    } finally {
      setSaving(false);
    }
  };

  const ffmpegReady = Boolean(toolchain?.ffmpeg.ready && toolchain?.ffprobe.ready);
  const whisperReady = Boolean(
    toolchain?.whisperCli.ready && toolchain?.whisperModel.ready,
  );

  return (
    <Modal
      open={open}
      onClose={() => void finalizeWizard(false)}
      maxWidth="2xl"
      title={
        <div className="flex items-center gap-2.5">
          <span>欢迎使用 soli-lume 剧枢 Studio</span>
          <Badge variant="gold" size="sm">
            首次初始化
          </Badge>
        </div>
      }
      description="轻量安装包仅在需要时将核心媒体引擎与离线模型托管至本地 AppData 目录"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <Button
            variant="ghost"
            size="sm"
            disabled={saving}
            onClick={() => void finalizeWizard(false)}
          >
            跳过，稍后在设置中配置
          </Button>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                上一步
              </Button>
            )}
            {step < 2 ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setStep((s) => Math.min(2, s + 1))}
              >
                下一步
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                loading={saving}
                onClick={() => void finalizeWizard(true)}
              >
                完成配置并进入工作室
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* 步骤指示条 */}
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-surface-elevated p-1.5">
          {WIZARD_STEPS.map((item) => {
            const active = step === item.id;
            const passed = step > item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setStep(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? "bg-gold text-zinc-950 shadow-sm"
                    : passed
                      ? "bg-emerald-500/10 text-emerald-400"
                      : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {item.title}
              </button>
            );
          })}
        </div>

        {/* Step 1: 媒体引擎与离线模型 */}
        {step === 0 && <ToolchainManagerPanel compact />}

        {/* Step 2: AI 大脑与配音 */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-xs font-bold text-text-secondary">
                选择主力剧本推理模型 (LLM)
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {featuredLlms.map((item) => {
                  const selected = form.llm_provider === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          llm_provider: item.id,
                          llm_model: item.defaultModel,
                        }))
                      }
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2.5 text-center transition ${
                        selected
                          ? "border-gold bg-gold-muted text-gold"
                          : "border-border bg-surface-elevated text-text-secondary hover:border-zinc-600"
                      }`}
                    >
                      <span className="text-base">{item.icon}</span>
                      <span className="text-[11px] font-bold">{item.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-text-secondary">
                  API Key（Ollama 本地可留空）
                </label>
                <input
                  type="password"
                  value={form.llm_api_key ?? ""}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      llm_api_key: e.target.value || null,
                    }))
                  }
                  placeholder="sk-..."
                  className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 font-mono text-xs text-text-primary focus:border-gold focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-text-secondary">
                  模型 ID
                </label>
                <input
                  type="text"
                  value={form.llm_model ?? ""}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      llm_model: e.target.value || null,
                    }))
                  }
                  placeholder={selectedLlmMeta?.defaultModel ?? "deepseek-v4-pro"}
                  className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 font-mono text-xs text-text-primary focus:border-gold focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-elevated p-3">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-text-primary">
                  默认语音引擎：Edge-TTS（微软 48kHz · 免费免密钥）
                </div>
                <div className="text-[11px] text-text-secondary">
                  随时可在工坊或设置中心切换 OpenAI TTS / MiniMax / GPT-SoVITS 声音克隆
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                loading={testingLlm}
                onClick={() => void handleTestLlm()}
              >
                ⚡ 测试 LLM 连通性
              </Button>
            </div>

            {testResult && (
              <div
                className={`rounded-xl border px-3 py-2 text-xs ${
                  testResult.success
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                    : "border-red-500/40 bg-red-500/10 text-red-300"
                }`}
              >
                {testResult.message}（耗时 {testResult.latencyMs}ms）
              </div>
            )}
          </div>
        )}

        {/* Step 3: 就绪摘要 */}
        {step === 2 && (
          <div className="space-y-3 rounded-xl border border-border bg-surface-elevated p-4">
            <h4 className="text-xs font-bold text-text-primary">
              工作台就绪清单
            </h4>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg border border-border bg-surface p-2.5 text-xs">
                <span className="text-text-secondary">媒体处理 FFmpeg</span>
                <Badge variant={ffmpegReady ? "emerald" : "gold"}>
                  {ffmpegReady ? "✓ 已就绪" : "待安装"}
                </Badge>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border bg-surface p-2.5 text-xs">
                <span className="text-text-secondary">离线 ASR Whisper</span>
                <Badge variant={whisperReady ? "emerald" : "zinc"}>
                  {whisperReady ? "✓ 已就绪" : "可选/云端替代"}
                </Badge>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border bg-surface p-2.5 text-xs">
                <span className="text-text-secondary">主力推理模型</span>
                <span className="font-mono text-[11px] font-bold text-text-primary">
                  {form.llm_provider} / {form.llm_model || "default"}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border bg-surface p-2.5 text-xs">
                <span className="text-text-secondary">默认配音合成</span>
                <span className="font-mono text-[11px] font-bold text-emerald-400">
                  {form.tts_provider || "edge"}
                </span>
              </div>
            </div>
            {!ffmpegReady && (
              <p className="text-[11px] text-amber-300">
                提示：当前未检测到 FFmpeg，可在上一步点击「一键下载」或稍后在「设置 → 系统与硬件加速」安装；本地无 FFmpeg 时仅支持脚本创作，视频压制需依赖 FFmpeg。
              </p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
