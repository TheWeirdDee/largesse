# Contracts

## channel

Vendored without edits from [stellar-experimental/one-way-channel](https://github.com/stellar-experimental/one-way-channel)
at commit `25dea1b303495a7a4184af7605bbb7671ff08da6`, Apache-2.0 (see `channel/LICENSE`).
Upstream states that its contracts have not been audited.

`stellar contract build --package channel` with Stellar CLI 30.1.0 and Rust 1.94.1 gives
`34c91b5730d88aba93ec8acf7a61447c1c42a717f44111a3bd06a4b71b0eeee7`, the same hash as building
the upstream repository at that commit. The Cargo workspace sits at the repository root because
the package path is part of what decides the hash.

## artifacts

The built wasm files that are deployed to testnet.
