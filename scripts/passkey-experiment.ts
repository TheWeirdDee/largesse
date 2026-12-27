/**
 * Whether a guest and a celebrant can take part with a passkey and nothing else. It runs a real
 * party on testnet with passkeys made of software, and tries the ways it could go wrong.
 *
 *   tsx passkey-experiment.ts           one guest and one celebrant, refusals, recovery
 *   tsx passkey-experiment.ts batch     twelve passkey guests settled in one transaction
 *
 * It says nothing about phones: the passkeys here never saw one.
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import {
  type BudgetTerms,
  budgetApproval,
  bytesToHex,
  contractAddress,
  dollars,
  formatDollars,
  openBudget,
  readBudgets,
  WAIT_LEDGERS,
  withApproval,
} from "@largesse/core";
import { Keypair, type xdr } from "@stellar/stellar-sdk";
import { artifact, commit, itemsArg, wasmHash } from "./lib/channel.js";
import { balanceOf, createParty, token } from "./lib/party.js";
import {
  approved,
  openAccount,
  type PasskeyAccount,
  SoftPasskey,
  sponsored,
} from "./lib/passkey.js";
import {
  type Confirmed,
  cliKey,
  findAccount,
  invoke,
  PASSPHRASE,
  sc,
  server,
  submitContract,
  TransactionFailed,
} from "./lib/stellar.js";

const FOLDER = new URL("../docs/evidence/passkey/", import.meta.url);
const CHANNEL = bytesToHex(wasmHash(artifact("channel")));
const FRIENDBOT = "https://friendbot.stellar.org";
/** Soon enough to try the refund today. The app always uses the full wait. */
const SHORT_WAIT = 12;

/** Made for this run and used for nothing else, so the live server never notices it. */
const sponsor = Keypair.random();
const settler = Keypair.random();
const issuer = cliKey("issuer");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Stellar's own faucet, which gives test lumens to anybody. */
async function openWithFriendbot(key: Keypair) {
  const reply = await fetch(`${FRIENDBOT}/?addr=${key.publicKey()}`);
  if (!reply.ok) throw new Error(`Friendbot answered ${reply.status}`);
  while (!(await findAccount(key.publicKey()))) await sleep(1000);
}

const give = (to: string, amount: bigint) =>
  submitContract(
    issuer,
    invoke(token(), "transfer", [sc.address(issuer.publicKey()), sc.address(to), sc.i128(amount)]),
  );

interface Opened {
  account: PasskeyAccount;
  key: Keypair;
  channel: string;
  opened: Confirmed;
}

function budgetFor(party: string, funder: string, deposit: bigint, waitLedgers: number) {
  const key = Keypair.random();
  const salt = randomBytes(32);
  const commitmentKey = bytesToHex(key.rawPublicKey());
  const terms = { token: token(), funder, to: party, deposit, waitLedgers, commitmentKey };
  const channel = contractAddress(PASSPHRASE, funder, salt);
  const opening = (more: Partial<BudgetTerms> = {}) =>
    openBudget({ ...terms, ...more }, CHANNEL, salt);
  return { key, channel, opening, wanted: budgetApproval(terms, opening(), channel) };
}

async function fund(
  party: string,
  account: PasskeyAccount,
  deposit: bigint,
  waitLedgers = WAIT_LEDGERS,
): Promise<Opened> {
  const { key, channel, opening, wanted } = budgetFor(party, account.address, deposit, waitLedgers);
  const approval = await approved(account, wanted);
  const opened = await submitContract(sponsor, withApproval(opening(), approval));
  if (opened.returnValue !== channel) throw new Error("The budget isn't where it should be");
  return { account, key, channel, opened };
}

/** Passes when the network says no. Anything else is a hole. */
async function refused(what: string, attempt: () => Promise<unknown>): Promise<string> {
  try {
    await attempt();
  } catch (error) {
    if (error instanceof TransactionFailed) return `${error.stage}: ${error.message}`.slice(0, 160);
    throw error;
  }
  throw new Error(`${what} went through`);
}

function check(what: string, seen: unknown, expected: unknown) {
  if (seen !== expected) throw new Error(`${what}: ${String(seen)} instead of ${String(expected)}`);
  console.log("ok", what, String(seen));
}

const brief = ({ hash, ledger, feeCharged, confirmMs, resources }: Confirmed) => ({
  hash,
  ledger,
  feeStroops: feeCharged,
  confirmMs,
  transactionBytes: resources?.transactionBytes ?? null,
  instructions: resources?.instructions ?? null,
});

function save(name: string, value: object) {
  mkdirSync(FOLDER, { recursive: true });
  writeFileSync(new URL(name, FOLDER), `${JSON.stringify(value, null, 2)}\n`);
}

