import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parts, steps } from "@/content/architecture";
import { HEIGHT, lines, PART_HEIGHT, places, WIDTH } from "./architecture";

describe("the drawing under the hood", () => {
  const hops = steps.flatMap((step) => step.hops);

  it("has a line for every hop, and no line that nothing uses", () => {
    const used = new Set(hops.map(({ from, to }) => `${from}-${to}`));
    expect([...used].sort()).toEqual(Object.keys(lines).sort());
  });

  it("uses every part", () => {
    const seen = new Set(
      steps.flatMap(({ at, hops }) => [at, ...hops.flatMap((h) => [h.from, h.to])]),
    );
    expect([...seen].sort()).toEqual(Object.keys(parts).sort());
  });

  it("points to code that exists", () => {
    for (const { code } of Object.values(parts)) {
      expect(existsSync(new URL(`../../../${code}`, import.meta.url)), code).toBe(true);
    }
  });

  it("starts and ends each line at the part it names", () => {
    for (const [name, { d }] of Object.entries(lines)) {
      const [from, to] = name.split("-");
      const numbers = d.match(/-?\d+/g)?.map(Number) ?? [];
      const ends = [numbers.slice(0, 2), numbers.slice(-2)];
      for (const [i, part] of [from, to].entries()) {
        const place = Object.entries(places).find(([id]) => id === part)?.[1];
        const [x = 0, y = 0] = ends[i] ?? [];
        expect(place, name).toBeDefined();
        if (!place) continue;
        expect(Math.abs(x - place.x), `${name} ${part}`).toBeLessThanOrEqual(place.w / 2 + 6);
        expect(Math.abs(y - place.y), `${name} ${part}`).toBeLessThanOrEqual(PART_HEIGHT / 2 + 6);
      }
    }
  });

  it("keeps every part on the paper and apart from the others", () => {
    const all = Object.values(places);
    for (const [i, a] of all.entries()) {
      expect(a.x - a.w / 2).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w / 2).toBeLessThanOrEqual(WIDTH);
      expect(a.y + PART_HEIGHT / 2).toBeLessThanOrEqual(HEIGHT);
      for (const b of all.slice(i + 1)) {
        expect(a.y !== b.y || Math.abs(a.x - b.x) > (a.w + b.w) / 2).toBe(true);
      }
    }
  });
});
