"use client";

import { copy } from "@/content/copy";
import { Button, type Tone } from "./button";

export function ReloadButton({ tone = "ink" }: { tone?: Tone }) {
  return (
    <Button tone={tone} onClick={() => window.location.reload()}>
      {copy.site.tryAgain}
    </Button>
  );
}