async function party() {
  const guest = await openAccount(sponsor);
  const celebrant = await openAccount(sponsor);
  console.log("guest", guest.address, "celebrant", celebrant.address);
  const gift = await give(guest.address, dollars(250n));
  check("guest holds", await balanceOf(guest.address), dollars(250n));

  const { party, created } = await createParty(celebrant.address, settler.publicKey());
  const budget = await fund(party, guest, dollars(50n));
  check("guest after funding", await balanceOf(guest.address), dollars(200n));
  const { budgets } = await readBudgets(server, token(), [budget.channel]);
  const read = budgets.get(budget.channel);
  check("funder on the ledger", read?.funder, guest.address);
  check("deposit on the ledger", read?.balance, dollars(50n));
  check("wait on the ledger", read?.waitLedgers, WAIT_LEDGERS);

  // Whoever sends the call can't change it, and nobody else's passkey will do.
  const next = budgetFor(party, guest.address, dollars(10n), WAIT_LEDGERS);
  const approval = await approved(guest, next.wanted);
  const sendAs = (operation: xdr.Operation) =>
    submitContract(sponsor, withApproval(operation, approval));
  const thief: PasskeyAccount = { address: guest.address, key: new SoftPasskey() };
  const forged: PasskeyAccount = {
    address: guest.address,
    key: Object.assign(new SoftPasskey(), { public: guest.key.public }),
  };
  const approvedBy = async (account: PasskeyAccount) =>
    submitContract(sponsor, withApproval(next.opening(), await approved(account, next.wanted)));
  const refusals = {
    biggerDeposit: await refused("A bigger deposit", () =>
      sendAs(next.opening({ deposit: dollars(200n) })),
    ),
    otherParty: await refused("Another party", () => sendAs(next.opening({ to: guest.address }))),
    otherSprayKey: await refused("Another spraying key", () =>
      sendAs(next.opening({ commitmentKey: "11".repeat(32) })),
    ),
    shorterWait: await refused("Another wait", () => sendAs(next.opening({ waitLedgers: 1 }))),
    otherPasskey: await refused("Another passkey", () => approvedBy(thief)),
    forgedSignature: await refused("A forged signature", () => approvedBy(forged)),
    noApproval: await refused("No approval", () =>
      submitContract(sponsor, withApproval(next.opening(), next.wanted)),
    ),
  };
  const once = await sendAs(next.opening());
  const twice = await refused("The same approval twice", () => sendAs(next.opening()));
  check("guest after the second budget", await balanceOf(guest.address), dollars(190n));

  const last = commit(budget.key, budget.channel, dollars(17n));
  const unused = commit(next.key, next.channel, 0n);
  const closed = await submitContract(
    settler,
    invoke(party, "close_all", [itemsArg([last, unused])]),
  );
  check("celebrant was paid", await balanceOf(celebrant.address), dollars(17n));
  check("guest got the exact rest", await balanceOf(guest.address), dollars(233n));
  check("budget is empty", await balanceOf(budget.channel), 0n);
  check("party kept nothing", await balanceOf(party), 0n);

  // Our side is gone: an account nobody knows pays the fee, and the passkey takes the money back.
  const stranger = Keypair.random();
  await openWithFriendbot(stranger);
  const late = await fund(party, guest, dollars(30n), SHORT_WAIT);
  const asked = await sponsored(stranger, guest, invoke(late.channel, "close_start", []));
  const early = await refused("An early refund", () =>
    sponsored(stranger, guest, invoke(late.channel, "refund", [])),
  );
  const anyone = await refused("A stranger asking", () =>
    submitContract(stranger, invoke(late.channel, "close_start", [])),
  );
  while ((await server.getLatestLedger()).sequence < asked.ledger + SHORT_WAIT) await sleep(2000);
  const taken = await sponsored(stranger, guest, invoke(late.channel, "refund", []));
  check("guest has the late budget back", await balanceOf(guest.address), dollars(233n));

  // The celebrant can move the money to any other account.
  const wallet = cliKey("recipient").publicKey();
  const before = await balanceOf(wallet);
  const moved = await sponsored(
    stranger,
    celebrant,
    invoke(token(), "transfer", [
      sc.address(celebrant.address),
      sc.address(wallet),
      sc.i128(dollars(17n)),
    ]),
  );
  check("the celebrant's wallet got it", (await balanceOf(wallet)) - before, dollars(17n));
  check("the passkey account is empty", await balanceOf(celebrant.address), 0n);

  save("experiment.json", {
    at: new Date().toISOString(),
    passkeys: "software, not a phone",
    party,
    guest: guest.address,
    celebrant: celebrant.address,
    budget: budget.channel,
    amounts: { given: "250", deposits: "50 and 10", sprayed: "17", guestAfter: "233" },
    transactions: {
      openGuestAccount: brief(guest.opened),
      giveDollars: brief(gift),
      createParty: brief(created),
      openBudget: brief(budget.opened),
      openSecondBudget: brief(once),
      settle: brief(closed),
      askWithoutUs: brief(asked),
      takeBackWithoutUs: brief(taken),
      moveToWallet: brief(moved),
    },
    refused: { ...refusals, sameApprovalTwice: twice, earlyRefund: early, strangerAsking: anyone },
  });
}

const GUESTS = 12;
async function batch() {
  const celebrant = await openAccount(sponsor);
  const { party } = await createParty(celebrant.address, settler.publicKey());
  const budgets: Opened[] = [];
  for (let number = 1; number <= GUESTS; number++) {
    const account = await openAccount(sponsor);
    await give(account.address, dollars(20n));
    budgets.push(await fund(party, account, dollars(20n)));
    console.log("guest", number, "of", GUESTS);
  }
  const items = budgets.map(({ key, channel }, i) => commit(key, channel, dollars(BigInt(i + 1))));
  const closed = await submitContract(settler, invoke(party, "close_all", [itemsArg(items)]));
  check("celebrant was paid", await balanceOf(celebrant.address), dollars(78n));
  for (const [i, { account }] of budgets.entries()) {
    check(`guest ${i + 1}`, await balanceOf(account.address), dollars(BigInt(19 - i)));
  }
  save("batch.json", {
    at: new Date().toISOString(),
    passkeys: "software, not a phone",
    party,
    guests: GUESTS,
    paid: formatDollars(dollars(78n)),
    settle: { ...brief(closed), resources: closed.resources, eventBytes: closed.eventBytes },
  });
}

await openWithFriendbot(sponsor);
await openWithFriendbot(settler);
await (process.argv[2] === "batch" ? batch() : party());
