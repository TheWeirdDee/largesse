/** Every sentence the product shows, keyed by screen. Fix a wrong word here and nowhere else. */

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Says how many transactions a settlement really took. */
const inTransactions = (count: number) =>
  count === 1 ? "in one transaction" : `in ${count} transactions`;

export const copy = {
  landing: {
    line: "Spray dollars at a party in Lagos from anywhere.",
    paragraph:
      "Fund a budget once. Every flick lands on the hall screen as it happens, with your name. When the host ends the party, everyone settles together and what you didn't spray comes back to you.",
    runDemo: "Run a demo party",
    startParty: "Start a party",
    joinLabel: "Got a party code?",
    join: "Join",
    lastParty: (total: string, guests: number, transactions: number) =>
      `Last party: ${total} sprayed by ${plural(guests, "guest", "guests")}, settled ${inTransactions(transactions)}`,
  },

  demo: {
    bar: "Demo party. Two guests are playing from the demo desk.",
    start: "Run a demo party",
    openingParty: "Opening the party",
    fundingGuests: "Funding two guests",
    ready: "Ready",
    guests: ["Ada, Houston", "Tunde, Manchester"],
    flick: (amount: string) => `Flick ${amount}`,
    end: "End the party",
    closing: (channels: number) => `Closing ${plural(channels, "channel", "channels")}`,
    closed: (total: string, transactions: number) =>
      `Party closed. ${total} sprayed. Paid to the celebrant ${inTransactions(transactions)}.`,
    returned: (amount: string) => `${amount} returned`,
    again: "Run it again",
    poolEmpty: "The demo desk is refilling. Try again in a minute, or read the recorded runs.",
    unreachable: "Can't reach the party server. Try again.",
    settlementFailed: (guest: string) => `${guest}'s channel didn't close.`,
    retry: "Retry",
  },

  createParty: {
    title: "Start a party",
    partyName: "Party name",
    celebrantName: "Celebrant's name",
    celebrantAddress: "Celebrant's Stellar address",
    hostName: "Your name",
    date: "Date (optional)",
    submit: "Create party",
    deploying: "Setting up the party, about 10 seconds",
    addressInvalid: "That isn't a Stellar address. It starts with G and has 56 characters.",
    cannotReceive: "This account can't receive dollars yet. Add the dollar to it first.",
    copySteps: "Copy the steps",
    failed: "The party wasn't created. Try again.",
    retry: "Retry",
  },

  console: {
    copyLink: "Copy link",
    openHall: "Open hall screen",
    guestsJoined: "Guests joined",
    channelsOpen: "Channels open",
    totalSprayed: "Total sprayed",
    flicksPerMinute: "Flicks per minute",
    lastSprays: "Last sprays",
    pause: "Pause spraying",
    hideName: "Hide name",
    hiddenGuest: "A guest",
    end: "End party",
    endConfirm: "End the party now? No more flicks after this.",
    closing: (closed: number, total: number) => `Closing ${closed} of ${total} channels`,
    paying: (celebrant: string) => `Paying ${celebrant}`,
    retry: "Retry",
    openRegister: "Open register",
    empty: "Share the QR. Guests appear here as they join.",
    reconnecting: "Reconnecting",
    settling: "Closing the party",
    settled: "Party closed",
    partial: (failed: number) =>
      `${plural(failed, "channel", "channels")} didn't close. Retry below.`,
    tokenInvalid: "This host link doesn't work. Open the one you got when you created the party.",
  },

  guest: {
    yourName: "Your name",
    yourNameHint: "Shown on the hall screen",
    yourPlace: "Where you're from (optional)",
    continue: "Continue",
    budgetTitle: "Your budget",
    budgetLine: "You only spray from this budget. Whatever you don't spray comes back to you.",
    other: "Other",
    fundWallet: "Fund with my wallet",
    fundDemo: "Use a demo wallet",
    opening: "Opening your budget",
    ready: (amount: string) => `Your ${amount} is ready`,
    landed: "Landed",
    sprayed: (sprayed: string, left: string) => `You've sprayed ${sprayed}. ${left} left.`,
    notFound: "That party code doesn't exist",
    notStarted: "The host hasn't opened the party yet.",
    paused: "The host paused spraying",
    ended: "This party is closed. Your unspent budget has been returned.",
    returning: "This party is closed. Your unspent budget is on its way back.",
    usedUp: "You've sprayed it all. Thank you.",
    walletRejected: "Your wallet said no. Nothing left your account.",
    fundingFailed: "Your budget didn't open. Try again.",
    retry: "Retry",
    waiting: "Waiting to send",
    duplicateTab: "This party is open in another tab",
  },

  hall: {
    sound: "Sound",
    waiting: "Waiting for the first spray",
    reconnecting: "Reconnecting",
    paused: "Spraying paused",
    settling: "Closing the party",
    ended: (total: string, guests: number, celebrant: string, transactions: number) =>
      `Party closed. ${total} sprayed by ${plural(guests, "guest", "guests")}. Paid to ${celebrant} ${inTransactions(transactions)}.`,
    notFound: "That party code doesn't exist",
  },

  register: {
    title: "Register",
    columns: {
      rank: "Rank",
      guest: "Guest",
      place: "Place",
      sprayed: "Sprayed",
      returned: "Returned",
      channel: "Channel",
      settlement: "Settlement",
    },
    verified: "Verified on chain",
    fromChain: "Totals read from the party contract",
    fromRelay: "Totals from the relay",
    exportCsv: "Export CSV",
    print: "Print",
    notSettled: "The register opens when the party closes",
    partial: "Some channels are still closing",
    notFound: "That party code doesn't exist",
  },

  evidence: {
    title: "Evidence",
    empty: "No recorded runs yet.",
    columns: {
      date: "Date",
      kind: "Kind",
      channels: "Channels",
      flicks: "Flicks",
      total: "Total",
      median: "Flick median",
      p95: "Flick 95th percentile",
      open: "Open time",
      settle: "Settlement time",
      transactions: "Transactions",
      result: "Result",
    },
  },

  how: {
    title: "How it works",
    lines: [
      "Host creates a party.",
      "Guest funds a budget.",
      "Each flick is a signed note.",
      "The hall rains it.",
      "The host ends the party.",
      "One settlement pays the celebrant and returns the rest.",
      "If the app disappears, your wallet can pull your budget back after the waiting period.",
    ],
  },
} as const;
