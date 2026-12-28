/** The longer sections of the front page, and of the page under the hood. No other page loads them. */
import { SOURCE_URL } from "@/lib/network";

const source = (path: string) => `${SOURCE_URL}/blob/main/${path}`;
const DOCS = "https://developers.stellar.org/docs";

export const problem = {
  title: "A transfer arrives. You don't.",
  paragraphs: [
    "At a Nigerian party you don't hand over an envelope. You dance up to the person being celebrated and put money on them, note by note, while the band sings your name. That's spraying.",
    "If you live abroad, all you can do is send a transfer. She sees it on Monday, and nobody in the hall sees it at all.",
    "Largesse puts you back in front of everybody.",
  ],
  bank: "Credit alert",
  lines: ["Amount: $50.00", "From: K. ADEYEMI", "Ref: MUMMY 60TH", "Time: 21:14"],
} as const;

/** The short answer on the front page. The long one is on the page under the hood. */
export const why = {
  title: "Why Stellar?",
  lead: "A normal app could draw the same notes. It would only have to hold everybody's money first.",
  needs: [
    {
      need: "Notes without a fee or a wait",
      use: "You pay into a budget once. After that a flick only signs a bigger total, so fifty notes are one payment.",
    },
    {
      need: "A budget no company holds",
      use: "A contract holds it. A passkey or your own wallet opens it, and we pay the fee for a passkey.",
    },
    {
      need: "A result strangers can check",
      use: "One transaction pays the celebrant and sends up to 12 guests their change. Anybody can open it.",
    },
  ],
  proof: "Check it yourself",
  limit: "On Stellar testnet, with test dollars. The contracts haven't been audited.",
  more: "Look under the hood",
} as const;

/** The page for people who want to know how it's built, what was tried and what it could become. */
export const hood = {
  pageTitle: "Under the hood",
  title: "Under the hood",
  intro:
    "For anybody who wants to know what it's built on, what was tried, and what is still missing.",
  label: "On this page",
} as const;

export const stellar = {
  title: "Why Stellar?",
  lead: "A normal app could draw the same notes. It would only have to hold everybody's money first.",
  text: "Then the budget, the total and the refund are whatever its database says. Largesse needed three things at once: notes that cost nothing and arrive at once, a budget no company holds, and a result that strangers can check. This is what we use, and where each part stops.",
  limit: "Where it stops",
  read: "Stellar docs",
  code: "Our code",
  proof: "Transaction",
  items: [
    {
      title: "Payment channels",
      text: "You pay into a budget once. After that every flick only signs a bigger total, so fifty notes need no fifty payments. At the end the contract collects the last total and returns the rest.",
      limit:
        "The channel contract comes from Stellar's own experimental project. We use it unchanged, and it hasn't been audited.",
      docs: "https://github.com/stellar-experimental/one-way-channel",
      code: source("contracts/channel"),
      run: "party",
    },
    {
      title: "Passkey accounts",
      text: "On Stellar an account can be a contract. Ours obeys a passkey, so a guest starts with a face or a finger. There is nothing to install and no secret words to write down.",
      limit:
        "The passkey works on this website only, and losing it means losing the account. We tried it with software passkeys. No real phone has done it yet.",
      docs: `${DOCS}/build/guides/contract-accounts/smart-wallets`,
      code: source("docs/passkeys.md"),
      run: "mixed",
    },
    {
      title: "Fees somebody else can pay",
      text: "For a passkey guest our server pays to open the account and the budget. It can pay, or refuse. It can't change the amount, the party or anything else the guest approved.",
      limit:
        "There are daily limits, and it only costs us test money today. With real money the party would have to pay for it.",
      docs: `${DOCS}/build/guides/transactions/fee-sponsorship`,
      code: source("apps/relay/src/sponsor.ts"),
      run: "mixed",
    },
    {
      title: "Many guests, one transaction",
      text: "One transaction closes up to 12 budgets, pays the celebrant and sends every guest their change. Twenty guests took two.",
      limit: "13 fit in our tests and 14 didn't. A bigger party takes more transactions.",
      docs: `${DOCS}/learn/fundamentals/fees-resource-limits-metering`,
      code: source("contracts/party/src/lib.rs"),
      run: "party",
    },
    {
      title: "Records anybody can read",
      text: "Keep the signed totals and compare them with Stellar and with the register. Our script does it with one command, and it asks our server nothing unless you want the register checked.",
      limit:
        "Our server is trusted to hand in the latest totals. If it used an old one, the check would show that the guest had signed for more. It couldn't prove that our server had seen it, or bring the money back.",
      docs: `${DOCS}/data/apis/rpc`,
      code: source("docs/verification.md"),
      run: "underpaid",
    },
    {
      title: "A way out without us",
      text: "If Largesse is gone, your own wallet or passkey asks the budget for its money and gets it after about 12 hours. When a party ends normally there is no wait.",
      limit:
        "What the celebrant hadn't been paid yet goes back to you too, unless somebody kept the signed totals.",
      docs: `${DOCS}/learn/fundamentals/contract-development/authorization`,
      code: source("docs/recovery.md"),
      run: "long-recovery",
    },
  ],
} as const;

