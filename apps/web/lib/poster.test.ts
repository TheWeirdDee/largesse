import { describe, expect, it } from "vitest";
import { estimate, leadingOf, SPACE, setTitle, wordsOf } from "./poster";

const SHAPES: [string, number, number][] = [
  ["a projector", 1840, 560],
  ["a desktop split view", 860, 480],
  ["a portrait screen", 700, 900],
  ["a phone", 300, 170],
  ["a phone on its side", 780, 190],
];
const TITLES = [
  "Largesse QA test",
  "Mama turns 60",
  "Oluwafunmilayo",
  "OLUWAFUNMILAYOMIDE ADEKUNLE-OGUNDIPE 70TH",
  "Chukwuemeka weds Oluwadamilola",
  "Temitope Oluwaseun and Chidinma Ngozi",
  "Ṣọlá àti Olúwaṣẹ́gun",
  "M W M W M W M W M W M W M W M W M W M W",
  "W".repeat(40),
  "60",
];
const set = (title: string, width: number, height: number) => {
  const words = wordsOf(title);
  return setTitle(words, words.map(estimate), SPACE, width, height);
};

describe.each(SHAPES)("a title on %s", (_, width, height) => {
  it.each(TITLES)("keeps %j whole and inside", (title) => {
    const { lines, longest } = set(title, width, height);
    const leading = leadingOf(title);
    expect(lines.join(" ")).toBe(wordsOf(title).join(" "));
    const size = Math.min(width / longest, height / (lines.length * leading));
    for (const line of lines) {
      const words = wordsOf(line);
      const wide = words.map(estimate).reduce((sum, w) => sum + w, SPACE * (words.length - 1));
      expect(wide * size).toBeLessThanOrEqual(width + 0.01);
    }
    expect(lines.length * leading * size).toBeLessThanOrEqual(height + 0.01);
  });
});

describe("line breaks", () => {
  it("follow the shape of the screen", () => {
    expect(set("Mama turns 60", 1840, 560).lines).toHaveLength(2);
    expect(set("Mama turns 60", 700, 900).lines).toHaveLength(3);
    expect(set("Mama turns 60", 2000, 190).lines).toHaveLength(1);
  });

  it("leave accents out of the width, and make room for them between the lines", () => {
    expect(estimate("Ṣọlá")).toBeCloseTo(estimate("SOLA"));
    expect(leadingOf("Ṣọlá")).toBeGreaterThan(leadingOf("SOLA"));
  });
});
