/**
 * A stand-in for the relay that lives in the browser, for looking at the screens during development.
 * It never touches Stellar and never makes up a transaction hash. Production builds leave it out.
 */
import { dollars } from "@largesse/core/money";
import { makeCode } from "./codes";
import {
  type Guest,
  type NewParty,
  type Party,
  type PartyClient,
  PartyError,
  type PartyRoom,
  type RoomState,
  type Spray,
} from "./types";

const CLOSES_PER_TRANSACTION = 12;
const RECENT = 400;
const AMOUNTS = new Set(["deposit", "sprayed", "returned"]);

const partyKey = (code: string) => `largesse.preview.${code}`;
const hostKey = (code: string) => `largesse.host.${code}`;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const makeId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");

function read(code: string): Party | null {
  const text = localStorage.getItem(partyKey(code));
  if (text === null) return null;
  return JSON.parse(text, (key, value: unknown) =>
    AMOUNTS.has(key) && typeof value === "string" ? BigInt(value) : value,
  );
}

function write(party: Party): void {
  const text = JSON.stringify(party, (_, value: unknown) =>
    typeof value === "bigint" ? value.toString() : value,
  );
  localStorage.setItem(partyKey(party.code), text);
}

type Message = { type: "changed" } | { type: "spray"; spray: Spray };

function isMessage(data: unknown): data is Message {
  return typeof data === "object" && data !== null && "type" in data;
}

class PreviewRoom implements PartyRoom {
  private state: RoomState = { kind: "loading" };
  private readonly listeners = new Set<() => void>();
  private readonly sprayListeners = new Set<(spray: Spray) => void>();
  private readonly wire: BroadcastChannel;

  constructor(private readonly code: string) {
    this.wire = new BroadcastChannel(partyKey(code));
    this.wire.onmessage = (event: MessageEvent<unknown>) => {
      if (!isMessage(event.data)) return;
      this.refresh();
      if (event.data.type === "spray") this.announce(event.data.spray);
    };
    // Storage can reach this tab after the message does, so its own event has the last word.
    window.addEventListener("storage", this.onStorage);
    window.addEventListener("online", this.refresh);
    window.addEventListener("offline", this.refresh);
    this.refresh();
  }

  readonly getState = () => this.state;

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly onSpray = (listener: (spray: Spray) => void) => {
    this.sprayListeners.add(listener);
    return () => this.sprayListeners.delete(listener);
  };

  isHost(): boolean {
    return localStorage.getItem(hostKey(this.code)) !== null;
  }

  async join(input: { name: string; place: string | null; budget: bigint }): Promise<string> {
    await wait(1600);
    const id = makeId();
    this.change((party) => {
      if (party.status !== "open" && party.status !== "paused") {
        throw new PartyError("The party is closed");
      }
      party.guests.push(newGuest(id, input.name, input.place, input.budget));
    });
    return id;
  }

  async flick(guestId: string, denomination: Spray["denomination"]): Promise<void> {
    await wait(70);
    while (!navigator.onLine) await wait(250);
    const spray: Spray = { id: makeId(), guestId, denomination, at: Date.now() };
    this.change((party) => {
      const guest = party.guests.find((one) => one.id === guestId);
      if (!guest) throw new PartyError("Unknown guest");
      if (party.status !== "open") throw new PartyError("The party isn't open");
      const next = guest.sprayed + dollars(BigInt(denomination));
      if (next > guest.deposit) throw new PartyError("That is more than the budget");
      guest.sprayed = next;
      party.recent = [spray, ...party.recent].slice(0, RECENT);
    });
    this.announce(spray);
    this.tell({ type: "spray", spray });
  }

  async setPaused(paused: boolean): Promise<void> {
    this.change((party) => {
      if (party.status === "open" || party.status === "paused") {
        party.status = paused ? "paused" : "open";
      }
    });
  }

  async setHidden(guestId: string, hidden: boolean): Promise<void> {
    this.change((party) => {
      const guest = party.guests.find((one) => one.id === guestId);
      if (guest) guest.hidden = hidden;
    });
  }

