/**
 * soli-lume v1.4.0 · assets/studio.tsx · 工作室 NAS 路径重映射与跨集台词 FTS 检索面板
 */

import { useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import { Button, IconFolder, IconSearch, IconServer } from "@soli-lume/ui";
import {
  projectIpc,
  type PathMappingRule,
  type ScriptSegmentHit,
} from "@soli-lume/ipc";
import { useProject } from "@hooks/project";

export function StudioToolsPanel() {
  const { project, currentPath, open } = useProject();

  const [ftsQuery, setFtsQuery] = useState("");
  const [ftsHits, setFtsHits] = useState<ScriptSegmentHit[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const [fromPrefix, setFromPrefix] = useState("/Volumes/Share");
  const [toPrefix, setToPrefix] = useState("Z:\\Share");
  const [candidateRoot, setCandidateRoot] = useState("");
  const [isRemapping, setIsRemapping] = useState(false);

  const handleFtsSearch = async () => {
    const q = ftsQuery.trim();
    if (!q) {
      toast.error("请输入台词或黄金 Hook 关键词");
      return;
    }
    setIsSearching(true);
    try {
      const hits = await projectIpc.searchScriptSegments(
        q,
        null,
        30,
        currentPath ?? null,
      );
      setFtsHits(hits);
      if (hits.length === 0) {
        toast.info("未检索到匹配的台词或 Hook 片段");
      }
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error("台词检索失败", {
        description: err?.message ?? String(e),
      });
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectCandidateRoot = async () => {
    const selected = await openDialog({
      title: "选择当前机器上的本地 / NAS 素材根目录",
      directory: true,
      multiple: false,
    });
    if (selected && typeof selected === "string") {
      setCandidateRoot(selected);
    }
  };

  const handleRemapNas = async () => {
    if (!project || !currentPath) {
      toast.error("请先打开一个工程再执行 NAS 路径重映射");
      return;
    }
    setIsRemapping(true);
    try {
      const rules: PathMappingRule[] =
        fromPrefix.trim() && toPrefix.trim()
          ? [{ fromPrefix: fromPrefix.trim(), toPrefix: toPrefix.trim() }]
          : [];
      const roots = candidateRoot.trim() ? [candidateRoot.trim()] : [];
      const updated = await projectIpc.remapNasPaths(project, rules, roots);
      await projectIpc.save(currentPath, updated);
      await open(currentPath);
      toast.success("NAS 路径重映射与工程保存完成");
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error("NAS 重映射失败", {
        description: err?.message ?? String(e),
      });
    } finally {
      setIsRemapping(false);
    }
  };

  return (
    <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
      {/* 跨工程台词 / Hook FTS 检索 */}
      <div className="studio-panel rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-gold/25 bg-gold-muted text-gold">
              <IconSearch size={15} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-text-primary truncate">
                跨工程台词 & 黄金 Hook 检索
              </h3>
              <p className="text-[11px] text-text-muted mt-0.5 truncate">
                基于 SQLite FTS 秒级检索历史分集台词、高能钩子与情绪标记
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-md border border-border bg-surface-elevated px-2 py-0.5 font-mono text-[10px] font-semibold text-text-muted">
            FTS5
          </span>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={ftsQuery}
            onChange={(e) => setFtsQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleFtsSearch();
            }}
            placeholder="输入台词关键词，如：退婚、龙神、首富..."
            className="flex-1 min-w-0 rounded-xl py-1.5 text-xs"
          />
          <Button
            variant="outline"
            size="sm"
            loading={isSearching}
            onClick={() => void handleFtsSearch()}
            className="shrink-0 whitespace-nowrap"
          >
            {isSearching ? "检索中..." : "全文检索"}
          </Button>
        </div>

        {ftsHits.length > 0 && (
          <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
            {ftsHits.map((hit) => (
              <div
                key={`${hit.projectId}-${hit.segmentId}`}
                className="rounded-xl border border-border bg-surface-elevated/80 p-2.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-mono font-semibold text-gold truncate">
                    {hit.projectId}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {hit.isHook && (
                      <span className="rounded border border-red-500/25 bg-red-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-red-400">
                        Hook
                      </span>
                    )}
                    {hit.emotion && (
                      <span className="rounded border border-border bg-surface px-1.5 py-0.5 text-[9px] text-text-muted">
                        {hit.emotion}
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-text-primary leading-relaxed">
                  {hit.text}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 工作室 NAS 路径重映射 */}
      <div className="studio-panel rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-ai/25 bg-ai-muted text-ai">
              <IconServer size={15} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-text-primary truncate">
                工作室 NAS 跨平台路径重映射
              </h3>
              <p className="text-[11px] text-text-muted mt-0.5 truncate">
                解决 macOS / Windows 多机挂载同一 NAS 时工程素材脱机问题
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-md border border-border bg-surface-elevated px-2 py-0.5 font-mono text-[10px] font-semibold text-text-muted">
            {project ? project.name : "未打开工程"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="text-[10.5px] font-medium text-text-muted">
              原前缀 (From Prefix)
            </label>
            <input
              type="text"
              value={fromPrefix}
              onChange={(e) => setFromPrefix(e.target.value)}
              className="w-full rounded-xl py-1.5 text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10.5px] font-medium text-text-muted">
              目标前缀 (To Prefix)
            </label>
            <input
              type="text"
              value={toPrefix}
              onChange={(e) => setToPrefix(e.target.value)}
              className="w-full rounded-xl py-1.5 text-xs font-mono"
            />
          </div>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={candidateRoot}
            onChange={(e) => setCandidateRoot(e.target.value)}
            placeholder="候选自动寻址根目录 (可选)..."
            className="flex-1 min-w-0 rounded-xl py-1.5 text-xs font-mono"
          />
          <Button
            variant="secondary"
            size="sm"
            icon={<IconFolder size={13} />}
            onClick={() => void handleSelectCandidateRoot()}
            className="shrink-0 whitespace-nowrap"
          >
            选目录
          </Button>
          <Button
            variant="outline"
            size="sm"
            loading={isRemapping}
            disabled={isRemapping || !project}
            onClick={() => void handleRemapNas()}
            className="shrink-0 whitespace-nowrap"
          >
            {isRemapping ? "重映射中..." : "一键重定位"}
          </Button>
        </div>
      </div>
    </section>
  );
}
