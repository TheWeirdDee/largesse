# Security and limits

What the party server lets each caller do, what it costs, and where it stops. Every number here is a
constant in the code, named next to it. Tests are in [`apps/relay/test`](../apps/relay/test). The
attempts made against the deployed server are in [`probes.json`](evidence/probes.json).

Neither contract has been audited by anybody outside this project. A clean code scanner and a clean
`pnpm audit` say nothing about that, and they aren't an audit of the app either. Largesse isn't
trustless: the next section says what the server is trusted with.

## How the last total gets settled

| Question | Answer | Where |
|---|---|---|
| Which total is used? | Each guest has one row with the last accepted total and its signature. The note and that row are written in one transaction, before the phone gets its answer. The settlement reads the same row | `Store.addSpray`, `Settler.#settleSome` |
| Can the last note and the end of the party cross? | No. The server handles one thing at a time, and ending is one database transaction that closes the party and every guest. A note is accepted before it and counted, or refused after it | `Parties.end`. "never takes a note after the end, and settles what was accepted before" |
| Can a restart change the totals? | No. Nothing writes to a guest's total once they are closing. A settlement is stored with its hash and envelope before it is sent. After a restart the server first asks what became of it | "restarting during a settlement". Live: `mixed-4`, `restart-5` |
| Could the settler use an older total? | **Yes.** Every total a guest signed stays valid, and the contract can't know that there was a newer one. Closing is final. The celebrant would get less, the guest would get the difference back, and nobody else could get any of it. The register shows what was accepted next to what was paid | Trusted, not enforced |
| Could somebody else use an older total? | They can have it paid with `settle_all`, and that does no harm. The budget stays open and a newer total still pays the difference | `contracts/party/src/test.rs`, "anyone can settle and an old commitment does no harm" |

## When a guest leaves early or the server disappears

- **A guest starts taking a budget back.** The server reads every open budget from the ledger every
  five minutes. When it finds one that is being closed, it settles it at once with the last accepted
  total. The guest has to wait 8,640 ledgers, about 12 hours, so there are around 140 chances to do it
  first. On testnet it noticed after 75 seconds and settled that guest alone, while the party went on
  ([`leaves-4`](evidence/live/leaves-4.json)).
- **That is a head start and not a guarantee.** If the server is down, or can't settle, for all of
  those hours, the guest can empty the budget first. A signed total still counts after the wait, until
  the guest takes the money.
- **The server is gone for good.** The last totals exist in the server's database and in the file a host can
  download during the party. Anyone with that file can have the celebrant paid
  ([`pay-celebrant.ts`](../scripts/pay-celebrant.ts)). Each guest's browser also keeps its own last total,
  but the app has no button to hand it over.
- **The server is gone and nobody kept a total.** Then the celebrant gets nothing more, and every guest can
  take back all that is left after the wait. Taking a budget back protects the guest. It doesn't promise
  that every accepted gift reaches the celebrant.

Every place money can be left behind, and the way out of it, is in [recovery.md](recovery.md). How to
check a party without us, and what no check can see, is in [verification.md](verification.md).

## Contracts that expire

Stellar archives a contract when its paid time runs out. Read from testnet on 27 December 2026:

- A new party and a new budget get 120,960 ledgers, about **seven days**. Nothing in our contracts or
  our server makes that longer. The code they share and the test dollar are paid until about
  24 February 2027 ([`keep-alive.ts`](../scripts/keep-alive.ts)).
- Archived isn't deleted. Of 187 contracts of strangers called 9 to 30 days earlier, 34 were archived.
  The public Stellar server still returned all 34 with their contents, and simulating a call put them on
  the transaction's restore list. The network then restores them when the transaction runs, and
  whoever sends it pays a little more.
- The settlement and `/app/recover` both build their transactions from that simulation, so both should work on
  an archived budget. Tests hold them to it, with an answer from Stellar that is made up. **It hasn't been
  done with a budget of ours**, because none is old enough.
- A party without a note for three days ends by itself. So only a party that is kept going for a week
  can meet this. Twelve archived budgets in one transaction may be more than the network allows. That
  wasn't tried.

## Who a caller is

