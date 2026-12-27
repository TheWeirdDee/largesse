"use client";

import { LoaderCircle, TriangleAlert } from "lucide-react";
import { useEffect, useRef } from "react";
import { copy } from "@/content/copy";
import type { SetupProblem, SetupStage } from "@/lib/party/account";
import { Button } from "./button";

const words = copy.account;

export const Spinner = () => <LoaderCircle aria-hidden="true" className="size-6 animate-spin" />;

export function Working({ text }: { text: string }) {
  return (
    <p role="status" className="mt-6 flex min-h-13 items-center gap-3 text-lg font-[650]">
      <Spinner />
      {text}
    </p>
  );
}

/** What went wrong. A sudden one is brought into view, because it can land below a small screen. */
export function Problem({ text, sudden = false }: { text: string; sudden?: boolean }) {
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (sudden) line.current?.scrollIntoView({ block: "center" });
  }, [sudden]);
  return (
    <p ref={line} role="alert" className="mt-6 flex gap-3 text-lg font-[620] text-bad">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
      {text}
    </p>
  );
}

export function setupSentence(problem: SetupProblem, wait: number | null): string {
  const text = words.problems[problem];
  return typeof text === "function" ? text(wait) : text;
}

/** Where the preparation of an account is. A wallet that opens in a window waits for a tap. */
export function SetupProgress({
  stage,
  wallet,
  approve,
}: {
  stage: SetupStage;
  wallet: string;
  /** Set while the wallet waits for a tap. A passkey never does here, as it has nothing to approve. */
  approve: (() => void) | null;
}) {
  if (!approve) return <Working text={words.stages[stage](wallet)} />;
  return (
    <div className="mt-5">
      <p role="status">{words.approval}</p>
      <Button className="mt-4 w-full" onClick={approve}>
        {copy.guest.budget.open(wallet)}
      </Button>
      <p className="mt-3 text-ink-soft">{words.stay(wallet)}</p>
    </div>
  );
}
