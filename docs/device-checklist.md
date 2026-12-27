# Checks on real devices

Our tests run in a desktop browser that pretends to be a phone. They can't answer what is asked here,
so nothing on this page counts as done until a person has done it on the device named.

You need about 40 minutes, two phones or a phone and a laptop, and a second look after 12 hours.
Everything is testnet money. Never use a wallet that holds real money.

Site: https://web-production-d32b1011.up.railway.app

| | iPhone, Safari | Android, Chrome |
|---|---|---|
| Model and system version | | |
| Connection (mobile data, Wi-Fi) | | |
| Tester and date | | |

Write **pass**, **fail** or **not done** in each box, and what you saw when it wasn't a pass.

## What people have found so far

Only what somebody did on a device in their hands. Nothing here comes from our own tests.

| When | Who, on what | What happened |
|---|---|---|
| 27 December 2026 | The owner, on a phone and a laptop. Models, browsers and wallet not written down | A whole party of their own: $20 in, $17 to the celebrant, $3 back, [settled](https://stellar.expert/explorer/testnet/tx/87b348928b5f76c8e066fa30cbc9923ae425257435af54b5a9b4c4b501b84891). **Failed:** the hall said "Sound on" and nothing was heard. There was no music then, only a quiet rustle for each note. There is a band now, and nobody has listened to it on a phone yet |

The steps below weren't followed one by one, so their boxes stay empty.

## 1. The demo, on mobile data

| Do | It should | iPhone | Android |
|---|---|---|---|
| Open `/demo` and tap "Open the demo party" | Show each step, and open within about 20 seconds | | |
| Flick 10 notes upwards, slowly, then 10 fast | Send one note per flick. The page doesn't scroll, zoom or go back | | |
| Change the note between $1, $5, $20 and $100 | Send the note that is shown. The total adds up | | |
| End the party and open the register | Show the same total as the phone, and "Settled" | | |

## 2. A party of your own, with a real wallet

Host on a laptop or on the second phone. Open the hall on a third screen if you have one.

| Do | It should | iPhone | Android |
|---|---|---|---|
| `/host`: create a party with "Use our test celebrant" | Open the host page within about 10 seconds | | |
| "Open the hall screen" on another device | Show the party's name and a code to scan | | |
| Scan the code with the phone and join | Open the invitation | | |
| Connect Albedo or xBull, on testnet, and use the free test dollars | Open the wallet and come back to the party. Note the wallet's name | | |
| Fund $50 and approve | Show the budget. The host sees "Phone connected" | | |
| Flick a few notes | Show them in the hall with your name, at once | | |
| Decline in the wallet once, with another budget | Say that nothing left your account | | |

### With a passkey, and no wallet at all

This has only ever run with a software passkey in a desktop browser. Use a phone with a screen lock.

| Do | It should | iPhone | Android |
|---|---|---|---|
| Join a party, "New passkey", and cancel the prompt | Say that nothing happened | | |
| "New passkey" again, and approve | Show "$250 available" within about 20 seconds. Count the prompts | | |
| "Fund $50" and approve | Show the note to flick | | |
| Flick a few notes, close the tab, open the invitation again | Know you and your total | | |
| Budget details, "Download your signed total" | Save a file on the phone | | |
| `/receive` on the other phone, "New passkey". Use the address it shows as the celebrant of a new party | Say the account can receive dollars, on both screens | | |
| End that party. On the celebrant's phone open `/recover`, "A passkey you made here before", and move the money to a wallet | Say it was moved. The wallet agrees | | |
| Open `/recover` on a second device with the same Apple or Google account | Offer the same passkey, and show the same account | | |

### Setting up a wallet

Nobody has done these on a real phone since they were corrected on 27 December 2026. Use a new xBull
wallet, and write down its address.

| Do | It should | iPhone | Android |
|---|---|---|---|
| As a guest, connect xBull, "Set it up with free test dollars", open xBull and press Reject | Say the wallet declined and that the account is open with one step left. Not "no testnet account" | | |
| Do it again and approve: Continue, Accept, password, Confirm | Close xBull by itself and show "$250 available" | | |
| `/host`: type the address of another new wallet and "Copy a setup link for the celebrant" | Say nobody has opened the account yet | | |
| Open the link on the phone that has that wallet, connect and approve | Say the account can receive dollars. The host's page says the same within a few seconds | | |

## 3. Host controls

| Do | It should | iPhone | Android |
|---|---|---|---|
| "Pause spraying", then flick | Hold the note back and say so | | |
| "Resume spraying" | Let the guest go on | | |
| "Hide name" | Show "A guest" in the hall | | |
| Hall screen on the phone, tap "Sound off", with the silent switch on and off | Play a wedding band until you tap again. Say "Sound on" only while it plays | | |
| The same on the laptop that is plugged into the speakers | The same, and a note can be heard over it | | |
| "Download signed totals" | Save a file on the phone | | |

## 4. Coming and going

Write down the total before each one. It has to be right afterwards, with no note twice and none gone.

| Do | It should | iPhone | Android |
|---|---|---|---|
| Go to another app for two minutes, then return | Reconnect by itself | | |
| Lock the phone for five minutes | The same | | |
| Close the tab and open the invitation again | Know you and your budget | | |
| Turn on airplane mode, flick three notes, turn it off | Keep the notes, then send them | | |
| Change from Wi-Fi to mobile data while flicking | Go on | | |

## 5. Settlement and refund

| Do | It should | iPhone | Android |
|---|---|---|---|
| "End the party" as the host | Settle within about 15 seconds, and link the transactions | | |
| Look at the guest's phone | Show what was paid and what came back | | |
| Open your wallet | Hold the dollars that came back. The sum fits | | |

## 6. Taking a budget back without the party server

The server settles any budget it knows about, so this needs one that it never heard of.

| Do | It should | iPhone | Android |
|---|---|---|---|
| In a new party, fund $10. Approve in the wallet, and close the party's tab as soon as you have, before the budget shows | | | |
| Open `/recover` on the same phone, not the party | List the budget under "Budgets on this device" | | |
| "Ask for it back" and approve | Say that the wait is about 12 hours | | |
| Return after 12 hours, "Take back $10" and approve | Say it is back in your wallet. The wallet agrees | | |

If the party page did show the budget, the server knows it. Then it gets settled and refunded within
about five minutes of asking. That is right too, but it isn't this test. Try again with a new party.

## What to send back

The filled-in tables, the party codes, and a screenshot or screen recording of anything that failed.
Cover wallet addresses you don't want published. Never send a secret key, a recovery phrase or the
private host link.
