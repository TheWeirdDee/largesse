/** The money guests can spray: one coin and three notes. */
export const denominations = [1, 5, 20, 100] as const;
export type Denomination = (typeof denominations)[number];

/** A tap can be an accident. One this big has to be thrown, or tapped twice. */
export const isDear = (denomination: Denomination) => denomination >= 100;

export interface NoteArt {
  /** For the page and big screens. */
  src: string;
  /** For lists, stacks and phones. */
  small: string;
  smallWidth: number;
  width: number;
  height: number;
}

const paper = (name: string): NoteArt => ({
  src: `/notes/${name}.webp`,
  small: `/notes/${name}-small.webp`,
  smallWidth: 480,
  width: 960,
  height: 425,
});

export const noteArt: Record<Denomination, NoteArt> = {
  1: {
    src: "/notes/1.webp",
    small: "/notes/1-small.webp",
    smallWidth: 240,
    width: 420,
    height: 420,
  },
  5: paper("5"),
  20: paper("20"),
  100: paper("100"),
};

/** Width of the art next to a note of width 1. The coin is smaller, as a coin is. */
export const relativeWidth = (denomination: Denomination) => (denomination === 1 ? 0.52 : 1);
