# Working on Largesse

Guests abroad flick dollar notes at a Nigerian party. Each flick is a signed running total on a
one-way Stellar payment channel, and one or more transactions settle everybody at the end. The
[README](README.md) explains the product and its trust model. This file is for whoever changes the
code, person or agent.

## Layout

| Path | What it is |
|---|---|
| `apps/web` | Next.js app. The product is under `/app`: joining, demo, host, register, refunds. Invitations are at `/p/CODE` and halls at `/hall/CODE`. The rest is to read: landing page, docs, under the hood, evidence |
| `apps/web/content` | Every sentence the app shows. `copy.ts` has most of them, `landing.ts` and `architecture.ts` the longer parts of the front page and of `/under-the-hood`, `docs/` the pages under `/docs` |
| `apps/web/lib/party` | The live connection, the spraying state machine, funding and recovery |
| `apps/web/e2e` | Whole parties in real browsers, page checks and speed measurements |
| `apps/relay` | Party server: Hono, WebSockets, SQLite and the settlement worker |
| `packages/core` | Money, signed totals, reading budgets from the ledger, message types |
| `contracts/party` | The contract that pays the celebrant |
| `contracts/channel` | One-way channel, vendored without edits. Don't change it |
| `scripts` | Headless parties, attempts to cheat, evidence |
| `docs/evidence*` | Recorded evidence. Scripts write it, nobody types numbers into it. `pnpm --filter @largesse/scripts evidence` rebuilds the evidence page and the index |
| `docs/security.md` | Who may do what, every limit, and what is still trusted. Change it with the limits |
| `docs/recovery.md` | Every place money can be left behind, and the way out. A new state needs a row |
| `docs/passkeys.md` | How passkey accounts work, what was tried, who pays and what they can't do |
| `docs/verification.md` | How anyone checks a party without us, and what no check can see |
| `docs/deployment.md` | How to run a server and a site of your own. Change it with the variables |
| `docs/user-test.md` | How to try it with people, and what they did |
| `docs/device-checklist.md` | What only a person with real phones can test, and what they found |
| `docs/completion-checklist.md` | The gates this project is finished in, with the evidence for each task |

## Setup

Node 22.13 or later and pnpm 11. Rust is only needed for the contracts, and `rust-toolchain.toml`
picks the version.

```sh
pnpm install
pnpm --filter @largesse/core build    # the other packages import its output
pnpm --filter @largesse/web dev       # http://localhost:3000
```

The app looks for a party server at `NEXT_PUBLIC_RELAY_URL`, or `http://localhost:8787`. To run your
own, follow [docs/deployment.md](docs/deployment.md), then run
`pnpm --filter @largesse/relay dev`. A server needs accounts of its own. Two servers sharing a
settler reject each other's transactions, and settlements then wait a minute to retry.

## Before you push

```sh
pnpm lint
pnpm build
pnpm typecheck
pnpm test
cargo test --locked
```

CI runs the same. These need a running site and server, and use testnet:

```sh
pnpm --filter @largesse/web e2e       # E2E_URL and E2E_RELAY_URL pick the target
pnpm demo                             # a whole party without a browser
pnpm verify-party --code <code>       # checks a party from its signed totals and the ledger
```

`pnpm --filter @largesse/web e2e:simulated` and `pnpm --filter @largesse/relay crowd` need neither
the network nor accounts. The second one measures a full party. Never aim a load test at the deployed
server.

## Rules the code depends on

- Money is a `bigint` in the token's smallest unit (7 decimals), or a decimal string on the wire.
  Never a float.
- A total only changes when the server has accepted a note. Until then the note is pending.
- The server writes a note to disk before it acknowledges it.
- Check guests' signatures with `@largesse/core/verify`. The Stellar SDK's own check accepts some that
  the network refuses, and such a note could never be collected.
- Ask what became of a sent transaction before sending it again. The network answers a copy of an
  applied one with an error.
- A settlement batch is stored, with its hash and envelope, before it is sent. Nobody in it goes
  into another batch until the network says it was applied or its time ran out.
- Batches hold 12 budgets. 13 fit and 14 don't.
- Read budgets from the ledger. A contract running the right code doesn't prove its stored state.
- Money counts as refunded or paid when a ledger reading shows it, never because a transaction
  succeeded. Both contracts let a transfer bounce without failing.
- A reading older than the one already stored is dropped. A balance that can't be seen is unknown,
  not zero.
- The browser builds what a passkey approves. It never signs an approval a server sends.
- Never sign on top of a total this browser didn't sign.
- Never log or display a signing key or a host token. The server keeps only the token's hash.
- `/app/recover` must work without the party server.

## Style

- TypeScript is strict. No `any`, no `@ts-ignore`, no `@ts-expect-error`, no swallowed errors.
- Exact dependency versions, and few of them.
- Sentences live in `apps/web/content`: plain, short, dollars only.
- Every page works from 320 pixels wide to a projector, with a keyboard, and with reduced motion.
- One logical change per commit, with a short message that says what it does.
