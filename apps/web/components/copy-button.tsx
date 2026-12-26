"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { copy } from "@/content/copy";
import { Button, type Size, type Tone } from "./button";

/** Copies some text and says so. */
export function CopyButton({
  text,
  label,
  done = copy.site.copied,
  tone = "line",
  size,
  className,
}: {
  /** Read when it is pressed, so it can depend on the address of the page. */
  text: () => string;
  label: string;
  done?: string;
  tone?: Tone;
  size?: Size;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(timer);
  }, [copied]);
  const Icon = copied ? Check : Copy;
  return (
    <Button
      tone={tone}
      {...(size ? { size } : {})}
      {...(className ? { className } : {})}
      onClick={() =>
        navigator.clipboard.writeText(text()).then(
          () => setCopied(true),
          (error: unknown) => console.warn("Couldn't copy", error),
        )
      }
    >
      <Icon aria-hidden="true" className="size-5" />
      <span aria-live="polite">{copied ? done : label}</span>
    </Button>
  );
}
