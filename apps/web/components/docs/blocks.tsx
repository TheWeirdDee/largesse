import { ArrowRight, ChevronRight, Hash, Info, Lightbulb, TriangleAlert } from "lucide-react";
import Image, { type StaticImageData } from "next/image";
import { frame } from "@/content/docs/frame";
import { type Block, type DocsImage, idOf, linesOf, type NoteKind } from "@/lib/docs";
import architecture from "../../../../docs/images/architecture.webp";
import hall from "../../../../docs/images/hall.webp";
import phones from "../../../../docs/images/phones.webp";
import register from "../../../../docs/images/register.webp";
import styles from "./blocks.module.css";
import { CopyText } from "./copy-text";
import { Icon } from "./icon";
import { DocsLink } from "./link";
import { Text } from "./text";

const IMAGES: Record<DocsImage, StaticImageData> = { architecture, hall, phones, register };

const NOTES: Record<NoteKind, { icon: typeof Info; look: string; tint: string }> = {
  tip: { icon: Lightbulb, look: "border-good bg-good/10", tint: "text-good" },
  info: { icon: Info, look: "border-olive bg-olive/10", tint: "text-olive" },
  warning: { icon: TriangleAlert, look: "border-brick bg-brick/10", tint: "text-brick" },
};

/** Everything a docs page is made of, in the order it was written. */
export function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className={styles.prose}>
      {blocks.map((block, i) => (
        <Part key={keyOf(block)} block={block} first={i === 0} />
      ))}
    </div>
  );
}

const keyOf = (block: Block) =>
  typeof block === "object" && "code" in block
    ? block.code
    : typeof block === "object" && "image" in block
      ? block.image
      : linesOf(block).join(" ");

function Part({ block, first }: { block: Block; first: boolean }) {
  if (typeof block === "string") {
    return (
      <p>
        <Text>{block}</Text>
      </p>
    );
  }
  if ("h" in block) {
    const id = idOf(block.h);
    return (
      <h2 id={id} className="headline group text-[1.6rem]">
        {block.h}
        <a
          href={`#${id}`}
          aria-label={frame.linkTo(block.h)}
          className="ml-2 inline-block align-middle text-ink-soft opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
        >
          <Hash aria-hidden="true" className="size-5" />
        </a>
      </h2>
    );
  }
  if ("list" in block) {
    return (
      <ul className="grid gap-2">
        {block.list.map((line) => (
          <li key={line} className="flex gap-3">
            <span
              aria-hidden="true"
              className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-brick"
            />
            <span className="min-w-0">
              <Text>{line}</Text>
            </span>
          </li>
        ))}
      </ul>
    );
  }
  if ("steps" in block) {
    return (
      <ol className={styles.steps}>
        {block.steps.map(({ title, text, code }, i) => (
          <li key={title}>
            <span aria-hidden="true" className="figures">
              {i + 1}
            </span>
            <div className="min-w-0">
              <p className="text-lg font-[720] leading-tight">{title}</p>
              <p className="mt-1.5">
                <Text>{text}</Text>
              </p>
              {code ? <CodeBlock code={code} name={title} /> : null}
            </div>
          </li>
        ))}
      </ol>
    );
  }
  if ("cards" in block) {
    return (
      <ul className="grid gap-3 sm:grid-cols-2">
        {block.cards.map(({ icon, title, text, href }) => (
          <li key={title}>
            <DocsLink
              href={href}
              className="group flex h-full flex-col rounded-slip border border-ink/20 bg-paper-light/60 p-5 hover:border-brick"
            >
              <Icon name={icon} className="size-6 text-brick" />
              <span className="mt-3 flex items-center gap-2 font-[720]">
                {title}
                <ArrowRight
                  aria-hidden="true"
                  className="size-4 text-brick motion-safe:transition-transform motion-safe:group-hover:translate-x-1"
                />
              </span>
              <span className="mt-1 text-ink-soft">{text}</span>
            </DocsLink>
          </li>
        ))}
      </ul>
    );
  }
  if ("note" in block) {
    const { icon: Shape, look, tint } = NOTES[block.note];
    return (
      <aside
        aria-label={frame.notes[block.note]}
        className={`flex gap-3.5 rounded-slip border-l-4 p-4 ${look}`}
      >
        <Shape aria-hidden="true" className={`mt-0.5 size-5 shrink-0 ${tint}`} />
        <div className="min-w-0">
          <p className="font-[720]">{block.title}</p>
          <p className="mt-1">
            <Text>{block.text}</Text>
          </p>
        </div>
      </aside>
    );
  }
  if ("code" in block) return <CodeBlock code={block.code} name={block.name} />;
  if ("table" in block) {
    const { head, rows } = block.table;
    return (
      <table className={styles.table} data-wide={head.length > 2 ? "" : undefined}>
        <thead>
          <tr>
            {head.map((cell) => (
              <th key={cell} scope="col">
                <Text>{cell}</Text>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.join(" ")}>
              {row.map((cell, i) => (
                <td key={head[i]}>
                  <Text>{cell}</Text>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if ("faq" in block) {
    return (
      <div className="divide-y divide-ink/20 rounded-slip border border-ink/20">
        {block.faq.map(({ q, a }) => (
          <details key={q} className="group">
            <summary className="flex min-h-12 list-none items-center gap-3 px-4 py-3 font-[680] hover:bg-ink/5 [&::-webkit-details-marker]:hidden">
              <ChevronRight
                aria-hidden="true"
                className="size-4.5 shrink-0 text-brick group-open:rotate-90 motion-safe:transition-transform"
              />
              {q}
            </summary>
            <p className="px-4 pb-4 pl-11.5">
              <Text>{a}</Text>
            </p>
          </details>
        ))}
      </div>
    );
  }
  const { alt, caption } = frame.images[block.image];
  return (
    <figure>
      <Image
        src={IMAGES[block.image]}
        alt={alt}
        sizes="(min-width: 64rem) 44rem, 100vw"
        priority={first}
        className="h-auto w-full rounded-slip border border-ink/20"
      />
      <figcaption className="mt-2 text-sm text-ink-soft">{caption}</figcaption>
    </figure>
  );
}

function CodeBlock({ code, name }: { code: string; name: string }) {
  return (
    <figure className="ground-dark mt-3 overflow-hidden rounded-slip first:mt-0">
      <figcaption className="flex items-center justify-between gap-4 border-b border-paper/20 py-1 pr-1 pl-4">
        <span className="text-sm font-[620] text-sage-light">{name}</span>
        <CopyText text={code} label={frame.copyCode} tone="bare" size="small" />
      </figcaption>
      <pre className="whitespace-pre-wrap p-4 text-[0.95rem] leading-relaxed [overflow-wrap:anywhere]">
        <code className="typed">{code}</code>
      </pre>
    </figure>
  );
}
