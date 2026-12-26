/**
 * Draws the Largesse coin and notes into public/notes. Run with `pnpm --filter @largesse/web art`.
 * The artwork is original. No real banknote, seal or security mark is copied.
 */
import { mkdirSync } from "node:fs";
import sharp from "sharp";
import { type Glyphs, heavy, plain } from "./glyphs.ts";
import { clamp, cloud, field, random, smoothstep } from "./noise.ts";

const WIDTH = 1400;
const HEIGHT = 620;
const COIN = 640;
/** Exported widths: large for the page, small for the hall canvas and lists. */
const SIZES = { note: [960, 480], coin: [420, 240] } as const;

interface Print {
  paper: string;
  /** A flat colour printed over the paper first, leaving a bare edge. */
  ground?: string;
  /** The main plate. */
  ink: string;
  /** The second plate: the disc behind the emblem. */
  second: string;
  /** The emblem's lines, printed over the disc. */
  line: string;
}

const prints = {
  one: { paper: "#e2d7b4", ink: "#23251d", second: "#a53529", line: "#e6dec1" },
  five: { paper: "#e6dec1", ink: "#a53529", second: "#c7ad73", line: "#5d1a13" },
  twenty: { paper: "#dfd9ba", ink: "#3d482d", second: "#a5a68b", line: "#1c2217" },
  hundred: {
    paper: "#e6dec1",
    ground: "#2b3322",
    ink: "#e6dec1",
    second: "#a53529",
    line: "#f3efe3",
  },
} satisfies Record<string, Print>;

