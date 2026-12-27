/**
 * Sets a title in as few or as many lines as make it largest. All widths are in ems of the poster
 * style, so they hold at any size.
 */

/** How far apart the lines are, in ems. Yoruba and Igbo names need room for the marks. */
export const leadingOf = (text: string): number =>
  /\p{M}/u.test(text.normalize("NFD")) ? 1.06 : 0.86;
const MOST_LINES = 6;
/** A thousand and a half of the width, for kerning the sum of the parts can't see. */
const SLACK = 1.015;

export interface Setting {
  lines: string[];
  /** Width of the longest line. */
  longest: number;
}

/** Narrow, ordinary and wide capitals of the poster cut, as the font file has them. */
const CLASSES: [string, number][] = [
  ["I'’.,!:;|()-–", 0.25],
  ["1", 0.37],
  ["F723456890JL", 0.43],
  ["TEVYZS", 0.476],
  ["PXBRU", 0.497],
  ["CDHKNAG", 0.52],
  ["OQ&", 0.546],
  ["M", 0.684],
  ["W", 0.71],
];
const ORDINARY = 0.55;
export const SPACE = 0.157;

const plain = (letter: string) => letter.normalize("NFD").replace(/\p{M}/gu, "");
const letterWidth = (letter: string): number =>
  CLASSES.find(([letters]) => letters.includes(plain(letter) || "'"))?.[1] ?? ORDINARY;

/** Good enough until the browser has measured the real letters. */
export const estimate = (word: string): number =>
  [...word.toUpperCase()].reduce((sum, letter) => sum + letterWidth(letter), 0);

export const wordsOf = (text: string): string[] => text.trim().split(/\s+/).filter(Boolean);

/**
 * Breaks a title between words for a box of the given shape. A word is never split, however long
 * it is. The title gets smaller instead.
 */
export function setTitle(
  words: string[],
  widths: number[],
  space: number,
  boxWidth: number,
  boxHeight: number,
): Setting {
  const leading = leadingOf(words.join(" "));
  const wrap = (limit: number) => {
    const lines: { text: string; width: number }[] = [];
    for (const [i, text] of words.entries()) {
      const width = widths[i] ?? 0;
      const last = lines.at(-1);
      if (last && last.width + space + width <= limit) {
        last.text += ` ${text}`;
        last.width += space + width;
      } else lines.push({ text, width });
    }
    return lines;
  };
  // Every run of words is a line somebody could want, so its width is worth trying as a limit.
  const limits = new Set<number>();
  for (let from = 0; from < words.length; from++) {
    let width = -space;
    for (let to = from; to < words.length; to++) {
      width += space + (widths[to] ?? 0);
      limits.add(width);
    }
  }
  let best: Setting = { lines: [words.join(" ")], longest: Math.max(...limits, 0.1) * SLACK };
  let largest = 0;
  for (const limit of [...limits].sort((a, b) => b - a)) {
    const lines = wrap(limit + 1e-9);
    const longest = Math.max(...lines.map(({ width }) => width)) * SLACK;
    if (lines.length > MOST_LINES || longest <= 0) continue;
    const size = Math.min(boxWidth / longest, boxHeight / (lines.length * leading));
    // Another line has to earn its place.
    if (size > largest * 1.02) {
      best = { lines: lines.map(({ text }) => text), longest };
      largest = size;
    }
  }
  return best;
}