| Caller | Proves it with | May |
|---|---|---|
| Anyone with the party code | Nothing more. Codes are meant to be shared | Look at the party, bring a budget, watch the hall |
| A guest | A signature by the key their budget names on the ledger | Spray from that budget, and show as connected |
| The host | A 256-bit key made in the host's browser. The server keeps only its SHA-256 hash | Pause, carry on, end, try again, hide a name, download the signed totals of that one party |
| The funder of a budget | Their own Stellar wallet or passkey, on the ledger, without our server | Take the budget back after about 12 hours |

There are no accounts, no passwords, no cookies and no administrator. Nothing on the server can be
reached only by us. The celebrant's address is an argument of the party contract's constructor, and
no request changes it.

## Endpoints

Every request also counts against the visitor's general pace: 240 reads at once then 8 a second, and
240 writes at once then 4 a second. A body over 4,096 bytes is refused with 413.

| Request | Needs | Stellar | Checked before anything costs | Limits of its own | Tests |
|---|---|---|---|---|---|
| `GET /health` | | | | None | |
| `GET /allowances` | | | | None but the general pace. Says how much of each daily total is left, and nothing about any visitor | "keep a way in for wallets when passkeys used up their share" |
| `GET /network` | | | | | `probes.json`, last three |
| `GET /accounts/:address` | | Reads one account | Valid address | 90 at once then 2 a second. 60 in progress | `server.test.ts`, "limits" |
| `POST /accounts/:address/dollars` | | **Pays.** Opens a test account or gives it test dollars | Valid address, 4 per wallet, day's total | 120 at once then 60 a day. [600 a day for everybody](#new-wallets-and-passkeys). 12 in progress | "set up a wallet once, however often it asks" |
| `POST /accounts/:address/open` | | **Pays.** Opens a test account, or gives one that can't pay its fees 5 test lumens. Never dollars | The same, and shared with the line above. Nothing for the dollar's issuer | The same, shared | "open an account once, top up one that ran dry", "stop helping one wallet after a few times" |
| `GET /passkeys/sponsor` | | | | None | |
| `POST /passkeys` | | **Pays.** Opens the account a passkey will own, with $250 of test dollars when asked | Every field. The address follows from ours and the browser's random number, so nobody else's can be asked for. 4 per account, day's total | Shared with `/accounts/…/dollars` | `passkeys.test.ts`, "a passkey's account" |
| `POST /parties/:code/places` | A signature by the budget's key | Reads the account and the budget | Every field, party open, not full and not a demo, an account with enough dollars that isn't paying already | 120 at once, then one every 5 seconds. Given back when the guest joins | `places.test.ts`, "asked for, paid into and joined" |
| `POST /parties/:code/places/:channel` | The same signature | To give a place up it looks whether the budget is there | The place is there and hasn't run out | The general pace | "a stranger can't touch it" |
| `POST /parties/:code/budgets` | The passkey's approval, checked by the network | **Pays the fee**, never the deposit | The place that was kept for exactly this budget, amount, party open and not a demo, account of a known kind with enough dollars. 12 a day per account, at most 0.1 XLM each | 240 at once then 200 a day. 1,000 a day for everybody. 48 in progress | `passkeys.test.ts`, "a budget opened with a passkey" |
| `POST /parties` | | **Pays.** Creates a contract | Every field. Names 30 or 40 characters, real address | 60 at once then 40 a day. 300 a day for everybody. 12 in progress | "bad requests", `parties.test.ts`, "creating a party" |
| `POST /demo` | | **Pays.** Uses a contract made ahead, and makes another | Host key | 150 at once then 100 a day. 500 a day for everybody. 12 in progress | "give one party to a visitor who asks for the same one twice" |
| `POST /parties/:code/demo-budget` | | **Pays.** Locks $200 of test dollars | Guest's key, demo party, still open | 12 per party. 400 at once then 300 a day. 2,000 a day for everybody. 48 in progress | "demo budgets", "won't put our money into anyone else's party" |
| `POST /parties/:code/guests` | Guest's signature | Reads the budget | Every field, party open and not full | 240 guests a party. 120 that fail, then one every 5 seconds. 120 in progress | `parties.test.ts`, "joining" and "a full party" |
| `GET /parties/:code` | Host key for hidden names | | | | "hidden names" |
| `GET /parties/:code/totals` | **Host key** | | | | "signed totals" |
| `POST /parties/:code` | **Host key** | Ending settles the party | One of pause, resume, end, retry | Trying again: 3, then one a minute, per party | "what only a host may do", "settles once, however often the host asks" |
| `POST /parties/:code/guests/:id` | **Host key** | | The guest is in this party | | "what only a host may do" |
| `GET /parties/:code/live` (WebSocket) | One of our pages as origin | | Party exists | See below | "the live connection", `live.test.ts` |

