import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hostTokens, type Slip, slips } from "./slips";

const slip: Slip = {
  code: "BKT4WX",
  seat: "me",
  party: "Mama turns 60",
  channel: "C",
  key: "S",
  deposit: "500000000",
  funder: "G",
  demo: false,
  name: "Ada",
  place: null,
  openHash: null,
  startedAt: 1,
  guest: null,
  accepted: "0",
  unsent: [],
};

/** A browser's storage: a normal one, one that is (nearly) full, or one that may not be touched. */
function browser(kind: "normal" | "nearly full" | "full" | "blocked") {
  const store = new Map<string, string>();
  const storage = {
    getItem: (name: string) => store.get(name) ?? null,
    removeItem: (name: string) => store.delete(name),
    setItem(name: string, text: string) {
      if (kind === "full" || (kind === "nearly full" && text.length > 2000))
        throw new DOMException("Full", "QuotaExceededError");
      Object.defineProperty(storage, name, { value: text, enumerable: true, configurable: true });
      store.set(name, text);
    },
  };
  for (const name of Object.keys(storage)) {
    Object.defineProperty(storage, name, { enumerable: false });
  }
  if (kind !== "blocked") vi.stubGlobal("localStorage", storage);
  else {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("Denied", "SecurityError");
      },
    });
  }
}

const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => {}));
afterEach(() => {
  slips.remove(slip);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

describe("keeping a budget slip", () => {
  it("stores it where a refresh finds it", () => {
    browser("normal");
    expect(slips.canKeep()).toBe(true);
    expect(slips.save(slip)).toBe(true);
    expect(slips.isUnsaved(slip)).toBe(false);
    expect(slips.all()).toEqual([slip]);
  });

  it("isn't promised by a browser that only has room for a few words", () => {
    browser("nearly full");
    expect(slips.canKeep()).toBe(false);
    const unsent = Array.from({ length: 20 }, (_, i) => ({
      note: 1 as const,
      total: String(i),
      signature: "ab".repeat(64),
    }));
    expect(slips.save(slip)).toBe(true);
    expect(slips.save({ ...slip, unsent })).toBe(false);
    expect(slips.isUnsaved(slip)).toBe(true);
    expect(slips.find(slip.code)?.unsent).toHaveLength(20);
  });

  it.each(["full", "blocked"] as const)(
    "says so when the storage is %s, and still works while the page is open",
    (kind) => {
      browser(kind);
      expect(slips.canKeep()).toBe(false);
      expect(slips.save(slip)).toBe(false);
      expect(slips.isUnsaved(slip)).toBe(true);
      expect(slips.find(slip.code)).toEqual(slip);
      expect(slips.all()).toEqual([slip]);
      expect(hostTokens.save("BKT4WX", "t")).toBe(false);
      expect(hostTokens.isUnsaved("BKT4WX")).toBe(true);
      expect(hostTokens.find("BKT4WX")).toBe("t");
    },
  );
});
