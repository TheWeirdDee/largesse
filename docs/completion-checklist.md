# Completion checklist

Largesse is finished in seven gates, one at a time. Each one is reported and reviewed before the
next begins. A task is ticked only when the evidence next to it can be checked by somebody else.

| Gate | Status |
|---|---|
| 1. Financial correctness | Done, waiting for review |
| 2. Security and reliability | Not started |
| 3. Independent verification and recovery | Not started |
| 4. Stellar smart accounts and sponsored transactions | Not started |
| 5. Frontend refinement and mobile UX | Not started |
| 6. Real-world user validation | Not started |
| 7. Final submission readiness | Not started |

An audit of commit `9f33714` found the problems this list starts from. Some work on later gates was
already committed before the gates were set. It is listed under each gate as "already in the code".
That isn't a pass: it gets checked when its gate comes up.

## Gate 1. Financial correctness

**Accepted when** every dollar of a party can be followed from deposit to where it is now, nothing
outstanding is ever shown as finished, and settling again can't pay anybody twice.

The two sums that must always hold, in whole units of the token (7 decimals, never a float):

- For each guest: **deposit = collected + refunded + still in the budget**.
- For each party: **collected = reached the celebrant + still in the party contract**.

A party is `settled` only when every budget is empty, the party contract holds nothing and the second
sum holds exactly. Anything else is `partial`.

| | Task | Commit | Evidence |
|---|---|---|---|
| x | Reproduce the audited defect: $20 in, $5 sprayed, a $15 refund that fails | `bbfc2e1` | [`accounting.test.ts`](../apps/relay/test/accounting.test.ts), "the audited defect". Fails on `9f33714` with `settled` and `closed`, passes since `5b2a6c4` |
| x | Tell a bounced refund from a finished one, and keep the party open for it | `5b2a6c4` | [`settler.test.ts`](../apps/relay/test/settler.test.ts), "a guest whose account can't take the refund". Live: `bounced-2` |
| x | Take every figure from the ledger, whoever sent the transaction | `5b2a6c4`, `2a8d873` | "somebody else settling". Live: `without-us-3` |
| x | Ignore a Stellar node that is behind, so old figures can't undo newer ones or make a waiting payout look paid | `bbfc2e1` | "a Stellar node that's behind". Failed before the change |
| x | Treat a party balance that can't be seen as unknown, not as zero | `bbfc2e1` | "a party balance the ledger doesn't show". Failed before the change |
| x | Don't tell a guest "Paid to" the celebrant while the party contract still has the money | `bbfc2e1` | [`trouble.simulated.ts`](../apps/web/e2e/trouble.simulated.ts), "money the celebrant's account can't take". Failed before the change |
| x | Don't mark a budget "Complete" in the register while the payout waits | `bbfc2e1` | [`books.test.ts`](../apps/web/lib/party/books.test.ts), [`csv.test.ts`](../apps/web/lib/party/csv.test.ts) |
| x | Name money that was sprayed and can no longer be collected | `bbfc2e1` | "money that was sprayed and never collected is named" |
| x | Survive a restart at any point, and an upgrade of the database | `5b2a6c4`, `bbfc2e1` | "restarting during a settlement", [`store.test.ts`](../apps/relay/test/store.test.ts). Live: `mixed-4`, `restart-5` |
| x | Settle several guests with different outcomes in one party | `bbfc2e1`, `6ee8284` | "one party where everything happens at once". Live: `mixed-4`, party [`M96EHR`](https://web-production-d32b1011.up.railway.app/r/M96EHR) |
| x | Run a new demo party on the deployed version and compare the register with Stellar | `6ee8284` | Party [`GK2UF2`](https://web-production-d32b1011.up.railway.app/r/GK2UF2): $400 in, $127 collected and paid, $273 back, nothing left, in [`33b7937c`](https://stellar.expert/explorer/testnet/tx/33b7937c84f5cf0f17dd743f162348d092d6294a06aac758921cfa1fb8ad1ca9). Every line of the register matches the transfers Horizon lists |
| x | Settle in more than one transaction on the deployed version | `6ee8284` | Party [`Q3URQR`](https://web-production-d32b1011.up.railway.app/r/Q3URQR): 20 guests, $1,174 paid in [`28b55e24`](https://stellar.expert/explorer/testnet/tx/28b55e2401959eb877387e3dd2591a7510210a6add3032a8e98629d7f7fb3f1b) and [`de451e58`](https://stellar.expert/explorer/testnet/tx/de451e58d0e7fcbb7d6ef89f966046c810d3511a3562b2f1e4f33a4ebcbae1e9) |

The live runs are kept in [`docs/evidence/live`](evidence/live), written by
[`scripts/live-party.ts`](../scripts/live-party.ts). It reads every balance from Stellar itself and
fails when the server says anything else.

**What stays true after this gate**

- The server is trusted to settle with the last total it accepted. If it used an older one, the
  celebrant would get less and the guest more. The register would show the difference.
- A guest who waits out the 12 hours can empty a budget before it is collected, if the server is
  away for all of that time. The register then names the amount. It can't be collected any more.
- Dollars somebody sends straight to a party contract aren't part of any guest's budget. The
  contract passes them on, and the register doesn't count them as sprayed.
- Money added to a budget and taken out again between two readings isn't seen. It never affects what
  the celebrant gets.
- Unfinished parties are looked at every five minutes for seven days. After that a guest can still
  take a refund out, and anyone can still have the celebrant paid, but the register stays as it was
  until the host tries again.

## Gate 2. Security and reliability

Already in the code: telling visitors apart behind the proxy and limits on what one of them can use
(`e1aa7ce`), removal of the diagnostic server's code (`1c2165f`), the code scanner's findings
(`1f1a621`, `b5138e6`, `2253c0a`), and the right sentence for a visitor over the limit (`416ae6b`).

- [ ] Rate limits, proxy headers and daily caps
- [ ] Many people trying the demo from one connection, such as a room of judges. They share one limit
- [ ] WebSocket limits and concurrent joins
- [ ] Settlement during a long network failure
- [ ] Browsers that can't store anything
- [ ] Take the diagnostic deployment down

## Gate 3. Independent verification and recovery

Already in the code: signed totals a host can keep, and paying the celebrant from them without the
server (`80a66b0`), taking the dollar again before a refund (`3c41082`), notes kept through a pause
and named when they never arrived (`96f8faa`), browser tests for funding that is interrupted
(`8b5d303`).

- [ ] Verify a party from the signed totals and the ledger alone
- [ ] Recovery on every path that can leave money behind
- [ ] Take back a budget after Stellar has archived it. Only simulated so far

## Gate 4. Stellar smart accounts and sponsored transactions

Nothing in the code yet.

- [ ] Decide the scope

## Gate 5. Frontend refinement and mobile UX

Already in the code: party names fitted by measuring them (`1b0f71f`), testnet marks and wallet help
(`c6d154c`), landing page spacing and loading (`502078b`, `bd78fd4`), demo instructions (`3c74597`),
wallet windows that are blocked or closed (`540e3e2`), taps and drags on phones (`83158c6`), a testnet
mark that was too wide for the host page on small phones (`25ed771`).

- [ ] Check every page on every screen size again
- [ ] Real phones

## Gate 6. Real-world user validation

- [ ] The whole product on a real phone, on mobile data, with a testnet wallet
- [ ] Two or three people who had no part in building it

## Gate 7. Final submission readiness

Already in the code: the MIT licence (`ffc0580`).

- [ ] README and evidence page brought up to date with the latest runs and test counts
- [ ] Fresh clone, every suite, final quality gate
- [ ] Film and submission form