The three requests that create something can be repeated with the same key and give back the same
thing. A second party, budget or place isn't made.

Whatever puts a transaction on the network at our expense also shares one allowance per visitor: 90 at
once, then one every 10 seconds. New parties are refused when the database reaches 350 MB of its
500 MB disk. Parties already going on aren't.

## The live connection

| | Limit | What happens then |
|---|---|---|
| One message | 2,048 bytes | Closed with 1009 |
| Messages on one connection | 200 at once, then 60 a second | Closed with 1008 |
| Messages from one address | 3,000 at once, then 600 a second | Closed with 1013 |
| Notes from one budget | 30 at once, then 15 a second. Counted only after the signature is checked, so nobody can use up somebody else's | Refused as "slow", and the phone sends it again |
| Bad signatures on one connection | 10 | Closed with 1008 |
| New connections from one address | 300 at once, then 5 a second | HTTP 429 with `Retry-After` |
| Open connections | 400 per address, 4,000 in all | Closed with 1013 |
| News waiting for a screen that doesn't read | 1 MB | Cut off |
| A connection that doesn't answer | Two beats of 15 seconds | Cut off |

A note is checked against the guest's budget, its signature, the last accepted total and the deposit.
Then it is written to disk. Only then is it acknowledged and shown in the hall. Signatures are checked
as strictly as the network checks them, against the same examples the contract's test uses
([`signatures.txt`](../packages/core/test/signatures.txt)).

A guest whose browser lost count is told the last total the server accepted, together with the guest's own
signature for it. The phone goes on from there only if that signature is really its own. If the server claims
more than the phone ever signed, the phone stops and says so. Otherwise the next note would sign for money
the guest never sprayed (`sprayer.test.ts`, `passkeys.simulated.ts`, "a server that claims more").

## Passkeys

The whole story is in [passkeys.md](passkeys.md). What matters here:

| Who | Can | Can't |
|---|---|---|
| The server that pays the fee | Refuse, wait, or send the approval up to about three minutes after saying it didn't | Change the amount, the party, the spraying key or the wait, take money from the account, or use an approval twice. Ten such attempts were refused on testnet: [`experiment.json`](evidence/passkey/experiment.json). It opens the account, so it could try to keep a key to it. The browser [checks on Stellar](passkeys.md#whose-account-it-is) that the passkey is the only key, before every budget and for accounts found again as well, and doesn't use one where it isn't |
| Somebody with the unlocked phone | Approve like its owner | |
| Whoever controls the website's address | Ask for passkey approvals under its name, and skip every check the page makes | Get the passkey itself |

