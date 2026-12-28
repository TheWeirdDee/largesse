/** Tries to get a party server to open budgets that no passkey approved. */
import { randomBytes } from "node:crypto";
import {
  budgetApproval,
  bytesToHex,
  contractAddress,
  dollars,
  type NetworkReply,
  openBudget,
  readPasskeyHolder,
  signCommitment,
  WAIT_LEDGERS,
  type WireParty,
} from "@largesse/core";
import { Keypair } from "@stellar/stellar-sdk";
import { approved, type PasskeyAccount, SoftPasskey } from "./passkey.js";
import { publicHex, type RelayClient } from "./relay.js";
import { server } from "./stellar.js";

type Expect = (what: string, got: string, wanted: string) => void;

const failure = (work: Promise<unknown>) =>
  work.then(
    () => "accepted",
    (error: Error) => error.message.split(": ").at(-1) ?? "failed",
  );

export async function cheatWithPasskeys(
  relay: RelayClient,
  network: NetworkReply,
  demoCode: string,
  expect: Expect,
) {
  const token = randomBytes(32).toString("hex");
  const { code } = await relay.call<{ code: string }>("/parties", {
    name: "Attempts to cheat",
    celebrantName: "Test celebrant",
    celebrantAddress: network.testCelebrant,
    hostName: "Probe",
    date: null,
    token,
  });
  const { contract: party } = await relay.call<WireParty>(`/parties/${code}`);
  const { contract: demoParty } = await relay.call<WireParty>(`/parties/${demoCode}`);

  const { sponsor } = await relay.call<{ sponsor: string }>("/passkeys/sponsor");
  const key = new SoftPasskey(new URL(relay.url).hostname);
  const salt = randomBytes(32);
  const asked = { sponsor, salt: salt.toString("hex"), ...key.public, dollars: true };
  expect(
    "Have a stranger's account pay for a passkey's",
    await failure(relay.call("/passkeys", { ...asked, sponsor: Keypair.random().publicKey() })),
    "input",
  );
  await relay.call("/passkeys", asked);
  const account: PasskeyAccount = {
    address: contractAddress(network.passphrase, sponsor, salt),
    key,
  };
  const holds = async () =>
    String((await readPasskeyHolder(server, account.address, network.token)).dollars);
  expect("A new passkey's account holds its test dollars", await holds(), String(dollars(250n)));

  const guest = Keypair.random();
  const nothingYet = (channel: string) =>
    bytesToHex(signCommitment(guest, network.passphrase, channel, 0n));
  /** What the passkey is shown, and what the server is told. They only fit when nothing changes. */
  async function budget(changed: { party?: string; by?: PasskeyAccount; deposit?: bigint } = {}) {
    const own = randomBytes(32);
    const terms = {
      token: network.token,
      funder: account.address,
      commitmentKey: publicHex(guest),
      to: changed.party ?? party,
      deposit: dollars(10n),
      waitLedgers: WAIT_LEDGERS,
    };
    const channel = contractAddress(network.passphrase, account.address, own);
    const wanted = budgetApproval(terms, openBudget(terms, network.channelWasm, own), channel);
    const approval = await approved(changed.by ?? account, wanted);
    const told = {
      funder: account.address,
      commitmentKey: publicHex(guest),
      deposit: String(changed.deposit ?? terms.deposit),
    };
    return {
      place: {
        ...told,
        channel,
        name: "Passkey",
        place: null,
        openHash: null,
        signature: nothingYet(channel),
      },
      payment: { ...told, salt: own.toString("hex"), approval: approval.toXDR("base64") },
    };
  }
  type Budget = Awaited<ReturnType<typeof budget>>;
  const open = (body: object, at = code) =>
    relay.call<{ channel: string }>(`/parties/${at}/budgets`, body);
  /** The way a browser does it: a place first, then the payment. */
  async function openWithPlace({ place, payment }: Budget) {
    await relay.call(`/parties/${code}/places`, place);
    return open(payment);
  }

  expect(
    "Pay without a place at the party",
    await failure(open((await budget()).payment)),
    "place",
  );
  expect(
    "Take more than the passkey approved",
    await failure(openWithPlace(await budget({ deposit: dollars(200n) }))),
    "signature",
  );
  expect(
    "Approve with somebody else's passkey",
    await failure(openWithPlace(await budget({ by: { ...account, key: new SoftPasskey() } }))),
    "signature",
  );
  expect(
    "Take an approval to a different party",
    await failure(openWithPlace(await budget({ party: demoParty }))),
    "signature",
  );
  const honest = await budget();
  expect(
    "Have us pay the fee at a demo party",
    await failure(open(honest.payment, demoCode)),
    "budget",
  );
  expect(
    "Pay from a contract that isn't a passkey's account",
    await failure(open({ ...honest.payment, funder: network.token })),
    "receive",
  );
  expect("Nothing has left the account so far", await holds(), String(dollars(250n)));

  const { channel } = await openWithPlace(honest);
  expect("An honest budget of $10", await holds(), String(dollars(240n)));
  expect(
    "The same approval again",
    (await open(honest.payment)).channel === channel ? "same" : "new",
    "same",
  );
  expect("It takes nothing a second time", await holds(), String(dollars(240n)));

  await relay.call(`/parties/${code}/guests`, {
    channel,
    name: "Passkey",
    place: null,
    openHash: null,
    signature: nothingYet(channel),
  });
  const tab = await relay.connect(code);
  const over = tab.until((m) => m.t === "party" && m.party.status === "settled");
  await relay.call(`/parties/${code}`, { do: "end" }, token);
  await over;
  tab.socket.close();
  expect("All of it comes back to the passkey's account", await holds(), String(dollars(250n)));
}
