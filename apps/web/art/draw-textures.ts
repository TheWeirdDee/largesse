/**
 * Makes the paper and film textures in public/textures. Run with `pnpm --filter @largesse/web art`.
 * Each one repeats without a seam and sits behind content as a plain background image.
 */
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { clamp, cloud, field, random, smoothstep } from "./noise.ts";

const folder = new URL("../public/textures/", import.meta.url);
mkdirSync(folder, { recursive: true });

type Pixel = [r: number, g: number, b: number, alpha: number];

async function tile(
  name: string,
  size: number,
  quality: number,
  at: (x: number, y: number) => Pixel,
) {
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b, alpha] = at(x, y);
      out.set([r, g, b, Math.round(clamp(alpha) * 255)], (y * size + x) * 4);
    }
  }
  await sharp(out, { raw: { width: size, height: size, channels: 4 } })
    .webp({ quality, alphaQuality: quality, effort: 6 })
    .toFile(fileURLToPath(new URL(`${name}.webp`, folder)));
}

/** Film grain for olive: light and dark specks, a little clumped. */
const GRAIN = 360;
const grain = random(7);
const clump = field(8, 180);
await tile("grain", GRAIN, 34, (x, y) => {
  const speck = (grain() + grain() + grain()) / 1.5 - 1 + (clump(x / 2, y / 2) - 0.5) * 0.9;
  const tone = Math.round(speck * 5) / 5;
  return tone > 0 ? [243, 239, 227, tone * 0.13] : [16, 20, 11, -tone * 0.21];
});

/** Aged paper for cream: crossed fibres and a faint uneven warmth. */
const PAPER = 512;
const pulp = random(17);
const fibreX = field(18, 256);
const fibreY = field(19, 256);
const stain = cloud(20, 3, 3);
await tile("paper", PAPER, 26, (x, y) => {
  const [u, v] = [x / PAPER, y / PAPER];
  const along = fibreX(u * 256, v * 32) - 0.5;
  const across = fibreY(u * 32, v * 256) - 0.5;
  const tone = (pulp() - 0.5) * 0.17 + along * 0.05 + across * 0.05 + (stain(u, v) - 0.5) * 0.06;
  return [92, 74, 42, Math.max(0, 0.055 - tone * 0.62)];
});

/** Worn screen print, used as a mask: opaque where ink stays, clear where it has rubbed off. */
const rub = cloud(27, 4, 5);
const dust = field(28, 340);
const wear = random(29);
await tile("ink", 768, 60, (x, y) => {
  const patch = smoothstep(0.55, 0.72, rub(x / 768, y / 768));
  const missing = dust((x / 768) * 340, (y / 768) * 340) > 0.95 - patch * 0.36 ? 1 : 0;
  return [0, 0, 0, 1 - missing * 0.92 - wear() * (0.03 + patch * 0.16)];
});
