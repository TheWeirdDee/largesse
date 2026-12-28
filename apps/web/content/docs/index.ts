import type { DocsTab } from "@/lib/docs";
import { developers } from "./developers";
import { guide } from "./guide";

export const tabs: DocsTab[] = [
  { title: "Guide", groups: guide },
  { title: "Developers", groups: developers },
];

/** Every page with the place it has, in reading order. */
export const allPages = tabs.flatMap((tab) =>
  tab.groups.flatMap((group) => group.pages.map((page) => ({ tab, group, page }))),
);
