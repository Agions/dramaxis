import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { RetentionArcCard } from "./arc";
import { scriptIpc, type RetentionTensionArc } from "@soli-lume/ipc";
import { toast } from "sonner";

vi.mock("@soli-lume/ipc", () => ({
  scriptIpc: {
    calculateRetentionArc: vi.fn(),
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

describe("RetentionArcCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("初始未分析时展示测评引导文案", () => {
    render(<RetentionArcCard scriptText="" />);
    expect(
      screen.getByText(/留存曲线张力分析/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("生成或输入文案后，点击右上角「⚡ 测评留存波形」评估完播留存张力。"),
    ).toBeInTheDocument();
  });

  it("文案存在时点击测评波形成功渲染四维指标与完播指数", async () => {
    const mockArc: RetentionTensionArc = {
      overallRetentionIndex: 88.6,
      hookScore: 92.0,
      setupEmpathyScore: 85.0,
      climaxIntensity: 90.0,
      cliffhangerRetention: 87.5,
      curvePoints: [
        { timestampSec: 0, tensionLevel: 92, phaseName: "黄金开场", cueText: "高能钩子" },
        { timestampSec: 15, tensionLevel: 78, phaseName: "铺垫", cueText: "背景交代" },
        { timestampSec: 45, tensionLevel: 95, phaseName: "高潮", cueText: "正面交锋" },
        { timestampSec: 60, tensionLevel: 88, phaseName: "尾声", cueText: "悬念收尾" },
      ],
    };
    vi.mocked(scriptIpc.calculateRetentionArc).mockResolvedValueOnce(mockArc);

    render(<RetentionArcCard scriptText="这是一段精彩的短剧独白文案..." />);

    fireEvent.click(screen.getByText("⚡ 测评留存波形"));

    await waitFor(() => {
      expect(screen.getByText("88.6% 完播可能")).toBeInTheDocument();
      expect(screen.getByText("92%")).toBeInTheDocument();
      expect(screen.getByText("85%")).toBeInTheDocument();
      expect(screen.getByText("90%")).toBeInTheDocument();
      expect(screen.getByText("88%")).toBeInTheDocument();
    });

    expect(toast.success).toHaveBeenCalledWith(
      "留存曲线计算完成！综合留存指数: 88.6%",
    );
  });
});
