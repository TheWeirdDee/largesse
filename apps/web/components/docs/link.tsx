"use client";

import Link from "next/link";
import { type ComponentProps, useState } from "react";

/** Fetches its page as soon as somebody reaches for it, and not for every link in a long menu. */
export function DocsLink(props: ComponentProps<typeof Link>) {
  const [near, setNear] = useState(false);
  const reach = () => setNear(true);
  return (
    <Link
      {...props}
      prefetch={near ? true : null}
      onPointerEnter={reach}
      onTouchStart={reach}
      onFocus={reach}
    />
  );
}
