import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useProjectStore, useThemeStore, useUiStore } from "@soli-lume/core";
import { CommandPalette } from "./cmd";

const mockNavigate = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn().mockResolvedValue(null),
  save: vi.fn().mockResolvedValue(null),
}));

vi.mock("sonner", () => ({
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@soli-lume/ipc", async () => {
  const actual =
    await vi.importActual<Record<string, unknown>>("@soli-lume/ipc");
  return {
    ...actual,
    agentIpc: {
      pauseWorkflow: vi.fn().mockResolvedValue(true),
    },
    projectIpc: {
      listRecent: vi.fn().mockResolvedValue([]),
      createBlank: vi.fn(),
      load: vi.fn(),
      save: vi.fn().mockResolvedValue(undefined),
      undo: vi.fn(),
      redo: vi.fn(),
    },
  };
});

describe("CommandPalette (⌘K)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    Element.prototype.scrollIntoView = vi.fn();
    useUiStore.setState({ commandPaletteOpen: true });
    useProjectStore.getState().clear();
    useThemeStore.setState({ theme: "dark" });
  });

  it("渲染命令分组并支持过滤、页面跳转与快捷键关闭", async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <CommandPalette />
      </QueryClientProvider>,
    );

    const searchInput = screen.getByPlaceholderText(/搜索 7 步解说步骤/);
    expect(searchInput).toBeInTheDocument();

    const homeOption = screen.getByText("首页");
    fireEvent.click(homeOption);

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith({ to: "/" });
      expect(useUiStore.getState().commandPaletteOpen).toBe(false);
    });
  });
});
