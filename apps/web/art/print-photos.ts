/**
 * Prints the photographs in public/photos: crops them, gives them one warm faded film look and adds
 * grain. Pass a folder holding the originals, named as in `docs/photo-credits.md`:
 * `node art/print-photos.ts <folder>`.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { clamp, random } from "./noise.ts";

const source = process.argv[2];
if (!source) throw new Error("Pass the folder that holds the original photographs");
const folder = fileURLToPath(new URL("../public/photos/", import.meta.url));
mkdirSync(folder, { recursive: true });

interface Job {
  name: string;
  file: string;
  /** Part of the picture to keep, as fractions: left, top, width, height. */
  crop: [number, number, number, number];
  width: number;
  /** Keep the cut-out edge of a picture whose background was removed. */
  cut?: boolean;
}

const jobs: Job[] = [
  { name: "drummer", file: "drummer-cut.png", crop: [0, 0, 1, 1], width: 1100, cut: true },
  { name: "drummer-small", file: "drummer-cut.png", crop: [0, 0, 1, 1], width: 620, cut: true },
  { name: "dance", file: "203.jpg", crop: [0, 0, 1, 1], width: 1920 },
  { name: "arrival", file: "096.jpg", crop: [0, 0, 1, 1], width: 1920 },
  { name: "family", file: "160.jpg", crop: [0, 0, 1, 1], width: 1600 },
  { name: "dancer", file: "049.jpg", crop: [0.3, 0, 0.5, 1], width: 1100 },
  { name: "groom", file: "202.jpg", crop: [0.3, 0, 0.6, 1], width: 1000 },
  { name: "mc", file: "189.jpg", crop: [0.18, 0, 0.82, 1], width: 1500 },
  { name: "sofa", file: "120.jpg", crop: [0.1, 0, 0.9, 1], width: 1500 },
];

/** Old colour film: soft blacks with olive in them, cream whites, and quieter purples and blues. */
function develop(r: number, g: number, b: number): [number, number, number] {
  const light = 0.3 * r + 0.59 * g + 0.11 * b;
  const cool = clamp((b - Math.min(r, g)) / 110);
  const keep = 0.84 - cool * 0.5;
  const mix = (value: number) => light + (value - light) * keep;
  const curve = (value: number, low: number, high: number) => {
    const t = clamp(value / 255);
    const bent = t * t * (3 - 2 * t) * 0.45 + t * 0.55;
    return low + bent * (high - low);
  };
  return [curve(mix(r) * 1.02, 27, 244), curve(mix(g), 28, 232), curve(mix(b) * 0.93, 19, 203)];
}

for (const job of jobs) {
  const image = sharp(path.join(source, job.file));
  const { width, height } = await image.metadata();
  const [left, top, w, h] = job.crop;
  const { data, info } = await image
    .extract({
      left: Math.round(left * width),
      top: Math.round(top * height),
      width: Math.round(w * width),
      height: Math.round(h * height),
    })
    .resize(job.width)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const next = random(info.width);
  for (let at = 0; at < data.length; at += 4) {
    const [r, g, b] = develop(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0);
    const speck = (next() + next() - 1) * 15;
    data[at] = clamp(r + speck, 0, 255);
    data[at + 1] = clamp(g + speck, 0, 255);
    data[at + 2] = clamp(b + speck * 0.8, 0, 255);
  }
  const print = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
  const done = await (job.cut ? print : print.removeAlpha())
    .webp({ quality: job.cut ? 58 : 74, alphaQuality: 70, effort: 6 })
    .toFile(path.join(folder, `${job.name}.webp`));
  console.log(job.name, `${info.width}x${info.height}`, `${Math.round(done.size / 1024)} KB`);
}
