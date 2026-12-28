"use client";

import type { ComponentProps } from "react";
import { CopyButton } from "../copy-button";

/** The copy button for text a server page already has in hand. */
export function CopyText({
  text,
  ...rest
}: Omit<ComponentProps<typeof CopyButton>, "text"> & { text: string }) {
  return <CopyButton {...rest} text={() => text} />;
}
