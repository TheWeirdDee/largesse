/** Bundles the relay into one file, so the host only needs Node. */
import { copyFileSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

rmSync("dist", { recursive: true, force: true });
await build({
  entryPoints: ["src/main.ts"],
  outfile: "dist/relay.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  sourcemap: true,
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
});
writeFileSync(
  "dist/package.json",
  JSON.stringify({
    name: "largesse-relay",
    private: true,
    type: "module",
    engines: { node: "24.x" },
    scripts: { start: "node --enable-source-maps relay.mjs" },
  }),
);
copyFileSync("railway.json", "dist/railway.json");
