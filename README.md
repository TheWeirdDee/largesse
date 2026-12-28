# Largesse

**Spray dollars at a party in Nigeria from anywhere, and settle when the party ends.**

[![The front page of Largesse](docs/images/front.webp)](https://web-production-d32b1011.up.railway.app)

- **Live:** https://web-production-d32b1011.up.railway.app
- **Try it in two minutes:** [/demo](https://web-production-d32b1011.up.railway.app/demo). No wallet, no
  sign-up. You play two guests and the host, and every transaction is real, on Stellar testnet.
- **See what we ran:** [/evidence](https://web-production-d32b1011.up.railway.app/evidence), failures included.

Built for Stellar Hacks: Full Orbit. It runs on Stellar testnet with a test dollar. No real money moves.

**On this page:** [The problem](#the-problem) · [Try it](#try-it) · [Why Stellar](#why-stellar) ·
[What's new](#whats-new) · [Architecture](#architecture) · [Passkeys](#no-wallet-a-passkey) ·
[Check it yourself](#check-it-yourself) · [Evidence](#evidence) · [Run it](#run-it) ·
[What you have to trust](#what-you-have-to-trust) · [Limits](#limits) · [What's next](#what-could-come-next)

## The problem

At a Nigerian party you don't hand over an envelope. You dance up to the person being celebrated and put
money on them, note by note, while the band sings your name. If you live abroad, that turns into a bank
transfer nobody sees.

With Largesse a guest sets a budget once, then flicks notes on a phone. Each one falls on the big screen in
the hall with the guest's name on it. When the host ends the party, the celebrant is paid what was sprayed and
every guest gets the rest of their budget back.

**Who it's for**

- **The guest abroad**, who can't make it home on Saturday. They approve one budget, with a Stellar wallet or
  with a face or a finger. After that there is no fee, no wait and no pop-up per note.
- **The host and the MC**, who need a hall screen that runs in any browser, one code to share, and a
  register afterwards of who sprayed what.
- **The celebrant**, who needs a Stellar account that can hold the dollar, or a passkey, and nothing else.

![The hall screen while two guests spray](docs/images/hall.webp)

## Try it

1. Open [/demo](https://web-production-d32b1011.up.railway.app/demo) and start a party. It takes a few seconds,
   because it makes a real contract.
2. Flick or tap a note. It falls on the hall screen on the same page. A $100 note asks for a second tap.
3. Change to the other guest and spray some more.
4. End the party. In a few seconds it's settled.
5. Open the register. It links to every budget and to the settlement on Stellar.

![An invitation, the spraying screen and the receipt on a phone](docs/images/phones.webp)

These are pictures of a party on testnet, [BY59XG](https://web-production-d32b1011.up.railway.app/r/BY59XG), with an
emulated phone. To hold a party of your own, use
[/host](https://web-production-d32b1011.up.railway.app/host). [How it works](https://web-production-d32b1011.up.railway.app/how)
explains the rest without technical words.

## Why Stellar

A normal app could draw the same notes. It would have to hold everybody's money first. Largesse needed three
things at once: notes that cost nothing, a budget no company holds, and a result strangers can check.

| What we use | What it does here | Where it stops |
|---|---|---|
| [One-way payment channels](https://github.com/stellar-experimental/one-way-channel) | One deposit, then a signature per note, then one settlement | An experimental contract by Stellar's own developers. We use it unchanged. Not audited |
| Contract accounts with passkeys | A guest or a celebrant starts with a face or a finger | Works on this website only. Not tried on a real phone yet |
| Fees paid by somebody else | A passkey guest needs no lumens | It costs us only test money today |
| One transaction for many guests | 12 budgets closed, the celebrant paid and everybody's change returned | 13 fit in our tests and 14 didn't. More guests take more transactions |
| A public ledger | [A script](#check-it-yourself) checks a party without asking us | It shows an underpayment. It can't undo one |

As ordinary payments, fifty notes would be fifty approvals, fifty fees and a wait of about five seconds for each.
Here they are one approval and one deposit.

## What's new

Payment channels, passkeys and sponsored fees existed before us. What we added:

- **A channel for a crowd.** Channels usually join two people. Here many guests share one celebrant, and
  [a contract that can only pay the celebrant](contracts/party/src/lib.rs) collects from all of them at once.
- **The gesture is the payment.** A flick makes a signature the guest's budget has to honour. No form follows.
- **Going home with change.** You bring $100 and spray $65. The $35 comes back by itself.
- **A receipt you don't have to believe.** Each phone keeps the last total it signed, and anybody can hold the
  party against it.

## Architecture

[![The architecture, step by step](docs/images/architecture.webp)](https://web-production-d32b1011.up.railway.app/#under-the-hood)

[Play it on the site](https://web-production-d32b1011.up.railway.app/#under-the-hood), one step at a time, or read it here:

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

### From the first note to the last dollar

1. **One deposit.** The guest's wallet or passkey makes a channel contract and pays the budget into it. The
   channel names the browser's signing key, the party as recipient, the guest as funder, and a waiting period of
   8,640 ledgers, about 12 hours.
2. **Many signatures.** Each flick signs a new running total: $5, then $25, then $26. The server checks the
   signature, writes it down, acknowledges it and shows it in the hall. Nothing touches the network.
3. **One settlement.** When the host ends the party, the last total of every guest goes to the party contract, 12
   guests to a transaction. It closes each channel, passes the money to the celebrant, and each channel
   refunds its guest in the same transaction.
4. **A way out.** If our server disappears, the guest asks the budget for the money and gets it after the waiting period.
   [/recover](https://web-production-d32b1011.up.railway.app/recover) does this without our server.

A party counts as settled only when a reading of the ledger shows every budget empty and nothing left in the party
contract. If a refund or the payout bounces, the party stays open and says who is still owed what.
[Every way money can get stuck](docs/recovery.md), and the way out of it, is listed.

| Contract call | Who may call | What it does |
|---|---|---|
| `settle_all` | Anyone, any time | Pays the celebrant what each signed total is worth. Channels stay open |
| `close_all` | The settler only | Pays the rest and refunds each guest |
| `pay_out` | Anyone | Sends whatever the party holds to the celebrant |

## No wallet? A passkey

A guest without a wallet taps "New passkey", confirms with a face or a finger, and taps once more to fund a budget.
**Two taps and two confirms**, and no extension, recovery phrase, network setting or lumens. With a new wallet
it's three of each, after installing it.

- The passkey owns a small contract on Stellar, and that contract is the account. The account code comes from
  Stellar's [Smart Account Kit](https://github.com/stellar/smart-account-kit).
- **Our server pays the fees and can't change what was approved.** The browser builds the approval itself: this
  deposit, this party, this key, this wait. The server can only send it or refuse. It won't sponsor anything
  else, and there are [daily limits](docs/security.md#money-the-server-can-spend).
- Wallets work as before: Freighter, Albedo and xBull.

It's an experiment. [What was tried on testnet, who pays, and what a passkey can't do](docs/passkeys.md).

## Check it yourself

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

## Evidence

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
| A party settles | 1.6 to 13.2 s | 15 parties of 2 to 20 guests. Most of it is waiting for a ledger to close ([figures](docs/evidence/settle-times.json)) |
| The hall screen | 60 frames per second | 12 guests spraying together at 1920 by 1080 |
| Pages on a slow phone | First text after 2.0 to 2.5 s, the largest part after 2.1 to 4.6 s | Processor at half speed, 1.6 Mbps, 150 ms delay ([figures](docs/evidence/web-speed.json)) |

**Tests.** They aren't added up, because they don't prove the same thing.

| Where | What | Tests |
|---|---|---|
| One computer, pretend ledger | Contracts 49, server 211, shared code 107, web app 165 | 532 |
| One computer, real browsers, pretend ledger | Bounced refunds, lost connections, interrupted funding, passkeys, keyboard, reduced motion | 69 |
| The deployed site, real browsers, testnet | Whole parties and recovery 5, funding 4, setting up a wallet 15, passkeys 2, every page 18 | 44 |
| The deployed server, testnet | Attempts to cheat | 48 |
| A real phone | [One party](docs/device-checklist.md#what-people-have-found-so-far) by the project's owner, on an iPhone over mobile data with the xBull wallet, down to the refund | 1 party |

[What was broken and got fixed](docs/completion-checklist.md) along the way is written down too.

## Run it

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
| [`apps/web`](apps/web) | The site: landing page, guest, host, hall, demo, register, evidence, recovery |
| [`apps/relay`](apps/relay) | The party server and settlement worker |
| [`packages/core`](packages/core) | Money, signed totals, ledger reading and message types |
| [`contracts`](contracts) | Both contracts, their hashes, and how to build the same files |
| [`scripts`](scripts) | Headless parties, attempts to cheat, and the evidence they record |
| [`docs`](docs) | [Security](docs/security.md), [recovery](docs/recovery.md), [checking a party](docs/verification.md), [passkeys](docs/passkeys.md), [deployment](docs/deployment.md), [real phones](docs/device-checklist.md) |

[AGENTS.md](AGENTS.md) has the conventions for changing the code.

## What you have to trust

**Nobody can redirect the money.** A channel pays the party contract or refunds its guest. The party contract pays
the celebrant. Neither knows another address, and the server can't change either.

**Nobody can take more than a guest signed for.** The channel checks the guest's signature, and refuses anything
above the deposit.

**The server can underpay the celebrant.** This is the one thing you trust it with. Every older total a guest signed stays
valid, and closing a channel is final. A dishonest or broken server could close with an old total. The celebrant
would get less than was sprayed, and the difference would go back to the guest, never to the server. That is why
only the settler may close: otherwise a guest who sprayed $100 could close with their own first $1.

So Largesse isn't trustless. And taking a budget back protects the guest, not the gift: if the server disappears
and nobody kept the last signed totals, the celebrant doesn't get what wasn't collected yet.

What limits this: the server writes every note to disk before acknowledging it and settles from those same rows,
the guest's browser keeps its last signed total, and the register shows the total accepted at the party next to what
Stellar confirmed. [Who may do what, and every limit](docs/security.md).

## Limits

- Testnet only, with a dollar issued by this project. It has no value.
- Neither contract has been audited. A clean code scanner and package check aren't an audit.
- Guests' names come from the server. The network doesn't know them.
- The key that signs notes lives in the browser's storage. Losing it stops the spraying, not the refund.
- Passkeys are experimental. Losing one loses the account. [All of its limits](docs/passkeys.md#what-it-cant-do).
- One real phone has held a party, with an earlier version. Android and passkeys on a phone are untested.
- Up to 240 guests at a party. How many notes a second the deployed server can take hasn't been measured. The
  [crowd test](docs/evidence/crowd.json) ran on a laptop with a pretend ledger.
- One party server, on one machine, with [no automatic backup](docs/security.md#backups). If it goes down
  mid-party, phones keep their notes and send them when it is back.
- A budget is archived by Stellar after about seven days. It should come back by itself when it is used, which has
  only been [simulated](docs/recovery.md#archived-contracts).
- Taking a budget back after the full 12 hours is [being tried now](docs/recovery.md#the-12-hour-wait). Shorter waits
  have worked.
- A guest can't top up a budget yet.

## What could come next

Largesse is a prototype. It has no customers and earns nothing. It could charge a host for the night, as the hall
and the band do, sell a hall screen in the family's colours, and reach parties through the planners and MCs who already sell
the evening.

Real money would first need ways to pay in from a card abroad and pay out to a bank in Nigeria, a dollar people can really
buy and sell, licences and identity checks in each country, an audit of both contracts, and somebody to
pay the fees testnet gives away. After that: topping up a budget, more than one server, and recovery for a lost
passkey.

## Licence and credits

Largesse is under the [MIT licence](LICENSE), except for three things that came from others:

- The channel contract is [stellar-experimental/one-way-channel](https://github.com/stellar-experimental/one-way-channel)
  at commit `25dea1b`. It is copied without edits and stays under [Apache-2.0](contracts/channel/LICENSE).
- The photographs are from Wikimedia Commons and stay under CC BY-SA 4.0, our edits of them included.
  [Each one is credited](docs/photo-credits.md). The people in them aren't Largesse customers.
- The music on the hall screen joins two recordings from Nigeria, also from Wikimedia Commons and under
  CC BY-SA 4.0: a live band at a traditional marriage in Imo State, and a talking drum.
  [Both are credited](docs/photo-credits.md#music).

Passkey accounts run contract code of Stellar's Smart Account Kit that was already on testnet. None of it is copied here.
The banknotes, the textures and the rustle of a note were made for this project.
