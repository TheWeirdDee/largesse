/**
 * Accounts that open with a passkey: a face, a finger or a screen lock, and nothing to install.
 *
 * What the passkey approves is always put together here, from the guest's own choices. It can't show
 * what it signs, so nothing a server suggests is ever handed to it.
 */
import {
  approvalChallenge,
  approve,
  budgetApproval,
  bytesToHex,
  callApproval,
  contractAddress,
  hexToBytes,
  openBudget,
  opensOnlyFor,
  type Passkey,
  PUBLIC_KEY_BYTES,
  rawSignature,
  WAIT_LEDGERS,
  withApproval,
} from "@largesse/core";
import type { SponsoredBudgetBody } from "@largesse/core/wire";
import { Keypair, StrKey, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";
import { FRIENDBOT_URL, NETWORK } from "../network";
import { relay } from "../party/relay";
import { controlOf, latestLedger, prepareContract, submit, transactionsOf } from "./budgets";
import { StellarError, WalletError } from "./errors";
import type { PasskeyChoice, Wallet } from "./wallets";

/** An account of this browser's. None of it is secret: the key stays with the passkey. */
export interface PasskeyAccount extends Passkey {
  address: string;
  /** What the server needs to open it. Missing when it was found again and is open already. */
  opening: { sponsor: string; salt: string } | null;
  /** Set once the passkey signed something this public key fits. One found again has to. */
  shown?: boolean;
  /** Set once Stellar showed that it was opened for the passkey alone. */
  proven?: boolean;
}

const STORED = "largesse.passkey";
/** How long an approval may be used: about three minutes. */
const APPROVAL_LEDGERS = 36;
const PROMPT_MS = 120_000;
const ES256 = -7;

const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));
/** The browser's own functions insist on bytes that nothing else can share. */
const ours = (hex: string) => new Uint8Array(hexToBytes(hex));

/** Whether this browser knows passkeys at all. Whether the person has a way to use one shows later. */
export const hasPasskeys = (): boolean =>
  typeof window !== "undefined" && "PublicKeyCredential" in window && window.isSecureContext;

export function storedAccount(): PasskeyAccount | null {
  try {
    const text = localStorage.getItem(STORED);
    const account: PasskeyAccount | null = text ? JSON.parse(text) : null;
    return account && StrKey.isValidContract(account.address) ? account : null;
  } catch (error) {
    console.warn("The passkey this browser remembers can't be read", error);
    return null;
  }
}

function remember(account: PasskeyAccount) {
  try {
    localStorage.setItem(STORED, JSON.stringify(account));
  } catch (error) {
    // The passkey itself is kept elsewhere, and can be found again from there.
    console.warn("This browser won't remember the passkey's account", error);
  }
}

/** Browsers say little about why a passkey didn't work, on purpose. */
function explain(error: unknown): WalletError {
  if (error instanceof WalletError) return error;
  const { name, message } = error instanceof Error ? error : { name: "", message: String(error) };
  const refused = name === "NotAllowedError" || name === "AbortError";
  return new WalletError(refused ? "noPasskey" : "walletFailed", `${name}: ${message}`);
}

const isPublicKeyCredential = (credential: Credential | null): credential is PublicKeyCredential =>
  credential instanceof PublicKeyCredential;

let nextSponsor: string | null = null;
/** Asked for early, so that a tap leads straight to the passkey. */
export async function warmUpPasskeys(): Promise<void> {
  nextSponsor ??= (await relay.passkeySponsor()).sponsor;
}

/** Makes a passkey, and works out where its account will be. Nothing is on Stellar yet. */
async function create(): Promise<PasskeyAccount> {
  const sponsor = nextSponsor ?? (await relay.passkeySponsor()).sponsor;
  const salt = random(32);
  const address = contractAddress(NETWORK.passphrase, sponsor, salt);
  const name = `Largesse testnet, ${new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`;
  let made: Credential | null;
  try {
    made = await navigator.credentials.create({
      publicKey: {
        challenge: random(32),
        rp: { name: "Largesse" },
        // The passkey carries its account's address, so another device can find it with no server.
        user: { id: new Uint8Array(StrKey.decodeContract(address)), name, displayName: name },
        pubKeyCredParams: [{ type: "public-key", alg: ES256 }],
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
        timeout: PROMPT_MS,
      },
    });
  } catch (error) {
    throw explain(error);
  }
  if (
    !isPublicKeyCredential(made) ||
    !(made.response instanceof AuthenticatorAttestationResponse)
  ) {
    throw new WalletError("walletFailed", "No passkey was made");
  }
  // The browser wraps the key in some description. The point itself is always at the end.
  const wrapped = made.response.getPublicKey();
  const publicKey = wrapped && new Uint8Array(wrapped).slice(-PUBLIC_KEY_BYTES);
  if (publicKey?.length !== PUBLIC_KEY_BYTES || publicKey[0] !== 4) {
    throw new WalletError("walletFailed", "The passkey is of another kind");
  }
  const account = {
    address,
    credentialId: bytesToHex(new Uint8Array(made.rawId)),
    publicKey: bytesToHex(publicKey),
    opening: { sponsor, salt: bytesToHex(salt) },
  };
  // Before anything is opened, so that stopping here never leads to a second passkey.
  remember(account);
  nextSponsor = null;
  return account;
}

