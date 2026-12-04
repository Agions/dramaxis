/**
 * dramaxis v1.4.0 · useToolchain
 *
 * AppData 托管工具链（FFmpeg / FFprobe / Whisper-CLI / Whisper Base 模型）探测与下载 Hook：
 * - 查询 `toolchainIpc.status()` 呈现托管目录与系统 PATH 就绪状态
 * - 监听 `toolchain://progress` 实时字节进度、解压校验与错误状态
 * - 下载完成后自动刷新 `toolchain-status`、`settings-snapshot` 与硬件加速探测缓存
 */

import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  toolchainIpc,
  type ToolchainComponent,
  type ToolchainProgressEvent,
  type ToolchainStatus,
} from "@dramaxis/ipc";
import { toast } from "sonner";

export type ToolchainProgressMap = Partial<
  Record<ToolchainComponent, ToolchainProgressEvent>
>;

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}

export function useToolchain() {
  const qc = useQueryClient();
  const [progressByComponent, setProgressByComponent] =
    useState<ToolchainProgressMap>({});
  const [downloadingComponent, setDownloadingComponent] =
    useState<ToolchainComponent | null>(null);

  const {
    data: status,
    isLoading,
    refetch,
  } = useQuery<ToolchainStatus | null>({
    queryKey: ["toolchain-status"],
    queryFn: async () => {
      try {
        return await toolchainIpc.status();
      } catch {
        return null;
      }
    },
    staleTime: 30_000,
    retry: false,
  });

  const downloadComponent = useCallback(
    async (component: ToolchainComponent, customUrl?: string | null) => {
      setDownloadingComponent(component);
      try {
        const nextStatus = await toolchainIpc.download(
          component,
          customUrl ?? null,
          (evt) => {
            setProgressByComponent((prev) => ({
              ...prev,
              [evt.component]: evt,
            }));
          },
        );
        qc.setQueryData(["toolchain-status"], nextStatus);
        void qc.invalidateQueries({ queryKey: ["settings-snapshot"] });
        void qc.invalidateQueries({
          queryKey: ["hardware-acceleration-probe"],
        });
        toast.success("工具链组件已就绪并完成托管登记");
        return nextStatus;
      } catch (err) {
        const msg = getErrorMessage(err);
        toast.error(`工具链下载失败: ${msg}`);
        return null;
      } finally {
        setDownloadingComponent((cur) => (cur === component ? null : cur));
      }
    },
    [qc],
  );

  const cancelDownload = useCallback(
    async (component?: ToolchainComponent | null) => {
      try {
        const ok = await toolchainIpc.cancel(component ?? null);
        if (ok) {
          toast.info("已发送取消下载信号");
        }
        return ok;
      } catch {
        return false;
      }
    },
    [],
  );

  const openToolsDir = useCallback(async () => {
    try {
      const dir = await toolchainIpc.openDir();
      toast.info(`已打开托管工具目录: ${dir}`);
      return dir;
    } catch (err) {
      toast.error(`无法打开工具目录: ${getErrorMessage(err)}`);
      return null;
    }
  }, []);

  return {
    status: status ?? null,
    isLoading,
    refetch,
    progressByComponent,
    downloadingComponent,
    downloadComponent,
    cancelDownload,
    openToolsDir,
  };
}
