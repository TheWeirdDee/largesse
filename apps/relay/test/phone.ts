import { bytesToHex, dollars, signCommitment } from "@largesse/core";
import type { NoteValue } from "@largesse/core/wire";
import { Keypair } from "@stellar/stellar-sdk";
import { PASSPHRASE } from "./fake-chain.js";
import type { Relay } from "./setup.js";

/** A guest's phone: it holds the spray key and signs running totals. */
export class Phone {
  readonly key = Keypair.random();
  channel = "";
  id = "";
  total = 0n;

  get commitmentKey() {
    return bytesToHex(this.key.rawPublicKey());
  }

  sign(total: bigint) {
    return bytesToHex(signCommitment(this.key, PASSPHRASE, this.channel, total));
  }

  note(value: NoteValue) {
    const total = this.total + dollars(BigInt(value));
    return { channel: this.channel, note: value, total, signature: this.sign(total) };
  }

  spray(relay: Relay, value: NoteValue) {
    const flick = this.note(value);
    const result = relay.parties.spray(flick);
    if (result.ok) this.total = flick.total;
    return result;
  }
}
