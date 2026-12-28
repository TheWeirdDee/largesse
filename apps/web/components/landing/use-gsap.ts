import type { gsap as Gsap } from "gsap";
import type { ScrollTrigger as Trigger } from "gsap/ScrollTrigger";
import { type RefObject, useEffect } from "react";

type Build = (
  gsap: typeof Gsap,
  scope: HTMLElement,
  ScrollTrigger: typeof Trigger,
) => undefined | (() => void);

/** How far below the window a section may be when its motion starts to load. */
const AHEAD = "60% 0px";

/**
 * Loads GSAP for one section as the reader gets near it, and only for people who haven't asked for
 * less motion. The page is complete without it: everything a timeline animates is already in its
 * final place.
 */
export function useGsap(scope: RefObject<HTMLElement | null>, build: Build): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the timeline is built once
  useEffect(() => {
    const element = scope.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let stop: (() => void) | undefined;
    let left = false;
    const start = () => {
      Promise.all([import("gsap"), import("gsap/ScrollTrigger")])
        .then(([{ gsap }, { ScrollTrigger }]) => {
          if (left) return;
          gsap.registerPlugin(ScrollTrigger);
          let extra: undefined | (() => void);
          const context = gsap.context(() => {
            extra = build(gsap, element, ScrollTrigger);
          }, element);
          stop = () => {
            extra?.();
            context.revert();
          };
        })
        .catch((error: unknown) => console.error("The page motion didn't load", error));
    };
    const nearby = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        nearby.disconnect();
        start();
      },
      { rootMargin: AHEAD },
    );
    nearby.observe(element);
    return () => {
      left = true;
      nearby.disconnect();
      stop?.();
    };
  }, []);
}
