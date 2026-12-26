import type { gsap as Gsap } from "gsap";
import { type RefObject, useEffect } from "react";

type Build = (gsap: typeof Gsap, scope: HTMLElement) => undefined | (() => void);

/**
 * Loads GSAP for one section, and only for people who haven't asked for less motion. The page is
 * complete without it: everything a timeline animates is already in its final place.
 */
export function useGsap(scope: RefObject<HTMLElement | null>, build: Build): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the timeline is built once
  useEffect(() => {
    const element = scope.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let stop: (() => void) | undefined;
    let left = false;
    Promise.all([import("gsap"), import("gsap/ScrollTrigger")])
      .then(([{ gsap }, { ScrollTrigger }]) => {
        if (left) return;
        gsap.registerPlugin(ScrollTrigger);
        let extra: undefined | (() => void);
        const context = gsap.context(() => {
          extra = build(gsap, element);
        }, element);
        stop = () => {
          extra?.();
          context.revert();
        };
      })
      .catch((error: unknown) => console.error("The page motion didn't load", error));
    return () => {
      left = true;
      stop?.();
    };
  }, []);
}
