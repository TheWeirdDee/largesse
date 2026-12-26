/** The money guests can spray: one coin and three notes. */
export const denominations = [1, 5, 20, 100] as const;
export type Denomination = (typeof denominations)[number];

export interface NoteArt {
  src: string;
  width: number;
  height: number;
}

export const noteArt: Record<Denomination, NoteArt> = {
  1: { src: "/notes/1.svg", width: 160, height: 160 },
  5: { src: "/notes/5.svg", width: 320, height: 148 },
  20: { src: "/notes/20.svg", width: 320, height: 148 },
  100: { src: "/notes/100.svg", width: 320, height: 148 },
};
