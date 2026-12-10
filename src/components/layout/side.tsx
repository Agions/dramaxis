/**
 * dramaxis v1.4.0 · 电影调光室左侧极简矢量导航轨
 * - 零 Emoji，采用统一 1.8px 矢量 SVG 图标与 2px 发光金线指示器
 * - 采用 useNavigate 与 useRouterState 确保点击 100% 即时响应
 *
 * @author Agions
 * @copyright (c) 2026 Dramaxis. All rights reserved.
 */

import type { ComponentType } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useSettingsStore, useUpdateStore, t } from "@dramaxis/core";
import {
  IconClapper,
  IconFolder,
  IconHelp,
  IconHome,
  IconSettings,
  type IconProps,
} from "@dramaxis/ui";

interface NavItem {
  to: "/" | "/prod" | "/assets" | "/settings" | "/help";
  key: string;
  Icon: ComponentType<IconProps>;
  hint: string;
  badge?: string;
}

const TOP_NAV_ITEMS: NavItem[] = [
  { to: "/", key: "nav.home", Icon: IconHome, hint: "工作台" },
  {
    to: "/prod",
    key: "nav.production",
    Icon: IconClapper,
    hint: "Agent 创作",
    badge: "AI",
  },
  { to: "/assets", key: "nav.assets", Icon: IconFolder, hint: "资产库" },
];

const BOTTOM_NAV_ITEMS: NavItem[] = [
  { to: "/settings", key: "nav.settings", Icon: IconSettings, hint: "设置" },
  { to: "/help", key: "nav.help", Icon: IconHelp, hint: "帮助" },
];

interface SidebarProps {
  currentPath: string;
}

export function Sidebar({ currentPath }: SidebarProps) {
  const locale = useSettingsStore((s) => s.locale);
  const hasNotification = useUpdateStore((s) => s.hasNotification);
  const navigate = useNavigate();
  const routerState = useRouterState();
  const activePath = routerState.location.pathname || currentPath;

  return (
    <aside
      className="flex w-full md:w-[64px] flex-row md:flex-col items-center justify-around md:justify-between border-t md:border-t-0 md:border-r border-border bg-surface/95 md:bg-surface/80 backdrop-blur-xl px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:px-0 md:py-3 flex-shrink-0 z-30 select-none"
      aria-label="Dramaxis 主导航"
    >
      {/* 1. 主功能导航轨 */}
      <nav
        className="flex flex-1 md:flex-none flex-row md:flex-col items-center justify-around md:justify-start gap-1 md:gap-1.5 md:w-full md:px-1.5"
        role="navigation"
      >
        {TOP_NAV_ITEMS.map((item) => {
          const active =
            item.to === "/"
              ? activePath === "/"
              : activePath === item.to || activePath.startsWith(item.to + "/");
          const IconComp = item.Icon;

          return (
            <button
              key={item.to}
              type="button"
              onClick={() => void navigate({ to: item.to })}
              title={`${t(item.key, locale)} (${item.hint})`}
              id={`sidebar-nav-${item.hint.toLowerCase()}`}
              className={`group relative flex flex-1 md:flex-none md:w-full flex-col items-center justify-center rounded-xl py-1.5 md:py-2.5 px-1 cursor-pointer transition-all duration-150 ${
                active
                  ? "bg-surface-elevated border border-gold/35 text-gold shadow-[var(--studio-inset-highlight)]"
                  : "border border-transparent text-text-muted hover:bg-surface-muted hover:text-text-primary"
              }`}
              aria-current={active ? "page" : undefined}
            >
              {/* 左侧 2px 发光金线指示器（桌面端） */}
              {active && (
                <span className="hidden md:block absolute -left-1.5 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full bg-gold shadow-[0_0_8px_var(--color-gold-glow)]" />
              )}

              <IconComp
                size={18}
                className={`transition-transform duration-150 ${
                  active ? "text-gold" : "group-hover:scale-105"
                }`}
              />

              <span
                className={`mt-1 text-[10px] leading-tight tracking-tight text-center ${
                  active
                    ? "text-gold font-semibold"
                    : "text-text-secondary font-medium group-hover:text-text-primary"
                }`}
              >
                {item.hint}
              </span>

              {/* AI 模式细微青色圆点提示 */}
              {item.badge && !active && (
                <span className="absolute top-1.5 right-1.5 flex h-1.5 w-1.5 rounded-full bg-ai shadow-[0_0_6px_var(--color-ai)]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* 2. 底部系统导航（移动端并入 Bottom TabBar 同行展示） */}
      <div className="flex flex-row md:flex-col items-center gap-1 md:gap-1.5 md:w-full md:px-1.5">
        <div className="hidden md:block mb-1 h-[1px] w-7 bg-border" />

        {BOTTOM_NAV_ITEMS.map((item) => {
          const active = activePath.startsWith(item.to);
          const showUpdateBadge = item.to === "/settings" && hasNotification;
          const IconComp = item.Icon;

          return (
            <button
              key={item.to}
              type="button"
              onClick={() => void navigate({ to: item.to })}
              title={t(item.key, locale)}
              id={`sidebar-nav-${item.hint.toLowerCase()}`}
              className={`group relative flex min-w-[54px] md:min-w-0 md:w-full flex-col items-center justify-center rounded-xl py-1.5 md:py-2 px-1.5 md:px-1 cursor-pointer transition-all duration-150 ${
                active
                  ? "bg-surface-elevated border border-gold/35 text-gold shadow-[var(--studio-inset-highlight)]"
                  : "border border-transparent text-text-muted hover:bg-surface-muted hover:text-text-primary"
              }`}
              aria-current={active ? "page" : undefined}
            >
              {active && (
                <span className="hidden md:block absolute -left-1.5 top-1/2 -translate-y-1/2 h-4 w-[3px] rounded-r-full bg-gold shadow-[0_0_8px_var(--color-gold-glow)]" />
              )}

              {showUpdateBadge && (
                <span className="absolute top-1.5 right-2 flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-gold opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-gold" />
                </span>
              )}

              <IconComp
                size={17}
                className="transition-transform duration-150 group-hover:scale-105"
              />
              <span
                className={`mt-1 text-[10px] leading-tight ${
                  active
                    ? "text-gold font-semibold"
                    : "text-text-secondary font-medium group-hover:text-text-primary"
                }`}
              >
                {item.hint}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
