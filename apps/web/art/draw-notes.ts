/**
 * Draws the Largesse notes and coin into public/notes. Run with `pnpm --filter @largesse/web art`.
 * The artwork is original: a rosette, woven end bands and a party emblem. No real banknote is copied.
 */
import { writeFileSync } from "node:fs";
import { NUMERAL_ADVANCE, numerals } from "./numerals.ts";

const IVORY = "#fbf6e6";

interface Ink {
  body: string;
  deep: string;
  line: string;
  thread: string;
}

const inks = {
  gold: { body: "#d9a42e", deep: "#7d560f", line: "#f0cf78", thread: "#b67f18" },
  coral: { body: "#d9502c", deep: "#7f2410", line: "#f19a7c", thread: "#f3c04a" },
  green: { body: "#1f7a4c", deep: "#0b3d25", line: "#6fbf8f", thread: "#e9c04f" },
  indigo: { body: "#31459a", deep: "#172152", line: "#8b9be0", thread: "#e88a6a" },
} satisfies Record<string, Ink>;

const n = (value: number) => Number(value.toFixed(1)).toString();

/** A closed rosette curve: a circle whose radius breathes `petals` times per turn. */
function rosette(cx: number, cy: number, radius: number, depth: number, petals: number, turn = 0) {
  const steps = petals * 10;
  const points = Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    const r = radius * (1 + depth * Math.cos(petals * angle + turn));
    return `${n(cx + r * Math.cos(angle))} ${n(cy + r * Math.sin(angle))}`;
  });
  return `M${points.join("L")}Z`;
}

function guilloche(cx: number, cy: number, radius: number, color: string) {
  const paths: string[] = [];
  for (let ring = 0; ring < 5; ring++) {
    for (const turn of [0, Math.PI]) {
      paths.push(rosette(cx, cy, radius * (0.58 + ring * 0.13), 0.13, 14, turn + ring * 0.5));
    }
  }
  return `<path d="${paths.join("")}" fill="none" stroke="${color}" stroke-width=".9" opacity=".75"/>`;
}

function waves(x: number, y: number, width: number, height: number, color: string) {
  const lines: string[] = [];
  for (let row = 0; row < 11; row++) {
    const base = y + (row / 10) * height;
    const points = Array.from({ length: 41 }, (_, i) => {
      const t = i / 40;
      return `${n(x + t * width)} ${n(base + Math.sin(t * Math.PI * 6 + row * 0.7) * 5)}`;
    });
    lines.push(`M${points.join("L")}`);
  }
  return `<path d="${lines.join("")}" fill="none" stroke="${color}" stroke-width=".7" opacity=".5"/>`;
}

function text(value: string, x: number, y: number, size: number, fill: string, anchor = "start") {
  const scale = size / 100;
  const width = value.length * NUMERAL_ADVANCE * scale * 0.94;
  const left = anchor === "end" ? x - width : anchor === "middle" ? x - width / 2 : x;
  const glyphs = [...value]
    .map(
      (char, i) =>
        `<path transform="translate(${n(i * NUMERAL_ADVANCE * 0.94)} 0)" d="${numerals[char] ?? ""}"/>`,
    )
    .join("");
  return `<g transform="translate(${n(left)} ${n(y)}) scale(${scale})" fill="${fill}">${glyphs}</g>`;
}

/** The woven band at each end of a note, after the strip cloth worn at parties. */
function weave(x: number, y: number, height: number, ink: Ink) {
  const stripes: [number, number, string][] = [
    [0, 5, ink.deep],
    [5, 2, ink.thread],
    [7, 9, IVORY],
    [16, 2, ink.thread],
    [18, 5, ink.deep],
  ];
  const bands = stripes
    .map(
      ([dx, w, fill]) =>
        `<rect x="${x + dx}" y="${y}" width="${w}" height="${height}" fill="${fill}"/>`,
    )
    .join("");
  const diamonds = Array.from({ length: 7 }, (_, i) => {
    const cy = y + (height / 7) * (i + 0.5);
    return `M${x + 11.5} ${n(cy - 6)}l3.6 6-3.6 6-3.6-6Z`;
  }).join("");
  return `${bands}<path d="${diamonds}" fill="${ink.body}"/>`;
}

