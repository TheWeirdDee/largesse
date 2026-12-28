/** Where everything is in the drawing under the hood. The words are in content/architecture.ts. */
import type { PartId } from "@/content/architecture";

export const WIDTH = 1240;
export const HEIGHT = 560;
export const PART_HEIGHT = 72;

/** Centre and width of each part. */
export const places: Record<PartId, { x: number; y: number; w: number }> = {
  browser: { x: 250, y: 84, w: 190 },
  host: { x: 545, y: 84, w: 170 },
  hall: { x: 790, y: 84, w: 170 },
  relay: { x: 500, y: 280, w: 170 },
  database: { x: 722, y: 280, w: 150 },
  worker: { x: 935, y: 280, w: 170 },
  verify: { x: 1135, y: 280, w: 170 },
  account: { x: 250, y: 476, w: 190 },
  channel: { x: 555, y: 476, w: 180 },
  party: { x: 845, y: 476, w: 170 },
  celebrant: { x: 1115, y: 476, w: 210 },
};

/** The line of each hop, and where its label sits. Named after its two ends. */
export const lines: Record<string, { d: string; x: number; y: number }> = {
  "browser-relay": { d: "M330 120 C 360 190, 380 220, 428 244", x: 262, y: 200 },
  "relay-browser": { d: "M470 244 C 440 190, 400 150, 345 106", x: 470, y: 166 },
  "relay-account": { d: "M440 316 C 410 360, 380 400, 325 440", x: 300, y: 374 },
  "relay-channel": { d: "M505 316 L535 440", x: 440, y: 398 },
  "channel-relay": { d: "M590 440 L560 316", x: 650, y: 388 },
  "account-channel": { d: "M345 462 L465 462", x: 405, y: 450 },
  "channel-account": { d: "M465 492 L345 492", x: 405, y: 522 },
  "relay-database": { d: "M585 280 L647 280", x: 616, y: 236 },
  "relay-hall": { d: "M570 244 C 640 190, 700 170, 745 120", x: 745, y: 192 },
  "relay-host": { d: "M535 244 L560 120", x: 585, y: 206 },
  "host-relay": { d: "M530 120 L505 244", x: 590, y: 182 },
  "database-worker": { d: "M797 280 L850 280", x: 823, y: 236 },
  "worker-party": { d: "M925 316 L870 440", x: 965, y: 388 },
  "channel-party": { d: "M645 476 L760 476", x: 702, y: 464 },
  "party-celebrant": { d: "M930 476 L1010 476", x: 970, y: 464 },
  "browser-verify": { d: "M320 48 C 420 6, 1135 -30, 1135 244", x: 1010, y: 66 },
  "party-verify": { d: "M915 440 C 990 400, 1070 370, 1110 316", x: 1100, y: 392 },
  "relay-verify": { d: "M545 316 C 640 372, 980 372, 1070 316", x: 770, y: 350 },
  "browser-channel": { d: "M290 120 C 320 260, 400 390, 500 440", x: 335, y: 320 },
};

/** The three grounds everything stands on. */
export const zones = {
  people: { x: 0, y: 0, width: WIDTH, height: 168 },
  server: { x: 385, y: 196, width: 655, height: 168 },
  stellar: { x: 0, y: 392, width: WIDTH, height: 168 },
} as const;
