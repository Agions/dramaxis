import type { ReactNode } from "react";

export interface TabItem {
  id: string;
  label: string;
  icon?: ReactNode;
  badge?: string;
}

export interface TabsProps {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}

export function Tabs({ items, activeId, onChange, className = "" }: TabsProps) {
  return (
    <div
      className={`inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1 shadow-[var(--studio-inset-highlight)] ${className}`}
      role="tablist"
    >
      {items.map((tab) => {
        const active = tab.id === activeId;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`relative flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all duration-150 cursor-pointer ${
              active
                ? "bg-[var(--color-surface-elevated)] text-[var(--color-gold)] border border-[var(--color-gold)]/35 shadow-[var(--studio-inset-highlight)]"
                : "border border-transparent text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text-primary)]"
            }`}
          >
            {tab.icon && (
              <span className="flex items-center opacity-90">{tab.icon}</span>
            )}
            <span>{tab.label}</span>
            {tab.badge && (
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums leading-none ${
                  active
                    ? "bg-[var(--color-gold-muted)] text-[var(--color-gold)]"
                    : "bg-[var(--color-surface-elevated)] text-[var(--color-text-muted)]"
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
