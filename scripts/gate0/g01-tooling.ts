import { execSync } from "node:child_process";
import { check } from "../lib/report.js";
import { server } from "../lib/stellar.js";

const run = (command: string) => execSync(command, { encoding: "utf8", stdio: "pipe" }).trim();

await check("g01-tooling", async () => {
  const stellar = run("stellar --version").split("\n")[0] ?? "";
  const rustc = run("rustc --version");
  const targets = run("rustup target list --installed").split(/\s+/);
  const node = process.version;
  const pnpm = run("pnpm --version");
  const network = await server.getVersionInfo();
  const [major = 0, minor = 0] = node.slice(1).split(".").map(Number);
  return {
    pass:
      stellar.startsWith("stellar 30.") &&
      targets.includes("wasm32v1-none") &&
      (major > 22 || (major === 22 && minor >= 12)) &&
      Number(pnpm.split(".")[0]) >= 10,
    stellar,
    rustc,
    wasmTarget: targets.includes("wasm32v1-none"),
    node,
    pnpm,
    rpcVersion: network.version,
    protocolVersion: network.protocolVersion,
  };
});
