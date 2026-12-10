/**
 * soli-lume v1.4.0 · ProjectArchiveCard · 历史/本地工程档案卡片
 *
 * - 严格 `min-w-0 w-full overflow-hidden` 约束，杜绝 CSS Grid 1fr 下长路径穿透边界
 * - 智能折叠系统深层目录路径（保留完整路径至原生 title 提示），突出工程名称与格式状态
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import { useEffect, useState } from "react";
import { IconArrowRight, IconFolder, IconTrash } from "@soli-lume/ui";

export interface ProjectArchiveMeta {
  name: string;
  compactPath: string;
  formatLabel: string;
}

export function parseProjectArchiveMeta(rawPath: string): ProjectArchiveMeta {
  const segments = rawPath.split(/[/\\]/).filter(Boolean);
  let last = segments[segments.length - 1] ?? rawPath;
  if (last === "project.soli-lume.json" && segments.length >= 2) {
    last = segments[segments.length - 2] ?? last;
  }

  const isLegacy = /\.splicr(\.json)?$/i.test(last);
  const name = last.replace(/\.(soli-lume|splicr)(\.json)?$/i, "") || last;
  const formatLabel = isLegacy ? "Splicr" : "soli-lume";

  // 折叠深层前缀目录，仅保留末尾 2~3 层路径以兼顾上下文与可读性
  const dirSegments = segments.slice(0, -1);
  const tailDirs =
    dirSegments.length > 2
      ? `…/${dirSegments.slice(-2).join("/")}`
      : dirSegments.join("/");
  const compactPath = tailDirs ? `${tailDirs}/${last}` : last;

  return { name, compactPath, formatLabel };
}

export interface ProjectArchiveCardProps {
  path: string;
  index: number;
  onOpen: (path: string) => void;
  onDelete?: (path: string) => void;
  actionLabel?: string;
}

export function ProjectArchiveCard({
  path,
  index,
  onOpen,
  onDelete,
  actionLabel = "打开创作工作台",
}: ProjectArchiveCardProps) {
  const { name, compactPath, formatLabel } = parseProjectArchiveMeta(path);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (!confirmingDelete) return;
    const timer = setTimeout(() => setConfirmingDelete(false), 3000);
    return () => clearTimeout(timer);
  }, [confirmingDelete]);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(path)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(path);
        }
      }}
      title={path}
      className="glass-card group flex min-w-0 w-full flex-col justify-between overflow-hidden rounded-xl p-4 text-left cursor-pointer active:scale-[0.99]"
    >
      <div className="min-w-0 w-full space-y-2.5">
        {/* 顶部栏：序号徽章 + 格式与状态胶囊 */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-elevated text-text-secondary transition-colors group-hover:border-gold/40 group-hover:text-gold">
              <IconFolder size={14} />
            </div>
            <span className="rounded-md bg-gold-muted px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold tabular-nums">
              #{String(index + 1).padStart(2, "0")}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="rounded-md border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-text-muted">
              {formatLabel}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/8 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              就绪
            </span>
            {onDelete && (
              <button
                type="button"
                aria-label={confirmingDelete ? "确认删除工程" : "删除工程"}
                title={confirmingDelete ? "再次点击确认删除" : "删除工程"}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!confirmingDelete) {
                    setConfirmingDelete(true);
                    return;
                  }
                  setConfirmingDelete(false);
                  onDelete(path);
                }}
                className={`inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-[10px] font-semibold transition-all cursor-pointer ${
                  confirmingDelete
                    ? "border-red-500/60 bg-red-500/15 text-red-400"
                    : "border-transparent text-text-muted opacity-0 group-hover:opacity-100 hover:border-red-500/35 hover:bg-red-500/10 hover:text-red-400"
                }`}
              >
                <IconTrash size={12} />
                {confirmingDelete && <span>确认删除</span>}
              </button>
            )}
          </div>
        </div>

        {/* 主标题与折叠目录摘要 */}
        <div className="min-w-0 space-y-1">
          <h3 className="text-[13.5px] font-bold text-text-primary group-hover:text-gold truncate transition-colors">
            {name}
          </h3>
          <p className="font-mono text-[10.5px] text-text-muted truncate">
            {compactPath}
          </p>
        </div>
      </div>

      {/* 底部交互栏 */}
      <div className="flex items-center justify-between pt-3 mt-3 border-t border-border-subtle text-[11.5px] font-semibold text-text-secondary group-hover:text-gold transition-colors">
        <span>{actionLabel}</span>
        <IconArrowRight
          size={13}
          className="shrink-0 transition-transform duration-150 group-hover:translate-x-1"
        />
      </div>
    </div>
  );
}
