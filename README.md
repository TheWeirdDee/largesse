# Largesse

**Spray dollars at a party in Nigeria from anywhere, and settle when the party ends.**

At a Nigerian party you don't hand over an envelope. You dance up to the person being celebrated and
put money on them, note by note, while the band sings your name. If you live abroad, that turns into
a bank transfer nobody sees.

With Largesse a guest sets a budget once, then flicks notes on a phone. Each one falls on the big
screen in the hall with the guest's name on it. When the host ends the party, the celebrant is paid
what was sprayed and every guest gets the rest of their budget back.

- **Live site:** https://web-production-d32b1011.up.railway.app
- **Try it in a minute:** [/demo](https://web-production-d32b1011.up.railway.app/demo). No wallet and
  no sign-up. You play two guests and the host, with real transactions on Stellar testnet.
- **What we ran:** [/evidence](https://web-production-d32b1011.up.railway.app/evidence), failures included.

Built for Stellar Hacks: Full Orbit. It runs on Stellar testnet with a test dollar. No real money
moves.

## Who it's for

- **The guest abroad**, who can't make it home on Saturday. They bring a Stellar wallet or make a passkey
  with a face or a finger, and approve one transaction. Then nothing gets in the way of the fun: no fee,
  no wait and no pop-up per note.
- **The host and the MC**, who need a hall screen that runs in any browser, one code to share, and a
  register afterwards of who sprayed what.
- **The celebrant**, who needs a Stellar account that can hold the dollar, or a passkey, and nothing else.

## Why payment channels

A guest might flick fifty notes in five minutes. As ordinary payments that is fifty fees, fifty
wallet approvals and a five second wait for each, and the moment is gone. A one-way payment channel
fits this ritual almost exactly: money only flows one way, the total only goes up, and the night has a
clear end.

1. **One deposit.** The guest's wallet deploys a channel contract and pays the budget into it. The
   channel names a commitment key made in the guest's browser, the party contract as recipient, the
   guest as funder, and a waiting period of 8,640 ledgers, about 12 hours.
2. **Many signatures.** Each flick signs a new running total: $5, then $25, then $26. The party server
   checks the signature, writes it to disk, acknowledges it and shows it in the hall. Nothing touches
   the network, so there is no fee.
3. **One settlement.** When the host ends the party, the server sends the last total of every guest to
   the party contract, 12 guests to a transaction. The contract closes each channel, passes the money
   to the celebrant, and each channel refunds its guest in the same transaction.
4. **A way out.** If the server disappears, the guest's own wallet starts the closing, waits out the
   period and takes back whatever wasn't paid. [/recover](https://web-production-d32b1011.up.railway.app/recover)
   does this without talking to our server. [Every way money can get stuck](docs/recovery.md), and the
   way out of it, is listed.

## Where to check each claim

| Criterion | Where to look |
|---|---|
| Working product | [/demo](https://web-production-d32b1011.up.railway.app/demo) from start to settlement. `pnpm demo` does it without a browser and prints every transaction. Whole parties on separate screens are tested in [`apps/web/e2e`](apps/web/e2e) |
| Innovation | Payment channels for a crowd: many guests, one celebrant, settled in batches by [a contract that can only pay the celebrant](contracts/party/src/lib.rs). Guest signatures constrain the amount that can be collected. The settlement relay is trusted to submit the latest accepted commitment |
| Market fit | The [front page](https://web-production-d32b1011.up.railway.app), the [invitation](apps/web/components/guest/invitation.tsx) and the [hall](apps/web/components/hall/hall-screen.tsx): a custom that already exists, for the people who miss it |
| No wallet needed | An invitation, two taps and two passkey confirms, and a guest is spraying. No extension, recovery phrase, network setting or lumens. [What was tried on testnet, and the limits](docs/passkeys.md). It's an experiment, and no real phone has tried it |
| Reliability | [17 defects found and fixed](docs/completion-checklist.md#found-and-fixed), 12 of them with a test that failed before the fix. [18 example signatures](packages/core/test/signatures.txt), one honest and 17 forged, get the same answer from our code and from the network's own check |
| Checkable without us | `pnpm verify-party` compares the totals guests signed with the ledger. A guest can save their own total and check it alone. It compares the register too, and names a budget settled with an old total, a changed signature or a guest left out. [How, and what no check can see](docs/verification.md) |
| Code quality | [`packages/core`](packages/core) checks its bytes against the contract, the [settler](apps/relay/src/settler.ts) survives being stopped at any line, and [CI](.github/workflows/ci.yml) runs on every push |

## On the network

| What | Where |
|---|---|
| Test dollar | [`CA2OJKDE…VURIURUQ`](https://stellar.expert/explorer/testnet/contract/CA2OJKDEXUDJJYH7NM6I2VLMSDVWROYTBBEG5RDE66CAAKVXVURIURUQ), 7 decimals |
| Party contract code | `f35cdc004b7bab8b87b361617170799985d97c1da361153665765dee67a09d68` |
| Channel contract code | `34c91b5730d88aba93ec8acf7a61447c1c42a717f44111a3bd06a4b71b0eeee7` |
| A party contract | [`CCLSIYVZ…4GOHSSTB`](https://stellar.expert/explorer/testnet/contract/CCLSIYVZ6J2AV2G5AXFCG4JJO3DCQU7K2XWYGCJDEVV5UM3Y4GOHSSTB), from the 20-guest run below |

Every party and every budget is a contract of its own, so there is no single address holding
everyone's money. Both wasm files are in [`contracts/artifacts`](contracts/artifacts).

### Recorded runs

Scripts write these to [`docs/evidence`](docs/evidence), and [/evidence](https://web-production-d32b1011.up.railway.app/evidence)
shows them all, each with a link to StellarExpert and one to Stellar's own Horizon server.

| Run | Result | Transactions |
|---|---|---|
| Demo party on the live server, 2 guests, 19 notes | $127 paid, settled in 4.6 s | [33b7937c](https://stellar.expert/explorer/testnet/tx/33b7937c84f5cf0f17dd743f162348d092d6294a06aac758921cfa1fb8ad1ca9) |
| 20 guests with wallets of their own, spraying together, 172 notes | $1,174 paid in two transactions, 13.2 s | [28b55e24](https://stellar.expert/explorer/testnet/tx/28b55e2401959eb877387e3dd2591a7510210a6add3032a8e98629d7f7fb3f1b), [de451e58](https://stellar.expert/explorer/testnet/tx/de451e58d0e7fcbb7d6ef89f966046c810d3511a3562b2f1e4f33a4ebcbae1e9) |
| The server is restarted in the middle of a party | No total lost, $249 paid | [d9e4e3e3](https://stellar.expert/explorer/testnet/tx/d9e4e3e31d4c369861df36bb4cd4c70796fb5ee77e3110d3a949a07318af5c6d) |
| One guest's refund and the celebrant's payout both bounce | The party stays open with $36 and $185 waiting. Both arrive once the accounts can take them | [28f3e075](https://stellar.expert/explorer/testnet/tx/28f3e075fdb6b05b49ed501956eda65fef4cf04c3b63878ee38e76299e6b802e), [2b809ca8](https://stellar.expert/explorer/testnet/tx/2b809ca82624dc9925389bd7017fb311caea9943b81676624118ae422d71f064), [12b08d9d](https://stellar.expert/explorer/testnet/tx/12b08d9d4080e0be5fde23fe31be2e11bd951b4c09093d75b5c7728199518af5) |
| A guest pays the celebrant from the signed totals, without the server | $127 paid, and the server's books follow | [28df736d](https://stellar.expert/explorer/testnet/tx/28df736d49e7f4bbfba96e3ea3a33e37b781388a32ca56f50707d2003534857c), [1dada5c2](https://stellar.expert/explorer/testnet/tx/1dada5c24e6ec64147d685bcc28b4cf3634d61f02bf1705d258cf6f1baa42772) |
| One of four guests takes the budget back while the party goes on | The server noticed after 75 s and settled that guest alone. The others sprayed on | [0dab3693](https://stellar.expert/explorer/testnet/tx/0dab3693e9b35f616b413bbd4cab539d3e37f0f290f6ee2cb64e514a13389440), [54ae5b0b](https://stellar.expert/explorer/testnet/tx/54ae5b0bb2c0071d7551a21577e03a2a0ce68c60b3c81eac0c911fbdf7241ea2) |
| A throwaway party is closed with an old total on purpose | The celebrant gets $12 too little. The contract can't prevent it, and `verify-party` names it | [8d576a88](https://stellar.expert/explorer/testnet/tx/8d576a8810ab764f238402392732379a29b591684ff47a44a66669f927de3813) |
| 13 channels in one settlement | Closed, every refund right | [9111ee3f](https://stellar.expert/explorer/testnet/tx/9111ee3fd58aeacaddda515c97a95af2f6c07e61c6d39c3a22e94532aeadfcba) |
| 14 channels in one settlement | Over the network's limit. Rejected whole, nothing moved | [2ee5d0ff](https://stellar.expert/explorer/testnet/tx/2ee5d0ff934644713c01ace73a2c7c7d6d94171a23167a0cdb04cbd8ceb75587) |
| An old $3 total after $7 was paid | Paid nothing more | [160e7e0f](https://stellar.expert/explorer/testnet/tx/160e7e0f486ec06659c18ca2767546e2c6a9e7434d521def8cded106b1304172) |
| A guest tries to close the party with an old total | Refused | [832dab5a](https://stellar.expert/explorer/testnet/tx/832dab5a6d67afb0f0fe227bd8e1295dc4869591676325ff0e42e749aeeda3cb) |
| Largesse goes away and a guest takes $20 back alone | Returned in full, after a short waiting period set for the test | [4f7fdd82](https://stellar.expert/explorer/testnet/tx/4f7fdd825bbe94d7cba342d645e59e6f8b59f304efaa4671b4be96519ef2151b), [6cc1ed19](https://stellar.expert/explorer/testnet/tx/6cc1ed19a981a9d19bc4e19eb30172a2c6778bd8d5b4def3634ea9fd5169d048) |

### Speed

| What | Measured | How |
|---|---|---|
| A note is accepted | 217 ms median, 451 ms for the slowest 5 in 100 | 172 notes from 20 guests at once, from one laptop to a server in Amsterdam |
| A party settles | 1.6 to 13.2 s | All 15 recorded parties, of 2 to 20 guests. Too few to promise a time. Most of it is waiting for Stellar to close a ledger, every five seconds ([figures](docs/evidence/settle-times.json)) |
| The hall screen | 60 frames per second | 12 guests spraying together at 1920 by 1080 |
| The guest page appears | 1.9 s | Processor at half speed, 1.6 Mbps, 150 ms delay |

Real phones on mobile data haven't been measured yet. How many notes a second the deployed server can
take hasn't been measured either. The [crowd test](docs/evidence/crowd.json) ran on a laptop with a
pretend ledger.

### Tests

| Where | What | Tests |
|---|---|---|
| One computer, pretend ledger | Contracts 49, server 177, shared code 86, web app 148 | 460 |
| One computer, real browsers, pretend ledger | Bounced refunds, lost connections, interrupted funding, wallets that aren't ready, long names | 41 |
| The deployed site, real browsers, Stellar testnet | Whole parties and recovery 5, funding 4, setting up a wallet 15, every page 18 | 42 |
| The deployed server, Stellar testnet | Attempts to cheat | 36 |
| Real phones | [To be done by hand](docs/device-checklist.md) | 0 |

## How it fits together

```
 guest's phone                 party server                    Stellar testnet
 wallet or passkey: opens budget ────────────────────────────▶ channel contract, one per guest
 browser key: signs totals ──▶ checks, stores, acknowledges
 hall screen, host console ◀── every note, live
                               last totals, 12 at a time ────▶ party contract ──▶ celebrant
 the same: takes the rest back ──────────────────────────────▶ channel contract ──▶ guest
```

- **Web app** (Next.js). The commitment key is made in the browser and stays there.
- **Party server** (Hono, WebSockets, SQLite on a persistent disk). It reads each budget's full state
  from the ledger before letting a guest in, and stores a note before acknowledging it.
- **Settlement worker**, inside the same server. A batch is stored with its hash before it is sent, so
  a restart follows the old transaction and never sends a second one for the same guest too early.
- **Party contract** (Rust, Soroban). The celebrant, token, settler and channel code are fixed at
  creation. There is no admin and no upgrade.

| Contract call | Who may call | What it does |
|---|---|---|
| `settle_all` | Anyone, any time | Pays the celebrant what each signed total is worth. Channels stay open |
| `close_all` | The settler only | Pays the rest and refunds each guest |
| `pay_out` | Anyone | Sends whatever the party holds to the celebrant |

## What you have to trust

**Nobody can redirect the money.** A channel pays the party contract or refunds its guest. The party
contract pays the celebrant. Neither knows another address, and the server can't change either.

**Nobody can take more than a guest signed for.** The channel checks the guest's signature, and refuses
anything above the deposit.

**The server can underpay the celebrant.** This is the one thing you trust it with. Every older total a
guest signed stays valid, and closing a channel is final. A dishonest or broken server could close with
an old total. The celebrant would then get less than was sprayed, and the difference would go back to
the guest, never to the server. That is why only the settler may close: otherwise a guest who
sprayed $100 could close with their own first $1.

So Largesse isn't trustless. And taking a budget back protects the guest, not the gift: if the server
disappears and nobody kept the last signed totals, the celebrant doesn't get what wasn't collected yet.

What limits this: the server commits every note to disk before acknowledging it and settles from
those same rows, the guest's browser keeps its last signed total, and the register shows the total
accepted at the party next to what Stellar confirmed. Anybody with the signed totals can
[check a party without us](docs/verification.md). That shows an underpayment. It can't undo one.

## Limits

What each caller may do, how often, and what is left to abuse is in [docs/security.md](docs/security.md).

- Testnet only, with a dollar issued by this project. It has no value.
- Neither contract has been audited. The channel's authors say the same about theirs. A clean code
  scanner and package check aren't an audit.
- Guests' names come from the server. The network doesn't know them.
- The key that signs notes lives in the browser's storage. Losing it stops the spraying, not the refund.
- Money already paid to the celebrant can't be taken back by a guest.
- Guests in the demo are accounts of ours, not people.
- Passkey accounts are experimental. A passkey only works on this website, losing it loses the account, and
  on testnet we pay the fees. [All of its limits](docs/passkeys.md#what-it-cant-do).
- Wallets: Freighter, Albedo and xBull. Funding from a phone wallet hasn't been tested on a real phone.
- One party server, on one machine, with [no automatic backup](docs/security.md#backups). If it goes
  down mid-party, phones keep their notes and send them when it is back.
- A budget is archived by Stellar after about seven days. It should come back by itself when it is used,
  which has only been [simulated](docs/recovery.md#archived-contracts), because none of ours is old enough.
- Taking a budget back after the full 12 hours is [being tried now](docs/recovery.md#the-12-hour-wait).
  Shorter waits have worked.
- A guest can't top up a budget yet.

## Run it

You need Node 22.13 or later and pnpm 11.

```sh
pnpm install
pnpm demo          # plays a whole party on the live server and prints every transaction
pnpm verify-party --code <code>   # checks a party against the ledger
pnpm test          # server, core and web app
cargo test --locked   # both contracts (Rust)
```

To run your own site and server:

```sh
cp .env.example .env              # then fill it in
pnpm build
pnpm --filter @largesse/relay dev # the party server
pnpm --filter @largesse/web dev   # http://localhost:3000
```

| Variable | What it is |
|---|---|
| `STELLAR_NETWORK_PASSPHRASE`, `STELLAR_RPC_URL` | The network |
| `ASSET_CODE`, `ASSET_ISSUER` | The dollar |
| `CHANNEL_WASM_HASH`, `PARTY_WASM_HASH` | The two code hashes above |
| `RELAY_DEPLOYER_SECRET` | Pays for creating party contracts |
| `RELAY_SETTLER_SECRET` | The only account that may close budgets. It can't choose where money goes |
| `RELAY_FAUCET_SECRET`, `DEMO_POOL_SECRETS` | Test dollars for visitors, and the demo guests' accounts |
| `DEMO_CELEBRANT_ADDRESS` | Who demo parties pay |
| `RELAY_DATABASE_PATH`, `RELAY_ALLOWED_ORIGINS`, `RELAY_PORT` | Where the server keeps its data, which sites may use it, and its port |
| `RELAY_ADDRESS_HEADER` | The header your host's proxy writes the visitor's address in, such as `x-real-ip`. Leave it empty when there is no such proxy, or visitors can choose their own address |
| `NEXT_PUBLIC_RELAY_URL`, `NEXT_PUBLIC_SITE_URL` | Where the web app finds the server and itself |

`scripts/relay-accounts.ts` makes and funds the server's testnet accounts.

## The repository

| Path | What it is |
|---|---|
| [`apps/web`](apps/web) | The site: landing page, guest, host, hall, demo, register, evidence, recovery |
| [`apps/relay`](apps/relay) | The party server and settlement worker |
| [`packages/core`](packages/core) | Money, signed totals, ledger reading and message types |
| [`contracts/party`](contracts/party) | The contract that pays the celebrant |
| [`contracts/channel`](contracts/channel) | The one-way channel, vendored without edits |
| [`scripts`](scripts) | Headless parties, attempts to cheat, and the evidence they record |
| [`docs`](docs) | Recorded evidence, [limits](docs/security.md), [recovery](docs/recovery.md), [checking a party](docs/verification.md), [passkeys](docs/passkeys.md) and the [first feasibility report](docs/gate0-report.md) |

[AGENTS.md](AGENTS.md) has the conventions for changing the code.

## Licence and credits

Largesse is under the [MIT licence](LICENSE), except for three things that came from others:

- The channel contract is [stellar-experimental/one-way-channel](https://github.com/stellar-experimental/one-way-channel)
  at commit `25dea1b`. It is copied without edits and stays under [Apache-2.0](contracts/channel/LICENSE).
- The photographs are from Wikimedia Commons and stay under CC BY-SA 4.0, our edits of them included.
  [Each one is credited](docs/photo-credits.md). The people in them aren't Largesse customers.
- The music on the hall screen joins two recordings from Nigeria, also from Wikimedia Commons and
  under CC BY-SA 4.0: a live band at a traditional marriage in Imo State, and a talking drum.
  [Both are credited](docs/photo-credits.md#music).

Passkey accounts run contract code of Stellar's
[Smart Account Kit](https://github.com/stellar/smart-account-kit) that was already on testnet. None of it is
copied here.

The banknotes, the textures and the rustle of a note were made for this project.
