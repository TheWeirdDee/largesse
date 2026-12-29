import {
  BATCH_SIZE,
  BEAT_SECONDS,
  CODE_LENGTH,
  MAX_GUESTS,
  NOTES,
  WAIT_LEDGERS,
} from "@largesse/core/wire";
import type { DocsGroup } from "@/lib/docs";
import { NETWORK, SOURCE_URL } from "@/lib/network";

const LEDGERS = WAIT_LEDGERS.toLocaleString("en-US");
const file = (path: string) => `${SOURCE_URL}/blob/main/${path}`;

/** For whoever wants to know how it's made, check it, or run their own. */
export const developers: DocsGroup[] = [
  {
    title: "How it's built",
    pages: [
      {
        slug: "overview",
        nav: "The big picture",
        title: "The big picture",
        icon: "layers",
        lead: "One deposit, many signatures, one settlement. Everything else in Largesse is there to make those three feel like a party.",
        body: [
          { image: "architecture" },
          "[Play this drawing step by step](/under-the-hood), or read on.",
          {
            table: {
              head: ["Part", "What it does"],
              rows: [
                ["Web app", "Next.js. Makes the key that signs notes, and keeps it in the browser"],
                [
                  "Party server",
                  "Node, Hono, WebSockets and SQLite. Checks each note, writes it to disk, then shows it in the hall",
                ],
                [
                  "Settlement worker",
                  `Part of the server. Closes up to ${BATCH_SIZE} budgets in one transaction`,
                ],
                [
                  "Budget contract",
                  "One for each guest. Pays the party or refunds the guest, and nobody else",
                ],
                ["Party contract", "One for each party. Pays the celebrant, and nobody else"],
              ],
            },
          },
          { h: "Rules the code never breaks" },
          {
            list: [
              "A note is on disk before anybody is told it was accepted.",
              "Money counts as paid or refunded when a reading of the ledger shows it, not because a transaction succeeded.",
              "A settlement is stored with its hash before it's sent, so a restart follows the old one and never starts a second.",
              "Amounts are whole numbers of the dollar's smallest unit, seven decimals down. They're never floating point.",
              "The browser builds what a passkey approves. It never signs something the server sent.",
            ],
          },
          { h: "Where things live" },
          {
            table: {
              head: ["Folder", "What's in it"],
              rows: [
                ["`apps/web`", "This site"],
                ["`apps/relay`", "The party server and the settlement worker"],
                ["`packages/core`", "Money, signed totals, ledger reading and message types"],
                ["`contracts`", "The party contract, and the channel contract, which isn't ours"],
                [
                  "`scripts`",
                  "Parties without a browser, attempts to cheat, and the evidence they record",
                ],
              ],
            },
          },
        ],
      },
      {
        slug: "notes-without-fees",
        nav: "Notes without fees",
        title: "How a note costs nothing",
        icon: "signature",
        lead: "Fifty notes as ordinary payments would mean fifty approvals, fifty fees and fifty waits. Nobody dances to that.",
        body: [
          "Each guest gets a one-way payment channel: a small contract that holds the budget. We use [Stellar's experimental channel contract](https://github.com/stellar-experimental/one-way-channel) without changing a line.",
          { h: "What a flick does" },
          "The browser signs a new running total. Spray $5, then $20, then $1, and it has signed $5, $25 and $26. Only the last one matters, however many there were.",
          {
            table: {
              head: ["Flick", "Signed total", "On the network"],
              rows: [
                ["$5", "$5", "Nothing"],
                ["$20", "$25", "Nothing"],
                ["$1", "$26", "Nothing"],
                ["The party ends", "$26", "One settlement"],
              ],
            },
          },
          { h: "What exactly is signed" },
          "An Ed25519 signature over a small map in Stellar's own encoding. The amount is in the dollar's smallest unit, so $26 is `260000000`.",
          {
            name: "The signed map",
            code: 'amount:  i128, the running total\nchannel: the budget\'s contract address\ndomain:  "chancmmt"\nnetwork: SHA-256 of the network passphrase',
          },
          `The code is [\`commitmentBytes\`](${file("packages/core/src/commitment.ts")}). A total can't be reused for another budget or another network, because both are in what was signed.`,
          { h: "What the server checks" },
          {
            list: [
              "The signature fits the key that the budget names on the ledger. It checks as strictly as the network does, because the usual library accepts a few signatures the network refuses.",
              "The new total is the last accepted one plus exactly this note.",
              "It isn't more than the deposit, and the party is open.",
            ],
          },
          "Then it writes the note down, answers the phone and shows it in the hall.",
        ],
      },
      {
        slug: "settlement",
        nav: "Settlement",
        title: "What happens when the party ends",
        icon: "scale",
        lead: "The host presses one button. The server closes the party, and nobody's money is called paid until the ledger says so.",
        body: [
          {
            steps: [
              {
                title: "The door closes",
                text: "Ending is one database transaction. A note accepted before it counts, and a note after it is refused. There's nothing in between.",
              },
              {
                title: "Budgets go out in batches",
                text: `The last total of up to ${BATCH_SIZE} guests goes into one transaction. 13 fit when we tried, and 14 didn't.`,
              },
              {
                title: "The contract splits the money",
                text: "Each budget pays its signed total to the party contract and refunds its guest. The party contract pays the celebrant. All in the same transaction.",
              },
              {
                title: "The server reads it back",
                text: "It reads every balance from the ledger again. The party counts as settled when every budget is empty and nothing is left in the party contract.",
              },
            ],
          },
          { h: "When an account can't take its money" },
          "A refund that bounces stays in that guest's budget. A payout that bounces stays in the party contract. Neither stops anybody else, the party stays open, and the server tries again.",
          { h: "When the server restarts halfway" },
          "It asks the network what became of the transaction it had stored before it sends anything new. We restarted it in the middle of parties on testnet, and [no total was lost](/evidence).",
          {
            note: "warning",
            title: "The one thing it could do wrong",
            text: "Every older total a guest signed stays valid. A dishonest server could close a budget with an old one. The celebrant would get less and the guest would get more back. The server could never get any of it. That's why Largesse isn't trustless, and why [anybody can check a party](/docs/check-a-party).",
          },
        ],
      },
      {
        slug: "passkeys",
        nav: "Passkey accounts",
        title: "An account that opens with a face",
        icon: "key",
        lead: "On Stellar an account can be a contract. Ours obeys one passkey, and nothing else.",
        body: [
          {
            steps: [
              {
                title: "The browser makes a passkey",
                text: "The private half never leaves the device or its password manager.",
              },
              {
                title: "The server opens the account",
                text: "It sends the transaction and pays the fee. The account's code is the one Stellar's [Smart Account Kit](https://github.com/stellar/smart-account-kit) uses.",
              },
              {
                title: "The browser checks whose it is",
                text: "Since our server opened it, it could have kept a key. So before any money goes in, the page reads the account from Stellar and stops unless this passkey is the only key.",
              },
              {
                title: "The passkey approves the budget",
                text: "The approval covers the amount, the party, the spraying key, the wait, the network and about three minutes. The server can send it as it is, or refuse.",
              },
            ],
          },
          { h: "What it can't do" },
          {
            list: [
              "It works on this website's address only.",
              "There's no second key and no recovery phrase. Losing the passkey for good loses the account.",
              "The device's prompt shows the website's name, not the amount.",
              "Nobody has tried it here on a real phone yet.",
            ],
          },
          `[The whole story](${file("docs/passkeys.md")}), with every attempt to break it, is with the code.`,
        ],
      },
    ],
  },
  {
    title: "Check it yourself",
    pages: [
      {
        slug: "check-a-party",
        nav: "Check a party",
        title: "Don't take our word for it",
        icon: "check",
        lead: "One command holds the totals guests signed against what public Stellar servers say. It needs no key, and it doesn't trust our server.",
        body: [
          {
            steps: [
              {
                title: "Get the signed totals",
                text: "A host downloads everybody's from the party page. A guest downloads their own from **Budget details** or after the party.",
              },
              {
                title: "Get the code",
                text: "You need Node 22.13 or later and pnpm 11.",
                code: `git clone ${SOURCE_URL}.git\ncd largesse\npnpm install`,
              },
              {
                title: "Run the check",
                text: "Leave out `--code` and it asks our server nothing at all.",
                code: "cat my-total.json | pnpm verify-party --code ABC234",
              },
            ],
          },
          { h: "Try it on a recorded party" },
          {
            name: "Terminal",
            code: "cat docs/evidence/totals/passkeys-host.json | pnpm verify-party --code JT8PJQ",
          },
          { h: "What the answer means" },
          {
            table: {
              head: ["Exit code", "Meaning"],
              rows: [
                ["`0`", "Verified"],
                [
                  "`1`",
                  "Something is wrong: an old total was used, a signature changed, a guest was left out, or the register disagrees",
                ],
                [
                  "`2`",
                  "Nothing wrong, but not everything could be proven. You get this without the signed totals",
                ],
                ["`3`", "It couldn't check, for example because Stellar didn't answer"],
              ],
            },
          },
          { h: "What no check can see" },
          {
            list: [
              "A newer total that nobody handed over.",
              "Whether our server had accepted a total, unless its own register says so.",
              "Names. Stellar doesn't know them.",
              "Openings older than about seven days. Public servers forget them, so check within a week.",
            ],
          },
          "It can prove that somebody was underpaid. It can't bring the money back.",
        ],
      },
      {
        slug: "without-us",
        nav: "If we disappear",
        title: "If our server disappears",
        icon: "undo",
        lead: "Nobody should need us to get their own money. Here's what each person can do alone.",
        body: [
          {
            table: {
              head: ["Who", "What they need", "What they do"],
              rows: [
                [
                  "A guest",
                  "The wallet or passkey that paid",
                  `Ask for the budget on [/app/recover](/app/recover), wait ${LEDGERS} ledgers, about 12 hours, and take it`,
                ],
                [
                  "Anybody",
                  "The file of signed totals",
                  "Have the celebrant paid with `pnpm pay-celebrant`",
                ],
              ],
            },
          },
          {
            name: "Terminal",
            code: "cat signed-totals.json | pnpm pay-celebrant          # only checks the file\ncat signed-totals.json | pnpm pay-celebrant --send   # pays the celebrant",
          },
          "The file holds no key. Whoever has it can have the celebrant paid, and can't send the money anywhere else.",
          { h: "We waited out the real 12 hours" },
          "Three budgets were taken back on testnet by their guest's wallet alone, with the full wait. [The transactions are in the evidence](/evidence).",
          {
            note: "warning",
            title: "Money with no way out",
            text: `A lost passkey, a lost wallet, or a celebrant's account that can never hold the dollar again: nobody can fix those, and that includes us. [Every case is listed](${file("docs/recovery.md")}).`,
          },
        ],
      },
    ],
  },
  {
    title: "Build with it",
    pages: [
      {
        slug: "run-it-yourself",
        nav: "Run it yourself",
        title: "Run your own Largesse",
        icon: "terminal",
        lead: "The site runs on your computer in a few minutes. A party server of your own needs testnet accounts, and one script makes them.",
        body: [
          {
            note: "info",
            title: "What you need",
            text: "Node 22.13 or later and pnpm 11. For your own server also the Stellar CLI, version 30. Rust is only for changing the contracts.",
          },
          { h: "A whole party in the terminal" },
          "This plays a party on the live server and prints every transaction.",
          {
            name: "Terminal",
            code: `git clone ${SOURCE_URL}.git\ncd largesse\npnpm install\npnpm demo`,
          },
          { h: "Your own server" },
          {
            steps: [
              {
                title: "Make the accounts",
                text: "The script issues a test dollar of your own and fills the accounts the server uses. It takes about two minutes, and running it again only does what's missing.",
                code: "pnpm --filter @largesse/core build\nstellar keys generate largesse-deployer --network testnet --fund\nstellar keys generate largesse-issuer\nstellar keys generate largesse-recipient\npnpm --filter @largesse/scripts exec tsx relay-accounts.ts",
              },
              {
                title: "Write the settings",
                text: "Git ignores `.env`. Keep it that way.",
                code: "pnpm --silent --filter @largesse/scripts exec tsx relay-accounts.ts --env > .env\necho 'RELAY_DATABASE_PATH=party.db' >> .env\necho 'RELAY_ALLOWED_ORIGINS=http://localhost:3000' >> .env",
              },
              {
                title: "Tell the site about your dollar",
                text: `Put your token, issuer and test celebrant into [\`network.ts\`](${file("apps/web/lib/network.ts")}). Your server shows all three at \`/network\`.`,
              },
              {
                title: "Start both",
                text: "Each in a terminal of its own. The site opens on `http://localhost:3000`.",
                code: "pnpm --filter @largesse/relay dev\npnpm --filter @largesse/web dev",
              },
            ],
          },
          {
            note: "warning",
            title: "One server for each set of accounts",
            text: "Two servers with the same accounts reject each other's transactions. The server also refuses to start for any network but testnet.",
          },
          `Putting it on a host, and every setting, is in [the deployment guide](${file("docs/deployment.md")}).`,
        ],
      },
      {
        slug: "server-api",
        nav: "Server API",
        title: "Server API",
        icon: "server",
        lead: "Plain JSON over HTTP. Amounts are text, in the dollar's smallest unit: `50000000` is $5.",
        body: [
          {
            name: "Try it",
            code: "curl https://relay-production-e4fe647a.up.railway.app/parties/JT8PJQ",
          },
          {
            note: "info",
            title: "Browsers from other sites",
            text: "The live server only answers web pages on this site. Scripts and `curl` can read from it. To build an app on it, [run your own](/docs/run-it-yourself).",
          },
          { h: "Reading" },
          {
            table: {
              head: ["Request", "What you get"],
              rows: [
                ["`GET /parties/:code`", "The party: names, guests, totals, status and settlement"],
                ["`GET /parties/:code/totals`", "Every guest's signed total. Host only"],
                [
                  "`GET /accounts/:address`",
                  "Whether an account can hold the dollar, and what it has",
                ],
                ["`GET /network`", "The network, the dollar and the contract code in use"],
                ["`GET /allowances`", "How much free test money is left for today"],
                ["`GET /health`", "Whether the server is up"],
              ],
            },
          },
          { h: "Hosting" },
          "The host's key is 32 random bytes in hex, made by the host. Send it as `Authorization: Bearer <key>`. The server keeps only its hash.",
          {
            table: {
              head: ["Request", "Body", "What it does"],
              rows: [
                [
                  "`POST /parties`",
                  "`name`, `celebrantName`, `celebrantAddress`, `hostName`, `date` or null, `token`",
                  "Makes a party. Answers with its `code`",
                ],
                [
                  "`POST /parties/:code`",
                  "`do`: `pause`, `resume`, `end` or `retry`",
                  "Runs the party. Host only",
                ],
                [
                  "`POST /parties/:code/guests/:id`",
                  "`hidden`: true or false",
                  "Hides or shows a name. Host only",
                ],
              ],
            },
          },
          { h: "Joining" },
          {
            table: {
              head: ["Request", "What it does"],
              rows: [
                [
                  "`POST /parties/:code/places`",
                  "Keeps a place for about eight minutes, before anybody pays",
                ],
                [
                  "`POST /parties/:code/places/:channel`",
                  "Says the payment is about to go out, or gives the place back",
                ],
                [
                  "`POST /parties/:code/budgets`",
                  "Opens a budget a passkey approved, and pays the fee",
                ],
                ["`POST /parties/:code/guests`", "Joins with a budget that's open on the ledger"],
              ],
            },
          },
          "A guest proves a budget is theirs by signing a total of zero with its key. The exact fields are in [`wire.ts`](" +
            file("packages/core/src/wire.ts") +
            ").",
          { h: "When it says no" },
          'Every refusal is `{ "error": "<reason>" }`. A `429` says how many seconds to wait in `Retry-After`.',
          {
            table: {
              head: ["Status", "Reasons"],
              rows: [
                ["`400`", "`input`, `address`, `receive`, `budget`, `signature`"],
                ["`403`", "`host`, `origin`"],
                ["`404`", "`missing`"],
                ["`409`", "`closed`, `full`, `place`, `pending`"],
                ["`429`", "`slow`"],
                ["`502`, `503`", "`network`, `busy`"],
              ],
            },
          },
          `[Every limit](${file("docs/security.md")}#endpoints) is written down with the code. Please don't load test the live server.`,
        ],
      },
      {
        slug: "live-connection",
        nav: "Live connection",
        title: "The live connection",
        icon: "radio",
        lead: "One WebSocket carries the whole party: notes go in, and everybody's notes come out.",
        body: [
          { name: "Address", code: "wss://<server>/parties/<code>/live" },
          "The first message is the whole party. After that only what changes is sent.",
          { h: "What you send" },
          {
            name: "A note",
            code: `{\n  "t": "spray",\n  "channel": "C...",\n  "note": 5,\n  "total": "50000000",\n  "signature": "<64 bytes in hex>"\n}`,
          },
          `\`note\` is one of ${NOTES.join(", ")}. \`total\` is the new running total, and it's what the signature covers. \`{"t": "seat"}\` says which budget this phone sprays from, and \`{"t": "host"}\` asks for the host's view.`,
          { h: "What you hear" },
          {
            table: {
              head: ["`t`", "Meaning"],
              rows: [
                ["`party`", "Everything about the party"],
                ["`spray`", "Somebody's note landed"],
                ["`guest`", "A guest joined or changed"],
                ["`state`", "Paused, settling, settled"],
                ["`ack`", "Your note is on disk"],
                [
                  "`refused`",
                  "Your note wasn't accepted, with the reason and the last total that was",
                ],
                ["`seated`", "Your last accepted total, with your own signature on it"],
                ["`here`", "Whose phones are connected. Host only"],
                ["`beat`", `A sign of life, about every ${BEAT_SECONDS} seconds`],
              ],
            },
          },
          { h: "When a note is refused" },
          "`base` and `slow` are worth sending again. `paused` means wait. `over`, `budget`, `signature` and `unknown` won't change by trying.",
          {
            note: "warning",
            title: "Never sign on top of a total you didn't sign",
            text: "If the server claims more than your phone has signed, stop. Signing the next note on top would agree to money you never sprayed.",
          },
        ],
      },
      {
        slug: "contracts",
        nav: "Contracts",
        title: "The two contracts",
        icon: "contract",
        lead: "One holds a guest's budget. The other pays the celebrant. Neither has an owner, an administrator or an upgrade.",
        body: [
          { h: "The party contract" },
          "Ours, in Rust with the Soroban SDK. The celebrant, the dollar, the settler and the budget code it accepts are fixed when it's made.",
          {
            table: {
              head: ["Call", "Who may", "What it does"],
              rows: [
                [
                  "`settle_all(items)`",
                  "Anybody",
                  "Pays the celebrant what each signed total is worth. Budgets stay open",
                ],
                ["`close_all(items)`", "The settler", "Pays the rest and refunds each guest"],
                ["`pay_out()`", "Anybody", "Sends whatever the party holds to the celebrant"],
                ["`config()`", "Anybody", "Shows who gets paid, and the rest of what's fixed"],
              ],
            },
          },
          "An item is a budget's address, an amount and a signature. A bad item is skipped and named in an event. The rest of the batch goes through.",
          {
            note: "info",
            title: "Why only the settler may close",
            text: "Closing is final. If anybody could do it, a guest who sprayed $100 could close with their own first $1.",
          },
          { h: "The budget contract" },
          `Stellar's experimental [one-way channel](https://github.com/stellar-experimental/one-way-channel), copied without edits. It names the guest, the party, the key that signs notes and a wait of ${LEDGERS} ledgers.`,
          {
            table: {
              head: ["Call", "What it does"],
              rows: [
                ["`settle(amount, sig)`", "Pays the difference up to a signed total"],
                ["`close(amount, sig)`", "Pays it and refunds the rest"],
                ["`close_start()`", "The guest asks for the money back, and the wait begins"],
                ["`refund()`", "After the wait, returns what's left to the guest"],
              ],
            },
          },
          { h: "On testnet" },
          {
            table: {
              head: ["What", "Where"],
              rows: [
                ["The test dollar", `\`${NETWORK.token}\``],
                ["Budget code", `\`${NETWORK.channelWasm}\``],
              ],
            },
          },
          {
            note: "warning",
            title: "Not audited",
            text: "Nobody outside this project has audited either of them. Don't put real money in.",
          },
        ],
      },
      {
        slug: "numbers",
        nav: "Limits in numbers",
        title: "Limits in numbers",
        icon: "info",
        lead: "What one party, one guest and one server can take.",
        body: [
          {
            table: {
              head: ["What", "Limit"],
              rows: [
                ["Guests at a party", String(MAX_GUESTS)],
                ["A budget", "$1 to $1,000, whole dollars"],
                ["Notes", NOTES.map((note) => `$${note}`).join(", ")],
                ["Party code", `${CODE_LENGTH} letters and numbers, without 0, O, 1, I and L`],
                ["Budgets in one settlement", String(BATCH_SIZE)],
                ["Waiting to take a budget back alone", `${LEDGERS} ledgers, about 12 hours`],
                ["Notes from one budget", "30 at once, then 15 a second"],
                ["A party without notes", "Ends by itself after three days"],
                ["A place while somebody pays", "About eight minutes"],
              ],
            },
          },
          { h: "How fast it was" },
          "On testnet a note was accepted in 217 ms in the middle case and 451 ms for the slowest 5 in 100, with 20 guests spraying at once from one laptop. Parties of 2 to 20 guests settled in 1.6 to 13.2 seconds. [How we measured](/evidence).",
          "How many notes a second the live server can take hasn't been measured.",
        ],
      },
    ],
  },
];
