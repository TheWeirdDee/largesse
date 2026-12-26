import { Check } from "lucide-react";
import Image from "next/image";
import { copy } from "@/content/copy";
import { type Photo, photos } from "@/lib/photos";
import { ButtonLink } from "../button";

const { who } = copy.landing;

/** The two ways in: throwing the party, or spraying at one from somewhere else. */
export function Who() {
  return (
    <section className="grid lg:grid-cols-[minmax(0,7fr)_minmax(0,6fr)]">
      <Way
        side={who.host}
        photo={photos.mc}
        href="/host"
        ground="ground-olive"
        tone="cream"
        sizes="(min-width: 1024px) 54vw, 100vw"
        focus="object-[30%_30%]"
      />
      <Way
        side={who.guest}
        photo={photos.sofa}
        href="/#join"
        ground="ground-paper"
        tone="ink"
        sizes="(min-width: 1024px) 46vw, 100vw"
        focus="object-[70%_40%]"
        turned
      />
    </section>
  );
}

function Way({
  side,
  photo,
  href,
  ground,
  tone,
  sizes,
  focus,
  turned = false,
}: {
  side: (typeof who)["host" | "guest"];
  photo: Photo;
  href: string;
  ground: string;
  tone: "cream" | "ink";
  sizes: string;
  focus: string;
  /** Puts the words above the picture on wide screens. */
  turned?: boolean;
}) {
  return (
    <div className={`${ground} flex flex-col`}>
      <div className={`relative h-[22rem] sm:h-[30rem] lg:h-[40rem] ${turned ? "lg:order-2" : ""}`}>
        <Image
          src={photo.src}
          alt={photo.alt}
          fill
          sizes={sizes}
          className={`object-cover ${focus}`}
        />
        <p className="absolute right-0 bottom-0 bg-olive-dark px-2.5 py-1 text-sm text-paper">
          {copy.landing.photo(photo.author)}
        </p>
      </div>
      <div className="flex flex-1 flex-col items-start px-[clamp(1rem,3.4vw,3rem)] py-12 lg:py-16">
        <h2 className="headline max-w-[10em] text-[clamp(2.4rem,8vw,4.6rem)]">{side.title}</h2>
        <p className="mt-5 max-w-md text-lg lg:text-xl">{side.text}</p>
        <ul className="mt-5 space-y-1.5 text-lg">
          {side.points.map((point) => (
            <li key={point} className="flex items-start gap-2.5">
              <Check aria-hidden="true" className="mt-1 size-5 shrink-0" strokeWidth={2.8} />
              {point}
            </li>
          ))}
        </ul>
        <ButtonLink href={href} tone={tone} className="mt-8">
          {side.action}
        </ButtonLink>
      </div>
    </div>
  );
}
