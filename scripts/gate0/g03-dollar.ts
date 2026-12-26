import { execFileSync } from "node:child_process";
import { dollars, formatAmount } from "@largesse/core";
import { Operation } from "@stellar/stellar-sdk";
import { check } from "../lib/report.js";
import {
  assetOf,
  cliKey,
  horizon,
  invoke,
  PASSPHRASE,
  read,
  sc,
  submitClassic,
  submitContract,
} from "../lib/stellar.js";

/** Issues the project's own testnet dollar and proves it moves through its contract interface. */
await check("g03-dollar", async () => {
  const deployer = cliKey("deployer");
  const issuer = cliKey("issuer");
  const funder = cliKey("funder1");
  const recipient = cliKey("recipient");
  const asset = assetOf(issuer.publicKey());

  const issue = await submitClassic(
    deployer,
    [
      Operation.createAccount({ destination: issuer.publicKey(), startingBalance: "10" }),
      Operation.changeTrust({ asset, source: funder.publicKey() }),
      Operation.changeTrust({ asset, source: recipient.publicKey() }),
      Operation.payment({
        destination: funder.publicKey(),
        asset,
        amount: "1000",
        source: issuer.publicKey(),
      }),
    ],
    [issuer, funder, recipient],
  );

  execFileSync(
    "stellar",
    ["contract", "asset", "deploy", "--asset", `USD:${issuer.publicKey()}`].concat([
      "--source",
      "largesse-deployer",
      "--network",
      "testnet",
    ]),
    { stdio: "pipe" },
  );
  const tokenContract = asset.contractId(PASSPHRASE);
  const decimals = await read(funder.publicKey(), tokenContract, "decimals");
  const transfer = await submitContract(
    funder,
    invoke(tokenContract, "transfer", [
      sc.address(funder.publicKey()),
      sc.address(recipient.publicKey()),
      sc.i128(dollars(1n)),
    ]),
  );
  const balanceOf = async (address: string): Promise<bigint> =>
    read(funder.publicKey(), tokenContract, "balance", [sc.address(address)]);
  const funderBalance = await balanceOf(funder.publicKey());
  const recipientBalance = await balanceOf(recipient.publicKey());
  const onHorizon = (await horizon.loadAccount(recipient.publicKey())).balances.find(
    (balance) => "asset_issuer" in balance && balance.asset_issuer === issuer.publicKey(),
  )?.balance;

  return {
    pass:
      decimals === 7 &&
      funderBalance === dollars(999n) &&
      recipientBalance === dollars(1n) &&
      onHorizon === formatAmount(recipientBalance),
    asset: `USD:${issuer.publicKey()}`,
    issuer: issuer.publicKey(),
    tokenContract,
    decimals,
    issueHash: issue.hash,
    transferHash: transfer.hash,
    transferMs: transfer.confirmMs,
    funderBalance: formatAmount(funderBalance),
    recipientBalance: formatAmount(recipientBalance),
  };
});
