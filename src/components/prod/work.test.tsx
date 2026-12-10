import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProductionWorkspace } from "./work";
import { usePlaybackStore, useWorkshopStore } from "@soli-lume/core";

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (path: string) => `asset://localhost/${path}`,
}));

vi.mock("@soli-lume/ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@soli-lume/ipc")>();
  return {
    ...actual,
    assetsIpc: {
      generateProxy: vi.fn(),
      getWaveformPeaks: vi.fn().mockResolvedValue({ peaks: [] }),
    },
    compilationIpc: {
      buildPlan: vi.fn(),
      updateCard: vi.fn(),
      compileToEdl: vi.fn(),
      toEdl: vi.fn(),
    },
  };
});

describe("ProductionWorkspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useWorkshopStore.getState().resetProjectState();
    usePlaybackStore.getState().reset();
  });

  it("未导入视频时常驻渲染监看台并展示单视频引导 CTA", () => {
    const onImportVideo = vi.fn();
    render(
      <ProductionWorkspace
        hasUploadedVideo={false}
        mediaFiles={[]}
        onImportVideo={onImportVideo}
      />,
    );

    expect(screen.getByText("主创片源")).toBeInTheDocument();
    expect(screen.getByText("收起监看台")).toBeInTheDocument();
    expect(
      screen.getByText("导入单集短剧原片，开启 6-Agent 全自动创作闭环"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText("导入原片视频素材"));
    expect(onImportVideo).toHaveBeenCalledTimes(1);
  });

  it("已导入视频且含切片时点击分镜卡片联动跳转播放时间", () => {
    useWorkshopStore.getState().setSceneCuts([
      {
        id: 1,
        time: "00:00 - 00:08",
        tag: "天台对峙开场",
        emotion: "悬疑",
        cutSec: 0,
      },
      {
        id: 2,
        time: "00:08 - 00:18",
        tag: "真相反转揭晓",
        emotion: "高能",
        cutSec: 8,
      },
    ]);

    render(
      <ProductionWorkspace
        hasUploadedVideo={true}
        mediaPath="/tmp/ep1.mp4"
        mediaDuration={45}
        mediaFiles={[
          {
            path: "/tmp/ep1.mp4",
            duration_seconds: 45,
            resolution: "1080x1920",
            codec: "h264",
            file_size_bytes: 1024,
            import_time: "2026-12-04T00:00:00Z",
          },
        ]}
        onImportVideo={vi.fn()}
      />,
    );

    expect(screen.getByText("ep1.mp4")).toBeInTheDocument();
    expect(screen.getByText("真相反转揭晓")).toBeInTheDocument();

    fireEvent.click(screen.getByText("真相反转揭晓"));
    expect(usePlaybackStore.getState().currentTime).toBe(8);
  });

  it("导入多集视频时自动进入多集聚合解说视图", () => {
    render(
      <ProductionWorkspace
        hasUploadedVideo={true}
        mediaPath="/tmp/ep1.mp4"
        mediaFiles={[
          {
            path: "/tmp/ep1.mp4",
            duration_seconds: 30,
            resolution: "1080x1920",
            codec: "h264",
            file_size_bytes: 1024,
            import_time: "2026-12-04T00:00:00Z",
          },
          {
            path: "/tmp/ep2.mp4",
            duration_seconds: 35,
            resolution: "1080x1920",
            codec: "h264",
            file_size_bytes: 1024,
            import_time: "2026-12-04T00:00:00Z",
          },
        ]}
        onImportVideo={vi.fn()}
      />,
    );

    expect(
      screen.getByText("多集聚合解说 · 分镜卡片流（无时间线）"),
    ).toBeInTheDocument();
  });
});
