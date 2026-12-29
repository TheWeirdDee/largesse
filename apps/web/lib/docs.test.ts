import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { allPages } from "@/content/docs";
import { frame } from "@/content/docs/frame";
import {
  entriesOf,
  excerpt,
  headingsOf,
  hrefOf,
  linesOf,
  markdownOf,
  pieces,
  search,
} from "./docs";
import { SOURCE_URL } from "./network";

const pages = allPages.map(({ page }) => page);
const entries = pages.flatMap(entriesOf);
const root = join(__dirname, "../../..");

const linksOf = (page: (typeof pages)[number]) => [
  ...[page.lead, ...page.body.flatMap(linesOf)].flatMap((line) =>
    pieces(line).flatMap((piece) => (piece.kind === "link" ? [piece.href] : [])),
  ),
  ...page.body.flatMap((block) =>
    typeof block === "object" && "cards" in block ? block.cards.map(({ href }) => href) : [],
  ),
];

describe("the docs", () => {
  it("gives every page an address of its own", () => {
    expect(new Set(pages.map(hrefOf)).size).toBe(pages.length);
  });

  it("has no heading twice on one page", () => {
    for (const page of pages) {
      const ids = headingsOf(page).map(({ id }) => id);
      expect(new Set(ids).size, page.title).toBe(ids.length);
    }
  });

  it("links only to pages, parts and files that exist", () => {
    const parts = new Set(entries.map(({ href }) => href));
    const broken = pages.flatMap((page) =>
      linksOf(page).filter((href) => {
        if (href.startsWith("/docs")) return !parts.has(href);
        if (href.startsWith("/")) {
          const [path = ""] = href.split("#");
          return !existsSync(join(__dirname, "../app", path, "page.tsx"));
        }
        const [, path] = href.split(`${SOURCE_URL}/blob/main/`);
        return path !== undefined && !existsSync(join(root, path.split("#")[0] ?? ""));
      }),
    );
    expect(broken).toEqual([]);
  });

  it("keeps to dollars, and to plain signs", () => {
    const text = JSON.stringify([allPages.map(({ page, group }) => [page, group.title]), frame]);
    expect(text).not.toMatch(/naira|₦|—|–/i);
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe("text", () => {
  it("is taken apart into bold, code and links", () => {
    expect(pieces("Press **End**, or [`stop`](/docs) it")).toEqual([
      { kind: "text", text: "Press " },
      { kind: "bold", text: "End" },
      { kind: "text", text: ", or " },
      { kind: "link", text: "`stop`", href: "/docs" },
      { kind: "text", text: " it" },
    ]);
  });

  it("becomes Markdown whose links work anywhere", () => {
    const text = markdownOf(
      {
        slug: "a",
        nav: "A",
        title: "A page",
        icon: "info",
        lead: "See [the demo](/app/demo).",
        body: [{ h: "Part" }, { list: ["one", "two"] }, { code: "pnpm demo", name: "Terminal" }],
      },
      "https://example.com",
    );
    expect(text).toBe(
      "# A page\n\nSee [the demo](https://example.com/app/demo).\n\n## Part\n\n- one\n- two\n\n```\npnpm demo\n```",
    );
  });
});

describe("the search", () => {
  it("puts what is named after the words first", () => {
    expect(search(entries, "passkey")[0]?.title.toLowerCase()).toContain("passkey");
    expect(search(entries, "server api")[0]?.href).toBe("/docs/server-api");
  });

  it("wants every word, and finds nothing for none", () => {
    expect(search(entries, "refund zebra")).toEqual([]);
    expect(search(entries, "  ")).toEqual([]);
  });

  it("shows the words around a match", () => {
    const text = `${"before ".repeat(20)}refund ${"after ".repeat(40)}`;
    const shown = excerpt(text, "refund");
    expect(shown).toContain("refund");
    expect(shown.startsWith("…") && shown.endsWith("…")).toBe(true);
  });
});
