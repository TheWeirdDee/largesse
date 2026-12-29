# Final audit

28 December 2026, brought up to date on 29 December. This covers all seven gates of the [checklist](completion-checklist.md), the
[corrections after an outside reading of the source](completion-checklist.md#corrections-after-the-source-was-read), and the docs, the
[app under `/app` and the faster pages](completion-checklist.md#docs-an-app-bar-and-less-waiting) that followed. It was written by the people who built
Largesse, so it isn't an independent audit, and the scores in it are our own guess.

**Statuses:** Passed, Passed with limitations, Pending, Failed, Not tested.

## A. In short

Largesse lets a guest abroad spray dollars at a party in Nigeria. The guest sets a budget once and flicks notes on a phone. Each
note falls on the hall screen with their name. When the host ends the party, the celebrant is paid and every guest gets
their change.

It's for people who can't travel home for a celebration, for the hosts and MCs who hold it, and for the person being
celebrated.

It belongs on Stellar because three things have to be true at once: a note costs nothing and arrives at once, no company
holds the budget, and strangers can check the result. One-way payment channels, contract accounts with passkeys,
sponsored fees and settlement in batches do that. A normal app could draw the same notes, but it would have to hold
everybody's money.

What is new is the use: a payment channel for a crowd, where a gesture is the payment and unspent money goes home by itself.
The channels, passkeys and sponsored fees existed before.

**All of it is built and runs on Stellar testnet.** Nothing on the site is a mock-up. Money is test dollars. **It's ready to
submit**, with the limitations in this document. Making the film and sending the form are left to the owner.

## B. The gates

Commits, evidence and every finding are in the [checklist](completion-checklist.md), gate by gate.

| Gate | Accepted when | Status | Still open |
|---|---|---|---|
| [1. Financial correctness](completion-checklist.md#gate-1-financial-correctness) | Every dollar can be followed, nothing outstanding is shown as finished, settling twice can't pay twice | **Passed** | |
| [2. Security and reliability](completion-checklist.md#gate-2-security-and-reliability) | Every way in is known and limited, and the server survives being stopped | **Passed with limitations** | No backup of the live database. One server |
| [3. Verification and recovery](completion-checklist.md#gate-3-independent-verification-and-recovery) | The signed totals and the ledger alone give the same figures as the register, and every budget has a way out | **Passed with limitations** | Archived budgets: simulated only |
| [4. Passkeys and sponsored fees](completion-checklist.md#gate-4-stellar-smart-accounts-and-sponsored-transactions) | A guest without a wallet can fund a budget and take it back alone | **Passed with limitations** | Not tested with a real phone's passkey |
| [5. Landing page](completion-checklist.md#gate-5-landing-page) | A newcomer understands it, and every claim links to something that can be checked | **Passed** | |
| [6. The whole experience](completion-checklist.md#gate-6-the-whole-experience) | Every failure says what to do next, and what real people did is written down truthfully | **Passed with limitations** | No outside testers. The newest version hasn't been on a real phone. Android not tested |
| [7. Final audit](completion-checklist.md#gate-7-final-technical-audit-and-submission-readiness) | A fresh clone works from the README, and every suite ran on the final code | **Passed with limitations** | What is open above |

No gate failed.

## C. What is built

| Function | How it was checked |
|---|---|
| Host makes a party, and gets a code, an invitation, a hall screen and a private host page | Browsers on testnet |
| Guest joins with Freighter, Albedo or xBull | Wallets of the tests on testnet. xBull on one real iPhone. In tests a stand-in answers for the wallet's own window |
| A wallet is set up step by step, with a link for the celebrant | Browsers on testnet, 15 tests |
| Guest or celebrant joins with a passkey, and our server pays the fees | Browsers on testnet with a software passkey |
| Flicking or tapping notes of $1, $5, $20 and $100, with a second tap for $100 | Browsers. One real iPhone |
| Notes kept while the phone is offline, and sent later | Browsers. One real iPhone |
| Hall screen: falling notes, names, total, music, volume, full screen, and a song of the host's own | Browsers. The music has not been heard on a phone |
| The same hall, live, above a guest's notes, and over the whole phone when they want it | Browsers |
| Host pauses, hides a name, ends, tries again | Browsers |
| Settlement and refunds, 12 budgets to a transaction | Testnet, up to 20 guests |
| Bounced refund or payout kept open, and finished later | Testnet |
| Guest leaves early and is settled alone | Testnet |
| Taking a budget back without our server | Testnet. On the site with a wait of a minute, and by a script with [the real 12 hours](recovery.md#the-12-hour-wait) |
| Register with every amount, CSV and print | Browsers on testnet |
| Signed totals to keep, and `verify-party` | Testnet, on real and on spoiled evidence |
| Demo with no wallet | Browsers on testnet, and one desktop user |
| Everything somebody uses is under `/app`, with a bar on a laptop and tabs on a phone. Older addresses still lead there | Browsers |
| Docs for guests, hosts, celebrants and developers, with a search | Browsers, and a test that follows every link in them |

**Not built:** topping up a budget, a second server, a way back for a lost passkey, paying in or out with ordinary money, any
fee for Largesse.

## D. Tests

Each line proves something else, so they aren't added up.

| Where | What | Result |
|---|---|---|
| One computer, pretend ledger | Contracts 49, server 233, shared code 122, web app 178 | 582 pass |
| One computer, real browsers, pretend ledger | Things going wrong, the last place at a party, passkeys, the hall on a phone, sound, scripts that aren't ours, the docs, the app, every size, keyboard and reduced motion | 117 pass |
| The deployed site, version `5b13bc0`, real browsers, testnet, 29 December | Every page with an accessibility scan 26, a demo party, a phone that is offline and a wrong code 3. On `56db46c` the same morning, a party whose guests bring wallets and one where nobody has a wallet 2 | 31 pass |
| A separate server and site with the same code, version `253d921`, real browsers, testnet, 29 December | Whole parties and recovery without our server 5, funding 5, setting up a wallet 15, passkeys 2 | 27 pass |
| The deployed site in WebKit, the engine of Safari, as an iPhone 15 | Every page at every size with an accessibility scan, a whole demo party on testnet, notes kept while offline. Version `5b13bc0`, 29 December. Not a real phone | 29 pass |
| The deployed server, testnet | Attempts to cheat, 13 of them with passkeys | 49 refused or answered as they should be |

Outside testers: **none**. Real phones: **one party**, by the owner, on an iPhone, with an earlier version.

## E. The money

All test dollars, on testnet. Every other transaction of these parties is in [`evidence/`](evidence#parties).

| What | Party | Amounts | Transactions |
|---|---|---|---|
| Normal settlement with exact refunds | [GK2UF2](https://web-production-d32b1011.up.railway.app/app/r/GK2UF2) | $400 in, $127 paid, $273 back | [33b7937c](https://stellar.expert/explorer/testnet/tx/33b7937c84f5cf0f17dd743f162348d092d6294a06aac758921cfa1fb8ad1ca9) |
| A passkey and a wallet together | [JT8PJQ](https://web-production-d32b1011.up.railway.app/app/r/JT8PJQ) | $100 in, $42 paid, $58 back | [162e44d2](https://stellar.expert/explorer/testnet/tx/162e44d23037b801edb1486c9f6d1bf30901ca69e79868a9a4f4afb23e57a7c3) |
| The server deployed now: a passkey and a wallet, and a celebrant with a passkey, checked without us | [4S57PX](https://web-production-d32b1011.up.railway.app/app/r/4S57PX) | $100 in, $42 paid, $58 back. Verified | [477647f8](https://stellar.expert/explorer/testnet/tx/477647f89d401cf0b368dcc74582d3ddeb9ea63a3f4ef496766ce814183e4094) |
| The server deployed now, on 29 December: five new wallets spraying together, 37 notes | [NCMUZT](https://web-production-d32b1011.up.railway.app/app/r/NCMUZT) | $500 in, $249 paid, $251 back, in 3.0 s | [0a74ab8d](https://stellar.expert/explorer/testnet/tx/0a74ab8d9d09d8258ff3078e3a242402c65a3b056a8ee8cb09d185ecfc1366a0) |
| The server deployed now, on 29 December: a demo party | [UBBPA6](https://web-production-d32b1011.up.railway.app/app/r/UBBPA6) | $400 in, $127 paid, $273 back, in 5.5 s | [14dab261](https://stellar.expert/explorer/testnet/tx/14dab2617cbc07e0aa41ad2928f9427c5181dd93a10cc1b5b81ddc75c0490185) |
| The server deployed now: a wallet | [7EFDKE](https://web-production-d32b1011.up.railway.app/app/r/7EFDKE) | $20 in, $5 paid, $15 back | [f9522932](https://stellar.expert/explorer/testnet/tx/f95229322b9496ea48a885703fbccfc0a65a2cabc151cbb457e2cfa4f96402c2) |
| The answer to a payment is lost, and the party ends | [ZG4CCJ](https://web-production-d32b1011.up.railway.app/app/r/ZG4CCJ) | $20 in, $20 back at once, without the 12 hours | [60471e34](https://stellar.expert/explorer/testnet/tx/60471e34ad8da050f592ab41ea57dfe496ac076aba7628fde21de952084e5fbc) |
| A passkey takes its budget back without our server, after a wait of about a minute | None. Our server never knew it | $20 back | [31dba4a8](https://stellar.expert/explorer/testnet/tx/31dba4a8005e58b441042cf1f31ef16137c72901fcd2609ccf7ac658edacb9ca) |
| Many guests | [Q3URQR](https://web-production-d32b1011.up.railway.app/app/r/Q3URQR) | 20 guests, $2,000 in, $1,174 paid, $826 back | [28b55e24](https://stellar.expert/explorer/testnet/tx/28b55e2401959eb877387e3dd2591a7510210a6add3032a8e98629d7f7fb3f1b), [de451e58](https://stellar.expert/explorer/testnet/tx/de451e58d0e7fcbb7d6ef89f966046c810d3511a3562b2f1e4f33a4ebcbae1e9) |
| A refund and the payout both bounce | [M96EHR](https://web-production-d32b1011.up.railway.app/app/r/M96EHR) | $185 and $36 waited, then both arrived. $400 in, $185 paid, $215 back | [28f3e075](https://stellar.expert/explorer/testnet/tx/28f3e075fdb6b05b49ed501956eda65fef4cf04c3b63878ee38e76299e6b802e), [12b08d9d](https://stellar.expert/explorer/testnet/tx/12b08d9d4080e0be5fde23fe31be2e11bd951b4c09093d75b5c7728199518af5) |
| Settled again on purpose, by the host, a guest and the network | [U67JZK](https://web-production-d32b1011.up.railway.app/app/r/U67JZK) | $1,174 paid once. Nothing moved after that | [9d2d3c06](https://stellar.expert/explorer/testnet/tx/9d2d3c063c9770076ccc6e2f754122edfe835a39c7819b41aec91cb156e4871d), [17608a7a](https://stellar.expert/explorer/testnet/tx/17608a7a2988f0a1d37df0b6a83ab882498cb976e879dc91305396c35b3f3918) |
| Notes sprayed offline on a real iPhone | The owner's | $20 in, $17 paid, $3 back | [87b34892](https://stellar.expert/explorer/testnet/tx/87b348928b5f76c8e066fa30cbc9923ae425257435af54b5a9b4c4b501b84891) |
| The server is restarted during a party | [BAN4QF](https://web-production-d32b1011.up.railway.app/app/r/BAN4QF) | $1,000 in, $249 paid, $751 back. No note lost | [ec427e09](https://stellar.expert/explorer/testnet/tx/ec427e09fa04c1d3e4368cc3f830129921d5133d0836cc61c8265309278ab7c9) |
| Checked without us | [BE3DRN](https://web-production-d32b1011.up.railway.app/app/r/BE3DRN) | $400 in, $190 paid, $210 back. Verified | [5201c855](https://stellar.expert/explorer/testnet/tx/5201c8558136564e1d3cd09897dbf73bc1a5b92a5caf9fd786a5c805e099cef9) |
| An old total used on purpose | A throwaway | $12 too little for the celebrant. The check names it | [8d576a88](https://stellar.expert/explorer/testnet/tx/8d576a8810ab764f238402392732379a29b591684ff47a44a66669f927de3813) |
| Taken back after the real 12 hours | None. Our server never knew it | Three budgets of $50: $57 paid, $93 back. In one the totals were lost on purpose, so $37 of the gift was too | [7557dda8](https://stellar.expert/explorer/testnet/tx/7557dda8e6f93a2b733ba32aa9a9b8c0bdb058ea2a089720e19ee3e44a0115b9), [174ec822](https://stellar.expert/explorer/testnet/tx/174ec822a30495a4fa97c13dea3215c014890b625546e08f11616ca08d5855ac), [faa5506c](https://stellar.expert/explorer/testnet/tx/faa5506c6eedcc61fa710ad5113ae995ff5fc6b1170f20d55844a11170c71cf3) |

For each guest, deposit equals collected plus refunded plus what is still in the budget. For each party, collected equals what reached
the celebrant plus what the party contract holds. The [index](evidence/README.md) is only written when the first sum is right for all 13
recorded parties, and `verify-party` checks both against the ledger.

## F. Security

**No critical defect is known.** An automatic scanner, a package check and our own tests aren't an audit. **Neither contract has been
audited by anybody independent.**

Fixed: five defects rated high and ten rated medium in [gate 2](completion-checklist.md#found-and-fixed), among them a visitor who
could stop the server and a settlement that could wait forever. In gate 4, a dishonest server could have had a phone sign for notes nobody
sprayed. In gate 7, a passkey guest could fund a budget for a party that was already full.
In the review after it, a dishonest server could have kept a key to a passkey account it opened. The browser now
[checks that on Stellar](passkeys.md#whose-account-it-is). The outside reading of the source found
[seven more things](completion-checklist.md#corrections-after-the-source-was-read), the worst of them a passkey account that was only
checked when it was new, and guests who could pay for a place that was gone.

**What has to be trusted:** our server hands in the latest total of every guest. If it used an older one, the celebrant would get
less and the difference would go back to the guest. It can't send money anywhere else or take more than was signed. The check
shows an underpayment and can't undo it.

**You also trust the website.** The page makes the signatures. A dishonest copy of it could ask a passkey for something else.

**What is left:**

- One server on one machine, with [no backup of its database](security.md#backups). If the disk were lost during a party, the signed totals
  would survive only in guests' browsers and in files the host had downloaded.
- Four situations have [no way out](recovery.md#with-no-way-out). One is [a lost passkey](passkeys.md#when-an-account-is-lost).
- Somebody who opens a budget without our page may find the party [full or over](recovery.md#a-party-that-fills-up-or-ends-while-somebody-pays), and waits 12 hours for their money. Guests on the page get a place before they pay.
- The signing key of a budget is in the browser's storage. Someone who can read it can spray that one budget at that one
  party, and nothing more.
- Somebody determined can use up [a day's free test dollars](security.md#money-the-server-can-spend) and fees.
- The server helps with about 300 new wallets and passkeys a day. Our own tests [used all of them up](security.md#new-wallets-and-passkeys) on 28 December,
  and nobody could start with a new one for some hours. Neither kind can use up the other now and our tests check first, but a
  few busy addresses together still can. The demo isn't affected.
- No alarms. Problems are in the log, and somebody has to look.

## G. Using it

- **Front page:** it says in one sentence what Largesse is, then what is missing without it, how a party goes, where the money goes, who
  it is for and why Stellar. After the owner found it too long it went from 22 laptop screens to 8, and from 27 phone screens to 11. What is new, what is proven, how it could
  earn money and the architecture, which can be played, moved to [a page of their own](https://web-production-d32b1011.up.railway.app/under-the-hood).
- **Joining:** a wallet that isn't ready is guided through each step. The owner's phone was stuck for an hour and a half before that,
  and needed 30 seconds after it. With a passkey a guest needs two taps and two confirms.
- **Hall:** a love song written for it, or a song from the host's own device, with volume, full screen, and a screen that stays on. The demo
  plays it too, from the first tap.
- **Phones:** every page is tested from 320 pixels to a projector, with long names. These are emulated phones.
- **Accessibility:** automatic scans, keyboard, focus, reduced motion and contrast are tested. Nobody who uses a screen reader has tried it.
- **What still bothers:** a guest can't top up. Wallet users must leave the app to approve. The passkey isn't in the demo. The first
  view of the front page takes 2.3 to 4.3 seconds on a slow phone. The photograph is what comes last.

## H. The market

**The problem is real, and the demand is unproven.** Spraying is an old and very visible custom at Nigerian weddings and birthdays,
and people abroad take part by bank transfer today, which nobody in the hall sees. We have no figures for how many would pay for more.

| Instead of Largesse | What it does better | What it lacks |
|---|---|---|
| A bank transfer or a remittance app | Real money, in a bank account, today | Nobody in the hall sees it, and it isn't part of the dance |
| A cash gift through a relative | Real notes on the floor | Somebody has to carry, change and count them |
| A video call | Faces | No giving |
| A gift link or registry | Simple | A form for every gift, and a company that holds the money |

It could spread through MCs and planners, and charge for the night, for a better hall, or a small fee shown beforehand. **None of this
has been tried.** No customer, partner or outside tester exists. Real money would need payment partners on both sides, licences, identity
checks and an audit, and that is most of the work of a real company.

## I. Our own score

Against the four criteria of the hackathon and nothing else. Every point taken off names something weak in what was built. Our own
guess, not a result.

| | Score | What supports it | What was taken off, and why |
|---|---|---|---|
| Working product | **26** / 30 | It builds, runs and does what the README says. The demo goes from nothing to a settled party in under a minute, without a wallet. Bounces, restarts and lost connections were tried on testnet, and one party was held with a real iPhone | **1**: joining with a passkey, the way in for people without a wallet, has never been done on a real phone. **1**: a guest whose budget is used up can't top it up in the middle of the party. **1**: a wallet guest leaves the page to approve, which is where the only real tester got stuck before it was corrected. **1**: about 300 people a day can start with a new wallet or passkey, and a few busy addresses together can use that up |
| Innovation | **23** / 25 | A payment channel for a crowd, a gesture as the payment, change that comes home by itself, and a check anybody can run | **2**: what the celebrant gets depends on the server handing in the last total. The check finds an old one and can't prevent it, so the newest part of the idea still ends in trust |
| Market fit | **22** / 25 | A custom that exists, a moment everybody knows, the people who hold and sell such parties, and a product made for exactly that | **1**: the hall a guest sees is a drawing, with its notes, names and total live. They don't see or hear the people in the room. **2**: that guests, hosts and MCs would use it is our reasoning. Nothing here shows one of them saying so |
| Code quality | **19** / 20 | Small typed packages, tests at every level, contracts tested against stale, forged and oversized totals, the same contract files from a fresh clone, CI on every push, limits written down | **1**: the live database has never been copied, although the way to do it is rehearsed |
| **Together** | **90** / 100 | | |

**Not taken off, because the hackathon doesn't ask for it:** testnet and test dollars, no customers, one server, no professional
audit, no way to pay in or out with ordinary money, and building on Stellar's own channels and passkey accounts. They matter for
a real company and are listed as limits.

Earlier versions of this table said 83 and 88. They took points off for some of these, for defects that had been corrected, and for
a hall that guests couldn't see.

## J. For the submission

| | |
|---|---|
| Site | https://web-production-d32b1011.up.railway.app |
| App | https://web-production-d32b1011.up.railway.app/app |
| Demo | https://web-production-d32b1011.up.railway.app/app/demo |
| Repository | https://github.com/TheWeirdDee/largesse |
| Docs | https://web-production-d32b1011.up.railway.app/docs |
| Evidence | https://web-production-d32b1011.up.railway.app/evidence and [`evidence/`](evidence) |
| Architecture | [Under the hood](https://web-production-d32b1011.up.railway.app/under-the-hood) and the [README](../README.md#interactive-architecture) |
| Transactions to show | [20 guests](https://stellar.expert/explorer/testnet/tx/28b55e2401959eb877387e3dd2591a7510210a6add3032a8e98629d7f7fb3f1b), [passkey and wallet](https://stellar.expert/explorer/testnet/tx/162e44d23037b801edb1486c9f6d1bf30901ca69e79868a9a4f4afb23e57a7c3) |
| Deployed code | Site `5b13bc0`, server `7e92eb2`. Nothing the server runs changed in between. Later commits only change records and documents |
| Deployments | Site `3f23bc82-7283-4619-ac2b-5a451fb4dac3` and later ones with newer records, server `7bd99569-acae-4415-be00-4f6d26a00df2` |
| Checks | [CI](https://github.com/TheWeirdDee/largesse/actions), [SonarCloud](https://sonarcloud.io/project/overview?id=TheWeirdDee_largesse) |
| Licences | MIT. The channel contract Apache-2.0, photographs CC BY-SA 4.0, the music our own, [all credited](photo-credits.md) |

**Left for the owner:** 10 minutes [with an iPhone](device-checklist.md#start-here-10-minutes-with-one-iphone), passkey included. Listen to the
hall's music. Ask [two or three people](user-test.md) to try it. Allow a [backup](security.md#backups). Film and form.

## K. What is left

**P0, must be fixed before submitting:** nothing known.

**P1, important:**

- Try the current version on a real phone, first of all the passkey.
- Make one copy of the live database before the judging, which needs the owner.

**P2, later:** two or three outsiders who try it, a higher daily total of new wallets, topping up a budget, a second server and alarms, recovery for a lost passkey, settling an archived budget on testnet
(possible from 2 January 2027), an independent audit, and everything real money needs.
