import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { SoliLumeLogo } from "./logo";

describe("SoliLumeLogo", () => {
  it("默认渲染 soli-lume 纯徽标形态 (mark)", () => {
    render(<SoliLumeLogo size={40} />);
    const emblem = screen.getByLabelText("soli-lume Emblem");
    expect(emblem).toBeInTheDocument();
    expect(emblem).toHaveAttribute("width", "40");
    expect(emblem).toHaveAttribute("height", "40");
  });

  it("渲染横版 soli-lume 剧枢中英双标形态 (horizontal)", () => {
    render(<SoliLumeLogo variant="horizontal" size={36} />);
    const logo = screen.getByLabelText("soli-lume 剧枢 Logo");
    expect(logo).toBeInTheDocument();
    expect(screen.getByText("soli-lume")).toBeInTheDocument();
    expect(screen.getByText("剧枢")).toBeInTheDocument();
  });
});
