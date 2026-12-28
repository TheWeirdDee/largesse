/** What the pages around the text say. */
export const frame = {
  name: "Docs",
  menu: "Menu",
  close: "Close",
  pages: "Docs pages",
  sections: "Sections",
  onThisPage: "On this page",
  linkTo: (heading: string) => `Link to "${heading}"`,
  copyPage: "Copy page",
  copyCode: "Copy",
  around: "Pages before and after",
  previous: "Previous",
  next: "Next",
  mistake: "Something wrong or missing here?",
  tellUs: "Tell us on GitHub",
  code: "GitHub",
  demo: "Try the demo",
  search: {
    open: "Search the docs",
    placeholder: "What do you want to know?",
    results: "Results",
    none: (query: string) => `Nothing about "${query}". Try fewer or other words.`,
    hint: "Try refund, passkey or host.",
    failed: "The search didn't load. Check your connection and open it again.",
  },
  notes: { tip: "Tip", info: "Good to know", warning: "Careful" },
  images: {
    hall: {
      alt: "A hall screen that says Bisi turns 60, with notes falling and guests' names on them",
      caption: "The hall screen while two guests spray",
    },
    phones: {
      alt: "Three phone screens: an invitation, a stack of notes to flick, and a thank you with the amounts",
      caption: "The invitation, the spraying and the receipt, on an emulated phone",
    },
    register: {
      alt: "A party register that lists what each guest put in, sprayed and got back",
      caption: "The register of a settled party",
    },
    architecture: {
      alt: "A drawing of the browser, the server and the contracts on Stellar, with lines between them",
      caption: "Who talks to whom",
    },
  },
} as const;
