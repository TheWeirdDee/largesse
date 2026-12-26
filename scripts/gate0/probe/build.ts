/** Bundles the probe into a folder that `railway up` can deploy. */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const out = process.argv[2];
const kit = process.argv[3];
if (!out || !kit)
  throw new Error("Usage: build.ts <output folder> <node_modules with the wallet kit>");
const here = new URL(".", import.meta.url);
const file = (name: string) => new URL(name, here).pathname.replace(/^\/([A-Za-z]:)/, "$1");

mkdirSync(out, { recursive: true });
await build({
  entryPoints: [file("server.ts")],
  outfile: `${out}/server.mjs`,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
});
await build({
  entryPoints: [file("page.ts")],
  outfile: `${out}/page.js`,
  bundle: true,
  minify: true,
  platform: "browser",
  format: "esm",
  target: "es2022",
  nodePaths: [kit],
  define: { global: "globalThis", "process.env.NODE_ENV": '"production"' },
});
copyFileSync(file("page.html"), `${out}/page.html`);
writeFileSync(
  `${out}/package.json`,
  JSON.stringify({
    name: "gate0-probe",
    private: true,
    type: "module",
    engines: { node: "24.x" },
    scripts: { start: "node server.mjs" },
  }),
);