const n = (value: number) => Number(value.toFixed(1)).toString();
const svg = (width: number, height: number, body: string) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`,
  );

function measure(value: string, glyphs: Glyphs, size: number, tracking: number) {
  return [...value].reduce(
    (sum, char) => sum + ((glyphs[char]?.[0] ?? 0) + tracking) * (size / 100),
    -tracking * (size / 100),
  );
}

function text(
  value: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  {
    glyphs = plain,
    tracking = 0,
    anchor = "start",
    turn = 0,
  }: {
    glyphs?: Glyphs;
    tracking?: number;
    anchor?: "start" | "middle" | "end";
    turn?: number;
  } = {},
) {
  const width = measure(value, glyphs, size, tracking);
  const shift = anchor === "end" ? -width : anchor === "middle" ? -width / 2 : 0;
  let pen = 0;
  const paths = [...value].map((char) => {
    const [advance, path] = glyphs[char] ?? [0, ""];
    const placed = `<path transform="translate(${n(pen)} 0)" d="${path}"/>`;
    pen += advance + tracking;
    return placed;
  });
  return `<g transform="translate(${n(x)} ${n(y)}) rotate(${turn}) translate(${n(shift)} 0) scale(${size / 100})" fill="${fill}">${paths.join("")}</g>`;
}

/** A closed curve whose radius breathes `petals` times per turn. */
function rosette(cx: number, cy: number, radius: number, depth: number, petals: number, turn = 0) {
  const steps = petals * 12;
  const points = Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    const r = radius * (1 + depth * Math.cos(petals * angle + turn));
    return `${n(cx + r * Math.cos(angle))} ${n(cy + r * Math.sin(angle))}`;
  });
  return `M${points.join("L")}Z`;
}

function guilloche(cx: number, cy: number, inner: number, outer: number, petals: number) {
  const rings = Math.round((outer - inner) / 11);
  return Array.from({ length: rings }, (_, ring) => {
    const radius = inner + ((outer - inner) * ring) / (rings - 1);
    return [0, Math.PI].map((turn) => rosette(cx, cy, radius, 0.055, petals, turn + ring * 0.42));
  })
    .flat()
    .join("");
}

/** Long wavy rules across the note, closer together towards the middle. */
function rules(width: number, height: number, rows: number, swing: number, waves: number) {
  return Array.from({ length: rows }, (_, row) => {
    const base = ((row + 0.5) / rows) * height;
    const points = Array.from({ length: 90 }, (_, i) => {
      const t = i / 89;
      const y = base + Math.sin(t * Math.PI * waves + row * 0.13) * swing * Math.sin(t * Math.PI);
      return `${n(t * width)} ${n(y)}`;
    });
    return `M${points.join("L")}`;
  }).join("");
}

/** A border of small interlocking curves, like the frame of a printed certificate. */
function frame(inset: number, step: number, size: number) {
  const across = Math.round((WIDTH - inset * 2) / step);
  const down = Math.round((HEIGHT - inset * 2) / step);
  const [dx, dy] = [(WIDTH - inset * 2) / across, (HEIGHT - inset * 2) / down];
  const loop = (x: number, y: number) =>
    `M${n(x - size)} ${n(y)}a${size} ${size} 0 1 0 ${size * 2} 0a${size} ${size} 0 1 0 ${-size * 2} 0`;
  const loops: string[] = [];
  for (let i = 0; i <= across; i++)
    loops.push(loop(inset + i * dx, inset), loop(inset + i * dx, HEIGHT - inset));
  for (let i = 1; i < down; i++)
    loops.push(loop(inset, inset + i * dy), loop(WIDTH - inset, inset + i * dy));
  return loops.join("");
}

/* The emblems are drawn as shaded shapes, then cut into lines by `engrave`. */

const shade = (id: string, stops: [number, number][], turn = 0) =>
  `<linearGradient id="${id}" gradientTransform="rotate(${turn} .5 .5)">${stops
    .map(([at, tone]) => {
      const grey = Math.round(tone * 255);
      return `<stop offset="${at}" stop-color="rgb(${grey},${grey},${grey})"/>`;
    })
    .join("")}</linearGradient>`;

function drumShape(): string {
  const cords = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12 - 0.5;
    return `<path d="M${n(300 + t * 250)} 128Q${n(300 + t * 92)} 300 ${n(300 + t * 250)} 472" fill="none" stroke="${i % 2 ? "#fff" : "#1a1a1a"}" stroke-width="${i % 2 ? 7 : 5}"/>`;
  }).join("");
  return `<defs>${shade("body", [
    [0, 0.12],
    [0.35, 0.75],
    [0.6, 0.5],
    [1, 0.05],
  ])}${shade(
    "skin",
    [
      [0, 0.98],
      [0.7, 0.86],
      [1, 0.45],
    ],
    60,
  )}${shade("band", [
    [0, 0.1],
    [0.4, 0.6],
    [1, 0.05],
  ])}</defs>
<g transform="rotate(-24 300 300)">
<path d="M170 126Q256 300 170 474H430Q344 300 430 126Z" fill="url(#body)"/>${cords}
<rect x="226" y="276" width="148" height="48" rx="6" fill="url(#band)"/>
<ellipse cx="300" cy="474" rx="134" ry="38" fill="url(#band)"/>
<ellipse cx="300" cy="126" rx="142" ry="48" fill="#141414"/>
<ellipse cx="300" cy="120" rx="126" ry="38" fill="url(#skin)"/>
<ellipse cx="300" cy="120" rx="52" ry="15" fill="#8c8c8c" opacity=".55"/></g>
<path d="M508 92Q470 74 446 104Q428 130 396 138" fill="none" stroke="#0f0f0f" stroke-width="19" stroke-linecap="round"/>
<ellipse cx="386" cy="140" rx="22" ry="15" fill="#0f0f0f"/>`;
}

function fanShape(): string {
  const blades = 15;
  const wedge = Math.PI / blades;
  const [cx, cy, radius] = [300, 372, 262];
  const leaves = Array.from({ length: blades }, (_, i) => {
    const a = Math.PI + i * wedge;
    const point = (angle: number, r: number) =>
      `${n(cx + r * Math.cos(angle))} ${n(cy + r * Math.sin(angle))}`;
    const middle = a + wedge / 2;
    return `<path d="M${point(a, 60)}L${point(a, radius)}Q${point(middle, radius + 26)} ${point(a + wedge, radius)}L${point(a + wedge, 60)}Z" fill="url(#${i % 2 ? "leafA" : "leafB"})"/>
<circle cx="${n(cx + 214 * Math.cos(middle))}" cy="${n(cy + 214 * Math.sin(middle))}" r="11" fill="${i % 2 ? "#0d0d0d" : "#fff"}"/>
<path d="M${point(middle, 84)}L${point(middle, 184)}" stroke="${i % 2 ? "#fff" : "#111"}" stroke-width="7" stroke-linecap="round"/>`;
  }).join("");
  return `<defs>${shade("leafA", [
    [0, 0.7],
    [0.5, 0.95],
    [1, 0.55],
  ])}${shade("leafB", [
    [0, 0.16],
    [0.5, 0.42],
    [1, 0.1],
  ])}${shade("handle", [
    [0, 0.05],
    [0.4, 0.65],
    [1, 0.08],
  ])}</defs>${leaves}
<path d="M${cx - 78} ${cy}a78 78 0 0 1 156 0Z" fill="#101010"/><path d="M${cx - 50} ${cy}a50 50 0 0 1 100 0Z" fill="#d8d8d8"/>
<path d="M${cx - 17} ${cy - 6}h34l10 176q-27 18-54 0Z" fill="url(#handle)"/><circle cx="${cx}" cy="${cy - 12}" r="15" fill="#0c0c0c"/>`;
}