/** A small cowrie shell, pointing outwards from the middle of the coin. */
function cowrie(cx: number, cy: number, turn: number, ink: Ink) {
  return `<g transform="translate(${n(cx)} ${n(cy)}) rotate(${n(turn)})"><ellipse rx="6.4" ry="9" fill="${IVORY}" stroke="${ink.deep}" stroke-width="1.6"/>
<path d="M0-6.4v12.8M-2.4-3.4h4.8M-2.4 0h4.8M-2.4 3.4h4.8" stroke="${ink.deep}" stroke-width="1.3" stroke-linecap="round"/></g>`;
}

function handFan(cx: number, cy: number, ink: Ink) {
  const colors = [
    ink.body,
    ink.thread,
    ink.deep,
    ink.thread,
    ink.body,
    ink.thread,
    ink.deep,
    ink.thread,
    ink.body,
  ];
  const wedge = Math.PI / colors.length;
  const blades = colors
    .map((fill, i) => {
      const a = Math.PI + i * wedge;
      const b = a + wedge;
      const r = 35;
      return `<path d="M${cx} ${cy + 8}L${n(cx + r * Math.cos(a))} ${n(cy + 8 + r * Math.sin(a))}A${r} ${r} 0 0 1 ${n(cx + r * Math.cos(b))} ${n(cy + 8 + r * Math.sin(b))}Z" fill="${fill}"/>`;
    })
    .join("");
  return `${blades}<path d="M${cx - 35} ${cy + 8}a35 35 0 0 1 70 0" fill="none" stroke="${ink.deep}" stroke-width="2.5"/>
<path d="M${cx - 9} ${cy + 8}a9 9 0 0 1 18 0Z" fill="${IVORY}" stroke="${ink.deep}" stroke-width="2"/>
<path d="M${cx} ${cy + 8}v26" stroke="${ink.deep}" stroke-width="6" stroke-linecap="round"/>`;
}

function talkingDrum(cx: number, cy: number, ink: Ink) {
  const cords = [-20, -13, -6, 0, 6, 13, 20]
    .map((dx) => `M${cx + dx} ${cy - 25}Q${n(cx + dx * 0.38)} ${cy} ${cx + dx} ${cy + 25}`)
    .join("");
  return `<g transform="rotate(-18 ${cx} ${cy})">
<path d="M${cx - 25} ${cy - 27}Q${cx - 9} ${cy} ${cx - 25} ${cy + 27}h50Q${cx + 9} ${cy} ${cx + 25} ${cy - 27}Z" fill="${ink.body}"/>
<path d="${cords}" fill="none" stroke="${IVORY}" stroke-width="1.6"/>
<path d="M${cx - 25} ${cy - 27}Q${cx - 9} ${cy} ${cx - 25} ${cy + 27}M${cx + 25} ${cy - 27}Q${cx + 9} ${cy} ${cx + 25} ${cy + 27}" fill="none" stroke="${ink.deep}" stroke-width="2.5"/>
<rect x="${cx - 9}" y="${cy - 3.5}" width="18" height="7" fill="${ink.thread}"/>
<ellipse cx="${cx}" cy="${cy - 27}" rx="26" ry="7" fill="${ink.thread}" stroke="${ink.deep}" stroke-width="2.5"/>
<path d="M${cx - 26} ${cy + 27}a26 7 0 0 0 52 0" fill="${ink.thread}" stroke="${ink.deep}" stroke-width="2.5"/></g>`;
}

