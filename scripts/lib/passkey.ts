import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import {
  type Approval,
  approvalChallenge,
  approve,
  callApproval,
  contractAddress,
  openPasskeyAccount,
  type Passkey,
  withApproval,
} from "@largesse/core";
import type { Keypair, xdr } from "@stellar/stellar-sdk";
import { type Confirmed, PASSPHRASE, server, submitContract } from "./stellar.js";

/** How long an approval may be used. About five minutes. */
const APPROVAL_LEDGERS = 60;

/** A passkey made of software. It answers like a phone would, and proves nothing about phones. */
export class SoftPasskey {
  readonly #keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
  readonly public: Passkey;

  constructor(readonly site = "localhost") {
    const point = this.#keys.publicKey.export({ type: "spki", format: "der" }).subarray(-65);
    this.public = {
      credentialId: randomBytes(20).toString("hex"),
      publicKey: point.toString("hex"),
    };
  }

  approve(challenge: Uint8Array): Approval {
    const clientData = Buffer.from(
      JSON.stringify({
        type: "webauthn.get",
        challenge: Buffer.from(challenge).toString("base64url"),
        origin: `https://${this.site}`,
        crossOrigin: false,
      }),
    );
    // Somebody was there, and they proved who they are.
    const flags = 0x05;
    const authenticatorData = Buffer.concat([
      createHash("sha256").update(this.site).digest(),
      Buffer.from([flags, 0, 0, 0, 0]),
    ]);
    const signed = Buffer.concat([
      authenticatorData,
      createHash("sha256").update(clientData).digest(),
    ]);
    return {
      authenticatorData,
      clientData,
      signature: sign("sha256", signed, this.#keys.privateKey),
    };
  }
}

export interface PasskeyAccount {
  address: string;
  key: SoftPasskey;
}

/** Opens an account for a passkey. The sponsor pays, and has no say over it afterwards. */
export async function openAccount(
  sponsor: Keypair,
  key = new SoftPasskey(),
): Promise<PasskeyAccount & { opened: Confirmed }> {
  const salt = randomBytes(32);
  const operation = openPasskeyAccount(sponsor.publicKey(), key.public, salt);
  const opened = await submitContract(sponsor, operation);
  const address = contractAddress(PASSPHRASE, sponsor.publicKey(), salt);
  if (opened.returnValue !== address) throw new Error("The account isn't where it should be");
  return { address, key, opened };
}

/** Gets a passkey's approval for exactly this. Nothing is sent. */
export async function approved(
  { key }: PasskeyAccount,
  entry: xdr.SorobanAuthorizationEntry,
): Promise<xdr.SorobanAuthorizationEntry> {
  const until = (await server.getLatestLedger()).sequence + APPROVAL_LEDGERS;
  return approve(
    entry,
    until,
    key.public,
    key.approve(approvalChallenge(PASSPHRASE, entry, until)),
  );
}

/** A passkey approves a plain call, and a sponsor signs for its fee and for nothing else. */
export async function sponsored(
  sponsor: Keypair,
  account: PasskeyAccount,
  operation: xdr.Operation,
): Promise<Confirmed> {
  const approval = await approved(account, callApproval(account.address, operation));
  return submitContract(sponsor, withApproval(operation, approval));
}
