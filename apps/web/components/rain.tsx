"use client";

import { useEffect, useRef } from "react";
import { type Drop, type RainArea, RainEngine, type Toss } from "@/lib/rain-engine";

/** A note to show: one that falls from above, or one thrown from a point on the page. */
export type Shower = Drop | Toss;
export type ShowerSource = (listener: (note: Shower) => void) => () => void;

const isToss = (note: Shower): note is Toss => "vy" in note;

/** The flying and falling notes. `area` must be a stable function: it says where they may land. */
export function Rain({
  source,
  area,
  maxNote,
  className,
}: {
  source: ShowerSource;
  area: (width: number, height: number) => RainArea;
  maxNote?: number;
  className?: string | undefined;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const engine = new RainEngine(element, {
      calm: motion.matches,
      ...(maxNote === undefined ? {} : { maxNote }),
    });
    const onMotion = () => engine.setCalm(motion.matches);
    motion.addEventListener("change", onMotion);
    const watcher = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        engine.resize(width, height, window.devicePixelRatio, area(width, height));
      }
    });
    watcher.observe(element);
    engine.load().catch((error: unknown) => console.error("The notes didn't load", error));
    const stop = source((note) => {
      if (!isToss(note)) {
        engine.drop(note);
        return;
      }
      // Thrown notes arrive in viewport pixels. A scaled canvas needs them in its own.
      const box = element.getBoundingClientRect();
      const scale = box.width === 0 ? 1 : element.clientWidth / box.width;
      engine.toss({
        ...note,
        x: (note.x - box.left) * scale,
        y: (note.y - box.top) * scale,
        vx: note.vx * scale,
        vy: note.vy * scale,
        width: note.width * scale,
      });
    });
    return () => {
      stop();
      watcher.disconnect();
      motion.removeEventListener("change", onMotion);
      engine.destroy();
    };
  }, [source, area, maxNote]);

  // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas can't be focused unless it asks to be
  return <canvas ref={canvas} aria-hidden="true" className={className} />;
}
