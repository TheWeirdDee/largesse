/** The shape of the docs, and everything worked out from it: headings, search and plain text. */

export type DocsIcon =
  | "party"
  | "play"
  | "route"
  | "ticket"
  | "wallet"
  | "notes"
  | "undo"
  | "home"
  | "screen"
  | "flag"
  | "crown"
  | "shield"
  | "info"
  | "question"
  | "plane"
  | "layers"
  | "signature"
  | "scale"
  | "terminal"
  | "server"
  | "radio"
  | "contract"
  | "check"
  | "key";

export type DocsImage = "hall" | "phones" | "register" | "architecture";
export type NoteKind = "tip" | "info" | "warning";

/** Text may hold **bold**, `code` and [links](/somewhere). A bare string is a paragraph. */
export type Block =
  | string
  | { h: string }
  | { list: string[] }
  | { steps: { title: string; text: string; code?: string }[] }
  | { cards: { icon: DocsIcon; title: string; text: string; href: string }[] }
  | { note: NoteKind; title: string; text: string }
  | { code: string; name: string }
  | { table: { head: string[]; rows: string[][] } }
  | { faq: { q: string; a: string }[] }
  | { image: DocsImage };

export interface DocsPage {
  /** What follows /docs/ in the address. Empty for the first page. */
  slug: string;
  /** Its name in the menu, in as few words as will do. */
  nav: string;
  title: string;
  icon: DocsIcon;
  lead: string;
  body: Block[];
}

export interface DocsGroup {
  title: string;
  pages: DocsPage[];
}

export interface DocsTab {
  title: string;
  groups: DocsGroup[];
}

export const hrefOf = ({ slug }: Pick<DocsPage, "slug">) => (slug ? `/docs/${slug}` : "/docs");

export const idOf = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const headingsOf = ({ body }: DocsPage) =>
  body.flatMap((block) =>
    typeof block === "object" && "h" in block ? [{ id: idOf(block.h), title: block.h }] : [],
  );

export type Piece =
  { kind: "text" | "bold" | "code"; text: string } | { kind: "link"; text: string; href: string };

const MARKS = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)/g;

/** Takes one line of text apart into what is plain, bold, code and linked. */
export function pieces(text: string): Piece[] {
  const found: Piece[] = [];
  let at = 0;
  for (const match of text.matchAll(MARKS)) {
    if (match.index > at) found.push({ kind: "text", text: text.slice(at, match.index) });
    const [whole, bold, code, label, href] = match;
    if (bold !== undefined) found.push({ kind: "bold", text: bold });
    else if (code !== undefined) found.push({ kind: "code", text: code });
    else if (label !== undefined && href !== undefined) {
      found.push({ kind: "link", text: label, href });
    }
    at = match.index + whole.length;
  }
  if (at < text.length) found.push({ kind: "text", text: text.slice(at) });
  return found;
}

export const plain = (text: string) =>
  pieces(text)
    .map((piece) => piece.text)
    .join("");

/** Every line of text in a block, marks included. */
export function linesOf(block: Block): string[] {
  if (typeof block === "string") return [block];
  if ("h" in block) return [block.h];
  if ("list" in block) return block.list;
  if ("steps" in block) return block.steps.flatMap(({ title, text }) => [title, text]);
  if ("cards" in block) return block.cards.flatMap(({ title, text }) => [title, text]);
  if ("note" in block) return [block.title, block.text];
  if ("table" in block) return [...block.table.head, ...block.table.rows.flat()];
  if ("faq" in block) return block.faq.flatMap(({ q, a }) => [q, a]);
  return [];
}

/** Something a search can lead to: a page, or one part of it. */
export interface Entry {
  href: string;
  page: string;
  title: string;
  text: string;
}

export function entriesOf(page: DocsPage): Entry[] {
  const href = hrefOf(page);
  const entries: Entry[] = [{ href, page: page.nav, title: page.title, text: plain(page.lead) }];
  for (const block of page.body) {
    if (typeof block === "object" && "h" in block) {
      entries.push({ href: `${href}#${idOf(block.h)}`, page: page.nav, title: block.h, text: "" });
      continue;
    }
    const last = entries.at(-1);
    if (last) last.text = `${last.text} ${linesOf(block).map(plain).join(" ")}`.trim();
  }
  return entries;
}

/** Entries that hold every word, best first: in the title, then in the page's name, then below. */
export function search(entries: readonly Entry[], query: string, most = 8): Entry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored = entries.flatMap((entry) => {
    const title = entry.title.toLowerCase();
    const page = entry.page.toLowerCase();
    const text = entry.text.toLowerCase();
    let score = 0;
    for (const word of words) {
      const worth = title.includes(word)
        ? 4
        : page.includes(word)
          ? 2
          : text.includes(word)
            ? 1
            : 0;
      if (worth === 0) return [];
      score += worth;
    }
    return [{ entry, score }];
  });
  return scored
    .toSorted((a, b) => b.score - a.score)
    .slice(0, most)
    .map(({ entry }) => entry);
}

/** The words around the first match, for showing under a result. */
export function excerpt(text: string, query: string, length = 110): string {
  const word = query.toLowerCase().split(/\s+/).find(Boolean) ?? "";
  const at = Math.max(0, text.toLowerCase().indexOf(word));
  const from = at < 40 ? 0 : text.indexOf(" ", at - 40) + 1;
  const cut = text.slice(from, from + length);
  return `${from > 0 ? "…" : ""}${cut}${from + length < text.length ? "…" : ""}`;
}

/** The page as Markdown, for whoever wants to paste it somewhere. */
export function markdownOf(page: DocsPage, site: string): string {
  const full = (text: string) => text.replaceAll("](/", `](${site}/`);
  const row = (cells: string[]) => `| ${cells.map(full).join(" | ")} |`;
  const body = page.body.flatMap((block): string[] => {
    if (typeof block === "string") return [full(block)];
    if ("h" in block) return [`## ${block.h}`];
    if ("list" in block) return [block.list.map((line) => `- ${full(line)}`).join("\n")];
    if ("steps" in block) {
      return [
        block.steps
          .map(({ title, text, code }, i) =>
            [`${i + 1}. **${title}.** ${full(text)}`, ...(code ? [fenced(code)] : [])].join("\n\n"),
          )
          .join("\n"),
      ];
    }
    if ("cards" in block) {
      return [
        block.cards
          .map(({ title, text, href }) => full(`- [${title}](${href}): ${text}`))
          .join("\n"),
      ];
    }
    if ("note" in block) return [`> **${block.title}.** ${full(block.text)}`];
    if ("code" in block) return [fenced(block.code)];
    if ("table" in block) {
      const { head, rows } = block.table;
      return [[row(head), row(head.map(() => "---")), ...rows.map(row)].join("\n")];
    }
    if ("faq" in block) return block.faq.map(({ q, a }) => `**${q}**\n\n${full(a)}`);
    return [];
  });
  return [`# ${page.title}`, full(page.lead), ...body].join("\n\n");
}

const fenced = (code: string) => `\`\`\`\n${code}\n\`\`\``;
