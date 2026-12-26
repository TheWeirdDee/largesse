import { Operation } from "@stellar/stellar-sdk";
import { check } from "../lib/report.js";
import { cliKey, submitClassic } from "../lib/stellar.js";

/** The settler only pays fees and closes channels. It never holds the dollar. */
await check("g06-settler", async () => {
  const settler = cliKey("settler").publicKey();
  const created = await submitClassic(cliKey("deployer"), [
    Operation.createAccount({ destination: settler, startingBalance: "500" }),
  ]);
  return { pass: true, settler, hash: created.hash };
});
