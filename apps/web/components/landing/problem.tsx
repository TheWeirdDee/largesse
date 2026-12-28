"use client";

import { useRef } from "react";
import { problem } from "@/content/landing";
import { photos } from "@/lib/photos";
import { Photo } from "../photo";
import { useGsap } from "./use-gsap";

/** What spraying is, and what a transfer leaves out. The bank's message lies on the picture. */
export function Problem() {
  const section = useRef<HTMLElement>(null);

  useGsap(section, (gsap, scope) => {
    gsap.from(scope.querySelectorAll("[data-alert]"), {
      yPercent: 60,
      rotate: 9,
      autoAlpha: 0,
      duration: 0.7,
      ease: "power3.out",
      scrollTrigger: { trigger: scope, start: "top 45%" },
    });
    return undefined;
  });

  return (
    <section ref={section} className="ground-paper overflow-clip">
      <div className="shell grid gap-x-14 gap-y-9 py-12 lg:grid-cols-12 lg:items-center lg:py-20">
        <div className="lg:col-span-6">
          <h2 className="display text-[clamp(2.9rem,11.6vw,5.6rem)]">{problem.title}</h2>
          <div className="mt-6 max-w-xl space-y-4 text-lg lg:mt-8 lg:text-xl">
            {problem.paragraphs.map((line, i) => (
              <p key={line} className={i === problem.paragraphs.length - 1 ? "font-[700]" : ""}>
                {line}
              </p>
            ))}
          </div>
        </div>
        <div className="relative lg:col-span-6">
          <Photo
            photo={photos.family}
            sizes="(min-width: 1024px) 46vw, 100vw"
            frame="aspect-[4/3]"
          />
          <div
            data-alert
            className="typed absolute bottom-10 left-3 grid -rotate-2 bg-paper-light px-4 py-3 text-[0.9375rem] shadow-sheet sm:text-base lg:bottom-14 lg:-left-10 lg:px-6 lg:py-4 lg:text-lg"
          >
            <b className="mb-1">{problem.bank}</b>
            {problem.lines.map((line) => (
              <span key={line} className="not-first-of-type:max-sm:hidden">
                {line}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
