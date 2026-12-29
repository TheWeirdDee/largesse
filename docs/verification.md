# Checking a party yourself

`verify-party` works out what happened at a party from two things: the totals its guests signed, and
what public Stellar servers say. It needs no key, sends nothing, and asks the party server nothing
unless you want the register compared.

```sh
pnpm install
cat docs/evidence/totals/leaves-4.json | pnpm verify-party --code BE3DRN
```

The host downloads the file of signed totals from the host page, during the party or after it. Each guest can
save their own from the party page: "Download your signed total", under Budget details and after the party. It
holds the last total their browser was told the server accepted, with the guest's signature, the budget, the wallet that funded it,
the opening transaction and a link to take the budget back. It holds no key and no name.

## What a signed total proves

It proves that the guest signed for that amount, for this one budget. It doesn't prove that the party server ever
accepted it. The server says so to the phone over the live connection, and signs nothing. A guest could sign a
higher total alone, at any time, and hand that over.

So when a budget was closed with less than its guest signed, there are two answers:

- **WRONG, underpaid**, when the server's own register shows that it had accepted more than was collected.
- **DISPUTED**, when only the total itself says so. Either the server used an old one, or it never had the newer one.
  Nothing here can tell which.

A signed answer from the server for every note would settle it. There is none yet. It would be a new kind of message
between the server, the phone and this script, and a server that wants to cheat could still refuse to send it.

```sh
cat my-total.json | pnpm verify-party --code <code>
```

That checks the guest's own row and the register against it. What the other guests signed is then unknown, and
the answer says so instead of calling them wrong.

| Option | What it does |
|---|---|
| Files on standard input | Signed totals. Give as many as you have, one after another. For each guest the highest one with a good signature counts |
| `--party C…` | The party contract, when you have no file |
| `--roster C…,C…` | Budgets you know were at the party |
| `--code CODE` | Also compares with the register on the party server. `RELAY_URL` picks another server |
| `--json` | The result for a program |

It ends with 0 when nothing is wrong and nothing is unknown, 1 when something is wrong, and 2 when
nothing is shown to be wrong but not everything could be proven, or the records disagree. 3 means that it couldn't check at all, for
example because Stellar didn't answer. That says nothing about the party.

## What it checks

| Question | How |
|---|---|
| Is this a Largesse party, and are these our budgets? | The code hash of the party contract and of every budget is compared with the files in [`contracts/artifacts`](../contracts/artifacts). So are the token, the party each budget pays, and the budget code the party accepts |
| Who can the party pay? | The celebrant is read from the contract and printed as "Pays only" |
| Who was there? | Every budget opened for the party in the last seven days, read from Stellar's events, plus `--roster`, the files and the register |
| Did the guest sign this? | Each signature is checked against the key inside that guest's budget on the ledger, by the same rules as the network |
| Was the last total used? | The highest signed total you gave is compared with what was collected |
| Did every dollar go somewhere it should? | Transfers in and out of every budget and of the party are added up. Paid in must equal collected, returned and still there |
| Is the register honest? | Its figures for each guest and for the party are compared with all of the above |

## What it can say

