/** Every sentence the product shows, keyed by screen. Fix a wrong word here and nowhere else. */

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Says how many transactions a settlement really took. */
const inTransactions = (count: number) =>
  count === 1 ? "in one transaction" : `in ${count} transactions`;

/** The server says how many seconds to wait, when it can tell. */
const tryAgain = (seconds: number | null) => {
  const minutes = Math.ceil((seconds ?? 60) / 60);
  if (minutes <= 1) return "Try again in a minute.";
  return minutes < 50 ? `Try again in ${minutes} minutes.` : "Try again in about an hour.";
};

export const copy = {
  site: {
    name: "Largesse",
    line: "Spray from anywhere.",
    description:
      "Celebrate the people you love back home, even when you can't be there. Flick a note on your phone and it falls on the hall screen with your name.",
    nav: {
      label: "Main",
      how: "How it works",
      why: "Why Stellar",
      join: "Join a party",
      host: "Start a party",
      demo: "Try the demo",
      evidence: "Evidence",
      docs: "Docs",
      menu: "Menu",
      close: "Close",
    },
    /** The places in the product itself. Short enough for five tabs on a small phone. */
    app: {
      label: "Largesse",
      home: "Home",
      demo: "Demo",
      host: "Host",
      recover: "Refunds",
      help: "Help",
    },
    skip: "Skip to content",
    notFound: "There's nothing at this address.",
    goHome: "Go to the front page",
    broke: "Something broke on this page.",
    tryAgain: "Try again",
    loading: "Loading",
    unreachable: "We can't reach the party server.",
    unreachableHint:
      "Your money doesn't depend on it. Check your connection and try again, or take your budget back from your own wallet.",
    transaction: "See the transaction",
    horizon: "Horizon record",
    account: "See the account",
    opensNew: "opens in a new tab",
    testnet: { stamp: "Testnet", text: "Test dollars only. No real money moves." },
    copyValue: (what: string) => `Copy ${what}`,
    copied: "Copied",
    footer: {
      line: "Spraying for people who can't make it home.",
      guests: "Guests",
      hosts: "Hosts",
      notes: "Sleeve notes",
      hood: "Under the hood",
      business: "How it could earn",
      recover: "Take back a budget",
      credits: "Photo and music credits",
      source: "Source code",
      network: "Largesse runs on Stellar testnet with test dollars. No real money moves.",
    },
  },

  /** The first page of the app. */
  home: {
    title: "Come on in",
    intro: "Type the code from your invitation. Looking is free, and so is joining.",
    more: "Everything else",
    ways: {
      demo: {
        title: "Try the demo",
        text: "A practice party of your own, in a minute or two. No wallet.",
      },
      host: {
        title: "Start a party",
        text: "Name the celebrant, and send the link to everyone far away.",
      },
      recover: {
        title: "Take back a budget",
        text: "Get what you didn't spray back into your wallet.",
      },
      receive: {
        title: "Get paid",
        text: "For the celebrant. Make an account ready for the money.",
      },
    },
  },

  notes: {
    choose: "Choose a note",
    flick: (amount: string) => `Flick ${amount}`,
    hint: "Flick it up, or tap",
    again: (amount: string) => `That's a ${amount} note. Tap again to spray it`,
    keyboard: "Press Enter to flick",
    tooMuch: (amount: string) => `Not enough left for ${amount}`,
  },

  landing: {
    hero: {
      title: ["Spray from", "anywhere."],
      support: "Largesse lets guests abroad spray dollars at a Nigerian party, live.",
      explain:
        "You couldn't get the flight, but you can still make Mama dance. Set a budget and flick notes on your phone. Each one falls on the big screen in the hall with your name on it. After the party she gets what you sprayed, and you get your change.",
      passkey: "No wallet? Your face or finger is enough.",
      demo: "Try the demo",
      host: "Start a party",
      code: "Have a party code?",
      join: "Join",
      codeInvalid: "A party code has 6 letters and numbers.",
      sprayed: "You've sprayed",
      play: "Just for play. No money moves on this page.",
      reset: "Pick them all up",
      label: "Practice spraying",
    },
    show: {
      title: "Your hand. Their hall.",
      text: "The phone is yours. The big screen is at the party. Try both.",
      you: "Your phone",
      hall: "The hall",
      name: "Your name on the screen",
      namePlaceholder: "Your name",
      party: "Mama turns 60",
      celebrant: "Bisi Adeyemi",
      left: "left to spray",
      first: "Nothing sprayed yet. Go first.",
      yours: "Yours so far",
      play: "A practice party. No money moves here.",
      refill: "Fill the budget again",
      real: "Now do it for real, with test dollars",
    },
    how: {
      title: "How it works",
      label: "Parts of the party",
      swipe: "Swipe sideways",
      previous: "Step before",
      next: "Next step",
      part: (index: number) => `Part ${index}`,
      steps: [
        {
          title: "The host sends the invitation",
          text: "It drops in the family group: one link, one QR code. Who gets paid is fixed there and then.",
          object: "Invitation",
        },
        {
          title: "You set a budget",
          text: "Approve it once, with your face, your finger or a wallet. However sweet the music gets, you can't spend more than that.",
          object: "Budget",
        },
        {
          title: "You spray",
          text: "The chorus comes, you flick. The note falls in the hall right away, with your name on it, for the MC to shout.",
          object: "The hall",
        },
        {
          title: "The party settles",
          text: "The host ends the party. The celebrant is paid, your change comes back, and the register says who did what.",
          object: "Register",
        },
      ],
    },
    who: {
      title: "Who it's for",
      people: [
        {
          who: "Guests abroad",
          text: "You're in Houston, and your name is up in the hall while the song is still playing.",
          action: "Join a party",
          href: "/#join",
        },
        {
          who: "Hosts",
          text: "You have caterers to call. This takes about a minute: one code to share, one screen for the projector.",
          action: "Start a party",
          href: "/app/host",
        },
        {
          who: "MCs",
          text: "Names large enough to shout from the stage. No notes to pick up, nothing to count.",
        },
        {
          who: "Celebrants",
          text: "Dance. You're paid when the host ends the party, with a list of whom to thank.",
        },
      ],
      stage: "This is a working prototype. It has no customers yet.",
      business: "How it could earn",
    },
    trust: {
      title: "Your budget has two ways out.",
      text: "To the person you're celebrating, or back to you. The contract knows no third address.",
      flow: {
        label: "Example of where the money goes",
        example: "Example figures",
        budget: "Your budget",
        slider: "How much you spray",
        celebrant: "To the celebrant",
        back: "Back to you",
        ends: "The party ends",
        vanishes: "Largesse disappears",
        endsText:
          "The contract pays the celebrant what you sprayed and returns the rest, in the same transaction.",
        vanishesText:
          "Your own wallet or passkey takes back whatever hasn't been paid out, after about 12 hours and without our server. A passkey does need this website's address to stay up.",
      },
      facts: [
        {
          title: "Nobody can redirect it",
          text: "The celebrant's account is fixed when the party is made. The host can't change it, and neither can we.",
        },
        {
          title: "Nobody can overspend it",
          text: "Your phone signs every new total. The contract refuses anything above what you put in.",
        },
        {
          title: "What we still ask you to trust",
          text: "That we hand in your latest total. With an older one the celebrant would get less and you'd get more back. The register shows both numbers.",
        },
      ],
      more: "Read how it works",
    },
    proof: {
      title: "Checked on the network",
      text: "These are recorded runs on Stellar testnet. Open any of them and read the transaction yourself.",
      rows: {
        party: (guests: number) => `A party of ${guests}, all spraying at once`,
        partyNote: (total: string, transactions: number) =>
          `${total} paid to the celebrant ${inTransactions(transactions)}.`,
        batch: (guests: number) => `${guests} guest budgets settled in one transaction`,
        batchNote: "The most we tested. Real parties use 12 at a time, to leave room.",
        recover: "A budget taken back without us",
        recoverNote: "No server involved, and the full wait of about 12 hours.",
        refused: "A forged note, refused by the contract",
        refusedNote: "The same settlement paid everyone else.",
      },
      took: (seconds: string) => `${seconds} s`,
      all: "See every run, including the failures",
    },
    close: {
      title: "Make every celebration feel closer.",
      demo: "Try the demo",
      host: "Start a party",
    },
    photo: (author: string) => `Photo: ${author}`,
  },

  demo: {
    pageTitle: "Demo party",
    title: "Run a whole party in about a minute",
    intro:
      "You play two guests and the host. The hall, the budgets, the signatures and the payout are real. The dollars are test dollars.",
    todo: [
      "Pick Ada or Tunde and flick a few notes.",
      "Watch each one land on the hall screen.",
      "End the party, then read who paid what and what came back.",
    ],
    includes: ["No wallet", "No sign-up"],
    start: "Open the demo party",
    steps: {
      party: "Getting a party ready",
      budgets: "Opening two guest budgets on Stellar",
      checking: "Checking both budgets on the network",
      ready: "Ready",
    },
    slow: "Still working on it. When many people open the demo at once, this can take 20 seconds or more.",
    openFailed: "The demo party didn't open.",
    busy: (wait: number | null) => `Every demo party is in use. ${tryAgain(wait)}`,
    crowded: (wait: number | null) =>
      `Lots of people on this connection are trying the demo at once. ${tryAgain(wait)}`,
    retry: "Try again",
    recorded: "Read the recorded runs",
    guests: ["Ada", "Tunde"],
    playing: "Spraying as",
    phone: "Guest phone",
    hall: "Hall screen",
    host: "Host",
    withPhone: "Or scan this with your own phone and spray along",
    end: "End the party",
    endHint: "Pays the celebrant, returns the rest.",
    nothingYet: "Flick a note first.",
    settledTitle: "The party is settled",
    settled: (total: string, transactions: number) =>
      `${total} paid to the celebrant ${inTransactions(transactions)}.`,
    returned: (amount: string) => `${amount} came back`,
    remaining: (amount: string) => `${amount} still in the budget`,
    register: "Open the register",
    again: "Run another party",
  },

  createParty: {
    pageTitle: "Start a party",
    title: "Start a party",
    preview: "How it will look in the hall",
    intro: "Three short steps. You'll get a code for your guests and a screen for the hall.",
    step: (index: number, count: number) => `Step ${index} of ${count}`,
    next: "Continue",
    back: "Back",
    edit: "Change",
    party: {
      title: "What are we celebrating?",
      name: "Party name",
      namePlaceholder: "Bisi turns 60",
      nameHint: "This goes up large on the hall screen.",
      date: "Date (optional)",
      hostName: "Your name",
      hostHint: "Guests see who invited them.",
    },
    celebrant: {
      title: "Who's being sprayed?",
      name: "Celebrant's name",
      address: "Celebrant's Stellar address",
      addressHint:
        "All the money sprayed goes to this account. It starts with G, or with C if they use a passkey.",
      fixed: "This can't be changed after the party is created. Not by you, and not by us.",
      checking: "Checking the account on Stellar",
      /** What the ledger says about the account. */
      checks: {
        ready: "This account can receive dollars.",
        missing:
          "This address is fine, but nobody has opened its testnet account yet. We can do that for free. Its owner then approves once in their wallet.",
        poor: "This account has too few test lumens to add the test dollar. We can add some for free. Its owner then approves once in their wallet.",
        noTrustline:
          "This account is open, but it can't hold the test dollar yet. Its owner approves that once in their wallet.",
        otherDollar:
          "This account holds a dollar from someone else, not the one parties use. Its owner approves ours once in their wallet.",
        unauthorized:
          "This account isn't allowed to hold the test dollar, and only the dollar's issuer can change that. Use another account.",
        issuer:
          "This account issues the test dollar, so it can't be a celebrant. Enter the celebrant's own address.",
        checkFailed: "We couldn't check that account. The address may be fine. Try again.",
      },
      noAddress: "Don't have the address, or no wallet yet?",
      copyLink: "Copy a setup link for the celebrant",
      copyBlankLink: "Copy a link to send the celebrant",
      linkCopied: "Link copied. Send it to them",
      watching:
        "They open the link and approve in their wallet. This page checks every few seconds and tells you when it's ready.",
      blankLinkHint:
        "They use a passkey or their own wallet, we get it ready, and they send you the address.",
      setUpHere: "The wallet is on this device",
      changed:
        "The celebrant's account can't receive dollars any more. Change it above to see what it needs.",
      useTest: "Use our test celebrant",
      testNote: "For trying things out. The account belongs to Largesse.",
      testName: "Bisi",
    },
    review: {
      title: "Check it once more",
      paidTo: "Everything sprayed is paid to",
      submit: "Create the party",
      creating: "Creating the party on Stellar. This takes about 10 seconds.",
      failed: "The party wasn't created. Nothing was charged. Try again.",
      busy: (wait: number | null) =>
        `Too many parties are being started right now. Yours wasn't created. ${tryAgain(wait)}`,
    },
    required: "Fill this in.",
    addressInvalid: "That isn't a Stellar address. It starts with G and has 56 characters.",
  },

  console: {
    pageTitle: "Your party",
    status: {
      open: "Open",
      paused: "Paused",
      settling: "Settling",
      partial: "Partly settled",
      settled: "Settled",
    },
    connected: "Live",
    offline: "You're offline. The party goes on, and this page catches up when you're back.",
    dayCloses: "A party nobody ends settles itself after three days without a note.",
    reconnecting: "Reconnecting",
    share: "Invite guests",
    code: "Party code",
    copyLink: "Copy the invitation link",
    linkCopied: "Link copied",
    qrLabel: (code: string) => `QR code for joining party ${code}`,
    openHall: "Open the hall screen",
    openHallHint: "Put this one on the projector.",
    total: "Sprayed so far",
    finalTotal: "Sprayed",
    ready: "Ready to spray",
    readyHint: "Every budget is in place. The first note shows up here.",
    emptyTitle: "Nobody's in yet",
    budgets: (count: number) => (count === 1 ? "funded guest budget" : "funded guest budgets"),
    here: (count: number) => (count === 1 ? "phone connected" : "phones connected"),
    phoneOn: "Phone connected",
    phoneOff: "Phone away",
    budgetOpen: "Budget funded",
    perMinute: (count: number) =>
      count === 1 ? "note in the last minute" : "notes in the last minute",
    guests: "Guests",
    sprayedOf: (sprayed: string, deposit: string) => `${sprayed} of ${deposit}`,
    empty: "Share the code. Guests appear here once their budget is funded.",
    recent: "Latest notes",
    hideName: "Hide name",
    showName: "Show name",
    hiddenGuest: "A guest",
    hiddenHint: "Hidden names show as “A guest” in the hall and the register.",
    totalsTitle: "Every guest's signed total",
    totals: "Download signed totals",
    totalsHint: (celebrant: string) =>
      `Keep this file in case our server disappears before the party settles. Whoever has it can still have ${celebrant} paid, and can't send the money anywhere else. Download it again if more notes come in.`,
    totalsDone: (celebrant: string) =>
      `Proof of what each guest signed, to hold against what ${celebrant} was paid.`,
    totalsFailed: "The file didn't download. Try again.",
    pause: "Pause spraying",
    resume: "Resume spraying",
    pauseHint: "Stops new notes for now. Everybody stays in.",
    resumeHint: "Nobody can spray until you resume.",
    endHint: (celebrant: string) =>
      `Closes the party for good, pays ${celebrant} and returns the rest.`,
    end: "End the party",
    endTitle: "End the party?",
    endText: (total: string, celebrant: string, guests: number) =>
      `No more notes after this, and it can't be undone. ${total} goes to ${celebrant}, and ${plural(guests, "guest gets", "guests get")} back what they didn't spray.`,
    endEmpty: "Nobody has sprayed yet. Every budget goes back to its guest.",
    cancel: "Keep going",
    settling: (done: number, total: number) =>
      `Finalizing guest budgets: ${done} of ${total} confirmed`,
    settlingFirst: "Sending the final totals to Stellar",
    result: (total: string, celebrant: string, transactions: number) =>
      `${total} paid to ${celebrant} ${inTransactions(transactions)}.`,
    resultEmpty: "Nobody sprayed. Every budget went back.",
    partial: (failed: number) =>
      `${plural(failed, "budget hasn't", "budgets haven't")} settled yet. We keep trying.`,
    retry: "Try those again",
    openRegister: "Open the register",
    held: (celebrant: string, amount: string) =>
      `${celebrant}'s account couldn't take ${amount}, so the party contract is keeping it for them. They need to add the test dollar to their wallet again. We keep trying.`,
    unseen: (celebrant: string, amount: string) =>
      `We can't see yet whether ${amount} reached ${celebrant}'s account. We keep checking.`,
    short: (amount: string) =>
      `${amount} of what was sprayed wasn't collected, because the budget it came from was emptied first. It went back to the guest, and it can't be collected any more.`,
    refunds: (count: number, amount: string) =>
      `${amount} is still in ${plural(count, "guest's budget", "guests' budgets")}, because their ${count === 1 ? "wallet" : "wallets"} couldn't take it back. We keep trying, and they can take it back themselves.`,
    demoRefunds: (amount: string) =>
      `${amount} is still in the demo budgets. It goes back to Largesse, and we keep trying.`,
    budgetSettled: "Budget settled",
    budgetSettling: "Finalizing",
    budgetFailed: "Not settled",
    budgetRefund: (amount: string) => `${amount} refund waiting`,
    returned: (amount: string) => `${amount} returned`,
    actionFailed: "That didn't go through. Try again.",
    notHost: "This page is for the host",
    notHostHint: "Open the private host link you got when you created the party.",
    keepLinkTitle: "Your private host link",
    keepLink: "Copy the host link",
    keepLinkHint:
      "It opens this page on another device. Keep it to yourself. Whoever has it can pause or end the party, but can't send the money anywhere else.",
    forgetful:
      "This browser won't remember that you're the host. Copy your private host link now, before you close this page.",
  },

  guest: {
    pageTitle: "You're invited",
    invited: (host: string) => `${host} invites you to`,
    celebrating: (celebrant: string) => `Come and spray ${celebrant}`,
    preview: (host: string, celebrant: string) =>
      `${host} invites you to spray ${celebrant} from wherever you are. Set a budget, flick your notes, and see your name on the screen in the hall.`,
    join: "Join the party",
    joinHint: "Nothing is charged for joining.",
    status: {
      open: "The party is on",
      paused: "Taking a short break",
      over: "This party has ended",
    },
    back: "Back",
    identity: {
      title: "What should the hall call you?",
      name: "Your name",
      namePlaceholder: "Aunty Ada",
      place: "Where you are (optional)",
      placePlaceholder: "Houston",
      privacy: "Your name and place show on the hall screen and in the party register.",
      missing: "Type a name for the hall.",
      tooLong: "Keep it under 30 characters.",
      next: "Continue",
    },
    budget: {
      title: "Fund your spraying budget",
      explain:
        "You can only spray what you put in here. What you don't spray comes back when the party settles.",
      other: "Other",
      otherAmount: "Amount in dollars",
      invalid: "Type a whole dollar amount from $1 to $1,000.",
      wallet: "Pay with a passkey or a wallet",
      walletNames: {
        yourPasskey: "Your passkey",
        newPasskey: "New passkey",
        foundPasskey: "A passkey you made here before",
        freighter: "Freighter",
        albedo: "Albedo",
        xbull: "xBull",
      },
      wallets: {
        yourPasskey: "The one this browser remembers",
        newPasskey: "Your face, finger or screen lock. Nothing to install",
        foundPasskey: "From this device, or one that shares your passkeys",
        freighter: "Your browser extension",
        albedo: "Opens in a window, nothing to install",
        xbull: "Opens in a window, or the extension",
      },
      connecting: (wallet: string) => `Opening ${wallet}`,
      open: (wallet: string) => `Open ${wallet} to approve`,
      preparing: "Getting your budget ready",
      reading: "Checking the wallet",
      fund: (amount: string) => `Fund ${amount}`,
      demo: (amount: string) => `Use a demo budget of ${amount}`,
      demoHint: "This is a demo party, so Largesse puts up the test dollars.",
      connected: (address: string) => `Wallet ${address}`,
      change: "Change wallet",
      balance: (amount: string) => `${amount} available`,
      insufficient: (amount: string) =>
        `This wallet has ${amount}. Pick a smaller budget or get test dollars.`,
      tooMuch: (amount: string) =>
        `This wallet has ${amount}, and that's as far as our free test dollars go. Pick a smaller budget.`,
      setUp: "Set it up with free test dollars",
      paying: "Adding test dollars to your wallet",
      networkDown: "We couldn't reach Stellar. Nothing was sent. Try again.",
      unconfirmed:
        "Stellar hasn't confirmed this yet. Don't fund again. Check once more in a moment.",
      unchecked: "Your budget is open on Stellar, but the party server hasn't checked it yet.",
      tooLate: "The party ended before your budget was checked. You can take it back yourself.",
      full: "This party is full, so nobody else can spray at it. Nothing was funded.",
      ended:
        "The party ended before you paid. Nothing was funded, and your dollars are still yours.",
      lapsed:
        "That took a while, so your place at the party was given up. Nothing was funded. Try again.",
      pending:
        "This wallet is already paying for a budget at this party, in another window or on another device. Finish it there, or wait a few minutes and try again. Nothing was funded here.",
      filled:
        "The last place went to somebody else while your budget was opening. Nothing was sprayed. You can take the budget back yourself.",
      demoBusy: (wait: number | null) =>
        `There are no demo budgets free right now. ${tryAgain(wait)}`,
      feesBusy: (wait: number | null) =>
        `We can't pay the fee for another budget right now. Nothing was funded. ${tryAgain(wait)}`,
      forgetful:
        "This browser can't keep a budget safe. Private windows and full phones do that. Nothing was funded. Open the invitation in a normal window, or on another device, and join from there.",
      walletsBroken: "The wallets didn't load. Check your connection and load the page again.",
      help: {
        title: "First time here?",
        points: [
          "No wallet? Choose New passkey. We open a free test account for it and put test dollars in. We also pay Stellar's small fees.",
          "Passkey accounts are an experiment on testnet. The passkey only works on this website, and losing it means losing the account.",
          "If this device can't make a passkey, choose Albedo. It opens in a window and there's nothing to install.",
          "With a wallet, you may approve twice the first time. Once so it can hold the test dollar, and once to fund the budget.",
          "Test dollars are free and worth nothing. You never need real money here.",
          "If no window opens, allow pop-ups for this site and tap again. If you decline, nothing leaves your wallet.",
          "If you lose your connection halfway, open the invitation again on this device. Your budget is picked up where it was, and you can always take it back from your own wallet.",
        ],
      },
      checkAgain: "Check again",
      takeBack: "Take the budget back",
      failed: "The budget didn't open. Your dollars are still in your wallet.",
      steps: {
        sign: "Approve it in your wallet",
        confirm: "Waiting for Stellar to confirm",
        verify: "Checking the budget before you spray",
      },
      passkeySteps: {
        sign: "Approve it with your passkey",
        confirm: "Waiting for Stellar to confirm",
        verify: "Checking the budget before you spray",
      },
      passkeyHint:
        "Your device asks for your face, finger or screen lock. That approves this budget only.",
      existing: (amount: string) => `You already have a ${amount} budget at this party.`,
      resume: "Carry on spraying",
    },
    spray: {
      left: "left to spray",
      sprayed: "Sprayed",
      pending: "On its way",
      unsent: "Not sent yet",
      live: "Live",
      offline: "Offline",
      reconnecting: "Reconnecting",
      sending: "Sending",
      landed: "Landed in the hall",
      waiting: "Saved on this phone. It hasn't reached the party yet.",
      held: "Saved on this phone until the host carries on.",
      waitingUnsaved: "Not sent yet, and this browser can't save it. Keep this page open.",
      heldUnsaved: "Waiting for the host, and this browser can't save it. Keep this page open.",
      refused: "That note wasn't accepted, so it wasn't counted.",
      paused: "The host has paused spraying.",
      steadying: "Getting your notes ready",
      usedUp: "You've sprayed your whole budget. Well done.",
      finalizing: "The party is settling",
      finalizingText: "Your last total is locked in. This takes a few seconds.",
      details: "Budget details",
      yourBudget: "Your budget",
      contract: "Budget contract",
      recover: "Take this budget back without us",
      slip: "Keep a copy of your budget slip",
      slipHint: "It lets you take the budget back from another device.",
      unsaved: "This browser won't remember your budget. Keep this page open, or copy your slip.",
      unsavedDemo: "This browser won't remember you. Keep this page open.",
      broken: "Part of this page didn't load, so you can't spray yet.",
      disputed:
        "The party server says you sprayed more than this phone signed. We've stopped here, so you can't be charged for it.",
      proof: "Download your signed total",
      proofHint:
        "Proof of what you signed for, to hold against the party's register. It doesn't prove that our server took it in. It holds no key. Whoever has it can only have the celebrant paid that much.",
      proofAbout:
        "The guest's signature proves what this guest signed for. That the party server accepted it is what the guest's browser was told, and nothing here proves it.",
      proofFailed: "The file wasn't made. Try again.",
    },
    otherTab: "You're spraying from another tab",
    useThisTab: "Spray here instead",
    ended: {
      title: "Thank you for coming",
      budget: "You put in",
      sprayed: "You sprayed",
      back: "Came back to you",
      paid: (celebrant: string) => `Paid to ${celebrant}`,
      collected: (celebrant: string) => `Collected for ${celebrant}`,
      payoutWaits: (celebrant: string) =>
        `We haven't seen this reach ${celebrant}'s account yet. The party contract can't send it anywhere else.`,
      settled: "Settled. We read these amounts from Stellar.",
      waiting: "Your budget is being settled. That takes a few seconds.",
      failed: "Your budget hasn't settled yet. We keep trying, or you can take it back yourself.",
      remaining: "Still in your budget",
      refund:
        "Your wallet couldn't take the rest back. It may no longer hold the test dollar. We keep trying, or you can take it back yourself.",
      demoRefund: "The rest hasn't gone back yet. We keep trying.",
      undelivered: (amount: string) =>
        `${amount} never reached the party, so you weren't charged for it.`,
      register: "Open the register",
      wallet: {
        reading: "Asking Stellar what your wallet holds",
        holds: (amount: string) => `Your wallet holds ${amount} now`,
        hint: "Everything in it, with what came back. Your wallet app shows it as USD on testnet, and may need a refresh. You don't have to claim anything.",
        none: "Your wallet can't hold the test dollar any more.",
        failed:
          "We couldn't reach Stellar to read your wallet. That changes nothing about your money.",
        again: "Read it again",
      },
    },
    notFound: "No party has that code.",
    notFoundHint: "Check it with the host. Codes have 6 letters and numbers.",
    over: "This party has ended.",
  },

  hall: {
    pageTitle: "Hall screen",
    starting: "Click once to go full screen with sound",
    begin: "Start the hall screen",
    forWhom: (celebrant: string) => `Celebrating ${celebrant}`,
    waiting: "Who's spraying first?",
    scan: "Scan to spray",
    enter: "or enter the code",
    total: "sprayed",
    liveTotal: "sprayed in test dollars",
    top: "On the floor",
    you: "You",
    earlier: "Notes before that",
    expand: "Open the hall",
    shrink: "Back to spraying",
    close: "Close the hall",
    live: "Live hall",
    paused: "Short break",
    reconnecting: "Reconnecting",
    finalizing: "Counting it up",
    finalizingText: "Settling every guest's budget on Stellar",
    partial: "Nearly there",
    partialText: (done: number, total: number) => `${done} of ${total} budgets settled`,
    refundText: (celebrant: string) => `${celebrant} is paid. A refund is still on its way.`,
    heldText: (celebrant: string) => `Payment is waiting for ${celebrant}'s account.`,
    unseenText: (celebrant: string) => `Checking that ${celebrant} has the money`,
    thanks: (celebrant: string) => `Thank you from ${celebrant}`,
    settled: (guests: number, transactions: number) =>
      `${plural(guests, "guest", "guests")}, settled ${inTransactions(transactions)}`,
    confirmed: "paid in test dollars",
    settledEmpty: "The party is over. Every budget went back.",
    soundOn: "Sound on",
    soundOff: "Sound off",
    soundStarting: "Starting the music",
    soundFailed: "No sound. Tap to try again",
    volume: "Volume",
    ownSong: "Play your own song",
    ourSong: "Back to our song",
    songFailed: "That file won't play. Try another",
    fullScreen: "Full screen",
    leaveFullScreen: "Leave full screen",
    screen: (party: string) => `Hall screen for ${party}`,
    notFound: "No party has that code.",
  },

  register: {
    pageTitle: "Register",
    title: "Party register",
    forWhom: (celebrant: string) => `Sprayed for ${celebrant}`,
    host: (host: string) => `Hosted by ${host}`,
    columns: {
      guest: "Guest",
      place: "Place",
      deposit: "Budget",
      sprayed: "Sprayed",
      paid: "Collected",
      returned: "Returned",
      remaining: "Still in budget",
      budget: "Budget contract",
      settlement: "Settlement",
      check: "Check",
    },
    accepted: "Accepted at the party",
    received: "Reached the celebrant",
    matches: "Complete",
    differs: "Doesn't match",
    payout: "Payout waiting",
    refund: "Refund waiting",
    pending: "Not settled yet",
    takeBack: "Take it back",
    checkHint:
      "Complete means the celebrant has their part, the rest was returned and nothing is left in the budget.",
    books: {
      title: "Where every dollar went",
      deposited: "Put into budgets",
      paid: "Collected for the celebrant",
      returned: "Returned to guests",
      remaining: "Still in guest budgets",
      received: (celebrant: string) => `Reached ${celebrant}'s account`,
      held: "Kept by the party contract for now",
      balanced: "It adds up. Every dollar put in is accounted for.",
      unbalanced: "These figures don't add up yet. Load the page again in a moment.",
    },
    guests: (count: number) => plural(count, "guest", "guests"),
    transactions: "Settlement transactions",
    contract: "Party contract",
    celebrant: "Celebrant's account",
    names: "Guests typed their own names. Amounts and transactions come from Stellar.",
    exportCsv: "Save as CSV",
    print: "Print",
    toHall: "Hall screen",
    notSettled: "The register fills in when the party settles.",
    empty: "Nobody joined this party.",
    noSettlement: "None yet",
    notFound: "No party has that code.",
  },

  /** Getting a wallet ready, for guests and for celebrants. */
  account: {
    states: {
      missing:
        "This wallet has no testnet account yet. We open one for free, and you approve once in your wallet.",
      poor: "This wallet has too few test lumens for Stellar's small fees. We can add some for free.",
      noTrustline:
        "Your testnet account is open. One step is left: approve the test dollar in your wallet, so it can hold it.",
    },
    /** A passkey's account that was started and not finished. */
    passkeyUnopened:
      "Your passkey is made, but its account isn't open yet. We open it for free, with test dollars in it.",
    stages: {
      checking: (_wallet: string) => "Checking the account on Stellar",
      opening: (_wallet: string) => "Opening your testnet account",
      approving: (wallet: string) => `Approve the test dollar in ${wallet}`,
      adding: (_wallet: string) => "Waiting for Stellar to confirm",
    },
    approval: "One approval is needed, so your wallet can hold the test dollar. It moves no money.",
    stay: (wallet: string) =>
      `Stay in ${wallet} until its window closes by itself. It may ask you to accept twice and type your password.`,
    problems: {
      noWallet:
        "No wallet opened. Check that your wallet app or browser allows pop-ups, then try again.",
      rejected: "Your wallet declined. Nothing left your account.",
      shut: "The wallet closed before it answered. Nothing left your account. Try again, and stay in the wallet until it closes by itself.",
      noPasskey:
        "No passkey was used, so nothing happened. Try again, or pick a wallet if this device has no passkeys.",
      noAccount: "That passkey has no account here. Make a new one, or pick a wallet.",
      notYours:
        "This account doesn't answer to your passkey alone, so somebody else could empty it. Don't put money in it. Make a new passkey, or pick a wallet. Money that is in it already can still be moved out, at /recover.",
      unproven:
        "Stellar doesn't show us yet that only your passkey opens this account. Try again in a moment. If it stays like this, make a new passkey.",
      forgotten:
        "Stellar no longer shows how this account was opened, so we can't check that only your passkey opens it. Make a new passkey for this party. Money that is in the old account can still be moved out, at /recover.",
      walletFailed: "Your wallet stopped before it was done. Nothing left your account. Try again.",
      wrongNetwork:
        "Your wallet is on another network, so nothing was asked of it. Open Freighter, pick Test Net from the network list at the top, then try again here.",
      issuer:
        "This account issues the test dollar, so it can't be used at a party. Use another one.",
      unauthorized:
        "This account isn't allowed to hold the test dollar, and only the dollar's issuer can change that. Use another wallet.",
      setupDown:
        "Stellar didn't answer, so we don't know yet whether that step went through. Try again. It carries on from where it stopped.",
      setupFailed:
        "Stellar didn't accept that step. Your wallet hasn't paid for anything. Try again, or use another wallet.",
      setupUnconfirmed:
        "Stellar hasn't confirmed your approval yet. Try again in a moment. If it went through, you won't be asked twice.",
      noGrant:
        "We can't give this wallet any more free test money. Use another wallet, or try again tomorrow.",
      crowded: (wait: number | null) =>
        `Lots of people are setting up at once. Nothing was sent. ${tryAgain(wait)}`,
      serverDown: "We couldn't reach the party server. Try again.",
    },
  },

  receive: {
    pageTitle: "Get ready to be sprayed",
    title: "Get ready to be sprayed",
    intro:
      "Someone is throwing a party for you, and people far away want to spray you. This gets an account ready, so it can reach you.",
    points: [
      "It's free. We open your testnet account if you don't have one.",
      "With a passkey there's nothing to install. Your face, finger or screen lock is all you need.",
      "With a wallet you approve one thing: that it may hold the test dollar. That can't move your money.",
      "We never ask for a secret key or a recovery phrase. Don't type one on any page, this one included.",
    ],
    askedFor: "The host wants to pay this account",
    choose: "Choose a passkey or your wallet",
    carryOn: "Carry on",
    broken: "This link is damaged. Ask the host to copy it again.",
    stranger: (chosen: string, expected: string) =>
      `This wallet is ${chosen}, but the party is set to pay ${expected}. The money would go to ${expected}.`,
    another: "Choose the right wallet",
    prepareStranger: (address: string) => `Prepare ${address} instead`,
    ready: "Your account can receive dollars.",
    hostKnows: "We checked it on Stellar. The host's page shows it too, so you're done.",
    tellHost: (address: string) =>
      `We checked ${address} on Stellar. Now send the whole address to the host. They need it to start the party.`,
    copyAddress: "Copy your address",
    passkeyAccount:
      "Your passkey only works on this website. After the party you can move the money to any wallet, from the page for taking back a budget.",
  },

  recover: {
    pageTitle: "Take back a budget",
    title: "Take back your budget",
    intro:
      "This page talks straight to Stellar. It works even if the party server is gone, as long as you have the wallet or passkey that funded the budget.",
    found: "Budgets on this device",
    none: "No budgets are saved on this device.",
    address: "Budget contract address",
    addressHint: "It starts with C. It's on your budget slip, and in the party register.",
    addressInvalid: "That isn't a contract address. It starts with C and has 56 characters.",
    look: "Look it up",
    looking: "Reading it from Stellar",
    notFound: "Stellar has no Largesse budget at that address.",
    lost: "Don't have the address?",
    lostHint: "Connect the wallet or passkey you paid with. Stellar remembers what it paid for.",
    noneFound: "This wallet has no money in any budget.",
    noPasskey: "No passkey was used, so nothing happened. Try again.",
    noAccount: "That passkey has no account here.",
    noTaker:
      "That address can't take test dollars. Check it, and that the wallet holds the test dollar already.",
    purse: (amount: string) => `${amount} in your passkey's account`,
    purseHint:
      "The passkey only works on this website. You can move the money to a wallet that works anywhere.",
    moveTo: "Where to",
    moveToHint: "A Stellar address that already holds the test dollar.",
    move: (amount: string) => `Move ${amount}`,
    moved: (amount: string, to: string) => `${amount} moved to ${to}.`,
    mine: "Budgets this wallet paid for",
    networkDown: "We couldn't reach Stellar. Try again.",
    noWallet: "No wallet opened. Allow pop-ups for this site, then try again.",
    walletsBroken: "The wallets didn't load. Check your connection and load the page again.",
    holds: "Still in the budget",
    funder: "Funded by",
    states: {
      open: "Open. You can ask for it back now.",
      waiting: (time: string) => `Asked for. You can take it back in about ${time}.`,
      ready: "Ready to take back.",
      empty: "This budget is empty. It was already settled or taken back.",
    },
    ask: "Ask for it back",
    askHint:
      "If the party server is still there, it sees this within about five minutes, hands in what you sprayed and returns the rest. If it's gone, you can take the money back yourself after about 12 hours.",
    take: (amount: string) => `Take back ${amount}`,
    done: (amount: string) => `${amount} is back in your wallet.`,
    asked:
      "Your request is on Stellar. Look again in about five minutes. If the party server didn't return your money by then, come back when the wait is over.",
    cannotReceive:
      "Your wallet can't take the money back yet, because it no longer holds the test dollar. Add it again first.",
    accept: "Add the test dollar",
    accepted: "Your wallet can hold the test dollar again.",
    wrongWallet: "That isn't the wallet that funded this budget.",
    wrongNetwork:
      "Your wallet is on another network, so nothing was asked of it. Open Freighter, pick Test Net from the network list at the top, then try again here.",
    demo: "Largesse funded this demo budget, so only Largesse can take it back.",
    declined: "Your wallet declined. Nothing changed.",
    failed: "Stellar refused that. Nothing changed.",
    unconfirmed: "Stellar hasn't confirmed this yet. Look the budget up again in a moment.",
    connect: "Connect the wallet that funded it",
    another: "Look up another budget",
    open: "Open",
    how: "How it goes",
    working: "Waiting for Stellar to confirm",
    preparing: "Getting it ready to sign",
    steps: [
      "Connect the wallet or passkey that funded the budget.",
      "Ask for it back. If our server is running, the money is with you in about five minutes and you're done.",
      "If it isn't, come back after about 12 hours and take what hasn't been paid out.",
    ],
    normally:
      "Most guests never need this. When a party ends, what they didn't spray comes back by itself within seconds.",
  },

  evidence: {
    pageTitle: "Evidence",
    title: "Here's what we ran.",
    intro:
      "What we ran, what happened, and what we haven't tested. The numbers come from script output kept with the code.",
    updated: (day: string) => `Last run on ${day}.`,
    passed: (day: string) => `Passed on ${day}`,
    contents: "On this page",
    groups: {
      phone: "A real phone",
      phoneText: "Held by a person, not by a script.",
      separate: "The same code, a server of its own",
      separateText:
        "The longest browser tests make dozens of new wallets. They run on testnet against a second site and server, so the live one keeps its free test dollars for you.",
      testnet: "Recorded on Stellar testnet",
      testnetText: "Every row is a real run. Failed and refused runs stay in.",
      live: "The deployed site",
      liveText: "Parties run on the live product, start to finish. The latest comes first.",
      code: "Tests of the code",
      codeText:
        "Run on one computer with a pretend ledger, and again on every change. They show that the rules hold, not how fast Stellar is.",
      simulated: "Browsers, pretend ledger",
      simulatedText:
        "The real site and the real server on one computer, for nights that go wrong. No money moves, not even test money.",
      deployed: "Tests of the live site",
      deployedText:
        "Desktop browsers and scripts against the live site, the live server and Stellar testnet. The phones in them are emulated.",
      performance: "Speed",
      performanceText: "Measured, with the conditions written next to each number.",
      pending: "Not tested yet",
      pendingText: "We'll move these up once they've been run.",
    },
    empty: "Nothing recorded yet.",
    guests: (count: number) => plural(count, "guest", "guests"),
    notes: (count: number) => plural(count, "note", "notes"),
    tests: (count: number) => plural(count, "test", "tests"),
    settledIn: (time: string) => `settled in ${time} s`,
    results: { pass: "Worked", refused: "Refused, as it should be", fail: "Failed" },
    what: "What happened",
    none: "None",
    seconds: (value: string) => `${value} s`,
    columns: {
      date: "Date",
      budgets: "Budgets",
      total: "Total",
      settle: "Time",
      transactions: "Transactions",
      result: "Result",
      settlement: "Settlement",
    },
    limits:
      "Largest batch tested: 13 budgets in one transaction. 14 was refused by the network. The product settles 12 at a time.",
  },

  how: {
    pageTitle: "How it works",
    title: "How it works",
    intro:
      "Spraying needs to feel free and instant. Payments aren't either. So Largesse splits the two.",
    try: "Try the demo",
    parts: [
      {
        title: "One deposit",
        text: "You move your budget into a small contract of its own. It has your address on one side and the party's on the other. This is a real transaction, and you approve it in your wallet or with a passkey. With a passkey we pay the fee, and we can't change what you approved.",
      },
      {
        title: "Many signatures",
        text: "Each flick signs a new running total: $5, then $25, then $26. Your phone makes the signature, so there's no fee and no waiting for a block. The server checks it, saves it, then shows it in the hall. Nobody can collect more than your last signature allows.",
      },
      {
        title: "One settlement",
        text: "When the host ends the party, the last total from each guest goes to Stellar, 12 guests to a transaction. A big party takes several. The party contract pays the celebrant and each budget returns what's left.",
      },
      {
        title: "A way out",
        text: "If the server vanishes, your wallet can close the budget by itself. There's a wait of about 12 hours first, so the party has time to collect what you really sprayed.",
      },
    ],
    totals: [
      { note: 5, total: "$5" },
      { note: 20, total: "$25" },
      { note: 1, total: "$26" },
    ],
    slip: [
      { name: "Your budget", amount: "$50" },
      { name: "To the celebrant", amount: "$26" },
      { name: "Back to you", amount: "$24" },
    ],
    wait: "12 hours",
    backTitle: "When your money comes back",
    back: [
      {
        time: "Seconds",
        when: "The host ends the party",
        text: "The same transaction pays the celebrant and returns what you didn't spray. You do nothing. A party nobody ends settles itself after three days without a note.",
      },
      {
        time: "Minutes",
        when: "You want to leave early",
        text: "Ask for your budget back while the party is on. Our server checks every five minutes, hands in what you sprayed and returns the rest.",
      },
      {
        time: "12 hours",
        when: "Largesse is gone",
        text: "Ask the same way, with the wallet or passkey you paid with. With nobody to settle your budget, you wait about 12 hours and then take the money out yourself.",
      },
    ],
    trustTitle: "Who can do what",
    trust: [
      {
        who: "You",
        can: "Sign new totals, up to your budget. Take back what's unpaid after the wait.",
        cannot: "Take back money that has already been paid out.",
      },
      {
        who: "The host",
        can: "Pause, hide a name, end the party.",
        cannot: "Change the celebrant, or touch anyone's budget.",
      },
      {
        who: "Largesse",
        can: "Collect signed totals and settle them.",
        cannot:
          "Send money to anyone but the celebrant or the guest, or charge more than was signed.",
      },
      { who: "The celebrant", can: "Receive.", cannot: "Take more than guests signed for." },
    ],
    can: "Can",
    cannot: "Can't",
    limitTitle: "What you're trusting us with",
    limit:
      "Guest signatures limit how much can be collected. Our server is trusted to hand in the latest accepted total at the end. If it handed in an older one, the celebrant would be paid less than was sprayed, and the difference would go back to the guest. It could never go to us. The register shows the total accepted at the party next to the amount Stellar confirmed, so a gap is visible to everyone.",
    limitMore: [
      "If an account can't take its money, for example because it dropped the test dollar, the money waits in the contract it's in. The register shows it as waiting, and we don't call the party settled until it's gone.",
      "The budget contract is an open source payment channel from the stellar-experimental project, used unchanged. Neither it nor our party contract has had an independent security audit. That's one reason this runs on testnet, where dollars are worth nothing.",
    ],
  },

  credits: {
    pageTitle: "Photo and music credits",
    title: "Credits",
    intro:
      "The photographs show real celebrations in Nigeria. The people in them aren't Largesse customers and haven't endorsed it. Each photo was cropped and its colours changed, and our versions are shared under the same licence.",
    by: (author: string) => `By ${author}`,
    source: "Original",
    music: "Music in the hall",
    musicIntro:
      "A highlife love song written for Largesse, and played by sampled instruments that anybody may use. Nobody else's song is in it. A song you choose from your own device stays on that device.",
  },
} as const;
