/**
 * soli-lume v1.4.0 · 电影调光室左侧极简矢量导航轨
 * - 统一 74px 桌面端窄轨，单行文本不折行（whitespace-nowrap），所有导航项等高对齐
 * - 图标微容器 + 贴边 3px 发光金线指示器，兼容暗色 / 浅色双主题
 * - 采用 useNavigate 与 useRouterState 确保点击 100% 即时响应
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import type { ComponentType } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useSettingsStore, useUpdateStore, t } from "@soli-lume/core";
import {
  IconClapper,
  IconFolder,
  IconHelp,
  IconHome,
  IconSettings,
  type IconProps,
} from "@soli-lume/ui";

interface NavItem {
  to: "/" | "/prod" | "/assets" | "/settings" | "/help";
  key: string;
  railKey: string;
  Icon: ComponentType<IconProps>;
  hint: string;
  badge?: string;
}

const TOP_NAV_ITEMS: NavItem[] = [
  { to: "/", key: "nav.home", railKey: "nav.rail.home", Icon: IconHome, hint: "工作台" },
  {
    to: "/prod",
    key: "nav.production",
    railKey: "nav.rail.production",
    Icon: IconClapper,
    hint: "Agent 创作",
    badge: "AI",
  },
  { to: "/assets", key: "nav.assets", railKey: "nav.rail.assets", Icon: IconFolder, hint: "资产库" },
];

const BOTTOM_NAV_ITEMS: NavItem[] = [
  { to: "/settings", key: "nav.settings", railKey: "nav.rail.settings", Icon: IconSettings, hint: "设置" },
  { to: "/help", key: "nav.help", railKey: "nav.rail.help", Icon: IconHelp, hint: "帮助" },
];

interface NavRailButtonProps {
  item: NavItem;
  label: string;
  active: boolean;
  title: string;
  showPingBadge?: boolean;
  showAiDot?: boolean;
  onClick: () => void;
}

function NavRailButton({
  item,
  label,
  active,
  title,
  showPingBadge = false,
  showAiDot = false,
  onClick,
}: NavRailButtonProps) {
  const IconComp = item.Icon;

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      id={`sidebar-nav-${item.hint.toLowerCase()}`}
      aria-current={active ? "page" : undefined}
      className={`group relative flex flex-1 md:flex-none md:w-full flex-col items-center justify-center rounded-xl py-1.5 md:py-2 px-1 cursor-pointer transition-all duration-150 ${
        active
          ? "bg-surface-elevated/90 text-gold shadow-[var(--studio-inset-highlight)]"
          : "text-text-muted hover:bg-surface-muted hover:text-text-primary"
      }`}
    >
      {/* 桌面端贴边 3px 发光金线指示器 */}
      {active && (
        <span className="hidden md:block absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r-full bg-gold shadow-[0_0_8px_var(--color-gold-glow)]" />
      )}

      {/* 图标微容器（28x28），右上角挂载状态徽点，避免遮挡图标本体 */}
      <span
        className={`relative flex h-7 w-7 items-center justify-center rounded-lg border transition-all duration-150 ${
          active
            ? "border-gold/30 bg-gold-muted text-gold"
            : "border-transparent bg-transparent text-text-secondary group-hover:bg-surface-elevated/70 group-hover:text-text-primary"
        }`}
      >
        <IconComp
          size={16}
          className="transition-transform duration-150 group-hover:scale-105"
        />

        {showAiDot && (
          <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-ai ring-2 ring-surface" />
        )}

        {showPingBadge && (
          <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-gold opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-gold ring-2 ring-surface" />
          </span>
        )}
      </span>

      <span
        className={`mt-1 whitespace-nowrap text-[10px] leading-none tracking-tight ${
          active
            ? "text-gold font-semibold"
            : "text-text-secondary font-medium group-hover:text-text-primary"
        }`}
      >
        {label}
      </span>
    </button>
  );
}

interface SidebarProps {
  currentPath?: string;
}

export function Sidebar({ currentPath }: SidebarProps) {
  const locale = useSettingsStore((s) => s.locale);
  const hasNotification = useUpdateStore((s) => s.hasNotification);
  const navigate = useNavigate();
  const routerState = useRouterState();
  const activePath = routerState.location.pathname || currentPath || "/";

  return (
    <aside
      className="flex w-full md:w-[74px] flex-row md:flex-col items-center justify-around md:justify-between border-t md:border-t-0 md:border-r border-border bg-surface/95 md:bg-surface/85 backdrop-blur-xl px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:px-0 md:py-3 flex-shrink-0 z-30 select-none"
      aria-label="soli-lume 主导航"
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

          return (
            <NavRailButton
              key={item.to}
              item={item}
              label={t(item.railKey, locale)}
              active={active}
              title={`${t(item.key, locale)} (${t(item.railKey, locale)})`}
              showAiDot={Boolean(item.badge) && !active}
              onClick={() => void navigate({ to: item.to })}
            />
          );
        })}
      </nav>

      {/* 2. 底部系统导航 */}
      <div className="flex flex-row md:flex-col items-center gap-1 md:gap-1.5 md:w-full md:px-1.5">
        <div className="hidden md:block mb-1 h-px w-8 bg-border/80" />

        {BOTTOM_NAV_ITEMS.map((item) => {
          const active = activePath.startsWith(item.to);
          const showUpdateBadge = item.to === "/settings" && hasNotification;

          return (
            <NavRailButton
              key={item.to}
              item={item}
              label={t(item.railKey, locale)}
              active={active}
              title={t(item.key, locale)}
              showPingBadge={showUpdateBadge}
              onClick={() => void navigate({ to: item.to })}
            />
          );
        })}
      </div>
    </aside>
  );
}
