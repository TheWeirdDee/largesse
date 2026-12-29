/** Every page that needs no party. */
export const PAGES = [
  "/",
  "/app/demo",
  "/app/host",
  "/app",
  "/how",
  "/docs",
  "/docs/server-api",
  "/under-the-hood",
  "/evidence",
  "/app/recover",
  "/app/receive",
  "/credits",
  "/p/222222",
];

/** Every kind of screen, from the smallest phone to a projector. */
export const SCREENS = [
  [320, 640],
  [375, 667],
  [390, 844],
  [430, 932],
  [844, 390],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
] as const;
