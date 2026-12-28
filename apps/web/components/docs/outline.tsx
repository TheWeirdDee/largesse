"use client";

import { AlignLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { frame } from "@/content/docs/frame";

/** The parts of this page, with the one being read marked. */
export function Outline({ headings }: { headings: { id: string; title: string }[] }) {
  const [at, setAt] = useState(headings[0]?.id);

  useEffect(() => {
    let waiting = 0;
    const look = () => {
      waiting = 0;
      const above = headings.filter(({ id }) => {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        return top !== undefined && top < 180;
      });
      const end = window.innerHeight + window.scrollY >= document.body.scrollHeight - 4;
      setAt((end && window.scrollY > 0 ? headings.at(-1) : (above.at(-1) ?? headings[0]))?.id);
    };
    const onScroll = () => {
      if (waiting === 0) waiting = requestAnimationFrame(look);
    };
    look();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(waiting);
      window.removeEventListener("scroll", onScroll);
    };
  }, [headings]);

  return (
    <nav aria-label={frame.onThisPage}>
      <p className="flex items-center gap-2 text-sm font-[720]">
        <AlignLeft aria-hidden="true" className="size-4" />
        {frame.onThisPage}
      </p>
      <ul className="mt-3 border-l border-ink/20 text-[0.95rem]">
        {headings.map(({ id, title }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={id === at ? "location" : undefined}
              className="-ml-px block border-l-2 border-transparent py-1.5 pl-4 text-ink-soft hover:text-ink aria-[current=location]:border-brick aria-[current=location]:font-[620] aria-[current=location]:text-brick-deep"
            >
              {title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
