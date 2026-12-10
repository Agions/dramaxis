/**
 * soli-lume v1.1.0 · Tauri Invoke 统一封装
 *
 * 设计:
 * - 唯一对 @tauri-apps/api 的强依赖点 (其它文件 import '@/ipc/client' 即可)
 * - 编译期类型保障: callIpc<C>('cmd', args) 时 args / result 自动强类型
 * - 错误统一: 异常 JSON 反序列化为 SoliLumeError
 */

import { Channel, invoke } from "@tauri-apps/api/core";
import { asSoliLumeError, SoliLumeClientError } from "./errors";
import type {
  CommandArgs,
  CommandResultOf,
  IpcCommand,
} from "./types.gen";

/** 构造 Tauri v2 流式进度 Channel（唯一对 @tauri-apps/api/core 的封装入口） */
export function createIpcChannel<T>(
  onMessage?: (payload: T) => void,
): Channel<T> {
  const channel = new Channel<T>();
  if (onMessage) {
    channel.onmessage = onMessage;
  }
  return channel;
}

/**
 * 带背压节流合并的 Tauri v2 流式进度 Channel
 * - 在 intervalMs 时间窗口内聚合高频消息并批量投递，防止淹没 WebView 主线程
 */
export function createThrottledIpcChannel<T>(
  onBatch: (payloads: T[]) => void,
  intervalMs = 32,
): { channel: Channel<T>; flush: () => void; dispose: () => void } {
  let queue: T[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (queue.length === 0) return;
    const batch = queue;
    queue = [];
    onBatch(batch);
  };

  const channel = createIpcChannel<T>((payload) => {
    queue.push(payload);
    if (timer === null) {
      timer = setTimeout(flush, intervalMs);
    }
  });

  const dispose = () => {
    flush();
    channel.onmessage = () => {};
  };

  return { channel, flush, dispose };
}

/** 强类型 callIpc,穿透到 Rust 端 command */
export async function callIpc<C extends IpcCommand>(
  command: C,
  ...args: CommandArgs<C> extends void ? [] : [args: CommandArgs<C>]
): Promise<CommandResultOf<C>> {
  const payload = args[0] ?? (undefined as unknown);
  try {
    return await invoke<CommandResultOf<C>>(
      command,
      payload as Record<string, unknown>,
    );
  } catch (err) {
    const soliLumeErr = asSoliLumeError(err);
    throw new SoliLumeClientError(soliLumeErr);
  }
}
