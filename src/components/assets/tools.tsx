/**
 * soli-lume v1.4.0 · 资产管理器工具栏 (AssetExplorerToolbar)
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import { Button, IconFolder, IconPlus, IconSearch } from "@soli-lume/ui";

export interface AssetExplorerToolbarProps {
  searchQuery: string;
  onSearchChange: (val: string) => void;
  onImportMedia: () => void;
  onOpenBatchDialog: () => void;
  mediaCount: number;
}

export function AssetExplorerToolbar({
  searchQuery,
  onSearchChange,
  onImportMedia,
  onOpenBatchDialog,
  mediaCount,
}: AssetExplorerToolbarProps) {
  return (
    <div className="studio-panel flex flex-col gap-3 rounded-2xl p-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative flex-1">
        <IconSearch
          size={14}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={`在 ${mediaCount} 个素材中按文件名或路径搜索...`}
          className="w-full rounded-xl py-2 pl-9 pr-3 text-xs"
        />
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Button
          variant="secondary"
          size="md"
          icon={<IconFolder size={14} className="text-text-secondary" />}
          onClick={onOpenBatchDialog}
        >
          批量目录扫描
        </Button>
        <Button
          variant="primary"
          size="md"
          icon={<IconPlus size={14} />}
          onClick={onImportMedia}
        >
          导入视频素材
        </Button>
      </div>
    </div>
  );
}
