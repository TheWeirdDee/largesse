import { type Denomination, noteArt } from "@/lib/notes";

/** The picture alone. Whatever holds it says the amount in words. */
export function Note({
  denomination,
  large = false,
  eager = false,
  first = false,
  sizes = "(min-width: 48rem) 26rem, 60vw",
  className = "",
}: {
  denomination: Denomination;
  large?: boolean;
  /** For the notes in the hand, which must be there before they are asked for. */
  eager?: boolean;
  /** For notes that are the main thing on the screen. Others let the page load first. */
  first?: boolean;
  /** How wide a large one is drawn. */
  sizes?: string;
  className?: string;
}) {
  const art = noteArt[denomination];
  return (
    // biome-ignore lint/performance/noImgElement: small, already sized artwork
    <img
      src={large ? art.src : art.small}
      {...(large
        ? { srcSet: `${art.small} ${art.smallWidth}w, ${art.src} ${art.width}w`, sizes }
        : {})}
      width={art.width}
      height={art.height}
      alt=""
      loading={eager || first ? "eager" : "lazy"}
      fetchPriority={first ? "auto" : "low"}
      draggable={false}
      className={`h-auto select-none ${className}`}
    />
  );
}
