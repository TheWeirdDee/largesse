"use client";

import { useEffect, useRef } from "react";
import { type Drop, type RainArea, RainEngine } from "@/lib/rain-engine";

export type DropSource = (listener: (drop: Drop) => void) => () => void;

/** The falling notes. `area` is measured by the parent's layout, so text stays clear of them. */
export function Rain({
  source,
  area,
  className,
}: {
  source: DropSource;
  area: (width: number, height: number) => RainArea;
  className?: string | undefined;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const engine = new RainEngine(element, motion.matches);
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
    const stop = source((drop) => engine.drop(drop));
    return () => {
      stop();
      watcher.disconnect();
      motion.removeEventListener("change", onMotion);
      engine.destroy();
    };
  }, [source, area]);

  return <canvas ref={canvas} className={className} />;
}
