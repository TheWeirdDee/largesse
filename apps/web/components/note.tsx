import { type Denomination, noteArt } from "@/lib/notes";

/** The picture alone. Whatever holds it says the amount in words. */
export function Note({
  denomination,
  large = false,
  eager = false,
  className = "",
}: {
  denomination: Denomination;
  large?: boolean;
  /** For the notes in the hand, which must be there before they are asked for. */
  eager?: boolean;
  className?: string;
}) {
  const art = noteArt[denomination];
  return (
    // biome-ignore lint/performance/noImgElement: small, already sized artwork
    <img
      src={large ? art.src : art.small}
      width={art.width}
      height={art.height}
      alt=""
      loading={eager ? "eager" : "lazy"}
      draggable={false}
      className={`h-auto select-none ${className}`}
    />
  );
}
