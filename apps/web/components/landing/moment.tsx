"use client";

import { useRef } from "react";
import { copy } from "@/content/copy";
import { photos } from "@/lib/photos";
import { Photo } from "../photo";
import { useGsap } from "./use-gsap";

const { moment } = copy.landing;

/** Why this exists, told with pictures. Each photo develops as it comes into view. */
export function Moment() {
  const section = useRef<HTMLElement>(null);

  useGsap(section, (gsap, scope) => {
    for (const frame of scope.querySelectorAll<HTMLElement>("[data-reveal]")) {
      // A picture somebody can already see stays as it is.
      if (frame.getBoundingClientRect().top > window.innerHeight * 0.9) {
        gsap.from(frame, {
          clipPath: "inset(0% 0% 100% 0%)",
          duration: 0.9,
          ease: "power3.out",
          scrollTrigger: { trigger: frame, start: "top 82%" },
        });
      }
      gsap.fromTo(
        frame.querySelector("img"),
        { scale: 1.14, yPercent: -4 },
        {
          scale: 1.02,
          yPercent: 2,
          ease: "none",
          scrollTrigger: { trigger: frame, start: "top bottom", end: "bottom top", scrub: 0.4 },
        },
      );
    }
    return undefined;
  });

  return (
    <section ref={section} className="ground-paper overflow-clip">
      <div className="shell grid grid-cols-12 gap-x-4 gap-y-9 pt-16 pb-20 sm:gap-x-6 lg:gap-y-0 lg:pt-28 lg:pb-32">
        <h2 className="display col-span-12 text-[clamp(2.9rem,11.6vw,5rem)] lg:col-span-9 lg:text-[clamp(5rem,8vw,8.25rem)]">
          {moment.title}
        </h2>
        <Photo
          photo={photos.family}
          sizes="(min-width: 1024px) 66vw, 100vw"
          caption={moment.captions.family}
          frame="aspect-[5/4] lg:aspect-[3/2]"
          className="col-span-12 -mr-[clamp(1rem,3.4vw,3rem)] max-lg:[&_figcaption]:pr-[clamp(1rem,3.4vw,3rem)] lg:col-span-8 lg:mt-14 lg:mr-0 lg:-ml-[max(3rem,calc((100vw-90rem)/2+3rem))] lg:[&_figcaption]:pl-[max(3rem,calc((100vw-90rem)/2+3rem))]"
        />
        <Photo
          photo={photos.dancer}
          sizes="(min-width: 1024px) 32vw, 58vw"
          caption={moment.captions.dancer}
          frame="aspect-[3/4]"
          className="col-span-7 lg:col-span-4 lg:col-start-9 lg:row-span-2 lg:row-start-2 lg:mt-72"
        />
        <Photo
          photo={photos.groom}
          sizes="(min-width: 1024px) 24vw, 38vw"
          caption={moment.captions.groom}
          frame="aspect-[4/5]"
          className="col-span-5 self-end lg:col-span-3 lg:col-start-10 lg:row-start-1 lg:-mt-10 lg:self-start"
        />
        <div className="col-span-12 space-y-5 text-xl sm:text-2xl lg:col-span-7 lg:row-start-3 lg:mt-16 lg:max-w-[36rem] lg:text-[1.75rem] lg:leading-[1.36]">
          {moment.paragraphs.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </div>
    </section>
  );
}
