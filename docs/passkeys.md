# Passkeys instead of a wallet

A guest or a celebrant without a Stellar wallet can use a passkey: a face, a finger or a screen lock.
Nothing is installed, and nobody sees a recovery phrase, a network setting, an asset or a lumen.

**This is an experiment on testnet.** It was tried in Chromium with a software passkey, never on a real
phone. External wallets work as before and stay on the same list.

## Before and after

Counted from the invitation, after the guest has typed a name. "Confirm" is a prompt of the wallet or the
device.

| Who | With a new wallet | With a passkey |
|---|---|---|
| Guest, before the app | Install or open a wallet, choose a password, write down a recovery phrase, and in Freighter pick Test Net | Nothing |
| Guest, in the app | Pick the wallet, confirm. Set it up, confirm. Fund $50, confirm. **3 taps, 3 confirms** | New passkey, confirm. Fund $50, confirm. **2 taps, 2 confirms** |
| Celebrant, in the app | Pick the wallet, confirm. Set it up, confirm. **2 taps, 2 confirms** | New passkey, confirm. **1 tap, 1 confirm** |
| Each note after that | Nothing to confirm | Nothing to confirm |

`passkeys.simulated.ts`, "a guest with nothing at all sprays after two taps and two passkey prompts",
counts them. Making a passkey for the first time can show a second screen of the device's own.

## How it works

1. The browser makes a passkey and keeps its public key. The private key stays in the device.
2. Our server opens a small contract on Stellar that obeys only that passkey, and pays in $250 of test
   dollars if its owner means to spray. That contract is the account. Its address starts with C.
3. To fund a budget, the browser builds the approval itself: this deposit, this party, this spraying key,
   the 12 hour wait. The passkey signs exactly that. The server puts it in a transaction and pays the fee.
4. Everything after that is the same as with a wallet. Notes are signed by the key in the browser, the
   settlement pays the celebrant, and the rest goes back to the account that funded the budget.

**Neither of our contracts changed.** A budget names whoever funded it, and the network asks that account
for its approval. It doesn't matter to a budget whether the account is a wallet or a contract.

