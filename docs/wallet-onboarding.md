# Wallet onboarding

How a wallet gets ready to pay or to be paid, what was wrong with it until 27 December 2026, and what
was tested on testnet after the correction (deployed from `a0e3d86`). A guest or a celebrant without a wallet
can also use a [passkey](passkeys.md). This page is about external wallets.

## What was wrong

**The guest.** Setting a wallet up takes three steps: we open its account, its owner approves the test
dollar, and we pay in $250. The page only noted how far it had got when all three had worked. When the
approval didn't, the account was open on Stellar and the page went on saying there was none. A wallet
from the time shows it: [`949a4091`](https://stellar.expert/explorer/testnet/tx/949a40918db9fdd011169a58265c400dd4ea0c33a7dd9481346ca5ccbc3bf86a)
opened the account, and the account has never sent a transaction. Three more faults made it worse:

- The Stellar SDK calls any lost connection "Account not found". The page took that for a refusal.
- A signed transaction that was lost on its way was waited for, and never sent again.
- Failures of the setup were shown in words meant for budgets, such as "The budget didn't open".

What stopped the approval in that one wallet can't be told from the ledger or from our logs.

**The host.** The server answered only whether an account holds the dollar. A new account, an empty one,
one without a trustline, a refused one and the issuer's own all got the same sentence, with instructions
to add an asset by hand.

## How it works now

| The ledger shows | The host reads | What can be done |
|---|---|---|
| Not a whole address | That isn't a Stellar address | Correct it |
| No account | Nobody has opened it yet | Setup link, or a wallet on this device. We open it |
| Too few lumens for a trustline | Too few test lumens | The same. We add 5 |
| No trustline | It can't hold the test dollar yet | The same. The owner approves once |
| No trustline, and a USD from another issuer | It holds a dollar from someone else | The same |
| A trustline the issuer hasn't authorized | It isn't allowed to hold the dollar | Another account |
| The issuer's own account | It can't be a celebrant. The server refuses it too | Another account |
| No answer from Stellar | We couldn't check | Try again |
| An authorized trustline | It can receive dollars | Go on |

Every attempt starts from what the ledger says, so trying again carries on and does nothing twice. An
account counts as ready when a reading of the ledger shows it, not because a transaction succeeded.
Celebrants never get dollars from us. The setup link holds an address and nothing secret. See
[security.md](security.md).

### On the wrong network

Freighter follows the network its owner picked, so the page asks it: once when it connects, and again right
before every signature. If it is on another network, nothing is asked of it, and the page says how to pick
Test Net. Going on afterwards keeps what was already set up. Albedo and xBull are told "testnet" with every
request and have no setting that could be wrong. Tried with a stand-in for Freighter in
[`onboarding.simulated.ts`](../apps/web/e2e/onboarding.simulated.ts), not with the real extension.

## Tested on the deployed version

Real accounts on testnet. The balances come from Horizon and not from our pages.
Any transaction here can be read there too, at
`https://horizon-testnet.stellar.org/transactions/<hash>/operations`.

With a stand-in for the Freighter extension that signs with real keys, in Chromium at desktop and phone
size ([`onboarding.e2e.ts`](../apps/web/e2e/onboarding.e2e.ts)). Guests funded $20 from their $250.
"Fresh" wallets had no account, "activated" ones no trustline, and "prepared" ones had both, so those two
transactions are the test's own preparation there. In the "link" row a guest then sprayed $5, and the
settlement paid it to the new account. "Interrupted" declined once and lost its first transaction.

| Test | Account | Opened | Dollar approved | $250 paid in | Dollars on the ledger |
|---|---|---|---|---|---|
| Host desktop fresh | [`GBTZNF`](https://stellar.expert/explorer/testnet/account/GBTZNFWLY6K3SNQPAVOANF35HW3VDO4LTNVB25LS5S5IMZ3YLANUBJTH) | [`c2c16df4`](https://stellar.expert/explorer/testnet/tx/c2c16df470dd6c8a04aca64b131ce6d5236c69a86e824cf69e3c2c8bc3202d89) | [`c5007030`](https://stellar.expert/explorer/testnet/tx/c5007030971c90599de654c3c7e9bcf109489ab6f61cdf25a0b79a55bf86fb2f) |  | $0.00 |
| Guest desktop fresh | [`GCUSXN`](https://stellar.expert/explorer/testnet/account/GCUSXN5VARL5U3253UFTATLNL2EU5RSJPPMPNBT5UR7RDAVC5JJC3BXK) | [`11df4bf9`](https://stellar.expert/explorer/testnet/tx/11df4bf9f3970f4173b8c2781104b61d8672d81b18a777ac697a8ff6b429f43f) | [`283976bf`](https://stellar.expert/explorer/testnet/tx/283976bf4b9a5065e0a929fac7c7127e0ac2344e618de016c693aa9dc1854c17) | [`37ae5771`](https://stellar.expert/explorer/testnet/tx/37ae5771d1b19bdc0290e43f81d19ddc454831e1deafc6aa6ffa4997199da3f0) | $230.00 |
| Host desktop activated | [`GC3NDO`](https://stellar.expert/explorer/testnet/account/GC3NDOHZEWW2FFFROJ5HSZTITFTH2EK5TZNA7LHCAC3D6HOUBUMDEC3G) | [`0235b451`](https://stellar.expert/explorer/testnet/tx/0235b45108f4da818e4020bf622cc2992d908e0784af2bc5aa31f3a7bf8d7217) | [`1eae0cb6`](https://stellar.expert/explorer/testnet/tx/1eae0cb679b0258ba480fc6bf4904bdded604b0c6557ef00083e555042d62534) |  | $0.00 |
| Guest desktop activated | [`GCTNGN`](https://stellar.expert/explorer/testnet/account/GCTNGNAS5ORYQ7MIOUTP45T5WR2FRZCBW3MFQNDJLQ4SDVGW7I4LG5AV) | [`4eb6aa66`](https://stellar.expert/explorer/testnet/tx/4eb6aa66766181682d6b02a0ff12e1efbd3cdd19e5ebc8cbf8030b8b1baa5a3b) | [`c6e7f72e`](https://stellar.expert/explorer/testnet/tx/c6e7f72ef6d33544e6919d4712d995f3c8476fd262b3e572fa4b3b7dc291e133) | [`693a5c3e`](https://stellar.expert/explorer/testnet/tx/693a5c3ed62cd0aa4fd8cc5b7139f451053d9fdaaaebf1001355e381540d2c2f) | $230.00 |
| Host desktop prepared | [`GB2DW6`](https://stellar.expert/explorer/testnet/account/GB2DW6Z75RRXCF33YVPUWOQBBJFM3XRBKFK2SXGQCJWL2SIJQDCEKIEO) | [`601f0fac`](https://stellar.expert/explorer/testnet/tx/601f0fac921b92ea8ca60199ffbee35bbe02381fc505331f0ee0c33ee1b555fb) | [`d6f9c3dd`](https://stellar.expert/explorer/testnet/tx/d6f9c3dd5bb4c31f9d14599a965ca3de1f0cab8bd8ed29ebccb40774a8e979d8) |  | $0.00 |
| Guest desktop prepared | [`GA5GNN`](https://stellar.expert/explorer/testnet/account/GA5GNNZBANHT2BFFNG25LO42VNM4HHE5CUSUBRKDTOT46YXBSZXF6EKK) | [`880c9c11`](https://stellar.expert/explorer/testnet/tx/880c9c1192c66979f9669d6b0f0a7692300a30e4b26d01c7b2d8fe02fb4eabbf) | [`f30836c0`](https://stellar.expert/explorer/testnet/tx/f30836c06497462f24fcd2ab371e270b37f8925184c32dd6a3afa4435920b5eb) | [`a0b41566`](https://stellar.expert/explorer/testnet/tx/a0b415662241496e408b8e36d0aefa1cfa1ffa49af22df352c40d9c0c73e742f) | $230.00 |
| Host phone fresh | [`GCSCQ3`](https://stellar.expert/explorer/testnet/account/GCSCQ3XY62PTNIZ3KJDACBTPPB3DLEUM2TBPYDZVEZWWCQGKATTTVA67) | [`7832cd57`](https://stellar.expert/explorer/testnet/tx/7832cd57b5e336f9cf96cb10b2775f283fe10d8cf63a30cd9f0a77bd16e8640a) | [`7ffc50c9`](https://stellar.expert/explorer/testnet/tx/7ffc50c92945dbb8128f30287593f6ffdefe11e0e426fd315f9b3db51b48409d) |  | $0.00 |
| Guest phone fresh | [`GABD2A`](https://stellar.expert/explorer/testnet/account/GABD2AYTERQMD2EF6LCWCHOP2E7BZVMPWTNCTGYMY7Y23JVGGLT4TZKR) | [`dca98bb1`](https://stellar.expert/explorer/testnet/tx/dca98bb1538a365a907ec249b091c5c59b02c6c98c4d72afabd5793d275fd9e7) | [`49ee4cd2`](https://stellar.expert/explorer/testnet/tx/49ee4cd2c7c6337c5312a21474e393b3059c685cb37ff428e2da18f0adb802dc) | [`7a3dec6c`](https://stellar.expert/explorer/testnet/tx/7a3dec6c51df18c25139145841dba2048833ecd2469858ffa9fe0391a38f771e) | $230.00 |
| Host phone activated | [`GABM3J`](https://stellar.expert/explorer/testnet/account/GABM3J54AFLDJJZE5RUME5UL4UASY4MP2XH7Q3BTHOCVX5B74MZIRA7E) | [`30c1ba96`](https://stellar.expert/explorer/testnet/tx/30c1ba9621a16325c54042f6ec8fbfe420c1f0b86815438be5da2177625b5d7f) | [`ae25ec32`](https://stellar.expert/explorer/testnet/tx/ae25ec3278ed47a5c4cbab8109d99e4a40799bffd9b42fbbbd4313777fd0fde8) |  | $0.00 |
| Guest phone activated | [`GDSANM`](https://stellar.expert/explorer/testnet/account/GDSANMCZ7R5OFLCYURJUT2ZVVWAA7GVKBDYK4P7IBUFASRNEX45GLKWQ) | [`7913e9d3`](https://stellar.expert/explorer/testnet/tx/7913e9d34652494c27aefebc678055ebb36979eda6ebf4d630639700d77976dc) | [`91b95914`](https://stellar.expert/explorer/testnet/tx/91b959145fd5af4e935258582aa851f4e26a614fb9866f4f77e1e24786b8c6c6) | [`dc3e50e2`](https://stellar.expert/explorer/testnet/tx/dc3e50e2dd9e019952cf197b49e1390517ae56a1cd1589e8babca7b8c8d60730) | $230.00 |
| Host phone prepared | [`GCSBLI`](https://stellar.expert/explorer/testnet/account/GCSBLI73VYFSIMMNVMS4HRNW47NI5N3AD6VFBHU3Q6PVQ2GT56REZBOK) | [`5384ec00`](https://stellar.expert/explorer/testnet/tx/5384ec00b6129efceee9624b010637a6279853c85449de4a96cef2fdf462e482) | [`d589af58`](https://stellar.expert/explorer/testnet/tx/d589af584bc23d7457dd79515daf02d40a53238d916a1bea83018deabc00adc9) |  | $0.00 |
| Guest phone prepared | [`GCQ3LL`](https://stellar.expert/explorer/testnet/account/GCQ3LLS6QZIDHIXPC2IAARKA43QC3MUFY7VJLJBPBPDXRNAJC35LOKX5) | [`72e3b0c2`](https://stellar.expert/explorer/testnet/tx/72e3b0c2a1e599cb9354b15f7cbc2e0b7864457a25e9842d37f2502b006eef98) | [`080128a8`](https://stellar.expert/explorer/testnet/tx/080128a86b15cae3a58d4782c3ff5fa3ac9c546a875c24c0cad29696fb3537bf) | [`65f29379`](https://stellar.expert/explorer/testnet/tx/65f293799412510bec681493dfa65b5b134dff09efa68a6663461f40626449a5) | $230.00 |
| Guest interrupted | [`GDXGCQ`](https://stellar.expert/explorer/testnet/account/GDXGCQOVEBNLBEXICGCQPAY5KTXNZMDMIRUOG2RUN7EV2N7YPMGVZLMS) | [`557502f5`](https://stellar.expert/explorer/testnet/tx/557502f53dde5872ab58444ec12f6f9c05c53344c7268fb2cf3a043801bb0e46) | [`442938a7`](https://stellar.expert/explorer/testnet/tx/442938a74227d67aec2e3af7e85adbd98febc854a7031224d835ba152b69f887) | [`75cd122f`](https://stellar.expert/explorer/testnet/tx/75cd122ff130232a60568046157c7ca04c006af448d9bdfbadf839f9d31afe06) | $250.00 |
| Link, party BM722E | [`GBZCG5`](https://stellar.expert/explorer/testnet/account/GBZCG54JVHA6RMMCFESDUUGHVQ5CMZXZ2CESM5YTEGLESGRAWQZPFSIC) | [`66c3fc8f`](https://stellar.expert/explorer/testnet/tx/66c3fc8f24969a54647b31bd608c10d121781e000f6ea20c1121f265f1bd1acf) | [`10d91656`](https://stellar.expert/explorer/testnet/tx/10d91656196953bae07aed25149bd542ba544d90c6a8b1b86d5772ce6a966afa) |  | $5.00 |

With the real xBull web wallet, by a script outside this repository. Each one rejected the first request
and approved the second. "iPhone profile" is WebKit on a computer, not an iPhone.

| Test | Account | Opened | Dollar approved | $250 paid in | Dollars on the ledger |
|---|---|---|---|---|---|
| xBull, guest, desktop | [`GAEFBR`](https://stellar.expert/explorer/testnet/account/GAEFBR62Y2C5MWDYAJMCNGLPS22AEN5L7KPZ2Z77TLTZALB3F3CJUDDT) | [`ca983e98`](https://stellar.expert/explorer/testnet/tx/ca983e98fbdf807bdfb5809dfc25c2b05b554e4edc2c1627bd417f18863db362) | [`8a823e15`](https://stellar.expert/explorer/testnet/tx/8a823e15f9fa2d1c637746d895d2282126c812203ec09830cb07b8b7838b986c) | [`1f001cee`](https://stellar.expert/explorer/testnet/tx/1f001ceefb58fc821575cb02e2aecbaac8f7b56c5efe7e2e6a8bfeee145fd34e) | $250.00 |
| xBull, host, desktop | [`GDNX76`](https://stellar.expert/explorer/testnet/account/GDNX76UJ4W23LZ4TB4CLEOQ7DKXQ2NMC2M7KCNJVP5FE4V2TSOFWWRDJ) | [`2d6ceb29`](https://stellar.expert/explorer/testnet/tx/2d6ceb2902f61c71f8bb66d6a2c409e93251b52063257db0377021282dc9c744) | [`98d059c8`](https://stellar.expert/explorer/testnet/tx/98d059c8157cdf3b11c62d24faf12f30c0b5353037b46d7e037d857a13480e72) |  | $0.00 |
| xBull, guest, iPhone profile | [`GDRIGX`](https://stellar.expert/explorer/testnet/account/GDRIGXTD443JQTIYOTLD7I7IJQZVBB24NLHTIW3SL7PFS6VA542OXO7N) | [`b688033d`](https://stellar.expert/explorer/testnet/tx/b688033de1d599ca80fe545e32b098a01f6e0e3b133c74971e2b17667ac21db2) | [`f49ec6c4`](https://stellar.expert/explorer/testnet/tx/f49ec6c42462ac7301643905bc90aebc7778176ded49d9834874d9948160d65c) | [`403501a2`](https://stellar.expert/explorer/testnet/tx/403501a2260a5f92db36b6087a938e519791672c5af08d6a197dbd28324aa49a) | $250.00 |
| xBull, host, iPhone profile | [`GABDEM`](https://stellar.expert/explorer/testnet/account/GABDEMVRXZ4VVR4N2JFNECHS7LH36QBTED6GG4X44AZSTZGZUO7JZ7K3) | [`b346a12c`](https://stellar.expert/explorer/testnet/tx/b346a12c264e7aa3c8c9e73e3b409b3a286e5220d0cd8ff5e91056c2cf353a83) | [`00bba6a4`](https://stellar.expert/explorer/testnet/tx/00bba6a4fc80c22fd4fbf5619df0e613168b22754aa639c85bdc8ba42fbde2ea) |  | $0.00 |

## Not tested

Albedo and the real Freighter extension.

**On a real phone** the owner did it with xBull on an iPhone, on mobile data, at 20:28 UTC on 27 December 2026, after
these corrections: from approving the test dollar to a funded budget in 30 seconds. [What happened, with the
transactions](device-checklist.md#what-people-have-found-so-far). Rejecting in the wallet first, and the celebrant's setup link, haven't
been tried on a phone.
