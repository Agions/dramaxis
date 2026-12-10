/**
 * soli-lume · export/pro.tsx · 专业 NLE 交接 (FCPXML 1.10) 与创作者资产模板包 (.soli-lume-pack)
 *
 * 将后端 P2-3 的 `export_fcpxml_timeline` / `export_template_pack` / `import_template_pack`
 * 能力接入导出工坊。
 */

import { memo } from "react";
import { IconFilm } from "@soli-lume/ui";

export interface ProExportCardProps {
  isExportingFcpxml: boolean;
  exportedFcpxmlPath: string | null;
  onExportFcpxml: () => void;
  onOpenFcpxmlFolder: (path: string) => void;
  isExportingPack: boolean;
  isImportingPack: boolean;
  importedPackName: string | null;
  onExportPack: () => void;
  onImportPack: () => void;
}

export const ProExportCard = memo(function ProExportCard({
  isExportingFcpxml,
  exportedFcpxmlPath,
  onExportFcpxml,
  onOpenFcpxmlFolder,
  isExportingPack,
  isImportingPack,
  importedPackName,
  onExportPack,
  onImportPack,
}: ProExportCardProps) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3 space-y-3 shadow-[var(--studio-inset-highlight)]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h4 className="text-xs font-bold text-text-primary flex items-center gap-1.5">
            <IconFilm size={14} className="shrink-0 text-gold" />
            <span className="truncate">专业 NLE 交接 & 创作者资产包</span>
          </h4>
          <p className="text-[10px] text-text-muted mt-0.5 leading-snug">
            导出标准 FCPXML 1.10 至 DaVinci / Final Cut / Premiere，或复用工作室模板包
          </p>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-surface-elevated px-2 py-0.5 text-[9.5px] font-mono font-semibold text-text-secondary border border-border">
          FCPXML + Pack
        </span>
      </div>

      {/* FCPXML 1.10 导出区 */}
      <div className="rounded-lg border border-border bg-bg/85 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-text-primary truncate">
              FCPXML 1.10 五轨时间线工程
            </div>
            <div className="text-[10px] text-text-muted truncate">
              包含 V1 画面、A1 旁白、A2 环境声、A3 BGM 与 S1 字幕轨
            </div>
          </div>
          <button
            type="button"
            disabled={isExportingFcpxml}
            onClick={onExportFcpxml}
            className="shrink-0 whitespace-nowrap rounded-lg bg-surface-elevated hover:border-gold/50 hover:text-gold border border-border px-2.5 py-1.5 text-[11px] font-semibold text-text-primary transition-all disabled:opacity-50 cursor-pointer"
          >
            {isExportingFcpxml ? "生成中..." : "导出 .fcpxml"}
          </button>
        </div>

        {exportedFcpxmlPath && (
          <div className="flex items-center justify-between gap-2 rounded bg-emerald-500/10 border border-emerald-500/25 px-2 py-1 text-[10px]">
            <span className="truncate text-emerald-400 font-mono">
              {exportedFcpxmlPath}
            </span>
            <button
              type="button"
              onClick={() => onOpenFcpxmlFolder(exportedFcpxmlPath)}
              className="shrink-0 whitespace-nowrap text-emerald-400 underline hover:text-emerald-300 cursor-pointer"
            >
              定位文件
            </button>
          </div>
        )}
      </div>

      {/* .soli-lume-pack 模板包区 */}
      <div className="rounded-lg border border-border bg-bg/85 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-text-primary truncate">
              创作者资产模板包 (.soli-lume-pack)
            </div>
            <div className="text-[10px] text-text-muted truncate">
              打包/导入文案 Prompt、黄金 Hook、花字样式与母带消重预设
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isImportingPack}
              onClick={onImportPack}
              className="whitespace-nowrap rounded-lg bg-surface hover:border-border-strong border border-border px-2.5 py-1.5 text-[10px] font-semibold text-text-primary transition-all disabled:opacity-50 cursor-pointer"
            >
              {isImportingPack ? "导入中..." : "导入包"}
            </button>
            <button
              type="button"
              disabled={isExportingPack}
              onClick={onExportPack}
              className="whitespace-nowrap rounded-lg bg-gold-muted hover:border-gold border border-gold/40 px-2.5 py-1.5 text-[10px] font-semibold text-gold transition-all disabled:opacity-50 cursor-pointer"
            >
              {isExportingPack ? "打包中..." : "导出包"}
            </button>
          </div>
        </div>

        {importedPackName && (
          <div className="text-[10px] text-gold bg-gold-muted border border-gold/30 rounded px-2 py-1 truncate">
            已应用模板包：{importedPackName}
          </div>
        )}
      </div>
    </div>
  );
});
