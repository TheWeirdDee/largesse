import type { ReactNode } from "react";

/** A plain phone outline around a live panel. */
export function Phone({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`overflow-hidden rounded-[1.75rem] border-[6px] border-ink bg-leaf shadow-[0_24px_60px_-18px_rgb(7_35_26/0.85)] ring-1 ring-ivory/25 ${className}`}
    >
      {children}
    </div>
  );
}