/** Whether the passkey that just answered is the one with this public key. */
async function signedWith(publicKey: string, answer: AuthenticatorAssertionResponse) {
  const curve = { name: "ECDSA", namedCurve: "P-256" };
  const key = await crypto.subtle.importKey("raw", ours(publicKey), curve, false, ["verify"]);
  const clientData = await crypto.subtle.digest("SHA-256", answer.clientDataJSON);
  const signed = new Uint8Array([
    ...new Uint8Array(answer.authenticatorData),
    ...new Uint8Array(clientData),
  ]);
  const signature = new Uint8Array(rawSignature(new Uint8Array(answer.signature)));
  return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, signature, signed);
}

/**
 * Finds an account made earlier, on this device or on one that shares its passkeys. The ledger says
 * which public key goes with the passkey's id. Whoever opened the account wrote that down, so the
 * passkey's own answer has to fit it. Whether the account is good to pay into is asked later, and
 * its owner can take money out of it in any case.
 */
async function find(): Promise<PasskeyAccount> {
  let given: Credential | null;
  try {
    given = await navigator.credentials.get({
      publicKey: { challenge: random(32), userVerification: "required", timeout: PROMPT_MS },
    });
  } catch (error) {
    throw explain(error);
  }
  const answer =
    isPublicKeyCredential(given) && given.response instanceof AuthenticatorAssertionResponse
      ? given.response
      : null;
  const handle = answer?.userHandle;
  if (!isPublicKeyCredential(given) || !answer || handle?.byteLength !== 32) {
    throw new WalletError("noAccount", "The passkey isn't one of ours");
  }
  const address = StrKey.encodeContract(new Uint8Array(handle));
  const credentialId = bytesToHex(new Uint8Array(given.rawId));
  const control = await controlOf(address);
  const passkey = control?.passkeys.find((one) => one.credentialId === credentialId);
  const stored = storedAccount();
  const known = stored?.address === address && stored.credentialId === credentialId ? stored : null;
  if (!passkey) {
    // Made here a moment ago, and its account isn't open yet.
    if (known?.opening) return known;
    throw new WalletError("noAccount", "Nothing was opened for that passkey");
  }
  if (!(await signedWith(passkey.publicKey, answer))) {
    throw new WalletError("noAccount", "Its account names another key for the passkey");
  }
  const account =
    known?.publicKey === passkey.publicKey
      ? { ...known, shown: true }
      : { ...passkey, address, opening: null, shown: true };
  remember(account);
  return account;
}

/** Stellar's record of what happened runs a few seconds behind the ledger. */
const PROOF_TRIES = 8;
const PROOF_EVERY_MS = 1500;

/**
 * Makes sure that nobody but the passkey can move what is in its account, before any money goes
 * there. Two things have to hold, wherever the account was made and however it was found:
 *
 * - The account answers to the passkey alone right now. This is asked every time.
 * - It was opened that way. The party server sends the transaction that opens it, and could have
 *   used code of its own to leave a key where nobody looks. That has one answer for good, so it's
 *   asked once. Stellar forgets transactions after about a week, and then there is no answer.
 */
export async function proveOwned(address: string): Promise<void> {
  const account = accountAt(address);
  const { opening, shown, proven, publicKey, credentialId } = account;
  if (!opening && !shown) throw new WalletError("noAccount", "The passkey has to show itself");
  for (let tries = 1; ; tries++) {
    const control = await controlOf(address);
    if (control) {
      const [passkey] = control.passkeys;
      const isOurs = passkey?.publicKey === publicKey && passkey.credentialId === credentialId;
      if (!control.isAlone || !isOurs) {
        throw new WalletError("notYours", "Somebody else has a say in this account");
      }
      if (proven) return;
      for await (const envelope of transactionsOf(address)) {
        const verdict = opensOnlyFor(envelope, NETWORK.passphrase, address, account);
        if (verdict) return remember({ ...account, proven: true });
        if (verdict === false) throw new WalletError("notYours", "It was opened in another way");
      }
    }
    if (tries === PROOF_TRIES) {
      throw new WalletError(opening ? "unproven" : "forgotten", "Its opening isn't to be found");
    }
    await new Promise((resolve) => setTimeout(resolve, PROOF_EVERY_MS));
  }
}

