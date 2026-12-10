/**
 * soli-lume v1.1.0 · useTauriQuery — React Query + Tauri Invoke 通用封装
 *
 * 自动处理:
 * - Query Key 命名空间 (避免与其它 query 冲突)
 * - 错误抛出 SoliLumeError (可在 onError 中统一 toast)
 * - 禁用 retry (因为 Tauri 错误不是网络抖动)
 * - 缓存 5s (frontend 频繁 query 时降级 IPC 调用)
 */

import {
  useQuery,
  type UseQueryOptions,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  asSoliLumeError,
  callIpc,
  type CommandArgs,
  type CommandResultOf,
  type SoliLumeError,
  type IpcCommand,
} from "@soli-lume/ipc";

export interface UseTauriQueryOptions<C extends IpcCommand> extends Omit<
  UseQueryOptions<CommandResultOf<C>, SoliLumeError, CommandResultOf<C>>,
  "queryKey" | "queryFn"
> {
  command: C;
  args?: CommandArgs<C> extends void
    ? Record<string, unknown>
    : CommandArgs<C> | Record<string, unknown>;
  queryKeyPrefix: string;
}

export function useTauriQuery<C extends IpcCommand>(
  options: UseTauriQueryOptions<C>,
): UseQueryResult<CommandResultOf<C>, SoliLumeError> {
  const { command, args, queryKeyPrefix, ...rest } = options;
  return useQuery<CommandResultOf<C>, SoliLumeError, CommandResultOf<C>>({
    queryKey: [queryKeyPrefix, command, args] as const,
    queryFn: async () => {
      try {
        const invokeTyped = callIpc as (
          cmd: C,
          payload?: Record<string, unknown>,
        ) => Promise<CommandResultOf<C>>;
        return await invokeTyped(command, args as Record<string, unknown> | undefined);
      } catch (err) {
        throw asSoliLumeError(err);
      }
    },
    retry: false,
    staleTime: 5_000,
    ...rest,
  });
}
