import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProjectArchiveCard, parseProjectArchiveMeta } from "./projcard";

describe("ProjectArchiveCard", () => {
  it("智能折叠深层系统目录路径并识别工程格式", () => {
    const meta = parseProjectArchiveMeta(
      "/Users/zfkc/Library/Application Support/com.soli-lume.desktop/projects/proj-18eda8dc064d7538.soli-lume",
    );
    expect(meta.name).toBe("proj-18eda8dc064d7538");
    expect(meta.formatLabel).toBe("soli-lume");
    expect(meta.compactPath).toBe(
      "…/com.soli-lume.desktop/projects/proj-18eda8dc064d7538.soli-lume",
    );

    const legacy = parseProjectArchiveMeta(
      "/tmp/demo/old-drama.splicr.json",
    );
    expect(legacy.name).toBe("old-drama");
    expect(legacy.formatLabel).toBe("Splicr");
  });

  it("渲染卡片并保留完整路径提示与点击回调", () => {
    const onOpen = vi.fn();
    const rawPath =
      "/Users/zfkc/Library/Application Support/com.soli-lume.desktop/projects/proj-18eda8dbfa472a40.soli-lume";
    render(<ProjectArchiveCard path={rawPath} index={0} onOpen={onOpen} />);

    expect(screen.getByText("#01")).toBeInTheDocument();
    expect(screen.getByText("proj-18eda8dbfa472a40")).toBeInTheDocument();
    expect(screen.getByText("soli-lume")).toBeInTheDocument();
    expect(screen.getByText("打开创作工作台")).toBeInTheDocument();

    const btn = screen.getByRole("button");
    expect(btn).toHaveAttribute("title", rawPath);
    fireEvent.click(btn);
    expect(onOpen).toHaveBeenCalledWith(rawPath);
  });

  it("支持二次点击确认删除工程且不触发打开工程", () => {
    const onOpen = vi.fn();
    const onDelete = vi.fn();
    const rawPath = "/tmp/demo/ep1.soli-lume";
    render(
      <ProjectArchiveCard
        path={rawPath}
        index={0}
        onOpen={onOpen}
        onDelete={onDelete}
      />,
    );

    const delBtn = screen.getByRole("button", { name: "删除工程" });
    fireEvent.click(delBtn);
    expect(onDelete).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();

    const confirmBtn = screen.getByRole("button", { name: "确认删除工程" });
    fireEvent.click(confirmBtn);
    expect(onDelete).toHaveBeenCalledWith(rawPath);
    expect(onOpen).not.toHaveBeenCalled();
  });
});
