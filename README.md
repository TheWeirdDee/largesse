# Largesse

**Spray dollars at a party in Nigeria from anywhere, and settle when the party ends.**

[![The front page of Largesse](docs/images/front.webp)](https://web-production-d32b1011.up.railway.app)

- **Live:** https://web-production-d32b1011.up.railway.app
- **Try it in two minutes:** [/app/demo](https://web-production-d32b1011.up.railway.app/app/demo). No wallet, no
  sign-up. You play two guests and the host, and every transaction is real, on Stellar testnet.
- **Read the docs:** [/docs](https://web-production-d32b1011.up.railway.app/docs). A guide for guests, hosts and celebrants, and a tab for
  developers.
- **See what we ran:** [/evidence](https://web-production-d32b1011.up.railway.app/evidence), failures included.

Built for Stellar Hacks: Full Orbit. It runs on Stellar testnet with a test dollar. No real money moves.

**On this page:** [Problem](#problem-statement) · [Who it is for](#who-largesse-is-for) · [Why Stellar](#why-stellar) ·
[Innovation](#innovation) · [Product](#product-experience) · [Passkeys](#passkey-smart-accounts) ·
[Sponsored transactions](#sponsored-transactions) · [Payment channels](#payment-channels) · [Architecture](#interactive-architecture) ·
[Settlement and refunds](#settlement-and-refunds) · [Checking a party](#independent-verification) · [Recovery](#recovery) ·
[Evidence](#testnet-evidence) · [Real phone](#physical-device-testing) · [Business](#commercial-potential) ·
[Install](#installation-and-deployment) · [Trust](#security-assumptions) · [Limits](#known-limits) · [Licence](#licence-and-attribution)

## Problem statement

Spraying is an old and living custom at Nigerian weddings, birthdays and naming days. You don't hand over an envelope. You
dance up to the person being celebrated and put money on them, note by note, while the band sings your name and
everybody watches.

**If you live abroad, you miss it.** You can send money home, and that was never the hard part. A bank transfer
arrives as an alert on a phone, maybe on Monday. Nobody in the hall saw it, the MC didn't call your name, and the
person you love didn't dance to it. The money gets there. You don't.

With Largesse a guest sets a budget once, then flicks notes on a phone. Each one falls on the big screen in the hall with
the guest's name on it, while the song is still playing. When the host ends the party, the celebrant is paid what was
sprayed, and every guest gets the rest of their budget back.

![The hall screen while two guests spray](docs/images/hall.webp)

## Who Largesse is for

| | What they need | What they get |
|---|---|---|
| **The guest abroad** | To be there on Saturday without the flight | One budget, approved with a Stellar wallet or with a face or a finger. After that no fee, no wait and no pop-up per note |
| **The host**, usually family or friends who hold the party | Something that works on the night | One code to share, a hall screen that runs in any browser, and a register afterwards of who sprayed what |
| **The MC** | Names to call | Each name and note, large enough to read from the stage |
| **The celebrant** | To do nothing | An account that is fixed before the first note, and is paid when the host ends the party |
| **The event planner** | Something new to offer | One more line on the list they already sell, next to the band and the canopies |

A party needs one host, one screen and one guest who can't come. Nobody has to know what Stellar is.

## Why Stellar

A normal app could draw the same notes. It would have to hold everybody's money first. Largesse needed three
things at once: notes that cost nothing, a budget no company holds, and a result strangers can check.

| What we use | What it does here | Where it stops |
|---|---|---|
| [One-way payment channels](https://github.com/stellar-experimental/one-way-channel) | One deposit, then a signature per note, then one settlement | An experimental contract by Stellar's own developers. We use it unchanged. Not audited |
| Contract accounts with passkeys | A guest or a celebrant starts with a face or a finger | Works on this website only. Not tried on a real phone yet |
| Fees paid by somebody else | A passkey guest needs no lumens | It costs us only test money today |
| One transaction for many guests | 12 budgets closed, the celebrant paid and everybody's change returned | 13 fit in our tests and 14 didn't. More guests take more transactions |
| A public ledger | [A script](#independent-verification) checks a party without asking us | It shows when less was collected than a guest signed for. It can't undo that, or prove that our server had accepted the rest |

## Innovation

Payment channels, passkeys and sponsored fees existed before us. What we added:

- **A channel for a crowd.** Channels usually join two people. Here many guests share one celebrant, and
  [a contract that can only pay the celebrant](contracts/party/src/lib.rs) collects from all of them at once.
- **The gesture is the payment.** A flick makes a signature the guest's budget has to honour. No form follows.
- **Going home with change.** You bring $100 and spray $65. The $35 comes back by itself.
- **A receipt you don't have to believe.** Each phone keeps the last total it signed, and anybody can hold the
  party against it.

## Product experience

**Try it in two minutes, without a wallet:**

1. Open [/app/demo](https://web-production-d32b1011.up.railway.app/app/demo) and start a party. It takes a few seconds,
   because it makes a real contract.
2. Flick or tap a note. It falls on the hall screen on the same page. A $100 note asks for a second tap.
3. Change to the other guest and spray some more.
4. End the party. In a few seconds it's settled.
5. Open the register. It links to every budget and to the settlement on Stellar.

A party of your own goes like this: the host makes it at [/app/host](https://web-production-d32b1011.up.railway.app/app/host) and gets a code, an invitation and a hall
screen. Guests open the invitation, type a name and fund a budget. They spray, with the same live hall above their notes: the total,
who sprayed last, and their own notes landing. It opens to the whole screen, with sound for those who want it. The host ends the party, and everybody
sees what was paid and what came back.

![An invitation, the spraying screen and the receipt on a phone](docs/images/phones.webp)

These are pictures of a party on testnet, [3FCPXG](https://web-production-d32b1011.up.railway.app/app/r/3FCPXG), with an
emulated phone. [How it works](https://web-production-d32b1011.up.railway.app/how)
explains the rest without technical words.

## Passkey smart accounts

A guest without a wallet taps "New passkey", confirms with a face or a finger, and taps once more to fund a budget.
**Two taps and two confirms**, and no extension, recovery phrase, network setting or lumens. With a new wallet
it's three of each, after installing it.

- **The account is a contract.** It obeys that passkey and nothing else. Its code comes from Stellar's
  [Smart Account Kit](https://github.com/stellar/smart-account-kit).
- **The browser builds what is approved**: this deposit, this party, this key, this wait. It never signs something
  a server sends.
- **The browser checks whose account it is.** Our server opens the account, so it could have kept a key to it. Before any
  money goes in, every time, the page reads the account from Stellar and stops unless the passkey is the only key.
- **Losing the passkey loses the account.** There is no second key and no recovery phrase. Passkeys in an Apple or Google
  account come back with that account. One that lived only on the lost device is gone, and so is the money in its account. That is why
  [/app/recover](https://web-production-d32b1011.up.railway.app/app/recover) offers to move it to a wallet.

Freighter, Albedo and xBull work as well. Passkeys are an experiment, and they haven't been tried on a real phone.
[What was tried on testnet, and what a passkey can't do](docs/passkeys.md).

## Sponsored transactions

For a passkey guest **our server pays the fees, and can't change what was approved**. It opens the account and the budget. The
passkey's approval covers the amount, the party, the spraying key, the wait, the network and about three minutes, so the server can only
send it as it is, or refuse. A guest with a wallet pays their own small fee.

It won't sponsor anything else, and there are [daily limits](docs/security.md#money-the-server-can-spend). Today it costs
us only test money. With real money the party would have to pay for it.

## Payment channels

Each guest has a [one-way payment channel](https://github.com/stellar-experimental/one-way-channel) of their own. This is
what makes a note free:

1. **One deposit.** The guest's wallet or passkey makes the channel contract and pays the budget into it. The channel
   names the browser's signing key, the party as recipient, the guest as funder, and a waiting period of 8,640
   ledgers, about 12 hours.
2. **Many signatures.** Each flick signs a new running total: $5, then $25, then $26. The server checks the
   signature, writes it down, acknowledges it and shows it in the hall. Nothing touches the network.
3. **One settlement.** Only the last total counts, however many notes there were.

As ordinary payments, fifty notes would be fifty approvals, fifty fees and a wait of about five seconds for each.
Here they are one approval and one deposit.

## Interactive architecture

[![The architecture, step by step](docs/images/architecture.webp)](https://web-production-d32b1011.up.railway.app/under-the-hood)

[Play it on the site](https://web-production-d32b1011.up.railway.app/under-the-hood), one step at a time, or read it here:

```
 guest's phone                 party server                    Stellar testnet
 wallet or passkey: opens budget ────────────────────────────▶ channel contract, one per guest
 browser key: signs totals ──▶ checks, stores, acknowledges
 hall screen, host console ◀── every note, live
                               last totals, 12 at a time ────▶ party contract ──▶ celebrant
 the same: takes the rest back ──────────────────────────────▶ channel contract ──▶ guest
```

- **Web app.** The key that signs notes is made in the browser and stays there.
- **Party server.** It reads each budget's full state from the ledger before letting a guest in, and stores a
  note on disk before acknowledging it.
- **Settlement worker**, inside the same server. A batch is stored with its hash before it is sent, so a restart
  follows the old transaction and never sends a second one for the same guest too early.
- **Party contract.** The celebrant, token, settler and channel code are fixed when it is made. There is no
  administrator and no upgrade.

## Settlement and refunds

When the host ends the party, the last total of every guest goes to the party contract, 12 guests to a transaction. It
closes each channel, passes the money to the celebrant, and each channel refunds its guest in the same transaction.

A party counts as settled only when a reading of the ledger shows every budget empty and nothing left in the party
contract. If a refund or the payout bounces, the party stays open and says who is still owed what.

| Contract call | Who may call | What it does |
|---|---|---|
| `settle_all` | Anyone, any time | Pays the celebrant what each signed total is worth. Channels stay open |
| `close_all` | The settler only | Pays the rest and refunds each guest |
| `pay_out` | Anyone | Sends whatever the party holds to the celebrant |

## Independent verification

```sh
cat docs/evidence/totals/passkeys-host.json | pnpm verify-party --code JT8PJQ
```

This takes the totals the guests signed and what public Stellar servers say, and works out whether everybody got what
they should. It needs no key and trusts our server with nothing. A guest can check their own total alone.

| Ends with | Meaning |
|---|---|
| 0 | Verified |
| 1 | Something is wrong: an old total was used, a signature changed, a guest left out, a register that disagrees |
| 2 | Nothing wrong, but not everything could be proven. You get this without the signed totals |
| 3 | It couldn't check, for example because Stellar didn't answer |

We closed a throwaway party with an old total on purpose, and it named the missing $12.
[How it works, and what no check can see](docs/verification.md).

![The register of a settled party](docs/images/register.webp)

## Recovery

If our server disappears, a guest doesn't need us. On [/app/recover](https://web-production-d32b1011.up.railway.app/app/recover) their own wallet or passkey asks the
budget for the money, and gets it after about 12 hours. That page talks to Stellar directly. When a party
ends normally there is no wait.

**The real 12 hours have been waited out.** Three budgets of $50 were taken back on 28 December 2026 by their guest's wallet alone.
Our server had no part in it, and never knew that party:

| What happened to the signed totals | To the celebrant | Back to the guest | Transaction |
|---|---|---|---|
| Nobody kept them | $0 | $50 | [7557dda8](https://stellar.expert/explorer/testnet/tx/7557dda8e6f93a2b733ba32aa9a9b8c0bdb058ea2a089720e19ee3e44a0115b9) |
| Handed in during the wait, $37 | $37 | $13 | [174ec822](https://stellar.expert/explorer/testnet/tx/174ec822a30495a4fa97c13dea3215c014890b625546e08f11616ca08d5855ac) |
| Handed in after the wait, $20 | $20 | $30 | [faa5506c](https://stellar.expert/explorer/testnet/tx/faa5506c6eedcc61fa710ad5113ae995ff5fc6b1170f20d55844a11170c71cf3) |

On the site itself it was tried with a waiting period of a minute and every request to our server blocked.

Taking a budget back protects the guest and not the gift. What the celebrant hadn't been paid yet goes back too, unless
somebody kept the signed totals. [Every place money can get stuck](docs/recovery.md) is listed with its way out, and with
the four that have none.

## Testnet evidence

[**Every recorded party**](docs/evidence#parties) with its contract and the transactions that created, funded and settled
it. Some of them:

| Run on testnet | Result | Transactions |
|---|---|---|
| 20 guests with wallets of their own, spraying together, 172 notes | $1,174 paid in two transactions, 13.2 s | [28b55e24](https://stellar.expert/explorer/testnet/tx/28b55e2401959eb877387e3dd2591a7510210a6add3032a8e98629d7f7fb3f1b), [de451e58](https://stellar.expert/explorer/testnet/tx/de451e58d0e7fcbb7d6ef89f966046c810d3511a3562b2f1e4f33a4ebcbae1e9) |
| A passkey guest and a wallet guest, and a celebrant with only a passkey | $42 paid, $58 back, one transaction | [162e44d2](https://stellar.expert/explorer/testnet/tx/162e44d23037b801edb1486c9f6d1bf30901ca69e79868a9a4f4afb23e57a7c3) |
| The server is restarted in the middle of a party | No total lost, $249 paid | [ec427e09](https://stellar.expert/explorer/testnet/tx/ec427e09fa04c1d3e4368cc3f830129921d5133d0836cc61c8265309278ab7c9) |
| A refund and the payout both bounce | The party stays open with $36 and $185 waiting. Both arrive once the accounts can take them | [28f3e075](https://stellar.expert/explorer/testnet/tx/28f3e075fdb6b05b49ed501956eda65fef4cf04c3b63878ee38e76299e6b802e), [12b08d9d](https://stellar.expert/explorer/testnet/tx/12b08d9d4080e0be5fde23fe31be2e11bd951b4c09093d75b5c7728199518af5) |
| A guest pays the celebrant from the signed totals, without the server | $127 paid | [28df736d](https://stellar.expert/explorer/testnet/tx/28df736d49e7f4bbfba96e3ea3a33e37b781388a32ca56f50707d2003534857c) |
| 14 budgets in one settlement | Over the network's limit. Rejected whole, nothing moved | [2ee5d0ff](https://stellar.expert/explorer/testnet/tx/2ee5d0ff934644713c01ace73a2c7c7d6d94171a23167a0cdb04cbd8ceb75587) |
| A guest tries to close the party with an old total | Refused | [832dab5a](https://stellar.expert/explorer/testnet/tx/832dab5a6d67afb0f0fe227bd8e1295dc4869591676325ff0e42e749aeeda3cb) |

**Speed**

| What | Measured | How |
|---|---|---|
| A note is accepted | 217 ms median, 451 ms for the slowest 5 in 100 | 172 notes from 20 guests at once, from one laptop to a server in Amsterdam |
| A party settles | 1.6 to 13.2 s | 17 parties of 2 to 20 guests. Most of it is waiting for a ledger to close ([figures](docs/evidence/settle-times.json)) |
| The hall screen | 60 frames per second | 12 guests spraying together at 1920 by 1080 |
| Pages on a slow phone | First text after 1.9 to 2.3 s, the largest part after 2.3 to 4.3 s. From the menu to another page 0.6 to 1.3 s | Processor at half speed, 1.6 Mbps, 150 ms delay ([figures](docs/evidence/web-speed.json)) |

**Tests.** They aren't added up, because they don't prove the same thing.

| Where | What | Tests |
|---|---|---|
| One computer, pretend ledger | Contracts 49, server 233, shared code 122, web app 178 | 582 |
| One computer, real browsers, pretend ledger | Bounced refunds, lost connections, interrupted funding, the last place at a party, passkeys, the hall on a phone, scripts that aren't ours, the docs, the app, the music, keyboard, reduced motion | 117 |
| The deployed site, real browsers, testnet | Every page 26, a demo party, an offline phone and a wrong code 3, a party with wallets and one with only passkeys 2 | 31 |
| The same code on a [server of its own](docs/deployment.md), real browsers, testnet | Whole parties and recovery 5, funding 5, setting up a wallet 15, passkeys 2 | 27 |
| The deployed site in WebKit, the engine of Safari | Every page, a whole demo party, an offline phone and a wrong code | 29 |
| The deployed server, testnet | Attempts to cheat | 49 |
| A real phone | [One party](docs/device-checklist.md#what-people-have-found-so-far) by the project's owner, on an iPhone over mobile data with the xBull wallet, down to the refund | 1 party |

[What was broken and got fixed](docs/completion-checklist.md) along the way is written down too.

## Physical-device testing

The project's owner was a guest on **a real iPhone, in Safari, on mobile data, with the xBull wallet**, on the evening of
27 December 2026. They connected the wallet, funded a budget, flicked notes, went offline and came back. The money is on the
ledger:

| | Dollars | Transaction |
|---|---|---|
| Free test dollars received | 250 | [7332a377](https://stellar.expert/explorer/testnet/tx/7332a37741535121a17fa00492480e99984ee52825cdcba258ec65fa36325721) |
| Put into the budget | 20 | [25cd7c4a](https://stellar.expert/explorer/testnet/tx/25cd7c4a57dbba296a119dd4cc5ff155508ba8f2887ef81260d403d25b645842) |
| Sprayed, and paid to the celebrant | 17 | [87b34892](https://stellar.expert/explorer/testnet/tx/87b348928b5f76c8e066fa30cbc9923ae425257435af54b5a9b4c4b501b84891) |
| Refunded | 3 | The same transaction |
| **In the wallet afterwards** | **233** | |

So connecting a wallet, funding, spraying, going offline and the refund have worked on a real phone. That was the version
before passkeys. **Not tried on a real phone:** a passkey, the hall's music, and anything on Android. Everything else we call a
phone is a desktop browser pretending. [What happened, step by step, and what is left to try](docs/device-checklist.md).

## Commercial potential

Largesse is a prototype. It has no customers and earns nothing. This is how it could:

- **A price for the night.** The host pays, as for the hall, the band and the canopies.
- **Through event planners and MCs.** They already sell the evening and stand at the microphone. One of them can bring
  Largesse to many parties, for a share.
- **A better hall.** Screens in the family's colours, their own notes, photos and a film of the night.
- **An optional fee** on what is sprayed, shown before a guest funds a budget.

Real money would first need ways to pay in from a card abroad and pay out to a bank in Nigeria, a dollar people can
really buy and sell, licences and identity checks in each country, an audit of both contracts, and somebody to
pay the fees testnet gives away.

## Installation and deployment

You need Node 22.13 or later and pnpm 11. Rust is only for the contracts.

```sh
git clone https://github.com/TheWeirdDee/largesse.git
cd largesse
pnpm install
pnpm demo                     # a whole party on the live server, every transaction printed
pnpm build
pnpm --filter @largesse/web dev   # the site, on http://localhost:3000
```

The site looks for a party server on your computer. The server needs testnet accounts of its own, which one
command makes. [**Run your own server, or deploy both**](docs/deployment.md).

**Tests**

```sh
pnpm lint
pnpm typecheck
pnpm test                                    # server, shared code and web app
cargo test --locked                          # both contracts
pnpm --filter @largesse/web exec playwright install chromium
pnpm --filter @largesse/web e2e:simulated    # real browsers, pretend ledger
```

CI runs all of them on every push.

**Settings.** The names are in [`.env.example`](.env.example), and [what each one does](docs/deployment.md#the-variables)
is in the guide. The site needs two, when it's built: `NEXT_PUBLIC_RELAY_URL` and `NEXT_PUBLIC_SITE_URL`.
The server needs the network, the dollar, the hashes of both contracts, the secrets of its testnet accounts,
a database path and the sites that may use it. Real values never go into git.

**Built with**

| | |
|---|---|
| Contracts | Rust, Soroban SDK |
| Server | Node, Hono, WebSockets, SQLite |
| Web app | Next.js, React, Tailwind CSS, GSAP |
| Stellar | Stellar SDK, RPC, Horizon, passkey accounts, Freighter, Albedo and xBull |
| Checks | Vitest, Playwright, axe, Biome, SonarCloud |

| Path | What it is |
|---|---|
| [`apps/web`](apps/web) | The site: landing page, what is under the hood, guest, host, hall, demo, register, evidence, recovery |
| [`apps/relay`](apps/relay) | The party server and settlement worker |
| [`packages/core`](packages/core) | Money, signed totals, ledger reading and message types |
| [`contracts`](contracts) | Both contracts, their hashes, and how to build the same files |
| [`scripts`](scripts) | Headless parties, attempts to cheat, and the evidence they record |
| [`docs`](docs) | [Security](docs/security.md), [recovery](docs/recovery.md), [checking a party](docs/verification.md), [passkeys](docs/passkeys.md), [deployment](docs/deployment.md), [real phones](docs/device-checklist.md) |

[AGENTS.md](AGENTS.md) has the conventions for changing the code.

## Security assumptions

**Nobody can redirect the money.** A channel pays the party contract or refunds its guest. The party contract pays
the celebrant. Neither knows another address, and the server can't change either.

**Nobody can take more than a guest signed for.** The channel checks the guest's signature, and refuses anything
above the deposit.

**The server can underpay the celebrant.** This is the biggest thing you trust it with. Every older total a guest signed stays
valid, and closing a channel is final. A dishonest or broken server could close with an old total. The celebrant
would get less than was sprayed, and the difference would go back to the guest, never to the server. That is why
only the settler may close: otherwise a guest who sprayed $100 could close with their own first $1.

**You trust this website.** Signatures and approvals are made by the page it serves. A dishonest copy of the page could ask a
passkey for something else, and a passkey prompt shows only the website's name.

So Largesse isn't trustless. And taking a budget back protects the guest, not the gift: if the server disappears
and nobody kept the last signed totals, the celebrant doesn't get what wasn't collected yet.

What limits this: the server writes every note to disk before acknowledging it and settles from those same rows,
the guest's browser keeps its last signed total (which proves what the guest signed, not that the server took it in), and the register shows the total accepted at the party next to what
Stellar confirmed. [Who may do what, and every limit](docs/security.md).

## Known limits

- Testnet only, with a dollar issued by this project. It has no value.
- Neither contract has been audited. A clean code scanner and package check aren't an audit.
- Guests' names come from the server. The network doesn't know them.
- The key that signs notes lives in the browser's storage. Losing it stops the spraying, not the refund.
- Passkeys are experimental. Losing one loses the account. [All of its limits](docs/passkeys.md#what-it-cant-do).
- One real phone has held a party, with an earlier version. Android and passkeys on a phone are untested.
- Up to 240 guests at a party. The page keeps a place for a guest before it asks them to pay. Somebody who opens a budget without
  the page [may find the party full](docs/recovery.md#a-party-that-fills-up-or-ends-while-somebody-pays), and gets the money back after about 12 hours. How many notes a second the deployed server can take hasn't been measured. The
  [crowd test](docs/evidence/crowd.json) ran on a laptop with a pretend ledger.
- One party server, on one machine, with [no automatic backup](docs/security.md#backups). If it goes down
  mid-party, phones keep their notes and send them when it is back.
- A budget is archived by Stellar after about seven days. It should come back by itself when it is used, which has
  only been [simulated](docs/recovery.md#archived-contracts).
- The hall a guest sees is a drawing of the party: the notes, the names and the total, live. There is no picture or sound from the room itself.
- A guest can't top up a budget yet.

## Licence and attribution

Largesse is under the [MIT licence](LICENSE), except for three things that came from others:

- The channel contract is [stellar-experimental/one-way-channel](https://github.com/stellar-experimental/one-way-channel)
  at commit `25dea1b`. It is copied without edits and stays under [Apache-2.0](contracts/channel/LICENSE).
- The photographs are from Wikimedia Commons and stay under CC BY-SA 4.0, our edits of them included.
  [Each one is credited](docs/photo-credits.md). The people in them aren't Largesse customers.
- The music in the hall and the demo is a highlife love song written for Largesse, played by sampled instruments under the MIT
  licence. A host can play a song from their own device instead, and it stays there. [More about it](docs/photo-credits.md#music).

Passkey accounts run contract code of Stellar's Smart Account Kit that was already on testnet. None of it is copied here.
The banknotes, the textures and the rustle of a note were made for this project.
