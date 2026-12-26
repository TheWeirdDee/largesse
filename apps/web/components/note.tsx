import { type Denomination, noteArt } from "@/lib/notes";

/** A coin or note as a picture. Give it a name when nothing beside it says the amount. */
export function Note({
  denomination,
  alt = "",
  className,
}: {
  denomination: Denomination;
  alt?: string;
  className?: string;
}) {
  const art = noteArt[denomination];
  return (
    // biome-ignore lint/performance/noImgElement: these are small static SVGs, nothing to optimise
    <img
      src={art.src}
      width={art.width}
      height={art.height}
      alt={alt}
      draggable={false}
      className={className}
    />
  );
}

/** Three notes thrown on a table, for decoration. */
export function NoteFan({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`relative h-48 w-72 shrink-0 xs:w-80 lg:w-96 ${className}`}>
      <Note denomination={100} className="absolute top-2 right-2 w-3/5 rotate-12" />
      <Note denomination={5} className="absolute top-14 left-0 w-3/5 -rotate-12" />
      <Note denomination={20} className="absolute top-20 right-0 w-3/5 rotate-3" />
    </div>
  );
}
