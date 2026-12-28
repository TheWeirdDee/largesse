"use client";

import { type CSSProperties, useLayoutEffect, useMemo, useRef, useState } from "react";
import { estimate, leadingOf, type Setting, SPACE, setTitle, wordsOf } from "@/lib/poster";
import styles from "./poster.module.css";

const RULER_SIZE = 200;

/** The real width of each word and of a space, in ems, as this browser draws them. */
function measure(words: string[], near: HTMLElement): { widths: number[]; space: number } {
  const ruler = document.createElement("div");
  ruler.className = `poster ${styles.ruler}`;
  ruler.setAttribute("aria-hidden", "true");
  near.append(ruler);
  // `offsetWidth` ignores that a hall may be drawn scaled down inside another page.
  const widthOf = (text: string) => {
    ruler.textContent = text;
    return ruler.offsetWidth / RULER_SIZE;
  };
  const widths = words.map(widthOf);
  const space = widthOf("H H") - 2 * widthOf("H");
  ruler.remove();
  return { widths, space };
}

/**
 * A title set as large as its box allows. Words are never split and never cut off. The server
 * draws it from a table of letter widths, and the browser then breaks it by measuring.
 */
export function Poster({
  text,
  className = "",
  loose = false,
  shape = 2.4,
}: {
  text: string;
  className?: string;
  /** True when the title decides how tall the box is, up to `--tall`. */
  loose?: boolean;
  /** Roughly how many times wider than tall the space is, for the first drawing. */
  shape?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const space = useRef<HTMLSpanElement>(null);
  const words = useMemo(() => wordsOf(text), [text]);
  const first = useMemo(
    () => setTitle(words, words.map(estimate), SPACE, shape, 1),
    [words, shape],
  );
  const [measured, setMeasured] = useState<Setting & { of: string }>();

  useLayoutEffect(() => {
    const [outer, inner] = [box.current, space.current];
    if (!outer || !inner) return;
    /** Not known while the title is hidden, because then nothing has a width. */
    let sizes: ReturnType<typeof measure> | null = null;
    const arrange = () => {
      const { offsetWidth, offsetHeight } = inner;
      if (offsetWidth === 0 || offsetHeight === 0) return;
      sizes ??= measure(words, outer);
      const next = setTitle(words, sizes.widths, sizes.space, offsetWidth, offsetHeight);
      setMeasured((now) =>
        now?.of === text && now.longest === next.longest && now.lines.length === next.lines.length
          ? now
          : { ...next, of: text },
      );
    };
    const remeasure = () => {
      sizes = null;
      arrange();
    };
    arrange();
    const watcher = new ResizeObserver(arrange);
    watcher.observe(inner);
    // The first measure may have been of a stand-in font.
    document.fonts.addEventListener("loadingdone", remeasure);
    return () => {
      watcher.disconnect();
      document.fonts.removeEventListener("loadingdone", remeasure);
    };
  }, [words, text]);

  const { lines, longest } = measured?.of === text ? measured : first;
  const style = {
    "--lines": lines.length,
    "--longest": longest,
    "--leading": leadingOf(text),
  } as CSSProperties;
  return (
    <div ref={box} data-loose={loose || undefined} className={`${styles.box} ${className}`}>
      <h1 className={`poster ${styles.title}`} style={style}>
        {lines.map((line, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: lines of one fixed title
          <span key={i}>{line} </span>
        ))}
      </h1>
      <span ref={space} aria-hidden="true" className={styles.space} />
    </div>
  );
}
