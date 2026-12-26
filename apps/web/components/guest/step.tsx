import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { copy } from "@/content/copy";
import { Button } from "../button";

/** One question on a sheet of paper. */
export function StepSheet({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack?: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <div className="ground-paper flex min-h-svh flex-col px-[clamp(1.1rem,5vw,2.75rem)] pt-3 pb-8">
      <div className="min-h-11">
        {onBack ? (
          <Button tone="bare" className="-ml-4" onClick={onBack}>
            <ArrowLeft aria-hidden="true" className="size-5" />
            {copy.guest.back}
          </Button>
        ) : null}
      </div>
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col pt-4 lg:justify-center lg:pt-0">
        <h1 className="headline text-[clamp(2.5rem,11vw,3.6rem)]">{title}</h1>
        {children}
      </div>
    </div>
  );
}
