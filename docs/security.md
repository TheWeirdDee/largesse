# Security and limits

What the party server lets each caller do, what it costs, and where it stops. Every number here is a
constant in the code, named next to it. Tests are in [`apps/relay/test`](../apps/relay/test). The
attempts made against the deployed server are in [`probes.json`](evidence/probes.json).

Neither contract has been audited by anybody outside this project.

## Who a caller is

| Caller | Proves it with | May |
|---|---|---|
| Anyone with the party code | Nothing more. Codes are meant to be shared | Look at the party, bring a budget, watch the hall |
| A guest | A signature by the key their budget names on the ledger | Spray from that budget, and show as connected |
| The host | A 256-bit key made in the host's browser. The server keeps only its SHA-256 hash | Pause, carry on, end, try again, hide a name, download the signed totals of that one party |
| The funder of a budget | Their own Stellar wallet, on the ledger, without our server | Take the budget back after about 12 hours |

There are no accounts, no passwords, no cookies and no administrator. Nothing on the server can be
reached only by us. The celebrant's address is an argument of the party contract's constructor, and
no request changes it.

## Endpoints

Every request also counts against the visitor's general pace: 240 reads at once then 8 a second, and
240 writes at once then 4 a second. A body over 4,096 bytes is refused with 413.

| Request | Needs | Stellar | Checked before anything costs | Limits of its own | Tests |
|---|---|---|---|---|---|
| `GET /health` | | | | None | |
| `GET /network` | | | | | `probes.json`, last three |
| `GET /accounts/:address` | | Reads one account | Valid address | 90 at once then 2 a second. 60 in progress | `server.test.ts`, "limits" |
| `POST /accounts/:address/dollars` | | **Pays.** Opens a test account or gives it test dollars | Valid address, 4 per wallet, day's total | 160 at once then 120 a day. 600 a day for everybody. 12 in progress | "set up a wallet once, however often it asks" |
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
  laptop, so expect less from it. It hasn't been loaded to its limit, on purpose.

## Money the server can spend

All of it is testnet money. The server refuses to start with any network but testnet.

| Account | Pays for | Cost each | Balance on 27 December 2026 |
|---|---|---|---|
| Deployer | Party contracts | 0.004 XLM | 1,499 XLM |
| Settler | Settlements, up to 12 guests each | 0.014 XLM, 0.035 at most | 799 XLM |
| Faucet | New wallets | 5 XLM and $250 | 10,880 XLM and $4.4 million |
| 16 demo accounts | Demo budgets | 0.015 XLM and the $200 deposit | At least 100 XLM and $1 million each |

If strangers used up every daily limit, the faucet's lumens would go first, after three to four days of
opening nothing but new accounts. The rest lasts for three weeks or more. [`relay-accounts.ts`](../scripts/relay-accounts.ts)
fills up whatever is low.

## What can still go wrong

- **The server can underpay the celebrant.** It is trusted to settle with the last total it accepted.
  Every older total a guest signed stays valid, so a dishonest server could use one. The celebrant would
  get less and the guest more. It can't pay anybody else, and the register shows both numbers.
- **Many addresses together** can use up a day's demos, parties or test dollars, because those limits
  are the same for everybody. Running parties aren't affected.
- **The host's key is a link.** Whoever has the link is the host.
- **A guest who loses their browser's storage** can't spray from that budget any more. What's left comes
  back when the party settles. A private window may forget everything when it closes, and no page can
  find out beforehand.
- **One server, one disk.** While it is down nobody can spray through it. Phones keep their notes, and
  budgets can be taken back without it.
- **Pages are drawn by one web server**, which asks for parties from one address. When many pages are
  opened at once it can be refused too. The browser then asks for itself, and the page comes a moment
  later.
- **Limits per visitor are kept in memory** and start afresh when the server restarts. The totals per day,
  per party and per wallet are in the database.

## Packages with known problems

`pnpm audit` finds nothing. Two fixes come from overrides in
[`pnpm-workspace.yaml`](../pnpm-workspace.yaml), because the Stellar packages pin older versions.

The [OSV database](https://osv.dev) lists advisories for some of the Rust packages in `Cargo.lock`.
Two of those packages reach a contract, both through the channel's own pinned SDK:

| Package | Problem | Why it stays |
|---|---|---|
| `heapless` 0.8.0 | Errors in its queue, heap, map, list and pool types | The channel only pulls it in for turning addresses into text, which uses none of those |
| `stellar-xdr` 25.0.0 | A text length isn't checked when parsing a string | The contract never parses one. The network does its own checks |

The channel is vendored without edits and its code hash is what the party contract accepts, so its
packages aren't changed here. The others (`soroban-env-host`, `curve25519-dalek`,
`serde_json`, `chrono` and so on) only run on a developer's machine, in tests and builds. On the
network, contracts run in the network's own host.
