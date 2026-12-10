import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { useUiStore } from "@soli-lume/core";
import {
  detectIpc,
  settingsIpc,
  toolchainIpc,
  type ConfigSnapshot,
} from "@soli-lume/ipc";
import { EnvironmentSection } from "./env";
import { LlmProvidersSection } from "./llm";
import { KeybindingsSection } from "./keys";

vi.mock("sonner", () => ({
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  },
}));

vi.mock("@soli-lume/ipc", async () => {
  const actual =
    await vi.importActual<Record<string, unknown>>("@soli-lume/ipc");
  return {
    ...actual,
    detectIpc: {
      hardwareAcceleration: vi.fn().mockResolvedValue(["videotoolbox"]),
    },
    settingsIpc: {
      ...((actual.settingsIpc as object) || {}),
      testLlm: vi.fn().mockResolvedValue({
        success: true,
        latencyMs: 28,
        message: "DeepSeek 连接正常",
      }),
    },
    toolchainIpc: {
      status: vi.fn().mockResolvedValue({
        platform: "macos-arm64",
        toolsDir: "/tmp/tools",
        ffmpeg: {
          ready: true,
          managed: false,
          path: "/opt/homebrew/bin/ffmpeg",
          version: "ffmpeg 7.0",
          sizeBytes: 1024,
        },
        ffprobe: {
          ready: true,
          managed: false,
          path: "/opt/homebrew/bin/ffprobe",
          version: "ffprobe 7.0",
          sizeBytes: 1024,
        },
        whisperCli: {
          ready: false,
          managed: false,
          path: null,
          version: null,
          sizeBytes: null,
        },
        whisperModel: {
          ready: false,
          managed: false,
          path: null,
          version: null,
          sizeBytes: null,
        },
        recommendedUrls: {
          ffmpeg: "https://evermeet.cx/ffmpeg/getrelease/zip",
          whisperCli: "https://github.com/ggml-org/whisper.cpp/releases/latest",
          whisperModel:
            "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin",
        },
      }),
      download: vi.fn(),
      cancel: vi.fn(),
      openDir: vi.fn(),
    },
  };
});

const MOCK_FORM: ConfigSnapshot = {
  theme: "dark",
  language: "zh-CN",
  llm_provider: "deepseek",
  auto_update: true,
  first_run: false,
  llm_api_key: "sk-test-1234",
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

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("Settings Sections", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useUiStore.setState({ firstRunWizardOpen: false });
  });

  it("EnvironmentSection 展示硬件加速标签、托管工具链并支持打开向导", async () => {
    function Host() {
      const [form, setForm] = useState(MOCK_FORM);
      return <EnvironmentSection form={form} setForm={setForm} />;
    }

    renderWithQuery(<Host />);

    await waitFor(() => {
      expect(detectIpc.hardwareAcceleration).toHaveBeenCalled();
      expect(toolchainIpc.status).toHaveBeenCalled();
      expect(screen.getByText(/VIDEOTOOLBOX/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("明亮影棚"));
    fireEvent.click(screen.getByText("English"));
    fireEvent.click(screen.getByRole("button", { name: "打开初始化向导" }));
    expect(useUiStore.getState().firstRunWizardOpen).toBe(true);
  });

  it("LlmProvidersSection 支持切换厂商、编辑密钥与测试连通性", async () => {
    function Host() {
      const [form, setForm] = useState(MOCK_FORM);
      return <LlmProvidersSection form={form} setForm={setForm} />;
    }

    renderWithQuery(<Host />);

    expect(screen.getByText(/DeepSeek 详细参数/)).toBeInTheDocument();

    fireEvent.click(screen.getByText("OpenAI"));
    expect(screen.getByText(/OpenAI 详细参数/)).toBeInTheDocument();

    const keyInput = screen.getByPlaceholderText(/请输入 OpenAI API Key/);
    fireEvent.change(keyInput, { target: { value: "sk-openai-test" } });

    fireEvent.click(screen.getByRole("button", { name: /测试连通性/ }));
    await waitFor(() => {
      expect(settingsIpc.testLlm).toHaveBeenCalledWith(
        expect.objectContaining({ provider: "open-ai" }),
      );
    });
  });

  it("KeybindingsSection 正确展示全局与制作台快捷键列表", () => {
    render(<KeybindingsSection />);
    expect(screen.getByText("Space")).toBeInTheDocument();
    expect(screen.getByText("⌘ / Ctrl + K")).toBeInTheDocument();
  });
});
