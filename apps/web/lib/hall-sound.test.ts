import { expect, it } from "vitest";
import { placeInLoop } from "./hall-sound";

it("puts every device at the same place in the music", () => {
  const now = Date.UTC(2026, 11, 28, 20);
  const place = placeInLoop(now);
  expect(place).toBeGreaterThanOrEqual(0.2);
  expect(place).toBeLessThan(37.123);
  // One time round later it is the same bar again.
  expect(placeInLoop(now + 36_923)).toBeCloseTo(place, 3);
  expect(placeInLoop(now + 1000) - place).toBeCloseTo(1, 3);
});
