import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Sidebar } from "./side";

const mockNavigate = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mockNavigate,
  useRouterState: () => ({
    location: { pathname: "/prod" },
  }),
}));

describe("Sidebar", () => {
  it("正确渲染主功能导航与底部导航项", () => {
    render(<Sidebar currentPath="/prod" />);

    expect(screen.getByText("工作台")).toBeInTheDocument();
    expect(screen.getByText("Agent 创作")).toBeInTheDocument();
    expect(screen.getByText("资产库")).toBeInTheDocument();
    expect(screen.getByText("设置")).toBeInTheDocument();
    expect(screen.getByText("帮助")).toBeInTheDocument();
  });

  it("点击导航项触发路由跳转", () => {
    render(<Sidebar currentPath="/prod" />);

    const homeBtn = screen.getByText("工作台");
    fireEvent.click(homeBtn);
    expect(mockNavigate).toHaveBeenCalledWith({ to: "/" });

    const settingsBtn = screen.getByText("设置");
    fireEvent.click(settingsBtn);
    expect(mockNavigate).toHaveBeenCalledWith({ to: "/settings" });
  });

  it("移动端自动切换为带 safe-area-inset-bottom 的底部 TabBar 样式", () => {
    const { container } = render(<Sidebar currentPath="/" />);
    const aside = container.querySelector("aside");
    expect(aside?.className).toContain("flex-row");
    expect(aside?.className).toContain("md:flex-col");
    expect(aside?.className).toContain("safe-area-inset-bottom");
  });
});
