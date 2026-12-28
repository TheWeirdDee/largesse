"use client";

import { FileText, Hash, Search as SearchIcon, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { frame } from "@/content/docs/frame";
import { type Entry, excerpt, search } from "@/lib/docs";

const words = frame.search;

/** Finds a page or a part of one. Everything to look through is fetched once, when it's opened. */
export function DocsSearch() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(0);
  const found = useMemo(() => search(entries ?? [], query), [entries, query]);

  const load = () => {
    if (entries) return;
    setFailed(false);
    fetch("/docs/search.json")
      .then((response) => {
        if (!response.ok) throw new Error(`The search answered ${response.status}`);
        return response.json();
      })
      .then(setEntries)
      .catch((error: unknown) => {
        console.warn("Couldn't load the search", error);
        setFailed(true);
      });
  };
  const open = () => {
    if (dialog.current?.open) return;
    load();
    dialog.current?.showModal();
  };
  const latest = useRef(open);
  latest.current = open;

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const close = () => dialog.current?.close();
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step && found.length > 0) {
      event.preventDefault();
      const next = (picked + step + found.length) % found.length;
      setPicked(next);
      document.getElementById(`found-${next}`)?.scrollIntoView({ block: "nearest" });
    }
    const entry = found[picked];
    if (event.key === "Enter" && entry) {
      event.preventDefault();
      close();
      router.push(entry.href);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="flex size-11 items-center justify-center gap-2.5 rounded-slip sm:h-11 sm:w-72 sm:justify-start sm:border sm:border-ink/25 sm:px-3 sm:text-ink-soft sm:hover:border-ink/60"
      >
        <SearchIcon aria-hidden="true" className="size-5 sm:size-4.5" />
        <span className="sr-only sm:not-sr-only">{words.open}</span>
        <span aria-hidden="true" className="ml-auto hidden font-sans text-sm sm:inline">
          Ctrl K
        </span>
      </button>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a dialog */}
      <dialog
        ref={dialog}
        aria-label={words.open}
        onClose={() => {
          setQuery("");
          setPicked(0);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
        className="ground-light mx-auto mt-[min(12vh,6rem)] mb-auto w-[min(40rem,calc(100vw-1.5rem))] max-w-none overflow-hidden rounded-slip shadow-lift backdrop:bg-olive-dark/60"
      >
        <div className="flex items-center gap-3 border-b border-ink/20 pl-4">
          <SearchIcon aria-hidden="true" className="size-5 shrink-0 text-ink-soft" />
          <input
            type="text"
            role="combobox"
            aria-label={words.open}
            aria-expanded={found.length > 0}
            aria-controls="found"
            aria-activedescendant={found.length > 0 ? `found-${picked}` : undefined}
            autoComplete="off"
            spellCheck={false}
            placeholder={words.placeholder}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPicked(0);
            }}
            onKeyDown={onKeyDown}
            className="h-14 min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-ink-soft"
          />
          <button
            type="button"
            onClick={close}
            className="grid size-14 shrink-0 place-items-center"
          >
            <X aria-hidden="true" className="size-5" />
            <span className="sr-only">{frame.close}</span>
          </button>
        </div>
        <div
          id="found"
          role="listbox"
          aria-label={words.results}
          className="max-h-[min(24rem,55vh)] overflow-y-auto p-2 empty:hidden"
        >
          {found.map((entry, i) => {
            const part = entry.href.includes("#");
            const Shape = part ? Hash : FileText;
            return (
              <Link
                key={entry.href}
                id={`found-${i}`}
                role="option"
                aria-selected={i === picked}
                tabIndex={-1}
                href={entry.href}
                onClick={close}
                onPointerMove={() => setPicked(i)}
                className="flex gap-3 rounded-slip px-3 py-2.5 aria-selected:bg-brick/12"
              >
                <Shape aria-hidden="true" className="mt-1 size-4.5 shrink-0 text-brick" />
                <span className="min-w-0">
                  <span className="block font-[680]">
                    {entry.title}
                    {part ? (
                      <span className="font-[450] text-ink-soft"> · {entry.page}</span>
                    ) : null}
                  </span>
                  <span className="line-clamp-2 text-[0.95rem] text-ink-soft">
                    {excerpt(entry.text, query)}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
        {found.length > 0 ? null : (
          <p aria-live="polite" className="px-5 py-5 text-ink-soft">
            {failed
              ? words.failed
              : query.trim() && entries
                ? words.none(query.trim())
                : words.hint}
          </p>
        )}
      </dialog>
    </>
  );
}