function gele(cx: number, cy: number, ink: Ink) {
  const folds: [number, number, string][] = [
    [-62, 30, ink.deep],
    [-38, 35, ink.body],
    [-14, 38, ink.thread],
    [12, 38, ink.body],
    [38, 35, ink.deep],
    [62, 30, ink.body],
  ];
  const cloth = folds
    .map(
      ([angle, length, fill]) =>
        `<path transform="rotate(${angle} ${cx} ${cy + 14})" d="M${cx} ${cy + 14}c-19-10-15-${length - 6} 0-${length + 4} 15 10 19 ${length - 6} 0 ${length + 4}Z" fill="${fill}" stroke="${IVORY}" stroke-width="1.6"/>`,
    )
    .join("");
  return `${cloth}<path d="M${cx - 21} ${cy + 13}q21-15 42 0v7q-21-13-42 0Z" fill="${ink.thread}" stroke="${ink.deep}" stroke-width="1.8"/>
<path d="M${cx - 15} ${cy + 18}q15-9 30 0 0 17-15 19-15-2-15-19Z" fill="${ink.deep}"/>`;
}

const svg = (width: number, height: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>\n`;

function note(value: string, ink: Ink, emblem: (cx: number, cy: number, ink: Ink) => string) {
  const [w, h] = [320, 148];
  const [cx, cy] = [104, h / 2];
  const beads = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2;
    return `<circle cx="${n(cx + 50 * Math.cos(a))}" cy="${n(cy + 50 * Math.sin(a))}" r="2.3"/>`;
  }).join("");
  const wide = value.length > 3;
  return svg(
    w,
    h,
    `<rect width="${w}" height="${h}" rx="8" fill="${IVORY}"/>
<clipPath id="c"><rect x="7" y="7" width="${w - 14}" height="${h - 14}" rx="3"/></clipPath>
<g clip-path="url(#c)"><rect x="7" y="7" width="${w - 14}" height="${h - 14}" fill="${ink.body}"/>
${waves(36, 14, 250, 120, ink.line)}${guilloche(cx, cy, 72, ink.line)}
${weave(9, 7, h - 14, ink)}${weave(w - 32, 7, h - 14, ink)}</g>
<circle cx="${cx}" cy="${cy}" r="50" fill="${ink.deep}"/><g fill="${ink.thread}">${beads}</g>
<circle cx="${cx}" cy="${cy}" r="45.5" fill="${IVORY}"/>${emblem(cx, cy, ink)}
${text(value, 222, wide ? 91 : 97, wide ? 52 : 72, ink.deep, "middle")}${text(value, 220, wide ? 89 : 94.5, wide ? 52 : 72, IVORY, "middle")}
${text(value, 280, 30, 17, IVORY, "end")}${text(value, 40, 133, 17, IVORY)}`,
  );
}

function coin(ink: Ink) {
  const size = 160;
  const c = size / 2;
  const milling = Array.from({ length: 60 }, (_, i) => {
    const a = (i / 60) * Math.PI * 2;
    return `M${n(c + 72 * Math.cos(a))} ${n(c + 72 * Math.sin(a))}L${n(c + 78 * Math.cos(a))} ${n(c + 78 * Math.sin(a))}`;
  }).join("");
  const shells = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    return cowrie(c + 56 * Math.cos(a), c + 56 * Math.sin(a), (a * 180) / Math.PI + 90, ink);
  }).join("");
  return svg(
    size,
    size,
    `<circle cx="${c}" cy="${c}" r="79" fill="${ink.body}"/><path d="${milling}" stroke="${ink.deep}" stroke-width="2" opacity=".55"/>
<circle cx="${c}" cy="${c}" r="70" fill="${ink.deep}"/><circle cx="${c}" cy="${c}" r="68" fill="${ink.thread}"/>
${shells}<circle cx="${c}" cy="${c}" r="43" fill="${ink.deep}"/><circle cx="${c}" cy="${c}" r="41" fill="${ink.body}"/>${guilloche(c, c, 36, ink.line)}
${text("$1", c + 1.5, c + 20.5, 58, ink.deep, "middle")}${text("$1", c, c + 19, 58, IVORY, "middle")}`,
  );
}

const out = new URL("../public/notes/", import.meta.url);
writeFileSync(new URL("1.svg", out), coin(inks.gold));
writeFileSync(new URL("5.svg", out), note("$5", inks.coral, handFan));
writeFileSync(new URL("20.svg", out), note("$20", inks.green, talkingDrum));
writeFileSync(new URL("100.svg", out), note("$100", inks.indigo, gele));