The account and the contract that checks passkeys are the ones Stellar's
[Smart Account Kit](https://github.com/stellar/smart-account-kit) uses, already on testnet. We talk to them
ourselves in [`passkey.ts`](../packages/core/src/passkey.ts) and don't depend on the kit's package: it
brings its own storage, indexer and relayer, and what we need from it is one account with one key.

| On testnet | |
|---|---|
| Account code | `c514d35e…b9e1`, version 0.8.0 |
| Passkey check | [`CC7EKIHQ…PZIOM3F`](https://stellar.expert/explorer/testnet/contract/CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F) |

## The experiment that came first

Before any of it went into the app, [`passkey-experiment.ts`](../scripts/passkey-experiment.ts) played it
through on testnet: [`experiment.json`](evidence/passkey/experiment.json).

| Question | Answer | Transaction |
|---|---|---|
| Can a passkey's account fund a budget? | Yes. $50, with the fee paid by somebody else | [14454fb7](https://stellar.expert/explorer/testnet/tx/14454fb7859bdff39988b9e1dbd3705a7be62ebdbc895fed882cb80bc30ab509) |
| Does it get the exact refund, and can it be the celebrant? | Yes. $17 paid, $33 back | [e9ce3fdc](https://stellar.expert/explorer/testnet/tx/e9ce3fdc2c4a9627f902e43ea806cee67130a7a1ac69ab6ba1a1b9fecc5ad560) |
| Can it take a budget back without our server? | Yes, after a wait of a minute set for the test | [66fac3cb](https://stellar.expert/explorer/testnet/tx/66fac3cbbb25e2af116999c2fa8712e6ddbeaa09da3d6d6f85852797b18c8cd2), [f9cb35bf](https://stellar.expert/explorer/testnet/tx/f9cb35bf4c0c8c1a3e495be0e4004a62fc8678179b7dde6e5abc8183be98b962) |
| Can the money be moved to an ordinary wallet? | Yes | [ed9d8025](https://stellar.expert/explorer/testnet/tx/ed9d80253a74cf21375d09a100acc3a85f7f5e35e2c507cd2abb2ffb5e162c29) |
| Do 12 of them still fit into one settlement? | Yes | [2f21e35b](https://stellar.expert/explorer/testnet/tx/2f21e35b82924b28d4a75d302609c1598c3f9377b2b532d5c7ef00df5c628a9a) |

Ten things that must not work were tried too, and all were refused: a bigger deposit, another party,
another spraying key and a shorter wait than the passkey approved, another passkey, a forged signature,
no approval, the same approval twice, an early refund, and a stranger asking for the money.

The deployed server is tried in the same way by [`probe-relay.ts`](../scripts/probe-relay.ts):
[`probes.json`](evidence/probes.json).

## A whole party

The app itself, on testnet, with a guest and a celebrant who start with nothing and a second guest with an
ordinary wallet: [`passkeys.e2e.ts`](../apps/web/e2e/passkeys.e2e.ts). Balances are read from the ledger
and not from our pages. This is party
[JT8PJQ](https://web-production-d32b1011.up.railway.app/r/JT8PJQ), on the deployed site and server, on the night of
27 December 2026.

| Step | Result | Transaction |
|---|---|---|
| Passkey guest funds $50 | $200 left in the account | [be91985a](https://stellar.expert/explorer/testnet/tx/be91985ac251eaa4ed04cd8fb5213a5acdf6e58e62951fed4660d9316cc710df) |
| Wallet guest funds $50 | | [bff838ae](https://stellar.expert/explorer/testnet/tx/bff838aea323dedc7fb61eefdf11c96b15a87986642d899e5a06a1f235bb6c65) |
| They spray $37 and $5, with a page reload in between | | None. Notes don't touch the network |
| Settlement | $42 to the celebrant's passkey account. The passkey guest has $213, which is $250 less $37 | [162e44d2](https://stellar.expert/explorer/testnet/tx/162e44d23037b801edb1486c9f6d1bf30901ca69e79868a9a4f4afb23e57a7c3) |
| The celebrant moves $42 to a wallet from another device, without the party server | $0 left | [7ead7a5a](https://stellar.expert/explorer/testnet/tx/7ead7a5a5723f335c96e0fb7cd7f62ec44ee95e84416fe9a757e2a9e5eb3289d) |
| Another budget is opened with a wait of a minute | $230 left | [a2705b55](https://stellar.expert/explorer/testnet/tx/a2705b55897a8862f34fee5002f5fa92ec5bd6e02024b3bcfac9d7bc3d8df247) |
| It is taken back on another device, without the party server | $250 again | [187c38ff](https://stellar.expert/explorer/testnet/tx/187c38ff04c5c3795760ab48636d2da83fb58c19cd92a11a572b77fc99765104) |

## Who pays

| | Costs | Paid by |
|---|---|---|
| Opening a passkey's account | 0.011 XLM. No reserve and no trustline | The server |
| $250 of test dollars | 0.010 XLM | The server |
| Opening a budget | 0.016 to 0.035 XLM | The server for a passkey, the guest for a wallet |
| A share of the settlement | 0.004 to 0.023 XLM, less with more guests | The server |
| Taking a budget back alone | 0.015 and 0.013 XLM | A throwaway account the browser makes, filled by testnet's Friendbot |

An ordinary wallet needs more of our lumens: 5 XLM, most of it held back by Stellar for the account and the
trustline.

**Testnet pays for this today, and nothing else does.** Test lumens and test dollars are free and worthless.
With real money four things would be different, and none is built:

- Whoever runs the party pays the fees, or takes them from what is sprayed.
- Nobody hands out dollars. Guests would have to bring their own to an address that starts with C, and not
  every exchange or wallet can send there yet.
- Friendbot doesn't exist on the main network. A guest alone would need a little XLM of their own, or
  another sponsor, to take a budget back.
- Free accounts attract people who want free accounts. The limits in [security.md](security.md) protect a
  test server's lumens. They aren't a defence against somebody determined.

## What it can't do

- **The passkey only works on this website's address.** If the address is lost for good, nobody can use
  the account again, though it is still on Stellar. An external wallet doesn't have this problem. That is
  why `/recover` offers to move the money to any wallet.
- **Losing the passkey means losing the account.** There is no second key and no recovery phrase. Phones
  usually copy passkeys to the owner's Apple or Google account, but we can't check that.
- **The device doesn't say what is being approved.** It shows the website's name and not the amount. The
  page does, and the browser builds what is signed itself instead of signing what a server sends.
- **The server can sit on an approval.** It could say a budget wasn't opened and still open it within about
  three minutes. The money is then in the guest's own budget at the right party. The guest finds it on
  `/recover` and takes it back.
- **Finding a forgotten budget goes back about seven days**, because Stellar's public server forgets events.
  The browser's own list and the budget's address have no such limit.
- **The account can be archived** after about seven days without use, like a budget. It should come back when
  it is used. That hasn't been tried.
- **The account code is young.** Stellar calls the kit's software unaudited. OpenZeppelin's contracts
  underneath were audited in another version than this one.

## Interruptions

| What happens | Then |
|---|---|
| The passkey prompt is refused or closed | Nothing was sent. The page says so, and trying again is safe |
| The account's opening is cut off | The browser saved the passkey first. "Your passkey" finishes the same account. No second one is made |
| The budget's opening is cut off | The browser saved the budget's address first, and asks Stellar what became of it before anything else |
| Two quick taps | One passkey and one budget |
| The network refuses the approval | The guest is back where they were, with their money |
| The browser has no passkeys | The choice isn't shown. The wallets are |

All of these are in [`passkeys.simulated.ts`](../apps/web/e2e/passkeys.simulated.ts).

## The less convenient cases

With software passkeys in a desktop browser. None of this has been seen on a real phone.

| Case | What the guest gets | Tried |
|---|---|---|
| Returning on the same browser | "Your passkey" is first in the list, and no prompt is needed to look | Pretend ledger |
| The page is loaded again during the party | Straight back to spraying, with the total they had | Testnet |
| The browser's storage was cleared | "A passkey you made here before" finds the account again. The spraying key of an open budget is gone, so that budget can only be settled or taken back | Pretend ledger, and testnet for finding the account |
| Another device that shares the passkey | The same account, and its budgets on `/recover` | Testnet, with a copied software passkey |
| A passkey that was deleted, or isn't on this device | "No passkey was used, so nothing happened." A new one or a wallet can be chosen | Pretend ledger |
| A passkey that was never used here | "That passkey has no account here" | Pretend ledger |
| Nobody can pay the fees any more | "We can't pay the fee for another budget right now. Nothing was funded", and when to try again | Pretend ledger |
| No passkeys in this browser | The wallets, without a word about passkeys | Pretend ledger |
| The passkey is lost for good | Nothing can be done, for the guest or for us. A budget that is still open settles as usual, and the refund goes to an account nobody can use | Not a test. It follows from the account having one signer |
