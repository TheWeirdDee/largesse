/**
 * Stellar archives contract code nobody pays rent for. This tops up what every party needs: the
 * two contracts' code and the test dollar. Run it when the dates it prints get close.
 *
 *   tsx keep-alive.ts [days]
 */
import { instanceKey, type NetworkReply, SECONDS_PER_LEDGER } from "@largesse/core";
import { Operation, SorobanDataBuilder, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { build, cliKey, send, server } from "./lib/stellar.js";

const PER_DAY = (24 * 60 * 60) / SECONDS_PER_LEDGER;
const days = Number(process.argv[2] ?? 60);
const relay = process.env.RELAY_URL ?? "http://localhost:8787";
const network: NetworkReply = JSON.parse(await (await fetch(`${relay}/network`)).text());
const partyWasm = process.env.PARTY_WASM_HASH;
if (!partyWasm) throw new Error("Set PARTY_WASM_HASH");

const code = (hex: string) =>
  xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(hex, "hex") }));
const wanted = [
  { name: "Budget contract code", key: code(network.channelWasm) },
  { name: "Party contract code", key: code(partyWasm) },
  { name: "Test dollar contract", key: instanceKey(network.token) },
];

async function report() {
  const { entries, latestLedger } = await server.getLedgerEntries(...wanted.map(({ key }) => key));
  return wanted.map(({ name, key }) => {
    const id = key.toXDR("base64");
    const entry = entries.find((one) => one.key.toXDR("base64") === id);
    if (!entry?.liveUntilLedgerSeq) throw new Error(`${name} isn't on the ledger any more`);
    return { name, key, days: (entry.liveUntilLedgerSeq - latestLedger) / PER_DAY };
  });
}

const before = await report();
for (const { name, days: left } of before) console.log(name, `${left.toFixed(1)} days left`);

const short = before.filter((entry) => entry.days < days - 1).map(({ key }) => key);
if (short.length > 0) {
  const payer = cliKey("deployer");
  const operation = Operation.extendFootprintTtl({ extendTo: Math.floor(days * PER_DAY) });
  const draft = await build(payer.publicKey(), [operation]);
  const footprint = new SorobanDataBuilder().setReadOnly(short).build();
  const withFootprint = TransactionBuilder.cloneFrom(draft).setSorobanData(footprint).build();
  const tx = await server.prepareTransaction(withFootprint);
  tx.sign(payer);
  const { hash } = await send(tx, 0, null);
  console.log("extended in", hash);
  for (const { name, days: left } of await report()) {
    console.log(name, `${left.toFixed(1)} days left`);
  }
}
