import { type Keypair, Keypair as Keys } from "@stellar/stellar-sdk";
import { artifact, deploy, openChannel, wasmHash } from "./channel.js";
import { earlier } from "./report.js";
import { type Confirmed, cliKey, read, sc } from "./stellar.js";

export const token = () => earlier("g03-dollar", "tokenContract");

export async function balanceOf(address: string): Promise<bigint> {
  return read(cliKey("deployer").publicKey(), token(), "balance", [sc.address(address)]);
}

export async function createParty(
  celebrant: string,
  settler: string,
): Promise<{ party: string; created: Confirmed }> {
  const created = await deploy(cliKey("deployer"), wasmHash(artifact("party")), [
    sc.address(celebrant),
    sc.address(token()),
    sc.address(settler),
    sc.bytes(wasmHash(artifact("channel"))),
  ]);
  return { party: String(created.returnValue), created };
}

/** Opens a channel for a guest with a fresh spray key, as the guest app will. */
export async function join(party: string, funder: Keypair, deposit: bigint, waitLedgers = 100) {
  const key = Keys.random();
  const { channel, opened } = await openChannel({
    token: token(),
    funder,
    commitmentKey: key,
    to: party,
    deposit,
    waitLedgers,
  });
  return { funder, key, channel, opened };
}
