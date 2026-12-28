# Gate zero report

Every check ran on Stellar testnet (protocol 30) on 26 December 2026. Each script in
`scripts/gate0/` prints one JSON result and saves it in `docs/evidence/gate0/`. The numbers below
come from those files unless the text says otherwise.

## Result

**Build path: payment channels with a party contract.** It works on the real network. No fallback
is needed.

**Since then.** This report is kept as it was written, before the product. The party server and the site
now run on Railway, so check 10 is settled. Check 8 was done in the product itself: a guest set up xBull,
funded a budget and got the refund [on a real iPhone](device-checklist.md#what-people-have-found-so-far) on
27 December. Notes were flicked on it too, but nobody timed them, so check 7 is still not measured. The separate
probe built for both is gone, because it used another wallet library than the product does. Parties played on the deployed product are in
`docs/evidence/live/`.

| Check | Result |
|---|---|
| 1. Tooling | Pass |
| 2. Testnet funds | Pass |
| 3. Dollar token | Pass, own test dollar |
| 4. Channel deploy and open | Pass |
| 5. Commitments and close | Pass |
| 6. Contract as recipient, batches | Pass, up to 13 channels in one transaction |
| 7. Flick speed on a phone | **Not measured.** The probe is ready and needs a public host |
| 8. Wallet on a phone | **Not tested.** The probe is ready and needs a public host and a phone |
| 9. Ordinary payment baseline | Recorded |
| 10. Hosting | **Blocked.** No relay host yet, and the Vercel API can't be reached from the build machine |

## What changed from the plan, and why

### 1. Closing a channel can't be open to anyone

The plan let anyone call `close_all`. The channel's `close` pays one commitment and refunds the
rest in the same call, and every older commitment a guest signed stays valid. So a guest who
sprayed $100 could close with their own first $1 commitment and get $99 back. There is no challenge
period and no way to undo it.

The channel also has `settle`, which pays without refunding. An old commitment there does no harm,
because a newer one still collects the difference. The party contract uses both:

| Call | Who | What it does |
|---|---|---|
| `settle_all` | Anyone, at any time | Pays the celebrant what each commitment is worth. Channels stay open |
| `close_all` | Only the settler, fixed at creation | Pays the rest and refunds each guest |
| `pay_out` | Anyone | Sends whatever the party holds to the celebrant |

The celebrant, the token, the settler and the channel code are fixed at creation. There is no admin
and no upgrade.

**The trust this adds.** The settler is the relay's key. It can't take money or redirect it. It can
close with an older commitment or not close at all. In the first case the celebrant is underpaid
and the guest keeps the difference. In the second, anyone holding the latest commitments can still
pay the celebrant with `settle_all`, and each guest gets the rest back alone after the waiting
period.

### 2. A party settles in one transaction only up to a limit

The limit is 16,384 bytes of contract events per transaction. Each channel adds about 1,220 bytes,
so 13 fit and 14 don't. The settlement worker will close 12 at a time. A party of up to 12 guests
settles in one transaction and a bigger one takes more. The product shows the real count.

### 3. A guest signs a zero when joining

The channel refuses an unsigned zero, so a guest who never sprays could not be refunded by
`close_all`. Signing a zero commitment on joining fixes that.

### 4. Matching code doesn't prove honest state

The party contract checks that each channel address runs the expected code. That doesn't prove who
wrote the channel's stored state, because a contract can be changed into channel code after writing
anything it likes. So the contract measures real token balances before and after each call and
reports only what moved. The relay will read a channel's whole stored state before accepting a
guest, including the closing marker, which the channel has no getter for.

## Checks in detail

### 1. Tooling

`g01-tooling.ts`: Stellar CLI 30.1.0 (the plan named 30.0.1, and 30.1.0 is the current release),
rustc 1.94.1 with `wasm32v1-none`, Node v24.13.1, pnpm 11.5.0.

### 2. Testnet funds

`g02-funds.ts`: three accounts, one Friendbot request each, no retries. Every other account was
funded from the deployer.

| Account | Address |
|---|---|
| deployer | `GDB4E5HOPWMUJGVDGX7J7Y4VSK6MWAUE2HB2XHH6XN5M5XK3C2ZGLSOT` |
| funder1 | `GC754BW6HJXOMKVJKUEXJB6HETSVHJUZNRNVWFKMRL7N242DVVTCF5C2` |
| recipient | `GCSSDRJTPSLYXWY4PYMNKMPBO3JOZPB6PGYMUJXOQ7CA42X3E66MUW4K` |

### 3. Dollar token

`g03-dollar.ts`: a test dollar issued by this project. It has no value outside testnet. Circle's
testnet USDC was not used, because its faucet needs a captcha and gives too little for a demo that
runs repeatedly.

- Asset: `USD:GCA7CXWIOXBTZLEWWJ7BRSUHAFRNQL4KEBGOWHV7KAW3QZQX74A3F7HI`
- Contract: [CA2OJK..URUQ](https://stellar.expert/explorer/testnet/contract/CA2OJKDEXUDJJYH7NM6I2VLMSDVWROYTBBEG5RDE66CAAKVXVURIURUQ), 7 decimals
- Issued [520d78e5](https://stellar.expert/explorer/testnet/tx/520d78e56816dd92c6f5057c1fe0e9b8e924e33b53c20a8568e47b3e6db5a294), moved through the contract [01d73511](https://stellar.expert/explorer/testnet/tx/01d73511a4614805a9088a971e2fad3d65841ce17677fd4f2a640f5e8575cdfc) in 2.8 s

### 4. Channel deploy and open

`g04-channel.ts`: `stellar-experimental/one-way-channel` at commit
`25dea1b303495a7a4184af7605bbb7671ff08da6`, Apache-2.0, not audited. Its own 28 tests pass.

- It is vendored without edits. It deploys on protocol 30 with soroban-sdk 25.3.0, so no version bump was needed.
- Our build gives the same hash as building upstream: `34c91b5730d88aba93ec8acf7a61447c1c42a717f44111a3bd06a4b71b0eeee7`
- Upload [7bd59aa7](https://stellar.expert/explorer/testnet/tx/7bd59aa73718e135e590adf249f6862c2fcdea49eff980a6203919bcab6121b0) in 4.4 s. Open with $20 [6abdaad0](https://stellar.expert/explorer/testnet/tx/6abdaad0ebecc9060d1234e835f1ab525cbdc5d5aeb54a6f507b567a7a85706c) in 4.3 s, for 0.0150 XLM. Channel [CDB7NO..TZAH](https://stellar.expert/explorer/testnet/contract/CDB7NOYAWTLT54KBHY7VGHU4LVW46R2XCGQFGZLL6PCN3EEQLPA2TZAH)
- Opening through the upstream factory also works [9b4a3752](https://stellar.expert/explorer/testnet/tx/9b4a37527f85432c313c97e79e1b31c276d909c619122dca6c8d60016c57d590). The product won't use it: the factory's admin can swap the channel code, and the party contract's own code check makes it unnecessary.
- Ledgers closed every 5.0 s on average over 199. A 12 hour waiting period is 8,640 ledgers.

### 5. Commitments and close

`g05-commitments.ts`: our bytes equal the contract's `prepare_commitment` for five amounts, zero
included. Signed $1, $3 and $7, then closed with $7: the recipient got $7 and the guest got $13
back in one transaction [0ad3db5d](https://stellar.expert/explorer/testnet/tx/0ad3db5d82000bb9cef760d1c29a1274c63ad70883ecfc7e36fff700567e1011), in 5.9 s.

| Attempt | Outcome |
|---|---|
| $3 commitment after closing at $7 | Paid nothing more [160e7e0f](https://stellar.expert/explorer/testnet/tx/160e7e0f486ec06659c18ca2767546e2c6a9e7434d521def8cded106b1304172) |
| More than the channel holds | Refused, $20 still in the channel |
| Signed by another key | Refused, $20 still in the channel |
| Signed for another channel | Refused, $20 still in the channel |
| Unsigned zero | Refused, $20 still in the channel |
| Signed zero | Returned the full $20 [918780e9](https://stellar.expert/explorer/testnet/tx/918780e90077712d879dbd36db6d6531483a3069608cda41f3b3bae0e177adcf) |

The four refusals happened in simulation, so they have no transaction hash.

`@stellar/mpp` 0.7.1 was compared in a scratch folder by hand, not by a saved script. Its own check
accepts our bytes. Its client asks an RPC server to simulate every commitment before signing, which
rules it out for instant flicks, so the product signs with `packages/core`.

### 6. Contract as recipient, and batches

`g06-batch.ts`: every channel pays the party contract, and every guest is a separate account. In
"mixed" runs one guest in five never sprays. In "worst case" runs every guest sprays and gets a
refund.

| Channels | Run | Outcome | Confirmed in | Event bytes | Instructions | Fee (XLM) | Transaction |
|---|---|---|---|---|---|---|---|
| 1 | mixed | Closed, all 1 refunds right | 3.6 s | 1,624 | 4.2 M | 0.0123 | [4276d8fb](https://stellar.expert/explorer/testnet/tx/4276d8fbb3910c455bc844f17d2b6904d5eb57e8a46004d5acac67914e890285) |
| 5 | mixed | Closed, all 5 refunds right | 2.3 s | 6,100 | 18.0 M | 0.0200 | [23d15b2e](https://stellar.expert/explorer/testnet/tx/23d15b2e6c13b94311b1fd4ce9d82c41eef55365b9c7269bb751bfe1af8cf2a9) |
| 10 | mixed | Closed, all 10 refunds right | 2.2 s | 11,796 | 35.8 M | 0.0298 | [90e17b89](https://stellar.expert/explorer/testnet/tx/90e17b89f559345bcff8777e3c91a3fbdf03b64d575c66240841d5684b774225) |
| 11 | worst case | Closed, all 11 refunds right | 2.2 s | 13,824 | 39.9 M | 0.0332 | [7c7816b5](https://stellar.expert/explorer/testnet/tx/7c7816b5a775f7727a01f027c9d7562cfde5c1f7d76f2b868275a8a98ab56569) |
| 12 | worst case | Closed, all 12 refunds right | 3.0 s | 15,044 | 43.5 M | 0.0353 | [03727aff](https://stellar.expert/explorer/testnet/tx/03727aff56d3893ff493fa438a1a1de20a430c8f7233341d1609649b774cdec6) |
| 13 | worst case | Closed, all 13 refunds right | 2.4 s | 16,264 | 47.0 M | 0.0374 | [9111ee3f](https://stellar.expert/explorer/testnet/tx/9111ee3fd58aeacaddda515c97a95af2f6c07e61c6d39c3a22e94532aeadfcba) |
| 14 | worst case | Rejected whole, nothing moved | | not reported | | | [2ee5d0ff](https://stellar.expert/explorer/testnet/tx/2ee5d0ff934644713c01ace73a2c7c7d6d94171a23167a0cdb04cbd8ceb75587) |
| 20 | mixed | Rejected whole, nothing moved | | not reported | | | [0a369a36](https://stellar.expert/explorer/testnet/tx/0a369a364708c6d0acdfe7a299874d5a362813d9c52a38ab5b107e96d93d3afb) |

The network's rejection only says a resource limit was exceeded. That it is event bytes is our
reading: 14 worst case channels would need about 17,500 of 16,384, while instructions, ledger
entries and transaction size were all under a quarter of their limits at 13.

`g06-authority.ts`, on party [CDHPAN..CSCT](https://stellar.expert/explorer/testnet/contract/CDHPAN4D4ISZPP5II6KCIJXHKVXH7ADESODQFGTRCBCVWSYMLDEZCSCT):

| Attempt | Outcome |
|---|---|
| Guest closes with their own old $1 commitment after signing $15 | Refused on chain [832dab5a](https://stellar.expert/explorer/testnet/tx/832dab5a6d67afb0f0fe227bd8e1295dc4869591676325ff0e42e749aeeda3cb), nothing moved |
| Another guest settles that old commitment | Celebrant gets $1, $19 stays in the channel [b517a95e](https://stellar.expert/explorer/testnet/tx/b517a95e31229680959f0b1be71b06a15016e5ba8ad5cc0e4302bd327e2b270a) |
| Settler closes with a forged item, an address that isn't a channel, and the real $15 | The two bad items are skipped. Celebrant is at $15, guest gets $5 back [6375ba5d](https://stellar.expert/explorer/testnet/tx/6375ba5d4defe99f0430c7219e0927991f8de1eb09d22ee9625df2f69bfdfb3b) |
| Settler closes the same channel again, plus a guest who never sprayed | Nothing paid twice, full $20 returned [7cbb9a1d](https://stellar.expert/explorer/testnet/tx/7cbb9a1d5825333121abe19ef4686d8815e1e960a4f91c141d870d02c4270a65) |

`g06-recovery.ts`: nobody settles. The guest starts closing [4f7fdd82](https://stellar.expert/explorer/testnet/tx/4f7fdd825bbe94d7cba342d645e59e6f8b59f304efaa4671b4be96519ef2151b), an early
refund is refused, and 102 ledgers later the guest pulls back all $20 alone [6cc1ed19](https://stellar.expert/explorer/testnet/tx/6cc1ed19a981a9d19bc4e19eb30172a2c6778bd8d5b4def3634ea9fd5169d048).

The party contract has 20 tests that run against the built channel code. As a check on the tests
themselves, removing the settler's authorization fails three of them and removing the code check
fails one.

### 7. Flick speed

Not measured on a real network yet. In a trial run on the build machine alone, with no network in
between and no saved result, signing a flick, verifying it, writing it to disk and acknowledging it took a median of 10.9 ms over 50
flicks. That shows the work itself is small. It says nothing about mobile data.

### 8. Wallet on a phone

Not tested on a phone yet. The same steps work with a script in place of the wallet: a brand new
account went from nothing to an open $5 channel with two signatures. The first creates the account
and adds the test dollar
[0f7bdbd8](https://stellar.expert/explorer/testnet/tx/0f7bdbd8993dcc48d922ac7ceb2b774ece5c5136d5ded46e738bd6a9a194cf8c), the second opens the channel
[fe9b597d](https://stellar.expert/explorer/testnet/tx/fe9b597df4de53bb75dbe31c96fbff4e47380be602fd04d39aadf115558b6467).

The wallet kit named in the plan installs 397 packages, including hardware wallet and WalletConnect
code. Of its wallets, Albedo and xBull are the two expected to work in an ordinary phone browser. If
the phone test passes, the product should load only those two.

### 9. Ordinary payments, for comparison

`g09-baseline.ts`: ten payments of $1, one after another. From sending to confirmed, the median was
4.4 s and the 95th percentile 4.5 s. With simulation included, the median was 4.9 s.

### 10. Hosting

- **Relay.** Vercel's own documentation closes a WebSocket when its function reaches its maximum
  duration (300 s on Hobby, 800 s on Pro) and offers no broadcast between instances. The relay needs
  one always-on process with a disk. The host is still to be set up.
- **Web app.** `vercel.com` loads from the build machine, but `api.vercel.com` times out, so the CLI
  can't deploy from this network yet.

## To handle in the build

- Testnet archives contract code and state after 120,960 ledgers (7 days) without an extension. The
  channel code, party code and token must be extended so the demo still works during judging.
- Failed items are isolated, but running out of the event limit is not: the whole transaction fails.
  The worker must keep to its batch size.