| Finding | Meaning |
|---|---|
| WRONG, underpaid | A budget was closed with less than the register says the server had accepted, and the difference went back to the guest |
| DISPUTED | The guest signed for more than was collected, or more than the register shows. [It isn't proven](#what-a-signed-total-proves) that the server had accepted it |
| WRONG, signature | A total was changed, or somebody else signed it |
| WRONG, missing | A guest's money moved, or the register says they sprayed, and no valid total is there |
| WRONG, beyond | A total is higher than what was ever paid into that budget |
| WRONG, budget or party | Something isn't our contract, or belongs to another party |
| WRONG, astray | Money left a budget or the party for an address it should never go to |
| WRONG, register | The register says something the ledger doesn't |
| OUTSTANDING | Nothing is wrong, but money still waits: for the celebrant, for a guest, or in the party contract |
| UNKNOWN | The evidence isn't enough. The line says what is missing |
| CLAIMED | Only the party server says so. Used for a guest it lists with $0, because nobody signs a zero |

## What it can't detect

The answer is only as good as the evidence it gets.

- **A newer total that nobody handed over.** If a guest signed $37 and you only have their $25, a
  settlement at $25 looks right. The guest's file, the host's file and the party server have the $37. The
  register helps only if it is honest about it.
- **A guest no list names.** If a budget is left out of the files, the register and the roster, and Stellar
  no longer remembers its opening, only money that reached the party shows that somebody is missing.
  A guest whose notes were never collected leaves no such trace.
- **A guest who is listed with $0.** Without a signed total, "never sprayed" and "sprayed and left out" look
  the same. The result then says CLAIMED or UNKNOWN.
- **Notes that never reached the server.** They were never accepted, so nobody else has them.
- **Openings and transfers older than about seven days.** The public Stellar server forgets events after
  120,960 ledgers. Check within a week, or keep the register and the files. What can't be found is
  reported as unknown, never as fine.
- **Names.** Stellar doesn't know them. The party server gives them.
- **Whether this is the party you meant.** Compare the contract address and the celebrant's address with
  what you were told by somebody you trust.
- **A public server that lies.** It reads from the Stellar Development Foundation's RPC server and
  Horizon. Transfers are taken from both, and the budgets only from RPC.

- **Whether the server accepted a total**, unless its own register says so.

It finds a budget that was closed with too little. It can't undo that: a closed budget stays closed. What the server is
trusted with is in [`security.md`](security.md#what-can-still-go-wrong): it could settle with an older total.

## What we ran it on

All on Stellar testnet, on 27 December 2026. The full output is in
[`docs/evidence/verified`](evidence/verified), and the totals are in [`docs/evidence/totals`](evidence/totals).

| Party | Evidence | Result |
|---|---|---|
| [BE3DRN](https://web-production-d32b1011.up.railway.app/app/r/BE3DRN), four guests, one left early | The host's file and the register | **Verified.** $400 in, $190 collected and received, $210 back. One guest is listed with $0, which is marked as claimed |
| The same, with one character of a signature changed | A spoiled copy | **Wrong:** "A total of $64 isn't signed by this guest" |
| The same, with one guest left out | A spoiled copy | **Wrong:** "This guest sprayed at least $64, and no valid total is here" |
| A throwaway party we closed on purpose with an old total | The signed totals | **Disputed:** "$37 was signed and $25 collected. $12 is out of reach." No server ever had this party, so nothing can show that the $37 was accepted. Until 28 December the script called this wrong, which said more than it knew |
| [7B82G9](https://web-production-d32b1011.up.railway.app/app/r/7B82G9), the reviewer's own demo party on a desktop | The register only | $400 in, $146 received, $254 back, and nothing wrong. **Not everything proven**, because nobody kept its signed totals |

### A guest's own file

Party [JT8PJQ](https://web-production-d32b1011.up.railway.app/app/r/JT8PJQ), with a guest who paid with a [passkey](passkeys.md#a-whole-party) and one with a wallet. The
passkey guest signed $37 and the other $5.

| Evidence | Result |
|---|---|
| The guest's file and the register | Nothing wrong. The guest's own row is proven, the other is **unknown**: "No total for this guest was handed over" |
| The host's file as well | **Verified** |
| The guest's file, and a register changed to say $25 while $37 was collected | **Wrong:** "The register says $25 was accepted. $37 was collected." |
| The guest's file with the amount changed | **Wrong:** "A total of $45 isn't signed by this guest." |

The changed register was a copy given to the script by a stand-in server. The other three can be repeated, with
both files in [`docs/evidence/totals`](evidence/totals):

```sh
cat docs/evidence/totals/passkeys-guest.json | pnpm verify-party --code JT8PJQ
```

The transactions, on two explorers run by different people:

| Transaction | StellarExpert | Horizon |
|---|---|---|
| BE3DRN, the guest who left | [54ae5b0b](https://stellar.expert/explorer/testnet/tx/54ae5b0bb2c0071d7551a21577e03a2a0ce68c60b3c81eac0c911fbdf7241ea2) | [transfers](https://horizon-testnet.stellar.org/transactions/54ae5b0bb2c0071d7551a21577e03a2a0ce68c60b3c81eac0c911fbdf7241ea2/operations) |
| BE3DRN, the rest | [5201c855](https://stellar.expert/explorer/testnet/tx/5201c8558136564e1d3cd09897dbf73bc1a5b92a5caf9fd786a5c805e099cef9) | [transfers](https://horizon-testnet.stellar.org/transactions/5201c8558136564e1d3cd09897dbf73bc1a5b92a5caf9fd786a5c805e099cef9/operations) |
| The old total | [8d576a88](https://stellar.expert/explorer/testnet/tx/8d576a8810ab764f238402392732379a29b591684ff47a44a66669f927de3813) | [transfers](https://horizon-testnet.stellar.org/transactions/8d576a8810ab764f238402392732379a29b591684ff47a44a66669f927de3813/operations) |
| 7B82G9, the settlement | [69649f7d](https://stellar.expert/explorer/testnet/tx/69649f7db2a6ff8af6e942043cbe7dbfe297a88f9e4b1f495a718099c7b72165) | [transfers](https://horizon-testnet.stellar.org/transactions/69649f7db2a6ff8af6e942043cbe7dbfe297a88f9e4b1f495a718099c7b72165/operations) |

Horizon answers in JSON. Look for `asset_balance_changes`: it lists who paid whom, and how much.

The rules are in [`audit.ts`](../packages/core/src/audit.ts), with 40 tests on made-up parties in
[`audit.test.ts`](../packages/core/test/audit.test.ts).
