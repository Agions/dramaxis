import type { HTMLAttributes, ReactNode } from "react";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  glow?: boolean;
  interactive?: boolean;
  children: ReactNode;
}

export function Card({
  glow = false,
  interactive = false,
  className = "",
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={`rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-[var(--studio-inset-highlight),var(--card-shadow)] transition-all duration-150 ${
        glow
          ? "border-[var(--color-gold)]/45 shadow-[var(--studio-inset-highlight),0_0_24px_-6px_var(--color-gold-glow)]"
          : ""
      } ${
        interactive
          ? "cursor-pointer hover:border-[var(--color-border-strong)] hover:bg-[var(--color-surface-elevated)] hover:-translate-y-[1px] active:translate-y-0"
          : ""
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
