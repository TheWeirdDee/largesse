/** Writes the faucet's secret to stdout, to be piped straight into the host's variables. */
import { cliKey, derivedKey } from "../../lib/stellar.js";

if (process.stdout.isTTY) throw new Error("Pipe this into the host, don't print it");
process.stdout.write(derivedKey(cliKey("deployer"), "probe-faucet").secret());
