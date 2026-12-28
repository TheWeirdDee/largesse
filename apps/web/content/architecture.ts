/**
 * What the drawing under the hood shows. Every hop is something the code does: change one here only
 * when the code changed.
 */

/** What travels. Each kind has its own line in the drawing and its own word next to it. */
export const kinds = {
  chain: "On Stellar: money and transactions",
  signed: "Messages and signatures. No fee",
  live: "Live, to every screen",
  inside: "Inside the server",
  check: "Checks, and the way out",
} as const;
export type Kind = keyof typeof kinds;

interface Part {
  name: string;
  short: string;
  text: string;
  /** Where it is in the repository. */
  code: string;
}

export const parts = {
  browser: {
    name: "Guest's browser",
    short: "Makes and signs notes",
    text: "It makes a key for this one budget and signs a new total with every flick. The key never leaves the browser. It also keeps a copy of the last total the server accepted.",
    code: "apps/web/lib/party/sprayer.ts",
  },
  host: {
    name: "Host's page",
    short: "Pause, hide, end",
    text: "The host can pause the party, hide a name and end it. They can't change who gets paid or touch a budget.",
    code: "apps/web/components/host",
  },
  hall: {
    name: "Hall screen",
    short: "Notes fall here",
    text: "A web page on the projector. It hears about a note only after the server has saved it, so it never shows money that wasn't promised.",
    code: "apps/web/components/hall",
  },
  relay: {
    name: "Party server",
    short: "Checks every note",
    text: "It checks each signature and passes notes on. For guests with a passkey it also pays the network's fees. It never holds the money. It is trusted to hand in the latest totals.",
    code: "apps/relay/src/live.ts",
  },
  database: {
    name: "Database",
    short: "Saved before shown",
    text: "SQLite on a disk that survives restarts. A note is written here before anybody is told it was accepted. There is one server and no automatic backup.",
    code: "apps/relay/src/store.ts",
  },
  worker: {
    name: "Settlement worker",
    short: "12 guests at a time",
    text: "It takes the last saved total of each guest and sends them to Stellar, up to 12 in one transaction. After a crash it asks what became of the old transaction before it sends a new one.",
    code: "apps/relay/src/settler.ts",
  },
  account: {
    name: "Guest's account",
    short: "Passkey or wallet",
    text: "Either a wallet the guest already has, or a small contract that obeys only the guest's passkey. The budget comes from here and what's left returns here.",
    code: "packages/core/src/passkey.ts",
  },
  channel: {
    name: "Budget contract",
    short: "One for each guest",
    text: "A one-way payment channel. It pays the party what the guest signed for, and gives the guest the rest. It knows no third address.",
    code: "contracts/channel",
  },
  party: {
    name: "Party contract",
    short: "Pays one person",
    text: "The celebrant's address is fixed when it's created. Nobody can change it or upgrade the contract, and that includes us.",
    code: "contracts/party/src/lib.rs",
  },
  celebrant: {
    name: "Celebrant's account",
    short: "Gets the money",
    text: "A wallet or a passkey account. It's paid in the same transaction that closes the budgets.",
    code: "contracts/party/src/lib.rs",
  },
  verify: {
    name: "Verifier",
    short: "Anybody can run it",
    text: "A script that compares the totals guests signed with what Stellar recorded and what the register says. It finds a budget that was closed with less than its guest signed. Whether our server had accepted the rest, only our server can say.",
    code: "docs/verification.md",
  },
} as const satisfies Record<string, Part>;
export type PartId = keyof typeof parts;

export interface Hop {
  from: PartId;
  to: PartId;
  kind: Kind;
  label: string;
}
interface Step {
  title: string;
  text: string;
  /** What to look at when nothing travels. */
  at: PartId;
  hops: readonly Hop[];
}

