# Passkeys instead of a wallet

A guest or a celebrant without a Stellar wallet can use a passkey: a face, a finger or a screen lock.
Nothing is installed, and nobody sees a recovery phrase, a network setting, an asset or a lumen.

**This is an experiment on testnet.** It was tried in Chromium with a software passkey, never on a real
phone. The real phone that has held a party used the xBull wallet. External wallets work as before and stay
on the same list.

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
3. The browser reads from Stellar how the account was opened and who it answers to, and goes on only if that is
   this passkey alone. [Why](#whose-account-it-is).
4. To fund a budget, the browser builds the approval itself: this deposit, this party, this spraying key,
   the 12 hour wait. The passkey signs exactly that. The server puts it in a transaction and pays the fee.
5. Everything after that is the same as with a wallet. Notes are signed by the key in the browser, the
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

### What an approval covers

| | |
|---|---|
| Covered by the signature | Every call and its arguments: the channel's code, the dollar, the amount, the spraying key, the party, the wait. For a move or a refund, the contract, the amount and where it goes. Also the account, the network, a number that is used once, and the ledger it runs out in, about three minutes later |
| Checked by the network | That the passkey signed exactly this, on this website, and that its owner was verified by the device |
| Left to the server | Whether to send it, and which of its own accounts pays the fee |

So the server can refuse or wait. It can't change anything, and it can't use an approval twice. A page that lies is
another matter: the browser runs what this website serves, and the passkey's prompt doesn't show the amount.

### Whose account it is

Our server sends the transaction that opens the account. The account's address follows from who sent it and a random
number, and **says nothing about who holds the keys**. A dishonest server could open it with a second key of its own, and
empty it later. That the guest's passkey is one of the keys proves nothing.

What can move an account's money was read from [its code](https://github.com/OpenZeppelin/stellar-contracts/blob/v0.8.0/packages/accounts/src/smart_account/storage.rs)
and from accounts on testnet: a signer named in one of its rules, a policy of such a rule, or new code. Adding any of them needs
the approval of a signer it already has. The contract that checks passkeys has no owner, no storage and no way to be changed.

So before money goes in, the browser asks Stellar's own server two things. It does so for a guest before every budget, and for
a celebrant before the page says the account is ready. It makes no difference whether the account was made there a second ago or found again on
another device ([`proveOwned`](../apps/web/lib/stellar/passkeys.ts)).

| Question | Asked | Answer needed |
|---|---|---|
| Who does the account answer to now? | Every time | The known code, one rule for everything, no policy, and one signer: this passkey ([`readControl`](../packages/core/src/ledger.ts)) |
| How was it opened? | Once, and the browser remembers a yes | By a transaction with the known code, this passkey and nobody else ([`opensOnlyFor`](../packages/core/src/passkey.ts)). An address can only be opened once |

The second question is needed because the first one alone could be fooled: code made for it could leave a key in a place nobody
looks, and then change itself into the known code.

When an account is found again, the ledger says which public key belongs to the passkey. Whoever opened the account
wrote that down, so the passkey's own signature has to fit that key as well.

| Case | What happens | Test in `passkeys.simulated.ts` |
|---|---|---|
| New account, only the passkey | Used | "a guest with nothing at all" |
| New account with a second key, or somebody else's key | Refused before any money moves | "gets no money where it was made", "a server that keeps a key" |
| Found on another device or after clearing the browser, only the passkey | Used | "the owner's passkey works on another device" |
| The same with a second key | Refused | "gets no money on another device either", "after the browser forgot everything" |
| A key that was added later | Refused, even where the account was checked before | "when the key came later" |
| Another key under the passkey's name | Not taken for the passkey's account | "another key under the passkey's own name" |
| Remembered by an older version of the page | Checked like any other | "what older versions of the page remembered" |

Until 28 December 2026 an account found again wasn't checked at all, and before that day no account was. An independent review of the source
found the first gap.

**What is left.** Stellar's public server forgets transactions after about seven days. A browser that checked an account in time goes on using it.
On a device that sees it for the first time after that, the page can't answer the second question. It says so and asks for a new passkey. In
every refused case the owner can still move out what is in the account, on `/app/recover`.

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
[JT8PJQ](https://web-production-d32b1011.up.railway.app/app/r/JT8PJQ), on the deployed site and server, on the night of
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
  why `/app/recover` offers to move the money to any wallet.
- **Losing the passkey means losing the account.** There is no second key and no recovery phrase.
  [When exactly](#when-an-account-is-lost).
- **The device doesn't say what is being approved.** It shows the website's name and not the amount. The
  page does, and the browser builds what is signed itself instead of signing what a server sends.
- **The server can sit on an approval.** It could say a budget wasn't opened and still open it within about
  three minutes. The money is then in the guest's own budget at the right party. The guest finds it on
  `/app/recover` and takes it back.
- **An account older than about seven days can't be paid into from a new device.** [Why](#whose-account-it-is).
- **Finding a forgotten budget goes back about seven days**, because Stellar's public server forgets events.
  The browser's own list and the budget's address have no such limit.
- **The account can be archived** after about seven days without use, like a budget. It should come back when
  it is used. That hasn't been tried.
- **The account code is young.** Stellar calls the kit's software unaudited. OpenZeppelin's contracts
  underneath were audited in another version than this one.

## When an account is lost

The account has one signer, the passkey. We configured no second signer, no guardian and no recovery, and nobody can add
one without the passkey. So everything depends on whether the passkey still exists somewhere.

| What happened | The account |
|---|---|
| The phone is lost, and the passkey was synchronised to the owner's Apple, Google or password manager account | **Fine.** They sign in on a new device, open `/app/recover`, and choose "A passkey you made here before". The address is stored in the passkey itself |
| The phone is lost, and the passkey existed only there. Windows Hello and hardware keys often work like this | **Lost for good** |
| The owner deleted the passkey, and it's gone from every synchronised device | **Lost for good**, unless their password manager can bring it back |
| The owner lost the Apple or Google account that held it, and every device that had it | **Lost for good** |
| The browser's storage was cleared | **Fine.** The passkey isn't kept there. The spraying key of an open budget is, so that budget can only be settled or taken back |
| This website's address is gone for good | **Lost**, until somebody serves the page at that same address. A passkey works for one address only |
| Largesse's server is gone, and the website is still there | **Fine.** `/app/recover` doesn't need the server |

"Lost" means the dollars stay in the account and nobody can move them: not the owner, not us, not Stellar. A budget that
is still open settles as usual, and its refund goes to that same account.

**We don't warn anybody whose passkey exists on one device only.** Browsers do say whether a passkey can be synchronised. The
app doesn't read it yet. What protects a guest or a celebrant today is moving the money to a wallet on `/app/recover`
soon after the party. That needs one approval.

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
| Another device that shares the passkey | The same account, once Stellar shows that nobody else has a key to it, and its budgets on `/app/recover` | Testnet, with a copied software passkey |
| A passkey that was deleted, or isn't on this device | "No passkey was used, so nothing happened." A new one or a wallet can be chosen | Pretend ledger |
| A passkey that was never used here | "That passkey has no account here" | Pretend ledger |
| Nobody can pay the fees any more | "We can't pay the fee for another budget right now. Nothing was funded", and when to try again | Pretend ledger |
| No passkeys in this browser | The wallets, without a word about passkeys | Pretend ledger |
| The passkey is lost for good | Nothing can be done, for the guest or for us. A budget that is still open settles as usual, and the refund goes to an account nobody can use | Not a test. It follows from the account having one signer |