/** Has the passkey approve exactly this. Its owner sees a prompt from the phone or the browser. */
async function approvedBy(
  account: PasskeyAccount,
  wanted: xdr.SorobanAuthorizationEntry,
  until: number,
): Promise<xdr.SorobanAuthorizationEntry> {
  let given: Credential | null;
  try {
    given = await navigator.credentials.get({
      publicKey: {
        challenge: new Uint8Array(approvalChallenge(NETWORK.passphrase, wanted, until)),
        allowCredentials: [{ type: "public-key", id: ours(account.credentialId) }],
        userVerification: "required",
        timeout: PROMPT_MS,
      },
    });
  } catch (error) {
    throw explain(error);
  }
  if (
    !isPublicKeyCredential(given) ||
    !(given.response instanceof AuthenticatorAssertionResponse)
  ) {
    throw new WalletError("walletFailed", "The passkey didn't answer");
  }
  const { authenticatorData, clientDataJSON, signature } = given.response;
  return approve(wanted, until, account, {
    authenticatorData: new Uint8Array(authenticatorData),
    clientData: new Uint8Array(clientDataJSON),
    signature: new Uint8Array(signature),
  });
}

function accountAt(address: string): PasskeyAccount {
  const account = storedAccount();
  if (account?.address !== address) throw new WalletError("noAccount", "Another passkey is needed");
  return account;
}

export interface PreparedBudget {
  channel: string;
  /** The ledger after which the approval is worthless, so the budget can't open any more. */
  until: number;
  approve: () => Promise<SponsoredBudgetBody>;
}

/** Gets everything ready, so that the approval is the only thing left after a tap. */
export async function prepareBudget({
  funder,
  commitmentKey,
  party,
  deposit,
}: {
  funder: string;
  commitmentKey: string;
  party: string;
  deposit: bigint;
}): Promise<PreparedBudget> {
  const account = accountAt(funder);
  await proveOwned(funder);
  const salt = random(32);
  const channel = contractAddress(NETWORK.passphrase, funder, salt);
  const terms = {
    token: NETWORK.token,
    funder,
    commitmentKey,
    to: party,
    deposit,
    waitLedgers: WAIT_LEDGERS,
  };
  const wanted = budgetApproval(terms, openBudget(terms, NETWORK.channelWasm, salt), channel);
  const until = (await latestLedger()) + APPROVAL_LEDGERS;
  return {
    channel,
    until,
    approve: async () => {
      const entry = await approvedBy(account, wanted, until);
      return {
        funder,
        commitmentKey,
        salt: bytesToHex(salt),
        deposit: String(deposit),
        approval: entry.toXDR("base64"),
      };
    },
  };
}

let payer: Promise<Keypair> | null = null;
/**
 * An account that pays the fee of a call our server has no part in. Stellar's own faucet fills it,
 * so the way out works without us. It's thrown away with the page, and never holds a dollar.
 */
function feePayer(): Promise<Keypair> {
  payer ??= (async () => {
    const key = Keypair.random();
    const reply = await fetch(`${FRIENDBOT_URL}/?addr=${key.publicKey()}`);
    if (!reply.ok) throw new Error(`The test faucet answered ${reply.status}`);
    return key;
  })().catch((error: unknown) => {
    payer = null;
    throw new StellarError("network", String(error));
  });
  return payer;
}

/** Gets a plain call ready, so that a passkey's approval is the only thing left after a tap. */
export async function prepareCall(
  address: string,
  operation: xdr.Operation,
): Promise<{ approve: () => Promise<xdr.SorobanAuthorizationEntry> }> {
  const account = accountAt(address);
  const [ledger] = await Promise.all([latestLedger(), feePayer()]);
  const wanted = callApproval(address, operation);
  return { approve: () => approvedBy(account, wanted, ledger + APPROVAL_LEDGERS) };
}

/** Sends an approved call straight to Stellar, and gives the transaction's hash. */
export async function sendCall(
  operation: xdr.Operation,
  approval: xdr.SorobanAuthorizationEntry,
): Promise<string> {
  const key = await feePayer();
  const unsigned = await prepareContract(key.publicKey(), withApproval(operation, approval));
  const tx = TransactionBuilder.fromXDR(unsigned.xdr, NETWORK.passphrase);
  tx.sign(key);
  return submit(tx.toXDR());
}

const wallet = (id: PasskeyChoice, connect: () => Promise<PasskeyAccount>): Wallet => ({
  id,
  name: "your passkey",
  popup: false,
  connect: async () => (await connect()).address,
  sign: () => Promise.reject(new TypeError("A passkey approves calls, not transactions")),
});

/** For somebody who made one before, here or on another device. */
export const foundPasskey = wallet("foundPasskey", find);

/** The ways to use a passkey for paying or being paid from this browser. */
export function passkeyChoices(): Wallet[] {
  if (!hasPasskeys()) return [];
  const stored = storedAccount();
  const fresh = wallet("newPasskey", create);
  if (!stored) return [fresh, foundPasskey];
  // One that was found again before passkeys had to show themselves is asked for once more.
  const isSure = stored.opening !== null || stored.shown === true;
  return [wallet("yourPasskey", isSure ? async () => stored : find), fresh];
}