/** A trumpet, for the highlife bands these parties grew up with. */
function trumpetShape(): string {
  const valves = [258, 306, 354]
    .map(
      (x) =>
        `<rect x="${x - 6}" y="138" width="12" height="46" fill="#777"/><ellipse cx="${x}" cy="136" rx="19" ry="8" fill="#f4f4f4" stroke="#0a0a0a" stroke-width="4"/>
<rect x="${x - 20}" y="182" width="40" height="190" rx="9" fill="url(#valve)" stroke="#0a0a0a" stroke-width="5"/>
<path d="M${x - 20} 212h40M${x - 20} 340h40" stroke="#0a0a0a" stroke-width="5"/>`,
    )
    .join("");
  const tube = (d: string) =>
    `<path d="${d}" fill="none" stroke="#0a0a0a" stroke-width="34" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#8d8d8d" stroke-width="24" stroke-linecap="round"/><path d="${d}" transform="translate(0 -5)" fill="none" stroke="#f6f6f6" stroke-width="7" stroke-linecap="round"/>`;
  return `<defs>${shade(
    "bell",
    [
      [0, 0.98],
      [0.3, 0.72],
      [0.62, 0.32],
      [1, 0.06],
    ],
    90,
  )}${shade("valve", [
    [0, 0.16],
    [0.35, 0.98],
    [0.7, 0.42],
    [1, 0.05],
  ])}<radialGradient id="mouth" cx=".4"><stop offset="0" stop-color="#050505"/><stop offset=".7" stop-color="#3b3b3b"/><stop offset="1" stop-color="#b5b5b5"/></radialGradient></defs>
<g transform="rotate(-22 300 300) translate(-8 26)">${tube("M196 326H436Q492 326 492 278T436 230H140")}${valves}
${tube("M330 230H556")}<path d="M548 210h20q10-6 24-8v56q-14-2-24-8h-20Z" fill="#c8c8c8" stroke="#0a0a0a" stroke-width="5"/>
<path d="M236 214C160 208 98 178 42 96Q26 230 42 364C98 282 160 252 236 246Z" fill="url(#bell)" stroke="#0a0a0a" stroke-width="7"/>
<ellipse cx="42" cy="230" rx="25" ry="136" fill="url(#mouth)" stroke="#0a0a0a" stroke-width="7"/></g>`;
}

/** Cuts a shaded drawing into ink lines whose thickness follows the tone, as an engraver would. */
async function engrave(shape: string, size: number, color: string, seed: number) {
  const { data } = await sharp(svg(600, 600, shape), { density: (72 * size) / 600 })
    .resize(size, size)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const [r, g, b] = rgb(color);
  const bend = cloud(seed, 3, 2);
  const out = Buffer.alloc(size * size * 4);
  const period = size / 78;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = (y * size + x) * 4;
      const alpha = (data[at + 3] ?? 0) / 255;
      if (alpha < 0.02) continue;
      const dark = 1 - (data[at] ?? 0) / 255;
      const swell = bend(x / size, y / size) * 5 + dark * 0.55;
      const first = Math.abs((((y + x * 0.22) / period + swell) % 1) - 0.5) * 2;
      const second = Math.abs((((y - x * 0.9) / (period * 1.15) + swell) % 1) - 0.5) * 2;
      const lines = smoothstep(-0.16, 0.16, dark * 1.18 - first);
      const cross = smoothstep(-0.14, 0.14, (dark - 0.52) * 1.9 - second);
      out[at] = r;
      out[at + 1] = g;
      out[at + 2] = b;
      out[at + 3] = Math.round(clamp(Math.max(lines, cross)) * alpha * 255);
    }
  }
  return sharp(out, { raw: { width: size, height: size, channels: 4 } })
    .png()
    .toBuffer();
}