The last line is new. With an external wallet, a dishonest copy of this website still has to get past what the
wallet shows. A passkey prompt shows only the website's name. It is one more reason to keep small amounts
there, and to move money on to a wallet. The account has one signer and no recovery, so
[losing the passkey can lose the account](passkeys.md#when-an-account-is-lost).

## What the browser keeps

| What | Where | Who has it can | How it is kept |
|---|---|---|---|
| The key that signs a guest's notes, with the last total | `localStorage`, one for each budget | Sign totals for that one budget, up to its deposit. All of it can only go to the celebrant or back to the guest | Never sent, shown or logged. "Download your signed total" leaves it out |
| The host's key | `localStorage`, one for each party | Pause or end that party, hide names, download its signed totals. Not move money anywhere else | Sent to the party server only, as a header or in the first message of a connection. A host's link carries it after the `#`, which browsers don't send, and the page takes it out of the address bar |
| The address and public part of a passkey | `localStorage` | Nothing. The passkey itself is with the phone or the password manager | |
| A party that is being filled in | `sessionStorage`, until the tab closes | Read it | |

**Any script on our pages could read the first two**, and so could a browser extension with access to every page, or somebody
with the unlocked device. We keep them there because a guest who reloads has to find their budget again. A key the page can't read
wouldn't change much: a hostile script could still ask the browser to sign with it.

So what counts is that no other script runs. Every page comes with a content security policy
([`policy.ts`](../apps/web/lib/policy.ts)): scripts need a number made for that one answer, pages may only talk to our server, Stellar's
two and its faucet, and nobody can put them in a frame. Style attributes are allowed, because the animations need them. No page puts text
into HTML by itself: names and party titles go through React, and the server takes out control characters. `policy.simulated.ts`
opens every page and plays a party with nothing refused, and then tries to run a script that isn't ours.

The policy can't help if our server itself, or a package the site is built from, turns hostile.

## Who a request counts against

A visitor is an internet address, or a /64 network for IPv6. Behind Railway the address comes from
`X-Real-IP`, which Railway's proxy writes over whatever the visitor sent. This was tried on the
deployed server: requests that each carried another made-up `X-Real-IP`, `X-Forwarded-For`,
`Forwarded`, `True-Client-IP`, `CF-Connecting-IP` and `X-Envoy-External-Address` were stopped as one
visitor. Without a proxy, leave `RELAY_ADDRESS_HEADER` empty and the connection's own address is used.
Setting it on a server that isn't behind such a proxy lets visitors choose their address.

People at one venue share one address, so the shares are sized for a room:

- 30 people can open the demo at the same moment, and one more every 30 seconds after that. Ten who did
  it at once on the deployed server waited 8 to 18 seconds. A demo needs two budgets, and each of our 16
  demo accounts can open one per ledger, so thirty at once would wait longer.
- 240 guests can join one party from one address and spray, each every two seconds. Measured on a
  laptop with a pretend ledger: 109 notes a second, answered in 20 ms (median) and 55 ms (95 in 100).
  See [`crowd.json`](evidence/crowd.json).
- About 200 notes a second is the most the server took there. Above that, answers take seconds, and
  nothing is lost. The deployed server needs 4.2 ms to write a note to its disk, twice as long as that
  laptop, so expect less from it. This is not its capacity: it hasn't been loaded to its limit, on purpose.

## Money the server can spend

All of it is testnet money. The server refuses to start with any network but testnet.

| Account | Pays for | Cost each | Balance on 27 December 2026 |
|---|---|---|---|
| Deployer | Party contracts | 0.004 XLM | 1,499 XLM |
| Settler | Settlements, up to 12 guests each | 0.014 XLM, 0.035 at most | 799 XLM |
| Faucet | New wallets | 5 XLM and $250 | 10,880 XLM and $4.4 million |
| 16 demo accounts | Demo budgets | 0.015 XLM and the $200 deposit | At least 100 XLM and $1 million each |

What a day costs when every daily limit is used up, with each transaction at its highest price:

| Account | Most in one day | Lasts |
|---|---|---|
| Deployer | 800 contracts, 4 XLM | A year |
| Settler, from demos | 500 settlements, 18 XLM | Six weeks |
| Settler, if strangers also fill all 300 parties with 240 budgets paid from their own accounts | 6,500 settlements, 230 XLM | **Three days** |
| Demo accounts, fees for passkeys | 600 accounts and 1,000 budgets. At most 160 XLM, shared by 16 | A week |
| Faucet, lumens | 600 accounts opened or topped up, 3,000 XLM | **Three and a half days** |
| Faucet, test dollars | $150,000 | Four weeks |
| Each demo account | 125 budgets, 4 XLM and $25,000. The dollars come back when a demo ends | Three weeks |

So the balances cover every daily limit, for at least three days in a row.
[`relay-accounts.ts`](../scripts/relay-accounts.ts) fills up whatever is low. Nothing warns us when an
account runs low.

### New wallets and passkeys

A new wallet or passkey takes two of the day's 600 grants, one for the account and one for its dollars. So 600 is about 300
people in any 24 hours. The operator can change it with `RELAY_GRANTS_PER_DAY`, up to 2,000, which is what the faucet can pay
for.

**It ran out once, by our own tests**, on 28 December 2026 at about 05:40 UTC. For some hours nobody could set up a new wallet
on the deployed site. The page said so, no money was involved, and the demo went on, because it has a total of its own. Since then:

- **Neither kind can use up the other.** The last fifth is kept: wallets can have 480 and passkeys 480 of the 600.
- **Anybody can see what is left**, at `/allowances` and with `pnpm --filter @largesse/scripts allowances`. The log says when a
  quarter is left.
- **Live tests ask first.** They don't start on a server where less than half would remain. They belong on a
  [server of your own](deployment.md), which has accounts and totals of its own.
- **One address gets less**: 120 at once and then 60 a day, down from 160 and 120.

**What a stranger can still do.** Every grant costs us test money and a stranger nothing, there is no sign-in, and an address is
the only thing to tell visitors apart. Three addresses can use up one kind for a day and four can use up both. We
chose not to ask visitors to solve a puzzle. The demo, parties that are running and accounts that exist aren't affected.
The faucet can't lose more than one day's total, and only to accounts on testnet.

## What can still go wrong

- **The server can underpay the celebrant.** It is trusted to settle with the last total it accepted.
  Every older total a guest signed stays valid, so a dishonest server could use one. The celebrant would
  get less and the guest more. It can't pay anybody else, and the register shows both numbers.
- **Many addresses together** can use up a day's demos, parties or test dollars, because those limits
  are the same for everybody. Running parties aren't affected.
- **A budget opened without our page has no place kept for it.** Guests who use the page are asked to pay only once
  they have one. Somebody who calls the contracts directly may find the party full or over, and then
  [takes the budget back](recovery.md#a-party-that-fills-up-or-ends-while-somebody-pays) after about 12 hours. For the same
  reason a stranger can hold places for eight minutes without paying.
- **The host's key is a link.** Whoever has the link is the host.
- **A celebrant's setup link is not a key.** `/app/receive#G…` holds an address and nothing secret, and the
  part after the # isn't sent to a server. Whoever opens it can only prepare a wallet of their own, and
  can't change who a party pays. When a wallet with another address is connected, the page says so and
  changes nothing by itself.
- **A guest's own proof is not a secret.** The file "Download your signed total" makes holds no key. Whoever
  has it can only have the celebrant paid what the guest signed. It does show the guest's address.
- **It's no proof against the server either.** It shows what the guest signed, and not that the server accepted it. The
  server signs nothing when it does. [What a signed total proves](verification.md#what-a-signed-total-proves).
- **A guest who loses their browser's storage** can't spray from that budget any more. What's left comes
  back when the party settles. A private window may forget everything when it closes, and no page can
  find out beforehand.
- **One server, one disk, no backup.** [What would be lost](#backups) is in the next section.
- **Pages are drawn by one web server**, which asks for parties from one address. When many pages are
  opened at once it can be refused too. The browser then asks for itself, and the page comes a moment
  later.
- **Limits per visitor are kept in memory** and start afresh when the server restarts. The totals per day,
  per party and per wallet are in the database.

## One server

| What | Limit |
|---|---|
| Processes | One, in one place (Amsterdam). No second one takes over. It can't be run twice on the same accounts |
| While it is down or being updated | Nobody can join, spray, end a party or be settled. Phones keep their notes and send them when it is back. Guests can still take budgets back |
| Disk | 500 MB, 55 used on 28 December 2026. No new parties from 350 MB on. No party is ever deleted |
| Settling | One transaction at a time, because there is one settler account. Each waits for a ledger, about five seconds. Many parties that end together wait for each other |
| Live connections | 4,000 in all, 240 guests in a party |
| Notes a second | Not measured on the deployed server. The figures in `crowd.json` are from a laptop with a pretend ledger, and aren't its capacity |
| Alarms | None. Problems are written to the log, and somebody has to look |

### Backups

**There is no backup of the live database today.** Railway only makes volume backups for Pro
workspaces, and this project is on its trial plan. A copy by hand needs an SSH key registered with the
Railway account, which only its owner can do.

**What would be gone if the disk failed**

| Lost | What that means |
|---|---|
| The last signed total of every guest in a party that isn't settled | **The one loss that costs somebody money.** The server can't settle that party any more. The celebrant gets what was sprayed only if somebody kept the totals: the host in a downloaded file, or guests with "Download your signed total". Otherwise it goes back to the guests |
| Every single note, with its time and signature | The history. The last total is worth the same without it |
| Names: party, host, celebrant, guests, places, and which were hidden | The registers of all parties, finished ones included. Stellar doesn't know any names |
| The host's access, as a hash | No host page works any more. The party's address on Stellar isn't lost, because it's in the host's file, in guests' browsers and on the ledger |
| Settlements on their way, with hash and envelope | A sent one still lands or runs out by itself. Nobody can be paid twice, because the contracts don't allow it |
| Counters: free dollars given, fees paid, demo budgets, contracts made ahead | The day's limits start again. No guest's money is in them |

**What would not be gone**

- **Money.** The server holds none. It's in contracts on Stellar, and every payment and refund already made stays made.
- **A guest's budget.** The guest takes it back [without us](recovery.md) after about 12 hours.
- **Proof of a finished party.** Its transactions are public. With a saved totals file
  [`verify-party`](verification.md) still checks it. The recorded parties are in this repository.
- **The server's own accounts.** Their secrets are settings and not in the database.

**Making a copy.** It is made by SQLite itself while the server runs, so it is whole and nothing stops:

```sh
railway ssh -s relay -i ~/.ssh/largesse_backup -- node -e "new (require('node:sqlite').DatabaseSync)(process.env.RELAY_DATABASE_PATH).exec(\"VACUUM INTO '/data/copy.db'\")"
railway volume files -v relay-volume download /copy.db ./copy.db
railway volume files -v relay-volume delete /copy.db
cd scripts && npx tsx check-backup.ts
```

Before the first one, the owner of the Railway account registers a key once:

```sh
ssh-keygen -t ed25519 -f ~/.ssh/largesse_backup
railway ssh keys add --key ~/.ssh/largesse_backup.pub --name largesse-backup
```

Don't copy `relay.db` itself. While the server runs, its newest notes are in a second file. In the rehearsal
below, the main file alone didn't even have tables in it.
[`check-backup.ts`](../scripts/check-backup.ts) adds up every guest's notes and checks every signature. The copy
holds guests' names, so keep it private. Git ignores it.

**Putting one back.** Never over the live file. Upload it under a new name, point `RELAY_DATABASE_PATH` at it and
deploy again. The old file stays where it is, and pointing the variable back undoes it.

**A copy is older than the party it came from.** Notes accepted after it was made aren't in it. If that
party goes on or is settled from it, the celebrant gets less. So a copy brings back finished parties and
their registers. For a party that was still open, use the host's downloaded totals if they are newer.

**What was tried**

| Where | What | Result |
|---|---|---|
| A separate server with accounts of its own, on testnet, 28 December 2026 | The database was copied in the middle of a party of three. The server was stopped, its own database put out of use, and a server started from the copy | All eight tables were the same, row by row: 2 parties, 5 budgets, 29 notes. Every signature was good. The party went on, and $127 of $300 was [settled from the copy](https://stellar.expert/explorer/testnet/tx/6e7bc4a90f1211b0a39e51533fab98fca3735202dcc9f763718562597c6a105c), with $173 back. The ledger agreed with every total |
| A laptop, pretend ledger | Two copies while 240 pretend guests were spraying | Both sound, in 16 and 46 ms |
| A laptop, pretend ledger | A copy with one note removed | Refused by the check |
| **The deployed server** | **Nothing yet.** The commands above haven't been run | Waits for the key |

## Packages with known problems

`pnpm audit` finds nothing. Two fixes come from overrides in
[`pnpm-workspace.yaml`](../pnpm-workspace.yaml), because the Stellar packages pin older versions.

The [OSV database](https://osv.dev) lists advisories for 11 of the 232 Rust packages in `Cargo.lock`.
What ends up inside a contract is what `cargo tree --target wasm32v1-none -e normal,no-proc-macro` lists.
Two of the 11 do, both through the channel's own pinned SDK. The party contract has none of them.

| Package | Problem | Reaches a contract? |
|---|---|---|
| `heapless` 0.8.0 | Nine advisories, about its queue, heap, map, list and pool types | **Yes, the channel.** Only its text and list types are used, for writing addresses as text. No advisory is about those |
| `stellar-xdr` 25.0.0 | A text's length isn't checked when it is parsed from a string | **Yes, the channel.** The contract never parses one |
| `soroban-env-host` 25.0.1 | Some addresses convert wrongly after an earlier failure | No. It is the pretend network for the channel's tests. On Stellar the network's own version runs |
| `curve25519-dalek` 4.1.3 | Wrong results on processors with AVX-512 | No. Test network only. Contracts ask the real network to check signatures |
| `crypto-bigint` 0.5.5 | Timing can give away secrets | No. Test network only, and there are no secrets in it |
| `rand` 0.8.5 | Unsound together with a custom logger | No. Tests only, without such a logger |
| `serde_json` 1.0.149 | Three, about parsing hostile input | No. Used while compiling and in tests, on our own files |
| `serde_with` 3.18.0 | A crash when writing empty lists | No. The same |
| `chrono`, `derivative`, `paste` | No longer maintained | No. Building and tests only |

The channel is vendored without edits and its code hash is what the party contract accepts, so its
packages aren't changed here.
