"use client";

import { useEffect } from "react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/button";
import { Message } from "@/components/page-shell";
import { copy } from "@/content/copy";

export default function PageError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <AppShell>
      <Message title={copy.site.broke}>
        <Button onClick={reset}>{copy.site.tryAgain}</Button>
      </Message>
    </AppShell>
  );
}
