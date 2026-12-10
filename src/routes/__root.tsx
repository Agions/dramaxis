/**
 * soli-lume v1.3.0 · 根路由 (M3.2 · 接 AppShell)
 *
 * 整个应用统一布局:AppShell 已经包含 TopBar + Sidebar + 自带 Outlet。
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import {
  HeadContent,
  Link,
  createRootRouteWithContext,
} from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { AppShell } from "@components/layout/shell";
import { ErrorBoundary } from "@soli-lume/ui";
import { useThemeStore } from "@soli-lume/core";

interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-zinc-100">
      <div className="space-y-3 text-center">
        <h1 className="bg-gradient-to-br from-blue-400 to-fuchsia-500 bg-clip-text text-5xl font-black text-transparent">
          404
        </h1>
        <p className="text-zinc-400">页面不存在 · Page not found</p>
        <Link to="/" className="text-blue-400 hover:underline">
          返回首页
        </Link>
      </div>
    </div>
  ),
});

function RootLayout() {
  const theme = useThemeStore((s) => s.theme);

  return (
    <>
      <HeadContent />
      <ErrorBoundary>
        <AppShell />
      </ErrorBoundary>
      <Toaster
        theme={theme === "light" ? "light" : "dark"}
        position="bottom-center"
        closeButton
        visibleToasts={3}
        toastOptions={{
          duration: 4500,
          classNames: {
            toast:
              "!bg-surface/95 !text-text-primary !border !border-border-strong !rounded-xl !px-4 !py-3 !max-w-md !w-auto !mx-auto !items-center !shadow-xl !backdrop-blur-xl !text-xs !font-medium !mb-3",
            title: "!text-xs !font-bold !text-text-primary !line-clamp-2",
            description:
              "!text-[11px] !text-text-secondary !mt-0.5 !line-clamp-2",
            closeButton:
              "!bg-surface-elevated !text-text-secondary !border !border-border hover:!text-gold !transition-colors",
          },
        }}
      />
    </>
  );
}
