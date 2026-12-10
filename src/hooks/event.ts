/**
 * soli-lume v1.1.0 · useTauriEvent — Tauri 事件订阅通用 hook
 *
 * 自动处理:
 * - listen() 返回 Promise<UnlistenFn>,用 useEffect lifecycle 配对
 * - mounted 标志防止在 unmount 后 setState
 * - 错误兜底(webview only 模式 listen 不可用时静默)
 *
 * @example
 *   useTauriEvent("app:locale_changed", (e) => {
 *     const { locale } = e.payload as { locale: string };
 *     setLocale(locale);
 *   });
 */

import { useEffect, useRef, type DependencyList } from "react";
import { listen, type Event, type UnlistenFn } from "@tauri-apps/api/event";

export type TauriEventHandler<T = unknown> = (event: Event<T>) => void;

/**
 * 订阅一个 Tauri 后端事件,组件卸载时自动 unlisten。
 *
 * 通过 `handlerRef` 始终调用最新的回调实例，避免未显式声明 `deps` 时捕获陈旧闭包。
 *
 * @param event 事件名(如 "app:locale_changed")
 * @param handler 事件回调
 * @param deps 额外依赖(默认 [])
 */
export function useTauriEvent<T = unknown>(
  event: string,
  handler: TauriEventHandler<T>,
  deps: DependencyList = [],
): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    let unlisten: UnlistenFn | undefined;
    let mounted = true;
    (async () => {
      try {
        const fn = await listen<T>(event, (e) => {
          if (mounted) handlerRef.current(e);
        });
        if (!mounted) {
          fn();
        } else {
          unlisten = fn;
        }
      } catch (e) {
        // webview only / 非 Tauri 环境:静默忽略
        console.debug(`[useTauriEvent] listen(${event}) unavailable`, e);
      }
    })();
    return () => {
      mounted = false;
      if (unlisten) unlisten();
    };
  }, [event, ...deps]);
}
