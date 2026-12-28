import { Check } from "lucide-react";
import Image from "next/image";
import { copy } from "@/content/copy";
import { others } from "@/content/landing";
import { type Photo, photos } from "@/lib/photos";

/** The two people who don't spray: the one with the microphone, and the one it's all for. */
export function Others() {
  return (
    <section className="ground-light">
      <div className="shell grid gap-x-12 gap-y-14 py-16 md:grid-cols-2 lg:gap-x-20 lg:py-28">
        <Person side={others.mc} photo={photos.dance} focus="object-[35%_40%]" />
        <Person
          side={others.celebrant}
          photo={photos.arrival}
          focus="object-[50%_30%]"
          className="md:mt-24"
        />
      </div>
    </section>
  );
}

function Person({
  side,
  photo,
  focus,
  className = "",
}: {
  side: { title: string; text: string; points: readonly string[]; note?: string };
  photo: Photo;
  focus: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="relative aspect-[3/2]">
        <Image
          src={photo.src}
          alt={photo.alt}
          fill
          sizes="(min-width: 768px) 45vw, 100vw"
          className={`object-cover ${focus}`}
        />
        <p className="absolute right-0 bottom-0 bg-olive-dark px-2.5 py-1 text-sm text-paper">
          {copy.landing.photo(photo.author)}
        </p>
      </div>
      <h2 className="headline mt-7 max-w-[11em] text-[clamp(2.1rem,6.6vw,3.6rem)]">{side.title}</h2>
      <p className="mt-4 max-w-lg text-lg lg:text-xl">{side.text}</p>
      <ul className="mt-5 space-y-1.5 text-lg">
        {side.points.map((point) => (
          <li key={point} className="flex items-start gap-2.5">
            <Check aria-hidden="true" className="mt-1 size-5 shrink-0" strokeWidth={2.8} />
            {point}
          </li>
        ))}
      </ul>
      {side.note ? (
        <p className="mt-6 max-w-lg border-l-4 border-brick pl-4 text-ink-soft">{side.note}</p>
      ) : null}
    </div>
  );
}
