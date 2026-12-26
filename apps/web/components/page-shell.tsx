import type { ReactNode } from "react";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

export function PageShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <SiteHeader />
      <main id="content" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}

/** A centred short message with a way on, for missing parties and lost connections. */
export function Message({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="shell flex min-h-[55svh] flex-col items-center justify-center gap-6 py-16 text-center">
      <h1 className="max-w-xl font-display text-3xl leading-tight sm:text-4xl">{title}</h1>
      {children}
    </div>
  );
}
