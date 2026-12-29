# Getting money out

Every place money can be left behind, who can get it out, and where that was tried. "Testnet" means a
real transaction on Stellar. "Pretend" means tests with a pretend ledger or the network's own test
environment. On a real phone only the first row was tried: the party ended and the unused $3 came back to an
[iPhone with the xBull wallet](device-checklist.md#what-people-have-found-so-far).

Two facts decide all of it:

- Only the wallet or passkey that funded a budget can take it back, after 8,640 ledgers, about 12 hours.
- A party contract can only pay its celebrant, and anybody may tell it to.

## With a way out

| # | What happened | Who acts, and how | Needs our server? | Tried |
|---|---|---|---|---|
| 1 | The party ended and everything works | Nobody. The server settles, and unused money comes back | Yes | Testnet: every party in [`docs/evidence/live`](evidence/live) |
| 2 | A guest wants out while the party goes on | The guest, on `/app/recover` or in their wallet. The server sees it within five minutes, pays what was sprayed and returns the rest | No. With it, it takes minutes and not 12 hours | Testnet: [`leaves-4`](evidence/live/leaves-4.json). [Asked](https://stellar.expert/explorer/testnet/tx/0dab3693e9b35f616b413bbd4cab539d3e37f0f290f6ee2cb64e514a13389440) ([Horizon](https://horizon-testnet.stellar.org/transactions/0dab3693e9b35f616b413bbd4cab539d3e37f0f290f6ee2cb64e514a13389440/operations)), noticed after 75 s, [settled](https://stellar.expert/explorer/testnet/tx/54ae5b0bb2c0071d7551a21577e03a2a0ce68c60b3c81eac0c911fbdf7241ea2) ([Horizon](https://horizon-testnet.stellar.org/transactions/54ae5b0bb2c0071d7551a21577e03a2a0ce68c60b3c81eac0c911fbdf7241ea2/operations)). Pretend: "is settled right away while the party goes on" |
| 3 | Largesse is gone, and nobody kept a total | The guest, on `/app/recover`: ask, wait, take | No | Testnet, with every request to the party server blocked and a wait of a minute: [`recovery.e2e.ts`](../apps/web/e2e/recovery.e2e.ts). With the real 12 hours: [three budgets](#the-12-hour-wait), by a script |
| 4 | Largesse is gone, and somebody has the signed totals | Anybody, with `pnpm pay-celebrant`. The celebrant is paid, then guests take the rest back as in 3 | No | Testnet: `without-us-3`. Pretend: "anyone can settle, and an old commitment does no harm" |
| 5 | A budget was funded, but the guest never got into the party | Nobody, when it was funded on our page: the server [finds it](#a-party-that-fills-up-or-ends-while-somebody-pays) and lets the guest in, or sends everything back if the party is over. Otherwise the guest, on `/app/recover` | Only for the first | Testnet: [`funding.e2e.ts`](../apps/web/e2e/funding.e2e.ts), "a payment whose answer was lost comes back in full" |
| 6 | The page closed while the budget was being funded | The guest opens it again. It finds the same budget and doesn't pay twice | Yes. Without it, as in 3 | Testnet: `funding.e2e.ts`, "a page closed while Stellar confirms finds its budget again" |
| 7 | The browser forgot everything, and the guest has no address | The guest, on `/app/recover`, with nothing but the wallet. Horizon remembers which contracts it paid | No | Testnet: `recovery.e2e.ts`. It starts from an empty browser |
| 8 | A guest's account can't take the refund | The money stays in the budget and the party stays open. The guest accepts the dollar again, and the host's page, the server or `/app/recover` sends it | No | Testnet: `bounced-2`, `mixed-4`. Pretend: `trouble.simulated.ts`, "a refund that bounces keeps the party open" |
| 9 | The celebrant's account can't take the money | It waits in the party contract. Once the account can take it, the server tries again, or anybody runs `pnpm pay-celebrant` | No | Testnet: `mixed-4` by the server. By hand: [bounced](https://stellar.expert/explorer/testnet/tx/7f4869610ea901b685b63366426cebdfd7a053094070fd15ebe1cdd0276fa74c) ([Horizon](https://horizon-testnet.stellar.org/transactions/7f4869610ea901b685b63366426cebdfd7a053094070fd15ebe1cdd0276fa74c/operations)), [paid](https://stellar.expert/explorer/testnet/tx/9df7d4f1381f0f4ffcf375ef05713e0a46cb389eaf8dd83066a500455fc8e91b) ([Horizon](https://horizon-testnet.stellar.org/transactions/9df7d4f1381f0f4ffcf375ef05713e0a46cb389eaf8dd83066a500455fc8e91b/operations)) |
| 10 | The server stopped while settling | The server, when it is back. It asks what became of the old transaction first | Yes. Without it, as in 3 and 4 | Testnet: `mixed-4`, `restart-5`. Pretend: "restarting during a settlement" |
| 11 | The host never ends the party | The server ends it after 72 hours without a note. A guest needn't wait, as in 2 | No | Pretend, with a clock that was moved: "ends by itself after three quiet days" |
| 12 | Somebody sent dollars straight to a budget | They count as that guest's and come back with the rest | As in 1 or 3 | Pretend: "accounts for money the guest added to the budget later" |
| 13 | Somebody sent dollars straight to the party contract | They go to the celebrant with the next payout | No | Pretend: "money sent straight to the party goes to the celebrant" |
| 14 | Stellar archived the budget or the party after seven days | The same steps. The transaction restores the contract first | No | **Simulated only.** [See below](#archived-contracts) |
| 15 | A budget was funded with a passkey, and Largesse is gone | The guest, on `/app/recover`, on any device that has the passkey. A throwaway account made in the browser pays the fee. On testnet Friendbot fills it | No. But the page has to be at the same web address, see below | Testnet, with a wait of a minute: [`passkeys.e2e.ts`](../apps/web/e2e/passkeys.e2e.ts). [Opened](https://stellar.expert/explorer/testnet/tx/a2705b55897a8862f34fee5002f5fa92ec5bd6e02024b3bcfac9d7bc3d8df247), [taken back](https://stellar.expert/explorer/testnet/tx/187c38ff04c5c3795760ab48636d2da83fb58c19cd92a11a572b77fc99765104) |
| 16 | The money is in a passkey's account and its owner wants it elsewhere | Its owner, on `/app/recover`: "Move" to any wallet that can hold the dollar | No | Testnet: [$42 moved](https://stellar.expert/explorer/testnet/tx/7ead7a5a5723f335c96e0fb7cd7f62ec44ee95e84416fe9a757e2a9e5eb3289d) |
| 17 | The server didn't answer, or said no, after a passkey approved a budget | The guest opens the page again. It asks Stellar whether the budget is there. After about three minutes the approval is worth nothing | No. `/app/recover` finds the budget too | Pretend: "a budget whose opening was cut off is never paid for twice" |

### A party that fills up, or ends, while somebody pays

A party has 240 places. Before a wallet or a passkey is asked for anything, the page asks the server for a place, and the
server writes it down. Without a place nobody is asked to pay. A place belongs to one budget at one party, so it
can't be used for another one, and one account can't pay for two at the same party.

| What happens | What becomes of the place and the money |
|---|---|
| Several guests want the last place | One gets it. The others read that the party is full, before any approval |
| The guest declines | The place is free again at once |
| The guest takes long | The place is given up after eight minutes, when what they signed can't be used any more. If they approve after that, the page asks again and sends nothing without a yes |
| The party ends while the wallet is open | The page asks before it sends, hears that the party is over, and sends nothing |
| The payment went out, and the answer was lost | The place stays. Every 20 seconds the server looks on Stellar for such budgets. If one is there, its guest is let in by the server itself. It's given up only when the time is over by the clock **and** by Stellar's ledgers, and the ledger still doesn't show the budget |
| The payment went out, and then the party ended | The guest is let in and settled with nothing sprayed. All of the money goes straight back, without the 12 hours |
| The server restarts | Places are on its disk |

**What is left:**

- **Somebody who opens a budget without our page**, by calling the contracts directly, has no place. Nothing on Stellar
  can stop that, because the contract doesn't know how many places a party has. If there is room they can still join. If
  there isn't, or the party is over, they take the money back as in row 5, after about 12 hours.
- **A payment that arrives very late.** After eight minutes and 90 ledgers what the wallet signed has run out, so none should.
- **Somebody can hold places without paying.** A place is given to an account that has the money, but that isn't asked to prove
  that the account is theirs. So a stranger who names your wallet can keep you from paying at that party for up to eight
  minutes, and one with many addresses can hold up a small party's last places. One visitor gets 120 at once and then
  one every five seconds. No money is involved.

Tested with a pretend ledger: [`places.test.ts`](../apps/relay/test/places.test.ts) and `passkeys.simulated.ts`, "of two guests
and one place, only one is asked to pay". On testnet: `funding.e2e.ts`, "a party that ends while the wallet is open" and
"a payment whose answer was lost".

## With no way out

| What happened | Where the money stays |
|---|---|
| A guest or a celebrant lost their passkey [for good](passkeys.md#when-an-account-is-lost), or the website's address is gone | In the passkey's account. A passkey works for one web address only. While the address exists anybody can host this page there again, and while both exist the money can be moved to a wallet |
| A guest lost the wallet that funded the budget, and the server is gone | In the budget. No other key can move it. While the server is there, ending the party sends it back to that same wallet, which doesn't help either |
| The celebrant's account can never hold the dollar again | In the party contract. The celebrant's address can't be changed, by us or anybody |
| Largesse is gone and nobody kept the last signed total | Nothing is stuck, but the gift is lost: the guest gets back what the celebrant should have had |
| The server settled with an old total | The same. [`verify-party`](verification.md) shows it, and can't undo it |

## The 12-hour wait

**It worked, with the real wait.** Three budgets of $50 were asked for on 27 December 2026 at 18:31 UTC and taken back on 28 December at
06:32 UTC, after 8,653 and 8,654 ledgers. The contract asks for 8,640. Done by [`long-recovery.ts`](../scripts/long-recovery.ts), with a
wallet made for it. A refund asked for right away had been refused.

| Budget | Signed | What happened during the wait | To the celebrant | Back to the guest | Left |
|---|---|---|---|---|---|
| Lost | $37 | Nobody handed in a total | $0 | **$50** | $0 |
| Kept | $37 | A stranger handed in an old $5, then the last $37 | $37 | **$13** | $0 |
| Late | $20 | The total was handed in after the wait, just before the guest took the money | $20 | **$30** | $0 |

The guest had $150, put all of it into the budgets, and holds $93 now: 50, 13 and 30. The celebrant received the other $57. These figures
are from Horizon and from the ledger, and not from the script.

| Budget | Asked for it back | Taken back (UTC, 28 December) |
|---|---|---|
| Lost, `CB6QCU…2V7OR` | 18:31:30, [ec5f3551](https://stellar.expert/explorer/testnet/tx/ec5f35518a51e6eb5a1c20c56cc141a9531222d6b22619bd496ce520b3a1a1f9) ([Horizon](https://horizon-testnet.stellar.org/transactions/ec5f35518a51e6eb5a1c20c56cc141a9531222d6b22619bd496ce520b3a1a1f9/operations)) | 06:32:41, [7557dda8](https://stellar.expert/explorer/testnet/tx/7557dda8e6f93a2b733ba32aa9a9b8c0bdb058ea2a089720e19ee3e44a0115b9) ([Horizon](https://horizon-testnet.stellar.org/transactions/7557dda8e6f93a2b733ba32aa9a9b8c0bdb058ea2a089720e19ee3e44a0115b9/operations)) |
| Kept, `CBYK4S…YMH7G` | 18:31:40, [2835ce7e](https://stellar.expert/explorer/testnet/tx/2835ce7e660915e05f4ba4de7575d8ba7f8f6083142f9efa7c10888ca8385892) ([Horizon](https://horizon-testnet.stellar.org/transactions/2835ce7e660915e05f4ba4de7575d8ba7f8f6083142f9efa7c10888ca8385892/operations)) | 06:32:51, [174ec822](https://stellar.expert/explorer/testnet/tx/174ec822a30495a4fa97c13dea3215c014890b625546e08f11616ca08d5855ac) ([Horizon](https://horizon-testnet.stellar.org/transactions/174ec822a30495a4fa97c13dea3215c014890b625546e08f11616ca08d5855ac/operations)) |
| Late, `CDNTL4…WINHD` | 18:31:50, [7ad00255](https://stellar.expert/explorer/testnet/tx/7ad002559e622724986817b64d8ff86ff1d67b4e12fb423e7b6851b99737d5c1) ([Horizon](https://horizon-testnet.stellar.org/transactions/7ad002559e622724986817b64d8ff86ff1d67b4e12fb423e7b6851b99737d5c1/operations)) | 06:32:56, [faa5506c](https://stellar.expert/explorer/testnet/tx/faa5506c6eedcc61fa710ad5113ae995ff5fc6b1170f20d55844a11170c71cf3) ([Horizon](https://horizon-testnet.stellar.org/transactions/faa5506c6eedcc61fa710ad5113ae995ff5fc6b1170f20d55844a11170c71cf3/operations)) |

Totals handed in: the old $5 [3d9a4c1b](https://stellar.expert/explorer/testnet/tx/3d9a4c1b8037fd09ea398952d3f52cc996abaccc1072de0b6f1ec7eda8f632d1), the last $37 [fe334c60](https://stellar.expert/explorer/testnet/tx/fe334c608b845e3da6165817e32474c9132999e0aced4aec7c9637710b0bd445), the late $20 [a2585781](https://stellar.expert/explorer/testnet/tx/a25857813d35973eeb6ea50828486703eb45e776517d3202a57541efe633b2be).

**Where our server was.** It was running, for other parties. It had no part in this one: it was never told of the party, the script never
asked it anything, and nothing about these budgets is in its log. It couldn't have helped or interfered either, because the key that may
close these budgets was thrown away when the party was made. So this shows that a guest doesn't need the server. It wasn't done while the server
was switched off. The same steps on the site, with every request to the server blocked, are row 3 of the table above.

Anybody can check it: `cat docs/evidence/totals/long-recovery.json | pnpm verify-party`. The check ends with "something is
wrong", and that is right. In the lost budget the guest had signed $37 and the celebrant got nothing, which is what happens when
nobody keeps the totals. The other two are in order.

## Archived contracts

**No budget of ours has ever been archived, so this has never been done for real.** Contracts live about
seven days on testnet, and the oldest of ours reaches that on 2 January 2027. What there is instead:

| What | Where |
|---|---|
| Archived contracts, settled and taken back | The network's test environment. Two tests in [`test.rs`](../contracts/party/src/test.rs) let everything expire first, and check that it did |
| The list of what to restore stays in the transaction we send | [`stellar.test.ts`](../apps/relay/test/stellar.test.ts) for the settlement, [`budgets.test.ts`](../apps/web/lib/stellar/budgets.test.ts) for `/app/recover`. The answer from Stellar is made up, in the shape it had on testnet |
| How testnet treats strangers' archived contracts | Read from the ledger: 34 of 187 were archived, all were still readable, and simulating a call listed them for restoring. Nothing was sent |

Not known: whether 12 archived budgets fit into one transaction, and what the restoring costs.
