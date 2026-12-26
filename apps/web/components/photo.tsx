import Image from "next/image";
import { copy } from "@/content/copy";
import type { Photo as Source } from "@/lib/photos";

/** A photograph with its credit, which the licence asks for. */
export function Photo({
  photo,
  sizes,
  caption,
  className = "",
  frame = "",
}: {
  photo: Source;
  sizes: string;
  caption?: string;
  className?: string;
  /** Shape of the picture itself, such as an aspect ratio. */
  frame?: string;
}) {
  return (
    <figure className={className}>
      <div data-reveal className={`overflow-hidden bg-olive-deep ${frame}`}>
        <Image
          src={photo.src}
          width={photo.width}
          height={photo.height}
          sizes={sizes}
          alt={photo.alt}
          className="h-full w-full object-cover"
        />
      </div>
      <figcaption className="mt-2 flex flex-wrap justify-between gap-x-4 text-sm">
        {caption ? <span className="font-[620]">{caption}</span> : null}
        <span className="text-ink-soft">{copy.landing.photo(photo.author)}</span>
      </figcaption>
    </figure>
  );
}
