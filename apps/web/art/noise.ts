/** Seeded noise, so the artwork comes out the same on every run. */
export function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ease = (t: number) => t * t * (3 - 2 * t);
const wrap = (value: number, size: number) => ((value % size) + size) % size;

/** Smooth noise from 0 to 1 that repeats every `cells` steps in both directions. */
export function field(seed: number, cells: number): (x: number, y: number) => number {
  const next = random(seed);
  const grid = Float32Array.from({ length: cells * cells }, next);
  const at = (x: number, y: number) => grid[wrap(y, cells) * cells + wrap(x, cells)] ?? 0;
  return (x, y) => {
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [ease(x - x0), ease(y - y0)];
    const top = at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u;
    const bottom = at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u;
    return top * (1 - v) + bottom * v;
  };
}

/** Layers of noise, each finer and fainter than the last. Repeats once over the unit square. */
export function cloud(seed: number, cells: number, layers: number) {
  const fields = Array.from({ length: layers }, (_, i) => ({
    noise: field(seed + i * 97, cells * 2 ** i),
    scale: cells * 2 ** i,
    weight: 0.5 ** i,
  }));
  const total = fields.reduce((sum, layer) => sum + layer.weight, 0);
  return (x: number, y: number) =>
    fields.reduce(
      (sum, layer) => sum + layer.noise(x * layer.scale, y * layer.scale) * layer.weight,
      0,
    ) / total;
}

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));

export const smoothstep = (from: number, to: number, value: number) =>
  ease(clamp((value - from) / (to - from)));
