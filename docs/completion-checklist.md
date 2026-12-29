# Completion checklist

Largesse is finished in seven gates, one at a time. Gates 1 to 4 were each reported and reviewed before
the next began. For the last three the owner asked for one report at the end, which is
[`final-audit.md`](final-audit.md). A task is ticked only when the evidence next to it can be checked by
somebody else.

| Gate | Status |
|---|---|
| 1. Financial correctness | Approved on 27 December 2026, with what is listed under "What stays true after this gate" |
| 2. Security and reliability | Approved on 27 December 2026, after the reconciliation and with what is listed under "What stays true after this gate" |
| 3. Independent verification and recovery | Conditionally approved on 27 December 2026, pending the 12 hour recovery. **That passed on 28 December at 06:32 UTC.** Archived contracts are simulated only |
| 4. Stellar smart accounts and sponsored transactions | Passed with limitations. Built, deployed and tried on testnet. Not tried on a real phone |
| 5. Landing page | Passed |
| 6. The whole experience | Passed with limitations. Nobody outside the project has tried it, and the newest version hasn't been on a real phone |
| 7. Final technical audit and submission readiness | Passed with limitations. There is no backup of the live database |

After the gates came [a review](#the-review-before-the-film) and [corrections after the source was read](#corrections-after-the-source-was-read).

An audit of commit `9f33714` found the problems this list starts from. Some work on later gates was
already committed before the gates were set. It is listed under each gate as "already in the code".
That isn't a pass: it gets checked when its gate comes up. Gates 5 and 6 were first called "Frontend
refinement" and "Real-world user validation". The owner widened both on 28 December 2026.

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
| x | Settle several guests with different outcomes in one party | `bbfc2e1`, `6ee8284` | "one party where everything happens at once". Live: `mixed-4`, party [`M96EHR`](https://web-production-d32b1011.up.railway.app/app/r/M96EHR) |
| x | Run a new demo party on the deployed version and compare the register with Stellar | `6ee8284` | Party [`GK2UF2`](https://web-production-d32b1011.up.railway.app/app/r/GK2UF2): $400 in, $127 collected and paid, $273 back, nothing left, in [`33b7937c`](https://stellar.expert/explorer/testnet/tx/33b7937c84f5cf0f17dd743f162348d092d6294a06aac758921cfa1fb8ad1ca9). Every line of the register matches the transfers Horizon lists |
| x | Settle in more than one transaction on the deployed version | `6ee8284` | Party [`Q3URQR`](https://web-production-d32b1011.up.railway.app/app/r/Q3URQR): 20 guests, $1,174 paid in [`28b55e24`](https://stellar.expert/explorer/testnet/tx/28b55e2401959eb877387e3dd2591a7510210a6add3032a8e98629d7f7fb3f1b) and [`de451e58`](https://stellar.expert/explorer/testnet/tx/de451e58d0e7fcbb7d6ef89f966046c810d3511a3562b2f1e4f33a4ebcbae1e9) |

The cases this gate had to cover, and the test for each. Live runs are real testnet parties.

| | Case | Test | Live |
|---|---|---|---|
| 1 | Settlement and refund as they should be | [`settler.test.ts`](../apps/relay/test/settler.test.ts), "pays every last total in batches and gives back the rest" | `demo-2`, `wallets-20` |
| 2 | A guest's refund fails | [`accounting.test.ts`](../apps/relay/test/accounting.test.ts), "the audited defect" | `bounced-2`, `mixed-4` |
| 3 | The celebrant's payout fails | [`settler.test.ts`](../apps/relay/test/settler.test.ts), "says so when the celebrant's account can't take the money, and pays it later" | `mixed-4` |
| 4 | Several guests, different outcomes | [`accounting.test.ts`](../apps/relay/test/accounting.test.ts), "follows every cent, and never pays anybody twice" | `mixed-4` |
| 5 | Settling again pays nobody twice | [`settler.test.ts`](../apps/relay/test/settler.test.ts), "doesn't send a second settlement when only the reply was lost" and "settles once when it is ended twice" | `again-20`, added in gate 2 |
| 6 | A restart during or right after settling | [`settler.test.ts`](../apps/relay/test/settler.test.ts), "restarting during a settlement" and "is still pending after the server restarts" | `mixed-4`, while money was waiting |
| 7 | The receipt shows a refund that is still out | [`trouble.simulated.ts`](../apps/web/e2e/trouble.simulated.ts), "a refund that bounces keeps the party open until the money is back" | |
| 8 | The register shows an unfinished settlement | The same test, and "money the celebrant's account can't take isn't shown as received" | |
| 9 | The books are right again after a recovery or a retry | [`settler.test.ts`](../apps/relay/test/settler.test.ts), "can pull it out alone, and the party settles without another transaction" | `bounced-2`, `mixed-4`, `without-us-3` |
| 10 | Exact whole-unit sums | Checked in all of the above, and in [`books.test.ts`](../apps/web/lib/party/books.test.ts) | Every run |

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

**Accepted when** every limit has a test and holds on the deployed server, no outage or flood loses a
note that was accepted, the code scanner's gate passes without anything being hidden from it, and no
diagnostic server is left online.

Began at commit `dad44ce`. The code that was tested and deployed is `a715317`, and
the commit after it only adds this section.
[`docs/security.md`](security.md) has every endpoint, who may use it, what it costs, its limits and
its tests, and what is still trusted.

### Already there, and checked again

| What | From | How it was checked |
|---|---|---|
| Visitors told apart by an address they can't choose | `e1aa7ce` | Every request with another made-up address in six headers, on the deployed server. All were stopped as one visitor after 280 requests |
| Only the host may pause, end, try again, hide or download | Before the gates | `server.test.ts`, "what only a host may do", with no key, a wrong key and the key of another party. Also in `probes.json` |
| The celebrant can't be changed, and a repeated request makes nothing twice | Before the gates | "doesn't include changing who gets the money", "gives back the same party when the request is repeated", "registers a budget once, however often it is sent" |
| A note is on disk before it is acknowledged | Before the gates | A server killed without warning while 240 guests sprayed, and a live restart. No acknowledged note was lost |
| Bad input is refused before anything is asked of Stellar | Before the gates | `92bb2bb`, 16 bad requests and 11 bad messages. All were refused already |
| Guests' text can't run as code | Before the gates | The app never writes raw HTML, and the register file defuses spreadsheet formulas (`csv.test.ts`) |
| Database queries take values as parameters | Before the gates | Read through. The two statements built from text only contain our own version number |

### Found and fixed

"Failed before" means that today's test was run against the code of `dad44ce` and failed there.

| Severity | Problem and cause | Fix | Test |
|---|---|---|---|
| High | Anyone could stop the server: a refused live connection that was cut off raised an error nobody handled | `7240337` | "outlives a visitor who is turned away and hangs up rudely". Failed before, with 20 errors that would each have ended the server |
| High | A settlement could wait forever after about 25 seconds without Stellar. The server sent its transaction again, took "too late" for a hiccup, and never asked what had become of it | `e4ab83d` | `settler.test.ts`, "settles after a long outage", twice. Failed before |
| High | A guest with a specially made key could have notes accepted that Stellar would never pay. The Stellar SDK's signature check is laxer than the network's | `0f9cea7` | 18 signatures in `signatures.txt`, one honest and 17 forged, checked by our code and by the network's own. "refuses a guest whose key makes signatures the network would turn down" failed before |
| High | A full disk, or any other error while handling a message, ended the server | `1a92a82` | "says nothing about a note it couldn't write down, and goes on". Failed before |
| High | Forged notes used up the real guest's allowance, and anyone could make a guest look connected | `1a92a82` | "doesn't let forged notes use up a guest's allowance". Failed before |
| Medium | One visitor could use up the day's demos, parties or test dollars, and requests waiting for Stellar had no end | `6fb61f3` | `server.test.ts`, "limits". Eight of its tests failed before |
| Medium | A refused visitor wasn't told when to come back | `6fb61f3`, `2ea8c0a` | The same, `opening.test.ts`, and "Being told when to come back" in `probes.json` |
| Medium | A browser that couldn't save anything still offered to fund a budget, and a full phone called notes saved that weren't | `ef9c2b5` | `slips.test.ts` failed before. `trouble.simulated.ts`, `funding.simulated.ts`, and `funding.e2e.ts` on the deployed site |
| Medium | A budget slip was deleted when a lagging server hadn't seen the budget for six minutes | `b3b8f70` | `budgets.test.ts`, "whether an opening can still happen", seven cases |
| Medium | Asking for a demo budget again after a lost answer opened a second one | `7d2e32a` | `opening.test.ts`. Failed before |
| Medium | The daily test dollars weren't enough for one full party, and the account behind them could have been emptied in two days | `677c779`, `17f6852` | "is enough for a full party where everybody comes with a new wallet". Failed before |
| Medium | One hiccup of the public Stellar server failed a guest's request, and the log said `[object Object]`. Seen on the deployed server during this gate | `f09817e` | `chain.test.ts`, `stellar.test.ts`. Failed before |
| Medium | Each note cost one write per screen, which kept a full hall waiting | `f47f2cd` | `live.test.ts`, "leave together", and `crowd.json` |
| Medium | Parties older than a week when they ended weren't looked at again | `3f9722c` | `store.test.ts`, "for a week after it ended". Failed before |
| Medium | Two JavaScript packages with published problems, one of them rated high | `8a634dc` | `pnpm audit` finds nothing now |
| Low | Nothing stopped a wrong setting from pointing the server at the network with real money | `ac033f8` | `config.test.ts`. Failed before |
| Low | Two rounds of checks could overlap when Stellar was slow | `73f52eb` | "does the same thing once for everybody who asks at the same moment" |

Two mistakes were made on the way. Commit `fe86770` was pushed with five failing tests and mended in
the next commit. The change in `f47f2cd` briefly kept the host from seeing that a new guest's phone was
connected. The browser suite caught it, and `c35a8fc` fixed it.

### Cases this gate had to cover

Simulated means real code with a pretend ledger. Live means Stellar testnet and the deployed server.

| | Live connection | Simulated | Live |
|---|---|---|---|
| 1 | Guests spraying at the same time | `crowd.json`, 240 guests | `again-20`, 20 guests |
| 2 | One guest with several tabs | "counts one note when two tabs of the same guest throw at once" | |
| 3 | The same signed total twice | "counts a repeated note once" | `probes.json` |
| 4 | An older total after a newer one | "tells a phone that is behind what the total really is" | `probes.json` |
| 5 | Forged or malformed totals | "end the line when a message ...", `signatures.txt` | `probes.json` |
| 6 | Connection lost just before the answer | "counts a note once when the answer to it never arrived" | |
| 7 | Restart just after the answer | "still knows every accepted note after the process is killed", `crowd.json` | `restart-5` |
| 8 | Back after an outage | `trouble.simulated.ts` | `party.e2e.ts`, "a phone that can't get through keeps its notes" |
| 9 | Party ends while a guest has unsent notes | "never takes a note after the end", "notes that never arrived are named on the receipt" | |
| 10 | Oversized and too many messages | "hangs up on a script that floods it", `live.test.ts`, "messages" | `probes.json` |
| 11 | A hall screen that stops reading | `live.test.ts`, "a screen that stops reading", `crowd.json` | |

| Stellar in trouble | Simulated | Live |
|---|---|---|
| Can't be reached, for a moment or for long | "gives up for now when the network is gone", "waits longer and longer for a sent batch", `stellar.test.ts` | |
| Readings that are old or missing | `accounting.test.ts`, "a Stellar node that's behind", "a party balance the ledger doesn't show" | |
| A transaction that isn't answered in time | `chain.test.ts`, "sends a copy every ten seconds", "never reads success or failure into an error" | |
| It worked and the answer was lost | "doesn't send a second settlement when only the reply was lost" | |
| It ran out of time | "rebuilds a transaction that was never included" | |
| Restart while settling | "restarting during a settlement" | `mixed-4`, from gate 1 |
| Settling asked for again | "settles once, however often the host asks, and pays nobody twice" | `again-20` |
| Party ends while guests come back | "a party that ends while the network is down settles once it's back" | |

### Asking for a finished settlement again

Left over from gate 1, now done on testnet. Party
[`U67JZK`](https://web-production-d32b1011.up.railway.app/app/r/U67JZK) had 20 guests with wallets of their
own. $2,000 went in, $1,174 was paid and $826 came back, in
[`4c63a758`](https://stellar.expert/explorer/testnet/tx/4c63a758459b7e67f1c4db8d993bafb022330eca8f54327d512b21771945b8bc)
and [`5589232f`](https://stellar.expert/explorer/testnet/tx/5589232f6d53c54aa6dda6c099fafd74c9f75282e739a732d4ca181391e49a8a).
Then, with every balance read from Stellar before and after:

- The host asked to end it three more times, and once to try again.
- The two transactions were sent to the network again as they were. It refused them (`txBadSeq` and
  `txTooLate`).
- A guest collected all the signed totals once more and had the contract pay out:
  [`9d2d3c06`](https://stellar.expert/explorer/testnet/tx/9d2d3c063c9770076ccc6e2f754122edfe835a39c7819b41aec91cb156e4871d),
  [`9902bb3c`](https://stellar.expert/explorer/testnet/tx/9902bb3cac64230245448982df4e66050fa47017865d4fc26df317d3d035bbe1),
  [`17608a7a`](https://stellar.expert/explorer/testnet/tx/17608a7a2988f0a1d37df0b6a83ab882498cb976e879dc91305396c35b3f3918).

The celebrant had $1,174 before and after, and none of the 20 wallets, the 20 budgets or the party
contract changed. All balances are in [`again-20.json`](evidence/live/again-20.json).

### Why a settlement took 13.2 seconds instead of 7.7

Chance. Both runs settled 20 guests in two transactions, in two ledgers right after each other. A
ledger closes every five seconds. The slower run missed the first one and waited for the next. No
accounting check was removed. On the deployed server, timed by the server
([`settle-times.json`](evidence/settle-times.json)):

| | Runs | From the end of the party to the settled register | Waiting for a ledger |
|---|---|---|---|
| Up to 12 guests, one transaction | 7 | 1.6 to 6.6 s | 71 to 92% |
| 20 guests, two transactions | 2 | 6.7 and 8.0 s | 85 and 87% |

The rest is about 0.4 s for Stellar to simulate each transaction and 0.1 s to read all balances again.

### Before and after

| What | Before | After | Where |
|---|---|---|---|
| 120 guests, two notes a second each: usual wait for an answer | 1.4 s | 0.2 to 1.3 s in three runs | Laptop, pretend ledger |
| 240 guests, a note every second each | 3.1 s | 43 ms, and 1.2 s in a longer run | Laptop, pretend ledger |
| Checking one signature | 2.2 ms | 0.5 ms | Laptop |
| Ten people open the demo at once: the last one is in after | 36 s | 18 s | Deployed |
| New wallets everybody together can set up in a day | 150 | 300 | Setting |

The most one server took on that laptop was about 200 notes a second. That is 240 guests who each flick
every two seconds, with room to spare, and not 240 who all flick twice a second. In that case answers
take around 3 seconds and nothing is lost.

### Checks

| Check | Result |
|---|---|
| Contracts, server, shared code and web app | 47 contract tests (21 ours, 26 the channel's own), 170 server, 48 shared, 115 web. All pass |
| Browsers, simulated ledger | 32 passed, and again in GitHub Actions |
| Browsers, deployed site | 25 passed, with the four funding tests. The four whole parties passed once more on the final deployment, and the server logged no errors |
| Attempts to cheat, deployed server | 36 of 36 as expected |
| Lint, types and build | Pass |
| GitHub Actions | [All three jobs pass](https://github.com/TheWeirdDee/largesse/actions/runs/52143289635) on `a715317` |
| SonarCloud | Quality gate passes on `a715317`, with no open issues and no hotspots to review |
| `pnpm audit` | Nothing found |
| Rust packages, against osv.dev | Two with advisories reach the vendored channel, which doesn't use the affected parts. Explained in `security.md` |
| Secrets in the files or the history | None found. Searched for Stellar secret keys, private keys and common token formats in every commit |

Nothing was excluded from a scanner, no test was switched off and no threshold was lowered.

### Deployment

| Service | Deployment | Code |
|---|---|---|
| [Web app](https://web-production-d32b1011.up.railway.app) | `f2f75657` | `a715317` |
| [Party server](https://relay-production-e4fe647a.up.railway.app/health) | `6e00ec10` | `17f6852`. Nothing in the server changed after it |
| `phone-test`, the diagnostic server | `d9241055`, stopped | Removed from the code in `1c2165f` |

The database was upgraded in place, and parties from before are still there. The diagnostic server
answers 404 now. Its service, disk and settings weren't deleted, and its results are kept privately.

New live parties: [`U67JZK`](https://web-production-d32b1011.up.railway.app/app/r/U67JZK) (settled, then asked
again), [`BAN4QF`](https://web-production-d32b1011.up.railway.app/app/r/BAN4QF) (server restarted halfway),
[`WSBTTN`](https://web-production-d32b1011.up.railway.app/app/r/WSBTTN) (attempts to cheat), and the nine in
`settle-times.json`.

### Reconciliation

Asked for by the reviewer before approval. No contract and no server code was changed.

| | Question | Finding |
|---|---|---|
| A | 21 or 25 browser tests on the deployed site? | 25. The counting script left out the four funding tests in `funding.e2e.ts`. It counts them now |
| A | Are the 380 unit and contract tests counted twice anywhere? | No. All 333 names in the three TypeScript packages are different, and so are the 47 in the contracts. None is skipped. With the test added below it is 381 |
| A | Is it clear where a test ran? | It wasn't. The evidence page and the README now list code, simulated browsers and the deployed site apart, and say that no real phone was used |
| A | Settlement times | The published range of 1.6 to 8.0 s covered nine parties and left out five others, one of which took 13.2 s. It is now 1.6 to 13.2 s over all 14 |
| B | The last total, the end of a party, restarts, early closing, old totals, a server that is gone | Answered with the code and test for each in [`security.md`](security.md#how-the-last-total-gets-settled). An old total sent by our own settler is **not** prevented |
| B | Contracts that expire | A budget lasts about seven days before it is archived. Read from testnet, with how archived contracts behave, in [`security.md`](security.md#contracts-that-expire). Settling and recovering an archived budget of ours is still untried |
| C | Backup of the live database | **There is none.** Railway keeps them for Pro workspaces. A way to copy, check and put back is written down and was tried on a laptop only. See [`security.md`](security.md#backups) |
| C | Rust advisories | All 11 packages listed, each with whether it reaches a contract. Two do, and the affected parts aren't used |
| C | Do the balances cover the daily limits? | Yes, for at least three days with every limit used up. The earlier "three weeks or more" was wrong for the settler |
| C | Ten people open the demo at once | The page shows each step. After 8 seconds instead of 20 it now also says that a crowd makes it slower |
| C | One server | Every limit is in [`security.md`](security.md#one-server) |
| D | Real devices | [`device-checklist.md`](device-checklist.md), for a person to fill in. Nothing in it has been done |

After it, on `d52f600`: 381 unit and contract tests, 32 simulated browser tests, 25 browser tests and 36
attempts to cheat on the deployed product, lint, types and build all pass.
[GitHub Actions](https://github.com/TheWeirdDee/largesse/actions/runs/52149375965) passes. SonarCloud
first refused the new `check-backup.ts`, because it opened any path it was given. It now opens one fixed
file, and the quality gate passes. The web app was deployed again (`32e5cc5f`, from `dee2f9d`; only the
script and documents changed after that). The party server wasn't.

### What stays true after this gate

- There is no backup of the live database until an SSH key is registered with Railway or the plan
  changes. If the disk is lost during a party, only the host's file and the guests' phones have the totals.
- The server is still trusted to settle with the last total it accepted. Using an older one would
  underpay the celebrant and give the guest more back.
- Many addresses together can use up a day's demos or test dollars. Running parties go on.
- Everything goes through one server and one disk.
- Neither contract has had an audit.
- The deployed server was never pushed to its limit. Its disk is about half as fast as the laptop's.
- Nothing in this gate was tried on a real phone. The phones here are emulated by a desktop browser.
- A private window can forget a budget when it closes, and no page can tell beforehand.

### Left for the owner

- Register an SSH key with Railway, so that a copy of the database can be made.
- Go through [`device-checklist.md`](device-checklist.md).
- Delete the stopped `phone-test` service and its disk, if they aren't wanted any more. Nothing uses them.

## Gate 3. Independent verification and recovery

**Accepted when** somebody with only the signed totals and the ledger gets the same figures as the
register, and every budget that still holds money has a way out that its guest is shown and that works
without the party server.

Already in the code: signed totals a host can keep, and paying the celebrant from them without the
server (`80a66b0`), taking the dollar again before a refund (`3c41082`), notes kept through a pause
and named when they never arrived (`96f8faa`), browser tests for funding that is interrupted
(`8b5d303`).

| | Task | Commit | Evidence |
|---|---|---|---|
| x | A script that anybody can run: from the signed totals and the ledger alone it works out what each guest signed, what was paid and what came back, and says where the register differs | `40b22a4`, `5334b1a`, `113dd03` | [`verify-party.ts`](../scripts/verify-party.ts), 35 tests in [`audit.test.ts`](../packages/core/test/audit.test.ts). Live: party BE3DRN is verified |
| x | Contract identities are checked: code of the party and of every budget, token, and who gets paid | `40b22a4` | Same tests. The celebrant is read from the contract |
| x | It catches a party settled with an older total | `5334b1a` | We closed a throwaway party with $25 when $37 was signed: [`8d576a88`](https://stellar.expert/explorer/testnet/tx/8d576a8810ab764f238402392732379a29b591684ff47a44a66669f927de3813). It answers "$12 is out of reach" |
| x | It catches a changed signature and a guest left out | `5334b1a` | Tests, and spoiled copies of a real party's file. See [`verification.md`](verification.md#what-we-ran-it-on) |
| x | It says what it can't detect | `840bf84` | [`verification.md`](verification.md#what-it-cant-detect). Printed after every run too |
| x | Every way money can be left behind is listed, each with its way out and where it was tried | `840bf84` | [`recovery.md`](recovery.md): 14 with a way out, 4 without |
| x | A guest takes a budget back while the party goes on, on testnet | `af23d49` | [`leaves-4`](evidence/live/leaves-4.json). Noticed after 75 s, settled alone, and the party went on |
| x | Recovery without the party server | `7854131` | [`recovery.e2e.ts`](../apps/web/e2e/recovery.e2e.ts): a real wallet and real transactions, an empty browser, every request to the party server blocked, none made. The server itself kept running for everybody else |
| x | A link to Horizon next to every link to StellarExpert | `35ca28f` | The register, the demo, the host page, `/app/recover` and `/evidence` |
| x | The whole recovery with the real 12 hour wait | `3b0a908` | Asked on 27 December at 18:31 UTC, taken back on 28 December at 06:32 UTC. $50, $13 and $30 came back, as they should. [Every transaction](recovery.md#the-12-hour-wait) |
| **simulated only** | Settle and take back an archived budget | `d8270ad` | None of ours is old enough before 2 January 2027. [What there is instead](recovery.md#archived-contracts) |

### Found and fixed in this gate

| Problem | Commit |
|---|---|
| A guest whose browser forgot everything, without the budget's address, had no way to find it when the server is gone. `/app/recover` now finds budgets with the wallet alone | `7854131` |
| `pay-celebrant` couldn't push out money the party contract already held. Now it can. Tried on testnet: [bounced](https://stellar.expert/explorer/testnet/tx/7f4869610ea901b685b63366426cebdfd7a053094070fd15ebe1cdd0276fa74c), [paid](https://stellar.expert/explorer/testnet/tx/9df7d4f1381f0f4ffcf375ef05713e0a46cb389eaf8dd83066a500455fc8e91b) | `95fb61b` |
| `security.md` said that anyone can have the celebrant paid from a guest's own browser. The browser keeps the total, but nothing in the app hands it over | `840bf84` |
| No test covered a party its host never ends | `33c1eab` |
| One unit test failed on a busy machine: loading the Stellar code counted as its own time | `71c6a20` |
| The new script printed parts of a file as they were, so a made-up file could have changed what the terminal shows. SonarCloud found it | `113dd03`, `4631671` |

### Checks

All on 27 December 2026, repeated on the version deployed from `a0e3d86`. That version also has the
[wallet setup](wallet-onboarding.md), which was made at the same time and isn't part of this gate. Its
tests are counted here too.

| Check | Where | Result |
|---|---|---|
| Lint, types, build | One computer and GitHub Actions | Pass |
| Contracts 49, server 177, shared code 86, web app 148 | One computer, pretend ledger | 460 pass. 381 after gate 2 |
| Browser tests with things going wrong | One computer, pretend ledger | 41 pass |
| Whole parties and recovery without the party server 5, funding 4, setting up a wallet 15, every page 18 | The deployed site, testnet | 42 pass |
| Attempts to cheat | The deployed server | 36 pass |
| SonarCloud | | Pass. It first refused four lines of the new script, which were changed |
| Real phones | | None |

### An independent smoke test

The reviewer played a demo party on a desktop, [7B82G9](https://web-production-d32b1011.up.railway.app/app/r/7B82G9):
$400 funded, $146 paid, $254 refunded, in test dollars. The ledger agrees
([StellarExpert](https://stellar.expert/explorer/testnet/tx/69649f7db2a6ff8af6e942043cbe7dbfe297a88f9e4b1f495a718099c7b72165),
[Horizon](https://horizon-testnet.stellar.org/transactions/69649f7db2a6ff8af6e942043cbe7dbfe297a88f9e4b1f495a718099c7b72165/operations)).
Nobody kept its signed totals, so what the guests signed can't be proven any more. This was a desktop
and not a phone. [`device-checklist.md`](device-checklist.md) was still empty then.

### What stays true after this gate

- The script proves an underpayment afterwards. It can't prevent or undo one.
- It sees only the evidence it gets. A newer total that nobody handed over can't show up.
- Only the host could export signed totals. Guests can save their own since gate 4.
- Stellar's public server forgets openings and transfers after about seven days. Keep the totals file.
- Four situations have no way out. They are in [`recovery.md`](recovery.md#with-no-way-out).

## Gate 4. Stellar smart accounts and sponsored transactions

**Accepted when** a guest without a Stellar wallet can fund a budget on testnet and take it back alone,
and what the sponsor can and can't do is written down. If the scope turns out to be too large, the
reasons are recorded here instead.

**Scope:** a passkey as another choice next to the wallets, for guests and celebrants, with the fees paid
by the party server on testnet. No contract changed, and no wallet was taken away.

| | Task | Commit | Evidence |
|---|---|---|---|
| x | Try it on testnet before building it: fund, settle, refund, recover alone, 12 in one settlement, and ten things that must fail | `783869b` | [`experiment.json`](evidence/passkey/experiment.json), [`batch.json`](evidence/passkey/batch.json) |
| x | Decide about the Smart Account Kit | `783869b` | [Its account code, not its package](passkeys.md#how-it-works) |
| x | The server opens accounts and pays fees, and can't change what was approved | `add40c6` | [`passkeys.test.ts`](../apps/relay/test/passkeys.test.ts). Limits in [`security.md`](security.md#endpoints) |
| x | A guest with nothing funds a budget and sprays | `fae700c` | 2 taps and 2 confirms, [counted by a test](../apps/web/e2e/passkeys.simulated.ts). Testnet: [a whole party](passkeys.md#a-whole-party) |
| x | A celebrant with nothing gets paid | `fae700c` | The same party |
| x | Taking a budget back, and moving money out, without the party server | `fae700c` | The same page, last three rows |
| x | Interrupted, declined and doubled requests | `fae700c` | [Every case and its test](passkeys.md#interruptions) |
| x | External wallets stay, and a wrong network is caught before anything is signed | `f4ffb34` | [`wallet-onboarding.md`](wallet-onboarding.md#on-the-wrong-network) |
| x | Guests save their own signed total, without any key in it | `1490cc8` | [`proof.test.ts`](../apps/web/lib/party/proof.test.ts) |
| x | `verify-party` takes a guest's file, and finds a register that disagrees with it | `1490cc8` | [`verification.md`](verification.md#a-guests-own-file) |
| x | What a sponsor costs, and who would pay with real money | | [`passkeys.md`](passkeys.md#who-pays) |
| **people** | Passkeys on a real iPhone and a real Android phone | | [`device-checklist.md`](device-checklist.md#with-a-passkey-and-no-wallet-at-all). None done |

### Found and fixed in this gate

| Problem | Commit |
|---|---|
| If the server claimed a higher total than the phone had signed, the phone signed its next note on top of it. A dishonest server could have had a guest pay for notes nobody sprayed. Now the server has to show the guest's own signature, or the phone stops | `7e331bd` |
| The hall said "Sound on" and played nothing but a faint rustle. The owner found it on a real phone and laptop. A wedding band plays now, and the button only says so while it does | `8b4094d` |
| Freighter's network was only checked when it connected. A wallet changed to another network afterwards was asked to sign | `f4ffb34` |
| A single guest's file made `verify-party` call every other guest's row wrong | `1490cc8` |

### Checks

On 27 December 2026.

| Check | Where | Result |
|---|---|---|
| Lint, types, build, known problems in packages | One computer | Pass |
| Contracts 49, server 210, shared code 107, web app 160 | One computer, pretend ledger | 526 pass. 460 after gate 3 |
| Browser tests with things going wrong | One computer, pretend ledger | 54 pass. 41 after gate 3. In the last full run one of them failed: it damaged a random address in a way that changed nothing for one address in 32. The test was corrected and passed with the rest of its file |
| Whole parties and recovery 5, funding 4, setting up a wallet 15, passkeys 2, every page 18 | The deployed site, testnet | 44 pass on `4e6624b`. A first full run stopped when this laptop lost its connection for a moment: the page said nothing was sent and to try again, which was right, and the test expects a connection. In the second, two test runs shared a folder and deleted each other's files during the passkey tests. Those had passed on their own an hour earlier |
| Attempts to cheat, 12 of them with passkeys | The deployed server | 48 pass. In one earlier run the made-up addresses were never stopped: a slow connection sent too little to reach the limit. Compared with honest addresses at a faster pace, both were stopped after 300 requests |
| SonarCloud | | Passed for `4e6624b`, with no open issue |
| Real phones | | No passkey yet. The owner's own party before this gate is in [`device-checklist.md`](device-checklist.md#what-people-have-found-so-far) |

### What stays true after this gate

- Passkeys are an experiment. They have never been used on a real phone.
- A passkey works on this website's address only, and losing it loses the account. [All limits](passkeys.md#what-it-cant-do).
- Sponsoring works because test lumens are free. Nothing here is a plan that pays for itself.
- The account contract isn't ours, and this version hasn't been audited.
- The server can still underpay the celebrant. Passkeys change nothing about that.

## Gate 5. Landing page

**Accepted when** somebody who knows nothing about blockchains understands what Largesse is for, every claim
on the page links to something that can be checked, the architecture is a working diagram and not a
decoration, and nothing that worked before is broken or slower.

| | Task | Commit | Evidence |
|---|---|---|---|
| x | What was there stays: the hero, its photograph and the notes that can be flicked | | The front page |
| x | The problem, and what a transfer leaves out | `9d0133e` | "A transfer arrives. You don't." |
| x | Who it's for: guests abroad, families, MCs and planners, celebrants. No made-up customers or partners | `9d0133e` | The page says that none has joined yet |
| x | Why Stellar, with six parts, where each one stops, and links to the documentation, our code and a transaction | `9d0133e` | [Why Stellar](https://web-production-d32b1011.up.railway.app/under-the-hood#stellar) |
| x | The architecture in ten steps that can be played, stepped through and inspected. Every arrow is a real connection | `e25363c` | [Under the hood](https://web-production-d32b1011.up.railway.app/under-the-hood). On a phone it becomes a list of steps |
| x | What is new, shown with a slider that counts what an ordinary payment link would ask | `9d0133e` | "Fifty notes. One payment." The five seconds are [measured](evidence/gate0/g09-baseline.json) |
| x | Proof, with each kind of test kept apart | `9d0133e` | "Where each thing was tried" |
| x | How it could earn money, and what real money would need first | `9d0133e` | Marked as a plan, not as income |
| x | Keyboard, screen reader, reduced motion, 320 pixels to a projector | `e25363c`, `9d0133e` | [`landing.simulated.ts`](../apps/web/e2e/landing.simulated.ts), [`pages.e2e.ts`](../apps/web/e2e/pages.e2e.ts) |

Found on the way: the slider had no name for a screen reader, and a label in the diagram ran into the next
word. Both are fixed in the same commits.

A phone at half speed on a slow line, before and after:

| Page | First paint | Largest paint | Layout shift | Scripts | Everything |
|---|---|---|---|---|---|
| Front page before | 2.4 s | 4.5 s | 0.024 | 276 KB | 983 KB |
| Front page after | 2.1 s | 4.6 s | 0.001 | 285 KB | 1,011 KB |

The largest paint is the photograph of the drummer, 60 KB. It was left alone.

## Gate 6. The whole experience

**Accepted when** wallet and passkey guests can be at one party, every failure says what to do next, no page says
anything misleading about money, and what real people and real phones did is written down truthfully,
including that they haven't.

| | Task | Commit | Evidence |
|---|---|---|---|
| x | Hall: volume, full screen, a screen that doesn't fall asleep | `7fab447` | [`sound.simulated.ts`](../apps/web/e2e/sound.simulated.ts). An iPhone has no full screen for web pages, so the button isn't there |
| x | Spraying: a $100 note needs a second tap within four seconds | `a1c8e58` | [`flick.ts`](../apps/web/lib/flick.ts). Every browser test that sprays $100 taps twice, through [`play.ts`](../apps/web/e2e/play.ts) |
| x | Receipt: put in, sprayed, paid, came back, still in the budget, and what the wallet holds now, read from Stellar | `3d70994` | The owner's phone showed 233 dollars and nothing explained them. [Every dollar of that wallet](device-checklist.md#what-people-have-found-so-far) |
| x | When money comes back: seconds after a party, minutes when leaving early, 12 hours only when the server is gone | `e76e012` | [How it works](https://web-production-d32b1011.up.railway.app/how) |
| x | A passkey guest and a wallet guest at one party | `fae700c`, `5f81d72` | [JT8PJQ](https://web-production-d32b1011.up.railway.app/app/r/JT8PJQ) |
| x | Unusual passkey cases: another device, a deleted passkey, a cancelled prompt | `e57fd3c` | [The table](passkeys.md#the-less-convenient-cases) |
| x | Keyboard, focus in dialogs, reduced motion | `7fab447` | [`trouble.simulated.ts`](../apps/web/e2e/trouble.simulated.ts), and an accessibility scan of every page in [`pages.e2e.ts`](../apps/web/e2e/pages.e2e.ts) |
| x | One real phone, one real party | `fa2910e` | The owner's iPhone on mobile data. It got stuck first, and worked after the correction |
| **people** | The newest version on an iPhone, and anything on Android | | [10 minutes are enough](device-checklist.md#start-here-10-minutes-with-one-iphone) |
| **people** | Two or three people who had no part in building it | | None yet. [The script for it](user-test.md) |

## Gate 7. Final technical audit and submission readiness

**Accepted when** a fresh clone builds and passes by following the README alone, every suite has run against the
final code, and every claim has a record behind it that says whether it was live, simulated or on a real
device. No new features in this gate.

| | Task | Commit | Evidence |
|---|---|---|---|
| x | A sceptical review of the contracts, server, web app and settings | `f765c8c` | One defect found, below |
| x | The two sums for every recorded party, from what the server says and from the ledger | `dfcd176` | [`evidence/README.md`](evidence/README.md) is only written when they add up for all 11 |
| x | The independent check: honest, a changed amount, a changed register, a missing guest, an old total | | [`verification.md`](verification.md#what-we-ran-it-on) |
| x | The real 12 hour recovery | | Passed. See [gate 3](#gate-3-independent-verification-and-recovery) |
| x | Services, disk, accounts, limits and logs of the deployed version | | On 28 December both services were up, the disk held 55 of 500 MB, all 21 accounts were full, and the only errors in the log were our own attempts to cheat |
| **owner** | A backup of the live database | | [What it needs](security.md#backups): an SSH key only the owner can add, or a paid plan. The copy, the check and the way back were tried on a laptop |
| x | Every suite against the deployed version | `0d48ff5` | [`tests.json`](evidence/tests.json), and the table below |
| x | Evidence with codes, contracts and every transaction | `dfcd176` | [`evidence/README.md`](evidence/README.md) |
| x | README | `ff66c44` | Every command in it was run |
| x | Both contracts built from a fresh clone | `eed561a` | The same two hashes as on testnet. [How, and why not Stellar's registry](../contracts/README.md) |
| x | A fresh clone, following only the documents | `1b9e398` | Below |
| x | Repository: public, licences and credits there, no secrets, no unrelated files, CI and SonarCloud green | | [CI](https://github.com/TheWeirdDee/largesse/actions), [SonarCloud](https://sonarcloud.io/project/overview?id=TheWeirdDee_largesse) |
| x | The path of a judge, in a fresh browser | `34de1fb` | Below |
| **owner** | Film and submission form | | Not part of this work |

### Found and fixed in this gate

| Problem | Commit |
|---|---|
| A guest with a passkey could fund a budget for a party that already had 240 guests, and was only then turned away. The money could only be taken back after 12 hours. Now a full party says so before anything is paid. The new test fails without the fix | `f765c8c` |
| Setting up a server of one's own followed scripts that only worked with our accounts, and one step failed for good if the network was slow. One command does it now | `1b9e398` |
| On the closing screen the fallen notes covered the line that says how many guests were settled | `34de1fb` |

### A fresh clone

On Windows, 28 December 2026. Times are of this laptop.

| Step | Time | Result |
|---|---|---|
| Clone and install | 38 s | |
| `pnpm demo` | 30 s | Party [YR9RYB](https://web-production-d32b1011.up.railway.app/app/r/YR9RYB), $127 paid, $273 returned |
| `pnpm verify-party --code YR9RYB` | 17 s | Nothing wrong, not everything proven, as it should be without the signed totals |
| Lint, build, types, tests | 48 s | Pass |
| `cargo test --locked` | 4 min | 49 pass |
| New accounts and a dollar of their own | 2 min | [`deployment.md`](deployment.md) |
| A whole party on that server | under 1 min | [$127 settled](https://stellar.expert/explorer/testnet/tx/3cc7dedcb6880f3251cf66af71b65d64ff17ad239f1b16633af29db7b02cb3ae) |

### The path of a judge

A script followed the links of the live site in a fresh browser and took pictures, which were then looked at. The times are how
long the site takes. A person who reads needs longer.

| Step | Site time |
|---|---|
| Front page | 2.9 s |
| Why Stellar | 1 s |
| Demo party opened, no wallet | 10.4 s |
| Notes flicked, seen in the hall on the same page | 2 s |
| Party ended, settled and refunded | 7.9 s |
| Register | 1 s |
| Its transaction on StellarExpert | 5 s |
| How it works, architecture, evidence, repository | 13 s |
| **All of it** | **44 s** |

No page reported an error. What could confuse a judge:

- StellarExpert shows the settlement as a contract call with raw figures. The Horizon link next to it lists who was
  paid what, but as JSON. The register is the readable version of both.
- The demo waits about ten seconds for real contracts. The page says so.
- The passkey isn't part of the demo. It's behind "Join a party" and "Start a party".

### Checks

| Where | What | Result |
|---|---|---|
| One computer, pretend ledger | Contracts 49, server 211, shared code 107, web app 165 | 532 pass |
| One computer, real browsers, pretend ledger | Things going wrong, passkeys, sound, every size, keyboard and reduced motion | 69 pass |
| The deployed site, real browsers, testnet | Whole parties and recovery without our server 5, funding 4, setting up a wallet 15, passkeys 2, every page with an accessibility scan 18 | 44 pass |
| The deployed server, testnet | Attempts to cheat, 12 of them with passkeys | 48 refused or answered as they should be |

All on 28 December 2026, on site and server `f765c8c`. Lint, types, build and the package check pass too. Nothing was skipped, and
no test had to be repeated. The one change after that, the last line of the hall screen, was followed by another run
of the pretend-ledger browser tests, and of whole parties and every page on the new deployment.

## The review before the film

A last pass on 28 December 2026, asked for by the owner after the seven gates. It corrects and checks, and adds nothing new to the
product.

| | Task | Commit | Evidence |
|---|---|---|---|
| x | The score follows the four criteria of the hackathon and nothing else | | [`final-audit.md`](final-audit.md#i-our-own-score). It had taken points off for testnet, customers and an audit, which nobody asks for |
| x | The README has a section for every question, and GitHub shows it | `7662923` | [`README.md`](../README.md) |
| x | The iPhone test is told the same everywhere, with the version it was done on | `652e83f` | Four documents still said that no real phone had been used |
| x | Nobody but the passkey can open a passkey's account | `4472135` | A defect, below |
| x | When a passkey's account is lost for good | `74472f1` | [`passkeys.md`](passkeys.md#when-an-account-is-lost) |
| x | What a lost disk would take with it, and a copy put back during a real party | `74472f1` | [`security.md`](security.md#backups). On a separate server on testnet. The deployed one still waits for its owner's key |
| x | Guests who fund the last place at the same moment | `74472f1` | [`recovery.md`](recovery.md#a-party-that-fills-up-or-ends-while-somebody-pays). Closed on 28 December for guests who use the page |
| x | The real 12 hour recovery, checked budget by budget on Horizon | | [`recovery.md`](recovery.md#the-12-hour-wait), [`long-finish.json`](evidence/recovery/long-finish.json) |
| x | The music | `1e2da5e` | [`photo-credits.md`](photo-credits.md#music). The wedding band is out, because nobody can show what it played or that it agreed. The talking drum is alone now |
| x | The deployed site in Safari's engine | | 21 tests in WebKit, a whole demo party among them. Not a real phone |

**Found and fixed.** Our server opens a passkey's account, and the browser never looked at how. A dishonest server could have opened it
with a second key of its own and taken the refund or the payout later, although `security.md` said it couldn't. The browser now
reads the opening from Stellar and compares it byte for byte before any money goes in. Two browser tests and three
unit tests cover it. It works on the deployed site: both passkey tests passed there afterwards.

**Two tests that didn't pass.** Of the 19 funding and wallet setup tests on the deployed site, 17 passed on the new version. The last two ended with
"We can't give this wallet any more free test money", and so did a second try. Our own tests had used up the
[day's total of new wallets](security.md#money-the-server-can-spend), for everybody. Both passed on the version before, in the
night of 28 December, and the same steps pass with a pretend ledger on this one. They weren't tried a third time, to leave the wallets
to people. From the faucet's transactions, room comes back from 12:00 UTC on 28 December, and all of it by 05:00 UTC the next day.

**On the version deployed last**, site `6ddaa1c` and server `f765c8c`: every page 18 of 18, and the demo from the front page to the settlement and
the register in 47 seconds without an error. The site before it differs only in recorded evidence and a few words. On that one, whole parties and recovery 5,
passkeys 2 and funding 4 passed, and 13 of 15 wallet setups. On a computer: 535 unit and contract tests, of which the 275 that this
review touched ran again, and 71 in browsers with a pretend ledger. The server and both contracts haven't changed since gate 7.

## Corrections after the source was read

On 28 December 2026 somebody read the source at commit `1de4bf7` and listed what was wrong. The list was right. The contracts weren't changed.

| | What was found | What it is now | Commit | Evidence |
|---|---|---|---|---|
| x | A passkey account was only checked for a second key when it was new. One found again on another device wasn't | Every account is checked on Stellar before money goes in, old or new. One that opens for anybody else is refused, and the page says where money already in it can go | `b5d5d0d`, `1bbd941` | [`passkeys.md`](passkeys.md#whose-account-it-is). Eight tests. On `1de4bf7` seven of them fail |
| x | A guest could pay for the last place while somebody else took it, or while the party ended | The server writes down a place for one budget before anybody is asked to pay. It survives a restart, and a payment whose answer was lost is found on Stellar | `e85e748`, `330a4c6`, `639c647` | [`recovery.md`](recovery.md#a-party-that-fills-up-or-ends-while-somebody-pays). Live: [a lost answer, all of it back](https://stellar.expert/explorer/testnet/tx/60471e34ad8da050f592ab41ea57dfe496ac076aba7628fde21de952084e5fbc) |
| x | Our own tests could use up the day's free wallets for everybody | Wallets and passkeys can't use up each other's share. The total can be set and read by anybody. Live tests don't start on a server that has little left | `a8a7ecd`, `a62fafb` | [`security.md`](security.md#new-wallets-and-passkeys), [what is left now](https://relay-production-e4fe647a.up.railway.app/allowances) |
| x | A guest abroad sent notes into a hall they couldn't see | The live hall is above their notes: the total, who sprayed last, the notes falling, the thanks at the end. It opens to the whole screen, and the sound is up to them | `d1a4c46`, `121ebb6` | `guest-hall.simulated.ts`, 17 tests |
| | No copy of the live database | Still none. The way is written down and was tried on a separate server. It needs the owner's key on Railway | | [`security.md`](security.md#backups) |
| x | A guest's signature was described as if it proved that the server had accepted the note | The signature proves what the guest signed. What the server accepted is only what it says itself. If less was collected, the check says "disputed", unless the server's own register shows it had accepted more | `0f1d0ea` | [`verification.md`](verification.md#what-a-signed-total-proves), [`stale.json`](evidence/verified/stale.json) |
| x | Keys in the browser's storage weren't explained, scripts were allowed too much, and pull requests weren't checked | What the browser keeps, and why, is written down. Only scripts made for that one answer run. CI checks pull requests like pushes | `d69fb35`, `f753aaa`, `ffe9150` | [`security.md`](security.md#what-the-browser-keeps), `policy.simulated.ts` |

**What stays true.** The server can still settle with an old total, and nothing on Stellar prevents it. Somebody who opens a budget without our page
has no place kept for it. A few busy addresses together can still use up a day's new wallets.

**Checked on the final code**

| Where | What | Result |
|---|---|---|
| One computer, pretend ledger | Contracts 49, server 233, shared code 122, web app 169 | 573 pass |
| One computer, real browsers, pretend ledger | Everything in `*.simulated.ts` | 103 pass |
| The deployed site and server, testnet | Every page 18, a demo party, a phone that is offline and a wrong code 3, passkeys 2, two parties with a wallet | 25 pass |
| The deployed site in WebKit, the engine of Safari. Not a real phone | Every page, a demo party | 21 pass |
| The deployed server, testnet | Attempts to cheat, with a new one: paying without a place | 49 as they should be |
| A separate server and site with the same code, testnet | Whole parties and recovery without our server 5, funding 5, setting up a wallet 15, passkeys 2 | 27 pass |

The long suites ran on a separate server to leave the deployed one's wallets to people. Three things went wrong on the way. One new test looked for "Reconnecting", which is on the page twice now that the
hall is there too. The attempts to cheat didn't ask for a place, so the server refused them for that reason and not for the one they were
meant to test. And two of three runs on CI failed on commits that changed no
page: the accessibility scan sometimes measured the contrast of text that was still fading in. It waits for the fade now, and with the fade slowed
down to 12 seconds it fails without that wait and passes with it. These were faults in our tests. Nothing in the product had to change.

## A shorter front page

On the evening of 28 December 2026 the owner found the front page too long, its parts out of order, and the product hard to understand from it. It was
22 laptop screens long, and 27 on a phone.

| | What changed | Evidence |
|---|---|---|
| x | One sentence at the top says what Largesse is | The front page |
| x | The parts follow the order somebody would tell it in: what's missing, how it works, a try, where the money goes, who it's for, why Stellar | "the front page tells the whole story in a few screens" fails when it grows past 8 laptop screens, or 11.5 on a phone |
| x | How a party goes fits one screen, moves on while scrolling, and stops when somebody picks a step | "how it works moves on while scrolling, until somebody picks a step" |
| x | The long answers have [a page of their own](https://web-production-d32b1011.up.railway.app/under-the-hood). None was taken out, and old links still lead there | "an old link to the drawing still leads there" |

Checking the deployed page found one fault of the change itself: the menu was 5 pixels too wide on a tablet. It was corrected in `0dc1729`,
and "no page is wider than the screen it is on" now runs on every push. It fails on the old menu. After that, 108 tests passed over the
pretend ledger, and 23 on the deployed site, both in Edge and in WebKit.

Spraying by hand, on the poster and in the hall, stayed as it was. Three photographs that no page shows any more were removed.

## Docs, an app bar and less waiting

Later the same evening the owner asked for four more things: to swipe through "How it works" on a phone, proper docs, no footer on the pages people
use, and a faster site.

| | What changed | Evidence |
|---|---|---|
| x | On a phone the four steps are swiped sideways, and the paper follows the thumb | "on a phone how it works is swiped sideways, and the paper follows" |
| x | [Docs](https://web-production-d32b1011.up.railway.app/docs): a guide for guests, hosts and celebrants, and a tab for developers, with a search | "every docs page fits a small phone and a laptop, and can be read by everybody". `docs.test.ts` fails on a link to a page, a heading or a file that doesn't exist |
| x | The product is under [`/app`](https://web-production-d32b1011.up.railway.app/app): joining, the demo, hosting, refunds and the register share a bar on a laptop and tabs on a phone, and have no footer. Everything outside it keeps its normal header and footer | "the app has its own bar and no footer, and what people read has the footer" |
| x | Addresses from before the move still work, with the host's key in them, because invitations and records name them | "addresses from before the app moved still lead to it" |
| x | Going from one page to another took 0.8 to 1 second and takes 0.1 to 0.4 | A browser with half a laptop's speed and 200 ms of delay, on the deployed site |
| x | On a slow phone the front page showed something after 7.3 seconds and does after 3.8 | A quarter of a laptop's speed and 1.6 Mbit/s, the middle of three loads |

What made it slow: a browser measured the whole long page before it showed the top, asked again for every picture on every page, and fetched a page
only after the click. The speeds are from an emulated phone, not a real one.

The owner then found the [evidence page](https://web-production-d32b1011.up.railway.app/evidence) out of date, and was right. It showed no party from after the last changes and not the one held
on a real iPhone, had old speeds, and gave no dates. It also counted suites that ran on a [server of their own](deployment.md) as if they had run on the
live site. Two new parties were held on the live server, everything was measured again, and every suite now says where and when it last ran.

The owner also missed music in the demo, and disliked the talking drum. The demo now plays from the first tap, and both play a highlife love
song [written for Largesse](photo-credits.md#music). A song by a known singer wasn't used, because even a short piece needs permission. A host
can play one from their own device. "the demo plays music from the first tap, until somebody stops it" and "a host plays a song of their
own in the hall, and it never leaves the device" measure what reaches the speakers. Nobody has judged the song on a phone yet.

All 117 browser tests over the pretend ledger pass. On the deployed site, version `5b13bc0`, every page and the demo party passed 29 checks in
Edge and the same 29 in WebKit, and the two whole parties, with wallets and with only passkeys, passed too. 27 more tests passed on the server of their own.