const rgb = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];

/** Wears a printed plate: dry patches, dropped ink and rubbed edges. */
async function wear(plate: Buffer, width: number, height: number, seed: number) {
  const { data } = await sharp(plate).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const patch = cloud(seed, 5, 4);
  const speck = field(seed + 5, 512);
  const next = random(seed + 9);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4 + 3;
      const dry = smoothstep(0.6, 0.74, patch(x / width, (y / width) * 1.1));
      const drop = speck(x * 0.42, y * 0.42) > 0.93 - dry * 0.38 ? 0.8 : 0;
      const grain = next() * (0.1 + dry * 0.32);
      data[at] = Math.round((data[at] ?? 0) * clamp(1 - drop - grain));
    }
  }
  return sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
}

/** Bare paper: fibres, stains and a soft crease, with slightly torn edges. */
function paper(width: number, height: number, color: string, seed: number, round: boolean) {
  const [r, g, b] = rgb(color);
  const stain = cloud(seed, 3, 5);
  const edge = cloud(seed + 40, 9, 4);
  const next = random(seed + 3);
  const out = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const mottle = (stain(x / width, y / width) - 0.5) * 46;
      const fibre = (next() - 0.5) * 13;
      const crease = 1 - smoothstep(0, 5, Math.abs(x - width * 0.52 - (y - height / 2) * 0.02));
      const light = mottle + fibre - (round ? 0 : crease * 9);
      out[at] = clamp(r + light, 0, 255);
      out[at + 1] = clamp(g + light * 0.96, 0, 255);
      out[at + 2] = clamp(b + light * 0.82, 0, 255);
      const rough = (edge(x / width, y / width) - 0.5) * 9;
      const inside = round
        ? width / 2 - 3 - Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2)
        : Math.min(x, y, width - 1 - x, height - 1 - y) - 5;
      out[at + 3] = Math.round(
        smoothstep(-0.8, 0.8, inside + (round ? rough * 0.25 : rough)) * 255,
      );
    }
  }
  return sharp(out, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
}

const folder = new URL("../public/notes/", import.meta.url);
mkdirSync(folder, { recursive: true });

async function save(
  name: string,
  base: Buffer,
  plates: Buffer[],
  widths: readonly [number, number],
) {
  const { width, height } = await sharp(base).metadata();
  const mask = await sharp(base).extractChannel(3).toBuffer();
  const flat = await sharp(base)
    .removeAlpha()
    .composite(plates.map((input) => ({ input })))
    .removeAlpha()
    .toBuffer();
  const whole = await sharp(flat).joinChannel(mask).png().toBuffer();
  for (const [i, target] of widths.entries()) {
    await sharp(whole)
      .resize(target, Math.round((target * height) / width), { kernel: "lanczos3" })
      .webp({ quality: 84, alphaQuality: 90, effort: 6 })
      .toFile(
        new URL(`${name}${i === 0 ? "" : "-small"}.webp`, folder).pathname.replace(
          /^\/(\w:)/,
          "$1",
        ),
      );
  }
}

