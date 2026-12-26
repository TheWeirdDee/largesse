"use client";

import { copy } from "@/content/copy";
import { Button } from "./button";

export function ReloadButton() {
  return <Button onClick={() => window.location.reload()}>{copy.site.tryAgain}</Button>;
}
