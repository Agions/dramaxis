import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useUiStore } from "@soli-lume/core";
import { settingsIpc, toolchainIpc, type ConfigSnapshot } from "@soli-lume/ipc";
import { FirstRunWizard } from "./wizard";

vi.mock("@soli-lume/ipc", async () => {
  const actual =
    await vi.importActual<Record<string, unknown>>("@soli-lume/ipc");
  return {
    ...actual,
    settingsIpc: {
      ...((actual.settingsIpc as object) || {}),
      get: vi.fn(),
      set: vi.fn().mockResolvedValue(undefined),
      testLlm: vi.fn().mockResolvedValue({
        success: true,
        latencyMs: 36,
        message: "DeepSeek 连通性测试通过",
      }),
    },
    toolchainIpc: {
      ...((actual.toolchainIpc as object) || {}),
      status: vi.fn(),
      download: vi.fn(),
      cancel: vi.fn().mockResolvedValue(true),
      openDir: vi.fn().mockResolvedValue("/tmp/soli-lume/tools"),
    },
  };
});

const INITIAL_CONFIG: ConfigSnapshot = {
  theme: "dark",
  language: "zh-CN",
  llm_provider: "deepseek",
  auto_update: true,
  first_run: true,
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

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("FirstRunWizard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useUiStore.setState({ firstRunWizardOpen: true });
    vi.mocked(settingsIpc.get).mockResolvedValue(INITIAL_CONFIG);
    vi.mocked(toolchainIpc.status).mockResolvedValue({
      platform: "macos-arm64",
      toolsDir: "/tmp/soli-lume/tools",
      ffmpeg: {
        ready: false,
        managed: false,
        path: null,
        version: null,
        sizeBytes: null,
      },
      ffprobe: {
        ready: false,
        managed: false,
        path: null,
        version: null,
        sizeBytes: null,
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
    });
    vi.mocked(toolchainIpc.download).mockResolvedValue({
      platform: "macos-arm64",
      toolsDir: "/tmp/soli-lume/tools",
      ffmpeg: {
        ready: true,
        managed: true,
        path: "/tmp/soli-lume/tools/bin/ffmpeg",
        version: "ffmpeg version 7.0",
        sizeBytes: 60_000_000,
      },
      ffprobe: {
        ready: true,
        managed: true,
        path: "/tmp/soli-lume/tools/bin/ffprobe",
        version: "ffprobe version 7.0",
        sizeBytes: 60_000_000,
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
    });
  });

  it("支持触发 FFmpeg 一键下载并走完 3 步初始化落盘 first_run=false", async () => {
    renderWithQuery(<FirstRunWizard />);

    await waitFor(() => {
      expect(screen.getByText("FFmpeg + FFprobe 引擎")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "刷新探测" }));
    fireEvent.click(screen.getByRole("button", { name: "打开目录" }));
    await waitFor(() => {
      expect(toolchainIpc.openDir).toHaveBeenCalled();
    });

    const mirrorButtons = screen.getAllByRole("button", { name: "镜像" });
    fireEvent.click(mirrorButtons[2]!);
    fireEvent.click(screen.getByRole("button", { name: "填入 HF-Mirror 加速源" }));

    const downloadButtons = screen.getAllByRole("button", { name: "一键下载" });
    fireEvent.click(downloadButtons[0]!);

    await waitFor(() => {
      expect(toolchainIpc.download).toHaveBeenCalledWith(
        "ffmpeg",
        null,
        expect.any(Function),
      );
    });

    await waitFor(() => {
      expect(screen.getByText("✓ 已托管")).toBeInTheDocument();
    });

    // Step 2: AI 大脑配置
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    expect(screen.getByText("选择主力剧本推理模型 (LLM)")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /测试 LLM 连通性/ }),
    );
    await waitFor(() => {
      expect(settingsIpc.testLlm).toHaveBeenCalled();
    });

    // Step 3: 完成并进入工作室
    fireEvent.click(screen.getByRole("button", { name: "下一步" }));
    expect(screen.getByText("工作台就绪清单")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "完成配置并进入工作室" }),
    );

    await waitFor(() => {
      expect(settingsIpc.set).toHaveBeenCalledWith(
        expect.objectContaining({ first_run: false }),
      );
      expect(useUiStore.getState().firstRunWizardOpen).toBe(false);
    });
  });

  it("点击跳过向导同样关闭弹窗并将 first_run 置为 false", async () => {
    renderWithQuery(<FirstRunWizard />);

    fireEvent.click(
      screen.getByRole("button", { name: "跳过，稍后在设置中配置" }),
    );

    await waitFor(() => {
      expect(settingsIpc.set).toHaveBeenCalledWith(
        expect.objectContaining({ first_run: false }),
      );
      expect(useUiStore.getState().firstRunWizardOpen).toBe(false);
    });
  });
});