async function note(name: string, value: string, print: Print, shape: string, seed: number) {
  const [cx, cy, disc] = [1040, HEIGHT / 2, 214];
  const hairline = (d: string, width: number, opacity: number) =>
    `<path d="${d}" fill="none" stroke="${print.ink}" stroke-width="${width}" opacity="${opacity}"/>`;
  const size = value.length > 3 ? 438 : value.length > 2 ? 560 : 620;
  const digits = value.slice(1);
  const ground = print.ground ?? print.paper;
  const flood = print.ground
    ? `<rect x="20" y="20" width="${WIDTH - 40}" height="${HEIGHT - 40}" fill="${print.ground}"/>`
    : "";
  const plate = svg(
    WIDTH,
    HEIGHT,
    `${flood}<clipPath id="in"><rect x="62" y="62" width="${WIDTH - 124}" height="${HEIGHT - 124}"/></clipPath>
<g clip-path="url(#in)">${hairline(rules(WIDTH, HEIGHT, 58, 30, 4), 1.5, 0.42)}</g>
${hairline(frame(40, 23, 12), 1.8, 0.85)}
<rect x="62" y="62" width="${WIDTH - 124}" height="${HEIGHT - 124}" fill="none" stroke="${print.ink}" stroke-width="3.5"/>
<circle cx="${cx}" cy="${cy}" r="${disc + 34}" fill="${ground}"/>
${hairline(guilloche(cx, cy, disc - 6, disc + 34, 36), 1.6, 0.9)}
<circle cx="${cx}" cy="${cy}" r="${disc}" fill="${print.second}"/>
${text("$", 108, 268, 236, print.ink, { glyphs: heavy })}
${text(digits, 212, HEIGHT / 2 + size * 0.343, size, print.ink, { glyphs: heavy, tracking: -4.5 })}
${text("LARGESSE", 108, 520, 27, print.ink, { tracking: 6, turn: -90 })}
${text("PARTY NOTE", 1312, 98, 21, print.ink, { tracking: 9, turn: 90 })}
${text("FOR SPRAYING", 1312, 522, 21, print.ink, { tracking: 9, anchor: "end", turn: 90 })}`,
  );
  const emblem = await engrave(shape, 408, print.line, seed);
  const ink = await sharp({
    create: { width: WIDTH, height: HEIGHT, channels: 4, background: "#00000000" },
  })
    .composite([{ input: plate }, { input: emblem, left: cx - 204, top: cy - 204 }])
    .png()
    .toBuffer();
  await save(
    name,
    await paper(WIDTH, HEIGHT, print.paper, seed, false),
    [await wear(ink, WIDTH, HEIGHT, seed + 20)],
    SIZES.note,
  );
}

/** The coin is pressed like a 45: grooves around a label. */
async function coin(print: Print, seed: number) {
  const c = COIN / 2;
  const grooves = Array.from({ length: 26 }, (_, i) => 150 + i * 5.2)
    .map((r) => `<circle cx="${c}" cy="${c}" r="${n(r)}"/>`)
    .join("");
  const teeth = Array.from({ length: 96 }, (_, i) => {
    const a = (i / 96) * Math.PI * 2;
    return `M${n(c + 291 * Math.cos(a))} ${n(c + 291 * Math.sin(a))}L${n(c + 309 * Math.cos(a))} ${n(c + 309 * Math.sin(a))}`;
  }).join("");
  const shine = [-34, 146]
    .map(
      (turn) =>
        `<path transform="rotate(${turn} ${c} ${c})" d="M${c} ${c}L${c + 284} ${c - 46}A288 288 0 0 1 ${c + 284} ${c + 46}Z" fill="${print.paper}" opacity=".16"/>`,
    )
    .join("");
  const plate = svg(
    COIN,
    COIN,
    `<path d="${teeth}" stroke="${print.ink}" stroke-width="6"/><circle cx="${c}" cy="${c}" r="286" fill="${print.ink}"/>
<g fill="none" stroke="${print.paper}" stroke-width="1.5" opacity=".5">${grooves}</g>${shine}
<circle cx="${c}" cy="${c}" r="146" fill="${print.second}"/><circle cx="${c}" cy="${c}" r="134" fill="none" stroke="${print.line}" stroke-width="3"/>
${text("$1", c - 6, c + 64, 186, print.line, { glyphs: heavy, tracking: -4, anchor: "middle" })}
${text("LARGESSE", c, c + 104, 19, print.line, { tracking: 14, anchor: "middle" })}`,
  );
  await save(
    "1",
    await paper(COIN, COIN, print.paper, seed, true),
    [await wear(plate, COIN, COIN, seed + 20)],
    SIZES.coin,
  );
}

await coin(prints.one, 11);
await note("5", "$5", prints.five, fanShape(), 23);
await note("20", "$20", prints.twenty, drumShape(), 37);
await note("100", "$100", prints.hundred, trumpetShape(), 53);
