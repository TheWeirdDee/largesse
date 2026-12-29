"use client";

import { useEffect } from "react";
import { Button } from "@/components/button";
import { Message, PageShell } from "@/components/page-shell";
import { copy } from "@/content/copy";

export default function PageError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <PageShell>
      <Message title={copy.site.broke}>
        <Button onClick={reset}>{copy.site.tryAgain}</Button>
      </Message>
    </PageShell>
  );
}