export const steps: readonly Step[] = [
  {
    title: "Get an account",
    text: "A guest without a wallet makes a passkey with a face, a finger or a screen lock. The server opens an account that only this passkey controls, and pays the fee. A guest with a wallet connects it and skips this.",
    at: "account",
    hops: [
      { from: "browser", to: "relay", kind: "signed", label: "public half of the passkey" },
      { from: "relay", to: "account", kind: "chain", label: "opens it, pays the fee" },
    ],
  },
  {
    title: "Fund the budget",
    text: "The guest approves $50 once. The money moves from their account into a budget contract of its own. With a passkey the server pays the fee. With a wallet the guest's browser sends the transaction itself. The server then reads the budget back from Stellar before it lets anyone in.",
    at: "channel",
    hops: [
      { from: "browser", to: "relay", kind: "signed", label: "approval" },
      { from: "relay", to: "channel", kind: "chain", label: "sends it, pays the fee" },
      { from: "account", to: "channel", kind: "chain", label: "$50" },
      { from: "channel", to: "relay", kind: "check", label: "is it all there?" },
    ],
  },
  {
    title: "Spray a note",
    text: "The guest flicks $5. Nothing has been sent yet. The phone adds it to what was sprayed before, and a note that doesn't fit the budget can't be flicked at all.",
    at: "browser",
    hops: [],
  },
  {
    title: "Sign the new total",
    text: "The phone signs one sentence: I have sprayed $26 so far. Not another payment, only a bigger total. That's why fifty notes cost no more than one.",
    at: "browser",
    hops: [{ from: "browser", to: "relay", kind: "signed", label: "signed total: $26" }],
  },
  {
    title: "Save it, then say so",
    text: "The server checks the signature and writes the note to disk. Only then does it answer. Until that answer the phone shows the note as on its way, and sends it again if the line drops. It still counts once.",
    at: "relay",
    hops: [
      { from: "relay", to: "database", kind: "inside", label: "save" },
      { from: "relay", to: "browser", kind: "signed", label: "accepted" },
    ],
  },
  {
    title: "Show the hall",
    text: "The note falls on the big screen with the guest's name. The host sees it as well.",
    at: "hall",
    hops: [
      { from: "relay", to: "hall", kind: "live", label: "$5 from Kemi" },
      { from: "relay", to: "host", kind: "live", label: "$5" },
    ],
  },
  {
    title: "End the party",
    text: "Only the host's key can do it. From here on no new note is accepted.",
    at: "host",
    hops: [{ from: "host", to: "relay", kind: "signed", label: "end the party" }],
  },
  {
    title: "Settle and refund",
    text: "The last totals go to the party contract. It closes each budget, pays the celebrant $26, and the budget sends $24 back to the guest. All of it is one transaction for up to 12 guests. If a payment bounces, the party stays open until it lands.",
    at: "party",
    hops: [
      { from: "database", to: "worker", kind: "inside", label: "last totals" },
      { from: "worker", to: "party", kind: "chain", label: "up to 12 guests" },
      { from: "channel", to: "party", kind: "chain", label: "$26" },
      { from: "party", to: "celebrant", kind: "chain", label: "$26" },
      { from: "channel", to: "account", kind: "chain", label: "$24 back" },
    ],
  },
  {
    title: "Check it without us",
    text: "Guest and host can both save the signed totals. Anybody can hold them against Stellar's records and the party's register. If the server had settled with an old total, this is where it would show.",
    at: "verify",
    hops: [
      { from: "browser", to: "verify", kind: "check", label: "signed total" },
      { from: "party", to: "verify", kind: "check", label: "Stellar's records" },
      { from: "relay", to: "verify", kind: "check", label: "the register" },
    ],
  },
  {
    title: "If Largesse disappears",
    text: "The guest asks their budget contract directly, waits about 12 hours and takes back what wasn't paid out. No server of ours is involved. When a party ends normally there is no wait.",
    at: "channel",
    hops: [
      { from: "browser", to: "channel", kind: "check", label: "ask, then take" },
      { from: "channel", to: "account", kind: "check", label: "what's left" },
    ],
  },
];

export const architecture = {
  title: "A party, step by step",
  intro:
    "Ten steps, from the first tap to the last dollar. Play them, or go through them yourself. Pick any part to see what it does.",
  example: "An explanation with example figures. Nothing here is a live transaction.",
  play: "Play",
  pause: "Pause",
  replay: "Play again",
  back: "Back",
  next: "Next",
  steps: "Steps",
  legend: "What the lines mean",
  step: (now: number, of: number) => `Step ${now} of ${of}`,
  zones: { people: "At the party and at home", server: "Our server", stellar: "Stellar" },
  code: "See the code",
  to: "to",
  drawing: "How the parts of Largesse are connected",
} as const;
