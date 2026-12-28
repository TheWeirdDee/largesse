# Contracts

| | [`party`](party) | [`channel`](channel) |
|---|---|---|
| What it does | Collects from the guests' budgets and pays the celebrant, nobody else | Holds one guest's budget and honours the totals they signed |
| Written by | This project, MIT | [stellar-experimental/one-way-channel](https://github.com/stellar-experimental/one-way-channel), commit `25dea1b303495a7a4184af7605bbb7671ff08da6`, [Apache-2.0](channel/LICENSE). Copied without edits |
| Tests | 23 | 26, its own |
| Audited | No | No. Its authors say the same |
| Code on testnet | `f35cdc004b7bab8b87b361617170799985d97c1da361153665765dee67a09d68` | `34c91b5730d88aba93ec8acf7a61447c1c42a717f44111a3bd06a4b71b0eeee7` |

Neither has an administrator or an upgrade. Every party and every budget is a contract of its own with
this code, so there isn't one address to list. [The evidence](../docs/evidence#parties) has the address of
each recorded party. Both files are in [`artifacts`](artifacts).

## Build them yourself

With Rust 1.94.1, which [`rust-toolchain.toml`](../rust-toolchain.toml) picks, and Stellar CLI 30.1.0:

```sh
stellar contract build --package party
stellar contract build --package channel
sha256sum target/wasm32v1-none/release/{party,channel}.wasm
```

From a fresh clone of commit `f765c8c` on 28 December 2026, on Windows, that gave exactly the two hashes above. The
Cargo workspace sits at the root of the repository because the path of a package is part of what decides the hash.
The channel also comes out the same when it is built in its own repository.

To see the code a deployed contract runs:

```sh
stellar contract info hash --id <contract> --network testnet
```

`pnpm verify-party` does this for a party and all its budgets.

## Stellar's registry

We looked at having the code listed as verified, and didn't do it. Both standard ways put extra
information about the source inside the wasm file, or need a release built by a workflow. Either changes the hash, so
every contract here would have to be deployed again and every recorded run would point at older code. A
listing without that check says nothing about the source. Building it as above does.