export const original = {
  title: "Fifty notes. One payment.",
  text: "Payment channels, passkeys and sponsored fees were there before us. What's ours is putting them on a dance floor. Move the notes and see what an ordinary payment link would ask of you.",
  slider: "Notes you spray tonight",
  notes: (count: number) => (count === 1 ? "1 note" : `${count} notes`),
  link: "With a payment link",
  ours: "With Largesse",
  rows: {
    approvals: "Times you approve",
    payments: "Payments from your account",
    wait: "Spent waiting for Stellar",
  },
  seconds: (value: number) =>
    value < 60 ? `${value} s` : `${Math.floor(value / 60)} min ${value % 60} s`,
  basis: (seconds: string) =>
    `The wait is what we measured on testnet: ${seconds} s for one ordinary payment. Both columns leave out setting up an account.`,
  points: [
    {
      title: "The gesture is the payment",
      text: "A flick makes a signature your budget has to honour. There's no form after it.",
    },
    {
      title: "Abroad and in the hall at once",
      text: "The note leaves your thumb and lands on their screen while the song is still playing.",
    },
    {
      title: "You can go home with change",
      text: "You bring $100 and spray $65. The $35 comes back by itself, as it would from your pocket.",
    },
    {
      title: "A receipt you don't have to believe",
      text: "Your phone keeps the last total you signed. You can check the party against it without asking us.",
    },
  ],
} as const;

export const tested = {
  title: "Where each thing was tried",
  text: "These aren't added up, because they don't prove the same thing.",
  phones: "On real phones",
  phonesText:
    "One party by the owner, on an iPhone over mobile data with the xBull wallet, down to the refund. That was the version before this one. Passkeys and Android haven't been tried.",
  /** The recorded party with a passkey guest and a wallet guest. */
  register: "JT8PJQ",
  tests: (count: number) => `${count} tests`,
  few: "1 party",
  where: {
    code: { title: "Code only", text: "Contracts, server and app, with a pretend ledger." },
    simulated: {
      title: "Real browsers, pretend ledger",
      text: "Lost lines, bounced refunds, refusals.",
    },
    deployed: {
      title: "This site, Stellar testnet",
      text: "Whole parties, recovery, attempts to cheat.",
    },
  },
  more: { register: "Open a party's register", check: "How to check one", source: "Read the code" },
  rows: {
    mixed: "A passkey guest and a wallet guest, settled together",
    mixedNote: (total: string) =>
      `${total} to a celebrant who has only a passkey. Checked against the totals they signed.`,
  },
} as const;

export const business = {
  link: "How it could earn",
  title: "How it could earn its keep",
  text: "Largesse is a working prototype with test dollars. It has no customers and earns nothing. This is how it could.",
  ways: [
    {
      title: "A price per party",
      text: "The host pays for the night, like the hall, the band and the canopies.",
    },
    {
      title: "A better hall",
      text: "Screens in the family's colours, their own note designs, photos and a film of the night.",
    },
    {
      title: "Through planners and MCs",
      text: "They already sell the evening. Largesse would be one more line on their list, with a share for them.",
    },
    {
      title: "An optional fee",
      text: "A small share of what is sprayed, shown before you fund a budget and never hidden in a rate.",
    },
  ],
  needsTitle: "What real money would need first",
  needs: [
    "Ways to pay in from a bank card abroad and pay out to a bank account in Nigeria",
    "A dollar on Stellar that people can really buy and sell",
    "Licences and identity checks, in every country it touches",
    "An independent audit of both contracts",
    "Somebody to pay the fees that testnet gives away",
  ],
} as const;
