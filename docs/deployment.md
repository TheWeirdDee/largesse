# Running your own Largesse

You need Node 22.13 or later, pnpm 11 and [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30.
Everything is on Stellar testnet. The server refuses to start for any other network.

A server needs accounts of its own. Two servers with the same accounts reject each other's transactions.

## 1. Accounts and a test dollar

```sh
pnpm install
pnpm --filter @largesse/core build

stellar keys generate largesse-deployer --network testnet --fund
stellar keys generate largesse-issuer
stellar keys generate largesse-recipient

pnpm --filter @largesse/scripts exec tsx relay-accounts.ts
```

Set `STELLAR_CLI` if `stellar` isn't where its installer puts it. The script issues a test dollar of your own
and fills 21 accounts from the one that Friendbot funded. It took two minutes. If the public network
answers badly halfway, run it again: it only does what is missing.

Then write the secrets to `.env`, which git ignores:

```sh
pnpm --silent --filter @largesse/scripts exec tsx relay-accounts.ts --env > .env
echo 'RELAY_DATABASE_PATH=party.db' >> .env
echo 'RELAY_ALLOWED_ORIGINS=http://localhost:3000' >> .env
```

The site has its dollar built in, so that a budget can be taken back without any server. Put yours into
[`network.ts`](../apps/web/lib/network.ts): `token`, `assetIssuer` and `testCelebrant`. Once your server runs, `/network` shows
all three.

Both contracts are already on testnet, and the script uses the hashes of the files in
[`contracts/artifacts`](../contracts/artifacts). Each party and each budget then gets a contract of its own.

## 2. On your computer

```sh
pnpm --filter @largesse/relay dev   # the party server, on port 8787
pnpm --filter @largesse/web dev     # http://localhost:3000
```

To see it work without a browser, with every transaction printed:

```sh
pnpm --filter @largesse/scripts exec tsx live-party.ts http://localhost:8787 http://localhost:3000
```

These steps were tried on 28 December 2026 with a fresh clone and new accounts:
[$127 sprayed and settled](https://stellar.expert/explorer/testnet/tx/3cc7dedcb6880f3251cf66af71b65d64ff17ad239f1b16633af29db7b02cb3ae)
in a dollar that isn't ours.

## 3. On a host

Any host that runs Node works. We use two services on Railway.

| | Party server | Site |
|---|---|---|
| Build | `pnpm --filter @largesse/core build && pnpm --filter @largesse/relay build` | `pnpm --filter @largesse/core build && pnpm --filter @largesse/web build` |
| Run | `node --enable-source-maps apps/relay/dist/relay.mjs` | `pnpm --filter @largesse/web start` |
| Needs | Node 24 and a disk that survives a restart. **Exactly one copy running** | `NEXT_PUBLIC_RELAY_URL` and `NEXT_PUBLIC_SITE_URL` when it is **built** |
| Health | `GET /health` | `GET /` |

- `apps/relay/dist` holds everything the server needs, [`railway.json`](../apps/relay/railway.json) included.
  Upload that folder alone if you like.
- Give the server at least 20 seconds between the signal to stop and the end. It finishes what it is
  writing and tells the phones to come back.
- Two copies would share the settler's account and the database file. Turn off anything that starts a
  new copy before the old one has stopped.
- Behind a proxy, set `RELAY_ADDRESS_HEADER` to the header it overwrites with the visitor's address, such
  as `x-real-ip`. Without a proxy leave it empty, or visitors can choose their own address and escape
  the [limits](security.md#who-a-request-counts-against).
- The database changes its own layout when a new version starts, inside one transaction.

## The variables

| Variable | What it is |
|---|---|
| `STELLAR_NETWORK_PASSPHRASE`, `STELLAR_RPC_URL` | The network |
| `ASSET_CODE`, `ASSET_ISSUER` | The dollar |
| `CHANNEL_WASM_HASH`, `PARTY_WASM_HASH` | The code of the two contracts |
| `RELAY_DEPLOYER_SECRET` | Pays for creating party contracts |
| `RELAY_SETTLER_SECRET` | The only account that may close budgets. It can't choose where money goes |
| `RELAY_FAUCET_SECRET`, `DEMO_POOL_SECRETS` | Test dollars and fees for visitors, and the demo guests' accounts |
| `DEMO_CELEBRANT_ADDRESS` | Who demo parties pay |
| `RELAY_DATABASE_PATH` | Where the server keeps its data |
| `RELAY_ALLOWED_ORIGINS` | Which sites may use it, separated by commas |
| `RELAY_ADDRESS_HEADER` | The visitor's address, behind a proxy |
| `RELAY_GRANTS_PER_DAY` | Test accounts opened and test dollars given in 24 hours, to everybody together. 600 when it's empty, 2,000 at most. A new wallet or passkey takes two |
| `RELAY_PORT` | 8787 when it's empty. `PORT` wins, where a host sets it |
| `NEXT_PUBLIC_RELAY_URL` | Where the site finds the server. `http://localhost:8787` when it's empty |
| `NEXT_PUBLIC_SITE_URL` | The site's own address, for links and codes |

## Looking after it

- Accounts run dry. Run `relay-accounts.ts` again to top them up.
- Stellar archives contract code nobody pays rent for. `scripts/keep-alive.ts` extends it.
- [Backups](security.md#backups) are up to you. `scripts/check-backup.ts` tells whether a copy is whole.
