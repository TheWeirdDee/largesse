import { check } from "../lib/report.js";
import { cliKey, horizon } from "../lib/stellar.js";

/** The accounts come from `stellar keys generate largesse-<name> --network testnet --fund`. */
await check("g02-funds", async () => {
  const accounts = [];
  for (const name of ["deployer", "funder1", "recipient"]) {
    const address = cliKey(name).publicKey();
    const account = await horizon.loadAccount(address);
    const xlm = account.balances.find((balance) => balance.asset_type === "native")?.balance;
    accounts.push({ name, address, xlm });
  }
  return { pass: accounts.every(({ xlm }) => Number.parseFloat(xlm ?? "0") > 0), accounts };
});
