/**
 * Draws the picture a shared link shows in a chat, app/opengraph-image.jpg, with the page's own
 * type, paper and drummer. Needs a Chromium: `E2E_CHANNEL=msedge node art/draw-share.ts`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const file = (path: string, type: string) =>
  `data:${type};base64,${readFileSync(new URL(path, import.meta.url)).toString("base64")}`;
const picture = (path: string) => file(`../public/${path}`, "image/webp");
const archivo = file(
  "../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2",
  "font/woff2",
);

const page = `<!doctype html><style>
@font-face { font-family: Archivo; src: url(${archivo}); font-weight: 100 900; font-stretch: 62% 125%; }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; overflow: hidden; position: relative; color: #e6dec1;
  font-family: Archivo; background: #3d482d url(${picture("textures/grain.webp")}) 0 0 / 300px; }
.disc { position: absolute; width: 640px; height: 640px; right: -20px; top: 40px; border-radius: 50%;
  background: #a53529; mask: url(${picture("textures/ink.webp")}) 0 0 / 640px; }
.drummer { position: absolute; right: 60px; top: 24px; width: 500px; }
h1 { position: absolute; left: 56px; top: 64px; font-size: 158px; line-height: .84; font-weight: 800;
  font-stretch: 80%; letter-spacing: -.05em; }
p { position: absolute; left: 62px; bottom: 58px; font-size: 38px; font-weight: 680; letter-spacing: -.025em; }
.note { position: absolute; width: 270px; filter: drop-shadow(0 12px 14px rgb(28 34 23 / .5)); }
</style>
<div class="disc"></div><img class="drummer" src="${picture("photos/drummer.webp")}">
<h1>Spray<br>from<br>anywhere.</h1><p>Largesse</p>
<img class="note" style="left:640px;top:470px;rotate:-14deg" src="${picture("notes/20.webp")}">
<img class="note" style="left:905px;top:500px;rotate:9deg" src="${picture("notes/5.webp")}">
<img class="note" style="left:455px;top:-22px;rotate:11deg;width:230px" src="${picture("notes/100.webp")}">`;

const channel = process.env.E2E_CHANNEL;
const browser = await chromium.launch(channel ? { channel } : {});
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await tab.setContent(page);
await tab.evaluate(() => document.fonts.ready);
const shot = await tab.screenshot();
await browser.close();
// Some chats skip pictures over 300 KB.
const small = await sharp(shot).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
writeFileSync(new URL("../app/opengraph-image.jpg", import.meta.url), small);
console.log(`${Math.round(small.length / 1024)} KB`);
