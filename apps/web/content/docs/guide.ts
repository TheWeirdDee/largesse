import { MAX_BUDGET, MAX_GUESTS } from "@largesse/core/wire";
import type { DocsGroup } from "@/lib/docs";

/** For guests, hosts, MCs and celebrants. Nobody here has to know what a ledger is. */
export const guide: DocsGroup[] = [
  {
    title: "Start here",
    pages: [
      {
        slug: "",
        nav: "Welcome",
        title: "Be at the party, even from abroad",
        icon: "party",
        lead: "You know the feeling. It's Mama's sixtieth, everybody is there, and you're watching shaky videos at 6 a.m. on the other side of the world. Largesse lets you spray her anyway, live, with your name up in the hall.",
        body: [
          { image: "hall" },
          "You could always send money home. That was never the hard part. A transfer lands as an alert on somebody's phone, maybe on Monday. The MC doesn't call your name, and Mama doesn't dance to it.",
          "With Largesse you set a budget once, then flick notes off your phone the way you would on the dance floor. Each one falls on the big screen in the hall while the song is still playing. When the party ends, she's paid what you sprayed, and what you didn't spray comes back to you.",
          { h: "Which one are you?" },
          {
            cards: [
              {
                icon: "plane",
                title: "I can't make it home",
                text: "Somebody sent you an invitation. Join, set a budget and spray.",
                href: "/docs/join-a-party",
              },
              {
                icon: "home",
                title: "I'm planning the party",
                text: "Set it up in about a minute, and put the hall screen on the projector.",
                href: "/docs/start-a-party",
              },
              {
                icon: "crown",
                title: "I'm the one they're celebrating",
                text: "You do one small thing before the day. Then you dance.",
                href: "/docs/get-paid",
              },
              {
                icon: "play",
                title: "I just want to see it",
                text: "Run a whole party by yourself in two minutes. Nothing to sign up for.",
                href: "/docs/try-it",
              },
            ],
          },
          { h: "What makes it feel like spraying" },
          {
            list: [
              "**Your hand does it.** You flick a note and it's gone. There's no form and no \"confirm payment\" after each one.",
              "**The whole hall sees it.** Your name comes up big enough for the MC to read from the stage.",
              "**You go home with change.** Bring $100, spray $65, and $35 comes back by itself.",
              "**Nobody can run off with it.** Your budget can go to the person you're celebrating, or back to you. It knows no third address.",
            ],
          },
          {
            note: "warning",
            title: "It's a working prototype",
            text: "Largesse runs on a test network with test dollars. They're free, they're worth nothing, and no real money moves. So try everything. You can't lose a thing.",
          },
        ],
      },
      {
        slug: "try-it",
        nav: "Try it now",
        title: "Throw a party in two minutes",
        icon: "play",
        lead: "The quickest way to get it is to do it. You play two guests and the host, all on one page. No wallet, no sign-up.",
        body: [
          {
            steps: [
              {
                title: "Open the demo",
                text: "Go to [the demo page](/app/demo) and tap **Open the demo party**. Give it a few seconds. It's making a real party on the test network, not a video of one.",
              },
              {
                title: "Flick some notes",
                text: "Pick Ada or Tunde and flick a note upwards, or tap it. Watch it land in the hall on the same page.",
              },
              {
                title: "Change hands",
                text: "Switch to the other guest and spray some more. A bit of friendly competition never hurt a party.",
              },
              {
                title: "End the party",
                text: "Tap **End the party**. In a few seconds the celebrant is paid, and what the two didn't spray goes back.",
              },
              {
                title: "Read the register",
                text: "Open the register to see who sprayed what, what came back, and the public record behind each line.",
              },
            ],
          },
          {
            note: "tip",
            title: "Bring your phone in",
            text: "There's a QR code on the demo page. Scan it, type a name, and spray along from your own hand while the computer plays the hall.",
          },
          { h: "If it takes a while" },
          "When many people open the demo at once, it can take 20 seconds or more. Leave the page open and it will get there.",
        ],
      },
      {
        slug: "how-a-party-goes",
        nav: "How a party goes",
        title: "How a party goes, start to finish",
        icon: "route",
        lead: "Let's follow one evening. Kemi is throwing a sixtieth for her mum in Ibadan. Aunty Ronke is in Houston and can't get the days off.",
        body: [
          {
            note: "info",
            title: "Just an example",
            text: "Kemi, Mama and Aunty Ronke are made up. The steps are exactly what the app does.",
          },
          { h: "Before the day" },
          "Kemi types the party's name and says who's being celebrated. That fixes who gets paid, for good. Not even Kemi can change it afterwards. She gets a link and a QR code, and drops the link in the family group.",
          "Mama opens a link of her own and gets an account ready with her face or her finger. That's all she does.",
          { h: "On the night" },
          "Kemi's cousin opens the hall screen on the projector. It shows the party's name, a running total and the code for anybody who wants to join.",
          "Aunty Ronke taps the invitation in Houston. She types the name the hall should call her, puts $100 in her budget and approves it once. From then on her phone is a stack of notes.",
          "The band starts Mama's song. Aunty Ronke flicks a $20, then another, then a $5. Each one falls on the screen with her name on it, and the MC reads it out. She sprays $65 before the song is over.",
          { image: "phones" },
          { h: "When it's over" },
          "Kemi ends the party. A few seconds later the money is where it belongs:",
          {
            table: {
              head: ["Where it goes", "How much"],
              rows: [
                ["Aunty Ronke's budget", "$100"],
                ["To Mama", "$65"],
                ["Back to Aunty Ronke", "$35"],
              ],
            },
          },
          "Aunty Ronke doesn't have to ask for her $35. It comes back in the same payment that pays Mama. The register shows it all, so the thank-you calls are easy to make the next morning.",
          { h: "A few words we use" },
          {
            table: {
              head: ["Word", "What we mean"],
              rows: [
                ["Budget", "What you put aside for the party. You can't spray past it"],
                ["Note", "One flick: $1, $5, $20 or $100"],
                ["Hall screen", "The big screen at the party where the notes fall"],
                ["Settle", "Pay the celebrant and send everybody's change back"],
                ["Register", "The list of who sprayed what, with the public record of it"],
                ["Passkey", "The face, finger or screen lock you already use on your phone"],
              ],
            },
          },
        ],
      },
    ],
  },
  {
    title: "If you're a guest",
    pages: [
      {
        slug: "join-a-party",
        nav: "Join a party",
        title: "Join from wherever you are",
        icon: "ticket",
        lead: "Somebody loves you enough to send you a link. Here's how to get from that link to the dance floor.",
        body: [
          {
            steps: [
              {
                title: "Open the invitation",
                text: "Tap the link, scan the QR code, or type the six-letter code on [Join a party](/app). Looking costs nothing, and neither does joining.",
              },
              {
                title: "Say what the hall should call you",
                text: '"Aunty Ronke" beats a full legal name. Add your city if you like. People love seeing where the money is coming from.',
              },
              {
                title: "Fund your budget",
                text: "Pick an amount, approve it once, and you're in. [Setting a budget](/docs/set-a-budget) walks you through it.",
              },
            ],
          },
          {
            note: "info",
            title: "Your name is public",
            text: "Your name and city show on the hall screen and in the register afterwards. If you'd rather keep it quiet, type a nickname, or ask the host to hide your name.",
          },
          { h: "When you can't get in" },
          {
            faq: [
              {
                q: "It says no party has that code",
                a: "Codes have six letters and numbers, and never use 0, O, 1, I or L because they get mixed up. Check it with the host.",
              },
              {
                q: "It says the party is full",
                a: `One party takes up to ${MAX_GUESTS} guests. We check for a place before we ask you to pay, so nothing was taken from you.`,
              },
              {
                q: "It says the party has ended",
                a: "Then the money has already been counted. You can still open the register and see how the night went.",
              },
            ],
          },
        ],
      },
      {
        slug: "set-a-budget",
        nav: "Set a budget",
        title: "Set your budget once, then relax",
        icon: "wallet",
        lead: "Think of it as changing money into small notes before you leave the house. You decide the amount with a clear head, and the music can't talk you past it.",
        body: [
          `Pick $20, $50 or $100, or type your own whole-dollar amount from $1 to $${MAX_BUDGET.toLocaleString("en-US")}. That's the most you can spray tonight. What you don't use comes back.`,
          { h: "Pay with your face or finger" },
          "No wallet? Choose **New passkey**. Your phone asks for your face, your finger or your screen lock, the same way it does for your other apps. We open a free account for you, put $250 of test dollars in it and pay the small network fees.",
          "You tap twice and confirm twice, and you're spraying. Nothing to install and no secret words to write down.",
          {
            note: "warning",
            title: "Look after your passkey",
            text: "It only works on this website, and there's no second key. If your phone keeps passkeys in your Apple or Google account, it comes back when you sign in on a new one. If it only ever lived on a phone you've lost, the account is lost with it. [Move your money to a wallet](/docs/get-your-change#move-money-out-of-a-passkey-account) if you want to be sure.",
          },
          { h: "Or use a wallet you have" },
          {
            table: {
              head: ["Wallet", "Good to know"],
              rows: [
                ["Albedo", "Opens in a window. Nothing to install"],
                ["Freighter", "A browser extension. Pick **Test Net** in its network list first"],
                ["xBull", "Opens in a window, or as an extension"],
              ],
            },
          },
          "The first time, a wallet may ask you twice: once so it can hold the test dollar, and once for the budget. If it's empty, tap **Set it up with free test dollars**.",
          { h: "If something interrupts you" },
          {
            faq: [
              {
                q: "My connection dropped while I was paying",
                a: "Open the invitation again on the same phone. It finds the budget you started and carries on. You won't pay twice.",
              },
              {
                q: "No window opened",
                a: "Your browser blocked it. Allow pop-ups for this site and tap again.",
              },
              {
                q: "I said no in my wallet",
                a: "Then nothing left it. Try again whenever you're ready.",
              },
              {
                q: "It says this browser can't keep a budget safe",
                a: "Private windows and full phones do that. Nothing was funded. Open the invitation in a normal window and join from there.",
              },
            ],
          },
        ],
      },
      {
        slug: "spray",
        nav: "Spray",
        title: "Now spray",
        icon: "notes",
        lead: "This is the part you came for. Pick a note, wait for the chorus, and flick.",
        body: [
          { h: "Flick or tap" },
          "Choose a $1, $5, $20 or $100 note and flick it upwards. A tap works too. Your phone says **Landed in the hall** when it's up on the screen, and that usually takes less than half a second.",
          "A $100 note asks for a second tap, so a careless thumb can't get you into trouble.",
          {
            note: "tip",
            title: "Listen for your moment",
            text: "Your phone shows the same hall as the big screen: the total, who sprayed last, and your own notes landing. Open it to the full screen and turn the sound on. That's our own love song you're hearing, not the room itself.",
          },
          { h: "Keep an eye on your budget" },
          "The big number is what you have left. **Sprayed** is what the party has counted. **On its way** is what your phone has sent and is waiting to hear about. When you've sprayed everything, your phone says well done.",
          { h: "If your network misbehaves" },
          "It happens to everybody. Your notes wait safely on your phone and go out by themselves when you're back online. If one never reaches the party, you aren't charged for it.",
          {
            faq: [
              {
                q: "I closed the page by mistake",
                a: "Open the invitation again on the same phone and browser. You go straight back to spraying, with the total you had.",
              },
              {
                q: "The host paused spraying",
                a: "Somebody is probably giving a speech. Notes you've already flicked stay on your phone until the host carries on.",
              },
              {
                q: "Can I add more money halfway through?",
                a: "Not yet. Set it a little higher than you think you'll need. The rest comes back anyway.",
              },
              {
                q: "Can I change phones during the party?",
                a: "Not with the same budget. The key that signs your notes stays in the browser you joined with. What you've sprayed still counts, and the rest still comes back to you.",
              },
            ],
          },
        ],
      },
      {
        slug: "get-your-change",
        nav: "Get your change",
        title: "Your change comes back by itself",
        icon: "undo",
        lead: "Nobody goes home from a party without counting what's left in their pocket. Here that part is done for you.",
        body: [
          { h: "When the host ends the party" },
          "You do nothing. The payment that pays the celebrant sends back what you didn't spray, within seconds. Your phone shows what you put in, what you sprayed and what came back.",
          { h: "When you want to leave early" },
          "Open [Take back a budget](/app/recover) and ask for it. Our server looks every five minutes. It hands in what you've sprayed and returns the rest.",
          { h: "When Largesse isn't there any more" },
          "You don't need us to get your money. The same page talks straight to the network, without our server.",
          {
            steps: [
              {
                title: "Open the page",
                text: "Go to [Take back a budget](/app/recover) with the wallet or passkey you paid with.",
              },
              {
                title: "Ask for it back",
                text: "Choose your budget and tap **Ask for it back**. If this device doesn't remember it, connect the wallet or passkey and the page finds what it paid for.",
              },
              {
                title: "Wait about 12 hours",
                text: "The wait gives the party time to collect what you really sprayed.",
              },
              {
                title: "Take it",
                text: "Come back and tap **Take back**. The money goes to the account it came from, and nowhere else.",
              },
            ],
          },
          {
            note: "info",
            title: "It protects you, not the gift",
            text: "If our server is gone and nobody kept the signed totals, everything that wasn't paid out yet comes back to you, including what you meant for the celebrant.",
          },
          { h: "Move money out of a passkey account" },
          "Your change goes back to the passkey account that paid. On [the same page](/app/recover) you can move it to any wallet that already holds the test dollar. It takes one approval.",
          { h: "If your wallet can't take it" },
          "Sometimes a wallet has dropped the test dollar. Your money stays in your budget and the register says so. Add the dollar again and it's sent.",
        ],
      },
    ],
  },
  {
    title: "If you're the host",
    pages: [
      {
        slug: "start-a-party",
        nav: "Start a party",
        title: "Set it up before the jollof is done",
        icon: "home",
        lead: "You have caterers to call and an uncle to pick up. This part takes about a minute.",
        body: [
          {
            steps: [
              {
                title: "Name the party",
                text: 'Go to [Start a party](/app/host) and type what you\'re celebrating. "Mama turns 60" looks great across a hall.',
              },
              {
                title: "Say who's being sprayed",
                text: "Add their name and their account address. If they don't have one, copy the setup link and send it to them. [It takes them a minute](/docs/get-paid).",
              },
              {
                title: "Check it and create",
                text: "Read it once more and tap **Create the party**. It takes about 10 seconds.",
              },
              {
                title: "Share the invitation",
                text: "Send the link to the family group, or put the QR code on the printed programme. Everybody uses the same one.",
              },
            ],
          },
          {
            note: "warning",
            title: "Check the account twice",
            text: "Everything sprayed goes to that one account. Once the party is made, nobody can change it: not you, and not us. That's what keeps the money safe, so get it right the first time.",
          },
          { h: "Keep your host link safe" },
          "Your browser remembers that you're the host. To run the party from another phone or laptop, copy your **private host link** from the party page. Whoever has it can pause or end the party, so don't post it in the group. It can't be used to send the money anywhere else.",
          {
            note: "tip",
            title: "Do a trial run",
            text: "The day before, make a practice party with **Use our test celebrant** and open the hall screen on the venue's projector. You'll sleep better.",
          },
        ],
      },
      {
        slug: "run-the-hall",
        nav: "Run the hall",
        title: "Put it up where everybody can see",
        icon: "screen",
        lead: "The hall screen is what makes a note from Houston feel like a note on the dance floor. All it needs is a laptop, a projector and a browser.",
        body: [
          { image: "hall" },
          {
            steps: [
              {
                title: "Open it",
                text: "On your party page, tap **Open the hall screen** on the computer that's connected to the projector.",
              },
              {
                title: "Click once",
                text: "One click fills the screen and starts the music, a highlife love song of ours. Got a song that's theirs? Tap **Play your own song** and pick it from your laptop. It stays on your laptop. Turn it off or down from the corner if the band has it covered.",
              },
              {
                title: "Leave it alone",
                text: "It keeps itself up to date. If the venue's internet drops, it catches up when it's back.",
              },
            ],
          },
          { h: "For the MC" },
          "Each note shows a name, a city and an amount, large enough to read from the stage. The running total stays at the bottom, next to who has sprayed the most. Read out the names. That's what people abroad are waiting to hear.",
          { h: "Keep the evening in hand" },
          {
            table: {
              head: ["You want to", "Do this"],
              rows: [
                [
                  "Stop for a speech or a prayer",
                  "**Pause spraying**. The hall shows a short break, and everybody stays in",
                ],
                [
                  "Keep somebody's name off the screen",
                  '**Hide name**. They show as "A guest" in the hall and the register',
                ],
                [
                  "Let people in the room join too",
                  "The code and QR are on the hall screen. Anybody can scan it",
                ],
                ["Know who's still with you", "Your page shows whose phones are connected"],
              ],
            },
          },
        ],
      },
      {
        slug: "end-the-party",
        nav: "End the party",
        title: "End it, and everybody is square",
        icon: "flag",
        lead: "The last song is over and somebody is already stacking chairs. One button does the counting.",
        body: [
          "Tap **End the party** and confirm. No more notes can come in after that, and it can't be undone. The celebrant is paid, and every guest gets back what they didn't spray. In our recorded parties it took between 2 and 13 seconds.",
          { h: "Read the register" },
          { image: "register" },
          "The register lists every guest: what they put in, what they sprayed, what was collected and what came back. Save it as a CSV or print it. It's your thank-you list, and nobody had to write down names in a notebook.",
          { h: "When it doesn't finish at once" },
          {
            faq: [
              {
                q: "A refund is still waiting",
                a: "That guest's wallet couldn't take the money, usually because it no longer holds the test dollar. The money stays in their own budget. We keep trying, and they can take it back themselves.",
              },
              {
                q: "The payout is still waiting",
                a: "The celebrant's account couldn't take it. The money stays in the party's contract, which can't send it to anybody else. Once the account is fixed, it goes through.",
              },
              {
                q: "I forgot to end the party",
                a: "It ends by itself after three days without a note.",
              },
            ],
          },
          {
            note: "tip",
            title: "Want a safety net?",
            text: "During the party you can tap **Download signed totals**. If our server ever disappeared before the end, anybody with that file could still have the celebrant paid, and couldn't send the money anywhere else.",
          },
        ],
      },
    ],
  },
  {
    title: "If it's your day",
    pages: [
      {
        slug: "get-paid",
        nav: "Get paid",
        title: "You dance. The money finds you.",
        icon: "crown",
        lead: "Happy birthday, or congratulations. You have one small job before the day, and then nothing at all.",
        body: [
          {
            steps: [
              {
                title: "Open the link from your host",
                text: "It leads to [a page](/app/receive) that gets an account ready for you. It's free.",
              },
              {
                title: "Use your face or finger",
                text: "Choose **New passkey** and confirm. If you already have a Stellar wallet, you can use that and approve one thing: that it may hold the test dollar.",
              },
              {
                title: "Tell the host",
                text: "Often the host's page notices by itself. If the page asks you to, copy your address and send the whole of it to them.",
              },
            ],
          },
          {
            note: "warning",
            title: "Nobody needs your secret words",
            text: "We never ask for a secret key or a recovery phrase. If a page or a caller does, it's a scam. Hang up.",
          },
          { h: "After the party" },
          "The money reaches your account when the host ends the party. The register tells you whom to call and thank.",
          "If you used a passkey, the account only works on this website. You can [move the money to a wallet](/app/recover) whenever you like.",
          { h: "What you'll really get" },
          "Today it's test dollars, which can't be spent. Turning them into money in your bank needs things we haven't built, and [we say which](/docs/limits#real-money-isnt-here-yet).",
        ],
      },
    ],
  },
  {
    title: "Good to know",
    pages: [
      {
        slug: "is-my-money-safe",
        nav: "Is my money safe?",
        title: "Who can touch the money",
        icon: "shield",
        lead: "You'd ask this about anybody holding money at a family party. Ask it about us too.",
        body: [
          "Your budget sits in a small contract of its own, on a public network. It isn't in our bank account. The contract can pay the person you're celebrating, or pay you back. It knows no other address, and we can't add one.",
          {
            table: {
              head: ["Who", "Can", "Can't"],
              rows: [
                [
                  "You",
                  "Spray up to your budget, and take back what hasn't been paid out",
                  "Take back a note that has been paid",
                ],
                [
                  "The host",
                  "Pause, hide a name, end the party",
                  "Change who gets paid, or touch anybody's budget",
                ],
                [
                  "Largesse",
                  "Hand in what guests signed, and settle",
                  "Send money to anybody but the celebrant or the guest, or charge more than you signed",
                ],
                ["The celebrant", "Receive", "Take more than guests signed for"],
              ],
            },
          },
          { h: "What you still trust us with" },
          "We won't tell you that you don't have to trust anybody. At the end of the party our server hands in the latest total each guest signed. If it handed in an older one, the celebrant would get less than was sprayed, and the difference would go back to the guest. It could never come to us.",
          "The register shows what was accepted at the party next to what was really paid, so anybody can see a gap. Your phone keeps your last signed total too, and you can [check the party with it](/docs/check-a-party).",
          "You also trust this website to be honest about what it asks you to approve.",
          {
            note: "warning",
            title: "No outside audit yet",
            text: "Nobody outside this project has audited the contracts. That's one of the reasons there's no real money here.",
          },
        ],
      },
      {
        slug: "limits",
        nav: "What it can't do yet",
        title: "What it can't do yet",
        icon: "info",
        lead: "Better you hear it from us than find out in front of 300 people.",
        body: [
          { h: "Real money isn't here yet" },
          "Largesse has only ever moved test dollars. Real money would first need ways to pay in from a bank card abroad and pay out to a bank account in Nigeria, a dollar on the network that people can really buy and sell, licences and identity checks, an outside audit, and somebody to pay the network fees.",
          { h: "At the party" },
          {
            list: [
              `One party takes up to ${MAX_GUESTS} guests.`,
              "You can't add to a budget after you've funded it.",
              "The hall on your phone is a drawing of the party: notes, names and the total, live. There's no video or sound from the room.",
              "It needs the internet on both sides. If the hall loses it, the screen catches up afterwards.",
              "Largesse runs on one server. If it stops during a party, phones keep their notes and send them when it's back.",
            ],
          },
          { h: "On your phone" },
          {
            list: [
              "One party has been held with a real iPhone, by the project's owner, with an earlier version and a wallet.",
              "Passkeys work in our tests on a computer. Nobody has tried them here on a real phone yet, and nothing has been tried on Android.",
              "Free accounts and test dollars have a daily limit. If it runs out, [the demo](/app/demo) still works, because it has a limit of its own.",
            ],
          },
          "You can read [everything we ran, failures included](/evidence).",
        ],
      },
      {
        slug: "questions",
        nav: "Questions people ask",
        title: "Questions people ask",
        icon: "question",
        lead: "The ones you'd ask your cousin, not customer service.",
        body: [
          { h: "Money" },
          {
            faq: [
              {
                q: "Is this real money?",
                a: "No. It's test dollars on a test network. They're free and worth nothing.",
              },
              {
                q: "What does it cost?",
                a: "Nothing today. If it ever costs something, you should see it before you fund a budget.",
              },
              {
                q: "Can I spend more than I planned?",
                a: "No. Your budget is the limit, however good the music is.",
              },
              {
                q: "When do I get my change?",
                a: "Seconds after the host ends the party. You don't have to ask.",
              },
              {
                q: "What if the host never ends it?",
                a: "It ends by itself after three days without a note. You can also [take your budget back](/docs/get-your-change) before that.",
              },
            ],
          },
          { h: "The app" },
          {
            faq: [
              {
                q: "Do I need to understand crypto?",
                a: "No. If you can unlock your phone, you can spray. The technical parts are under Developers, if you're curious.",
              },
              { q: "Do I have to install something?", a: "No. It runs in your browser." },
              {
                q: "Does the celebrant need the app?",
                a: "They open one link before the day. After that, no.",
              },
              {
                q: "Can people in the hall spray too?",
                a: "Yes. They scan the code on the hall screen, like everybody else.",
              },
              {
                q: "What if I lose my phone?",
                a: "What you've sprayed still counts, and the rest goes back to the account that paid. If that was a passkey that only lived on that phone, the account is lost with it.",
              },
            ],
          },
          { h: "Privacy" },
          {
            faq: [
              {
                q: "Who sees my name?",
                a: "Everybody who can see the hall screen or the register. Use a nickname, or ask the host to hide it.",
              },
              {
                q: "Who sees how much I sprayed?",
                a: "The same people. That's rather the point of spraying. The amounts are also on the public network, but your name isn't.",
              },
              {
                q: "Do you know my wallet password or recovery phrase?",
                a: "No, and we never ask for it. If somebody does, don't type it.",
              },
            ],
          },
          {
            note: "info",
            title: "Didn't find yours?",
            text: "[Ask us on GitHub](https://github.com/TheWeirdDee/largesse/issues).",
          },
        ],
      },
    ],
  },
];