  async end(): Promise<void> {
    this.change((party) => {
      party.status = "settling";
      party.settlement = { step: "closing", transactions: 0, hashes: [] };
      for (const guest of party.guests) guest.close = "closing";
    });
    await this.settle(true);
  }

  async retry(): Promise<void> {
    this.change((party) => {
      if (party.settlement) party.settlement.step = "closing";
      for (const guest of party.guests) if (guest.close === "failed") guest.close = "closing";
    });
    await this.settle(false);
  }

  leave(): void {
    this.wire.close();
    window.removeEventListener("storage", this.onStorage);
    window.removeEventListener("online", this.refresh);
    window.removeEventListener("offline", this.refresh);
  }

  /** Closes in batches, as the real worker will. A guest named "Fail" fails once, to show that screen. */
  private async settle(firstTry: boolean): Promise<void> {
    const waiting = () => read(this.code)?.guests.filter((g) => g.close === "closing") ?? [];
    for (let batch = waiting(); batch.length > 0; batch = waiting()) {
      const ids = new Set(batch.slice(0, CLOSES_PER_TRANSACTION).map((guest) => guest.id));
      await wait(1700);
      this.change((party) => {
        for (const guest of party.guests) {
          if (!ids.has(guest.id)) continue;
          if (firstTry && guest.name === "Fail") {
            guest.close = "failed";
          } else {
            guest.close = "closed";
            guest.returned = guest.deposit - guest.sprayed;
          }
        }
        if (party.settlement) party.settlement.transactions += 1;
      });
    }
    this.change((party) => {
      if (party.settlement) party.settlement.step = "paying";
    });
    await wait(1100);
    this.change((party) => {
      const failed = party.guests.some((guest) => guest.close === "failed");
      if (party.settlement) party.settlement.step = failed ? "partial" : "done";
      if (!failed) party.status = "settled";
    });
  }

  private change(edit: (party: Party) => void): void {
    const party = read(this.code);
    if (!party) throw new PartyError("That party code doesn't exist");
    edit(party);
    write(party);
    this.refresh();
    this.tell({ type: "changed" });
  }

  private readonly onStorage = (event: StorageEvent) => {
    if (event.key === partyKey(this.code)) this.refresh();
  };

  private readonly refresh = () => {
    const party = read(this.code);
    this.state = party
      ? { kind: "ready", party, connected: navigator.onLine }
      : { kind: "missing" };
    for (const listener of this.listeners) listener();
  };

  private announce(spray: Spray): void {
    for (const listener of this.sprayListeners) listener(spray);
  }

  private tell(message: Message): void {
    this.wire.postMessage(message);
  }
}

function newGuest(id: string, name: string, place: string | null, deposit: bigint): Guest {
  return {
    id,
    name,
    place,
    hidden: false,
    deposit,
    sprayed: 0n,
    returned: null,
    close: "open",
    channelId: null,
    openHash: null,
    settlementHash: null,
    verified: false,
  };
}

function newParty(input: NewParty, isDemo: boolean, guests: Guest[]): Party {
  return {
    ...input,
    code: makeCode(),
    isDemo,
    status: "open",
    guests,
    recent: [],
    settlement: null,
  };
}

export const previewClient: PartyClient = {
  async createParty(input) {
    await wait(1800);
    const party = newParty(input, false, []);
    write(party);
    localStorage.setItem(hostKey(party.code), makeId());
    return party.code;
  },

  async startDemo(onStep) {
    onStep("opening");
    await wait(1200);
    onStep("funding");
    await wait(1400);
    const party = newParty(
      {
        name: "Demo party",
        celebrantName: "the celebrant",
        celebrantAddress: "",
        hostName: "Demo desk",
        date: null,
      },
      true,
      [
        newGuest(makeId(), "Ada", "Houston", dollars(100n)),
        newGuest(makeId(), "Tunde", "Manchester", dollars(100n)),
      ],
    );
    write(party);
    localStorage.setItem(hostKey(party.code), makeId());
    onStep("ready");
    return party.code;
  },

  openRoom: (code) => new PreviewRoom(code),
};
