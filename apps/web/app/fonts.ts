import localFont from "next/font/local";

/** The Latin letters load with the page. */
const archivo = localFont({
  src: "../node_modules/@fontsource-variable/archivo/files/archivo-latin-standard-normal.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
});

/** The dots and accents of Yoruba and Igbo names. Fetched only when a page has some. */
const archivoAccents = localFont({
  src: "../node_modules/@fontsource-variable/archivo/files/archivo-latin-ext-standard-normal.woff2",
  variable: "--font-archivo-accents",
  weight: "100 900",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: "font-stretch", value: "62% 125%" },
    {
      prop: "unicode-range",
      value: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+0300-0333,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF",
    },
  ],
});

const typed = localFont({
  src: [
    {
      path: "../node_modules/@fontsource/courier-prime/files/courier-prime-latin-400-normal.woff2",
      weight: "400",
    },
    {
      path: "../node_modules/@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff2",
      weight: "700",
    },
  ],
  variable: "--font-courier-prime",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});

export const fonts = [archivo, archivoAccents, typed].map(({ variable }) => variable).join(" ");
