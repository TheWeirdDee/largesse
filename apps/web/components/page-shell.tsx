import type { ReactNode } from "react";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

/** Holds the pages somebody reads. What they use is under /app, in `AppShell`. */
export function PageShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <SiteHeader />
      <main id="content" className="ground-paper flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}

/** A short message with a way on, for missing parties and lost connections. */
export function Message({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children?: ReactNode;
}) {
  return (
    <div className="shell flex min-h-[62svh] flex-col items-start justify-center py-16">
      <h1 className="display max-w-[11em] text-[clamp(2.6rem,8vw,6rem)]">{title}</h1>
      {hint ? <p className="mt-6 max-w-xl text-lg">{hint}</p> : null}
      {children ? <div className="mt-8 flex flex-wrap gap-3">{children}</div> : null}
    </div>
  );
}
