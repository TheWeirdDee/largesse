import { dollars } from "@largesse/core/money";
import type { ClientMessage, ServerMessage } from "@largesse/core/wire";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Denomination } from "@/lib/notes";
import { type Marks, Sprayer, type Unsent, undelivered } from "./sprayer";

const usd = (amount: number) => String(dollars(BigInt(amount)));

/** The relay's rule for accepting totals, reached over a line that can be cut or lose replies. */
function setup(deposit = 100) {
  const line = { up: true, deaf: false, paused: false, refuse: null as string | null };
  const server = { accepted: 0n, heard: [] as string[] };
  let saved: { accepted: bigint; unsent: Unsent[]; marks?: Marks } = { accepted: 0n, unsent: [] };
  const replies: ServerMessage[] = [];

  const receive = ({ channel, note, total }: Extract<ClientMessage, { t: "spray" }>) => {
    server.heard.push(total);
    const accepted = String(server.accepted);
    if (line.refuse) {
      const reason = line.refuse as "slow";
      line.refuse = null;
      return replies.push({ t: "refused", channel, total, reason, accepted });
    }
    if (line.paused) {
      return replies.push({ t: "refused", channel, total, reason: "paused", accepted });
    }
    if (BigInt(total) > server.accepted) {
      if (BigInt(total) !== server.accepted + dollars(BigInt(note))) {
        return replies.push({ t: "refused", channel, total, reason: "base", accepted });
      }
      server.accepted = BigInt(total);
    }
    return line.deaf ? 0 : replies.push({ t: "ack", channel, total });
  };

  const signed: bigint[] = [];
  const make = (accepted = 0n, unsent: Unsent[] = [], marks?: Marks) =>
    new Sprayer({
      ...(marks ? { marks } : {}),
      channel: "C",
      deposit: dollars(BigInt(deposit)),
      accepted,
      unsent,
      sign: (total) => {
        signed.push(total);
        return `signed ${total}`;
      },
      send: (message) => {
        if (!line.up) return false;
        if (message.t === "spray") receive(message);
        return true;
      },
      save: (at, notes, marks) => {
        saved = { accepted: at, unsent: structuredClone(notes), marks };
      },
    });
  const phone = make();
  const deliver = (to = phone) => {
    while (replies.length > 0) {
      const next = replies.shift();
      if (next) to.hear(next);
    }
  };
  const flick = (...notes: Denomination[]) => notes.map((note) => phone.flick(note));
  return { line, server, phone, deliver, flick, make, signed, saved: () => saved };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("spraying", () => {
  it("counts a note as sprayed only once it is accepted", () => {
    const { phone, flick, deliver } = setup();
    flick(5, 20);
    expect(phone.getState()).toEqual({ accepted: 0n, pending: dollars(25n), status: "sending" });
    deliver();
    expect(phone.getState()).toEqual({ accepted: dollars(25n), pending: 0n, status: "landed" });
  });

  it("won't promise more than the budget, counting notes on their way", () => {
    const { flick } = setup(26);
    expect(flick(20, 5, 5, 1)).toEqual([true, true, false, true]);
  });

  it("keeps notes thrown offline and sends them in order afterwards", () => {
    const { line, phone, server, flick, deliver } = setup();
    line.up = false;
    flick(5, 1, 20);
    expect(phone.getState()).toMatchObject({ pending: dollars(26n), status: "waiting" });
    line.up = true;
    phone.resume(0n);
    deliver();
    expect(server.heard).toEqual([usd(5), usd(6), usd(26)]);
    expect(phone.getState()).toMatchObject({ accepted: dollars(26n), pending: 0n });
  });

  it("doesn't pay twice when only the replies were lost", () => {
    const { line, phone, server, flick, deliver } = setup();
    line.deaf = true;
    flick(5, 20);
    phone.offline();
    line.deaf = false;
    phone.resume(server.accepted);
    deliver();
    expect(server.accepted).toBe(dollars(25n));
    expect(phone.getState()).toMatchObject({ accepted: dollars(25n), pending: 0n });
  });

  it("carries on after a refresh with notes still waiting", () => {
    const { line, server, flick, deliver, make, saved } = setup();
    flick(5);
    line.up = false;
    flick(20);
    line.up = true;
    const { accepted, unsent } = saved();
    const reopened = make(accepted, unsent);
    reopened.resume(server.accepted);
    deliver(reopened);
    expect(server.accepted).toBe(dollars(25n));
  });
});

describe("when the server disagrees", () => {
  it("signs waiting notes again on top of the server's total", () => {
    const { line, phone, server, flick, deliver } = setup();
    line.up = false;
    flick(5, 20);
    // Another device of the same guest got a note in first.
    server.accepted = dollars(1n);
    line.up = true;
    phone.resume(server.accepted);
    deliver();
    expect(server.heard).toEqual([usd(6), usd(26)]);
  });

  it("slows down and still lands every note when told to", () => {
    const { line, phone, server, flick, deliver } = setup();
    line.refuse = "slow";
    flick(5, 1, 20);
    deliver();
    expect(server.accepted).toBe(0n);
    vi.runAllTimers();
    deliver();
    expect(server.accepted).toBe(dollars(26n));
    expect(phone.getState()).toMatchObject({ pending: 0n, status: "landed" });
  });

  it("hands in a long night of offline notes a few at a time", () => {
    const { line, phone, server, make, saved } = setup(1000);
    line.up = false;
    for (let i = 0; i < 300; i++) phone.flick(1);
    line.up = true;
    let [onTheWay, most] = [0, 0];
    const { accepted, unsent } = saved();
    const reopened = make(accepted, unsent);
    reopened.resume(0n);
    most = server.heard.length;
    expect(most).toBe(20);
    while (server.heard.length > onTheWay) {
      onTheWay = server.heard.length;
      const total = server.heard[onTheWay - 1] ?? "0";
      reopened.hear({ t: "ack", channel: "C", total });
    }
    expect(server.accepted).toBe(dollars(300n));
    expect(server.heard).toHaveLength(300);
    expect(reopened.getState()).toMatchObject({ pending: 0n, status: "landed" });
  });

  it("gives refused notes back instead of counting them", () => {
    const { line, phone, flick, deliver } = setup();
    flick(5);
    deliver();
    line.refuse = "signature";
    flick(20, 20);
    deliver();
    expect(phone.getState()).toEqual({ accepted: dollars(5n), pending: 0n, status: "refused" });
    vi.runAllTimers();
    expect(phone.getState().pending).toBe(0n);
  });

  it("drops waiting notes the budget no longer covers", () => {
    const { line, phone, server, flick, deliver } = setup(25);
    line.up = false;
    flick(5, 20);
    server.accepted = dollars(5n);
    line.up = true;
    phone.resume(server.accepted);
    server.accepted = dollars(20n);
    phone.resume(server.accepted);
    deliver();
    expect(server.accepted <= dollars(25n)).toBe(true);
    expect(phone.getState().pending).toBe(0n);
  });
});

describe("when the host pauses or ends the party", () => {
  it("keeps notes thrown just before a pause and lands them after it", () => {
    const { line, phone, server, flick, deliver } = setup();
    line.paused = true;
    flick(5, 20);
    deliver();
    expect(phone.getState()).toEqual({ accepted: 0n, pending: dollars(25n), status: "held" });
    line.paused = false;
    phone.release();
    deliver();
    expect(server.accepted).toBe(dollars(25n));
    expect(phone.getState()).toMatchObject({ pending: 0n, status: "landed" });
  });

  it("doesn't send notes thrown offline into a paused party", () => {
    const { line, phone, server, flick, deliver } = setup();
    line.up = false;
    flick(5, 1);
    line.up = true;
    line.paused = true;
    phone.resume(0n, false);
    expect(server.heard).toEqual([]);
    expect(phone.getState()).toMatchObject({ pending: dollars(6n), status: "held" });
    line.paused = false;
    phone.release();
    deliver();
    expect(server.heard).toEqual([usd(5), usd(6)]);
  });

  it("remembers what didn't reach a party that ended meanwhile", () => {
    const { line, phone, server, flick, saved } = setup();
    line.deaf = true;
    flick(5);
    line.up = false;
    flick(20, 1);
    // The $5 arrived and only its reply was lost. The party ended before the rest could go.
    line.up = true;
    phone.resume(server.accepted, false);
    expect(server.heard).toEqual([usd(5)]);
    expect(undelivered(saved().unsent, server.accepted)).toBe(dollars(21n));
    expect(undelivered(saved().unsent, dollars(26n))).toBe(0n);
  });

  it("remembers a note that arrived a moment too late", () => {
    const { line, phone, flick, deliver, saved } = setup();
    line.refuse = "over";
    flick(20);
    deliver();
    expect(phone.getState().accepted).toBe(0n);
    expect(undelivered(saved().unsent, 0n)).toBe(dollars(20n));
  });
});

describe("a server that claims more than was signed", () => {
  const claims = {
    "when the phone connects": (phone: Sprayer) => phone.resume(dollars(60n)),
    "in the reply to a note": (phone: Sprayer) =>
      phone.hear({ t: "ack", channel: "C", total: usd(60) }),
    "in a refusal": (phone: Sprayer) => {
      phone.hear({ t: "refused", channel: "C", total: usd(5), reason: "base", accepted: usd(60) });
      vi.runAllTimers();
    },
    "in a final refusal": (phone: Sprayer) =>
      phone.hear({
        t: "refused",
        channel: "C",
        total: usd(5),
        reason: "budget",
        accepted: usd(60),
      }),
  };

  it.each(Object.entries(claims))("gets nothing signed on top of it %s", (_, claim) => {
    const { phone, flick, signed } = setup();
    flick(5);
    claim(phone);
    expect(phone.getState().status).toBe("disputed");
    expect(flick(1)).toEqual([false]);
    expect(signed).toEqual([dollars(5n)]);
  });

  it("still can't after a refresh, and the phone goes on once the server is right again", () => {
    const { phone, flick, deliver, make, saved, signed } = setup();
    flick(5, 20);
    deliver();
    const { accepted, unsent, marks } = saved();
    const again = make(accepted, unsent, marks);
    again.resume(dollars(26n));
    expect(again.flick(1)).toBe(false);
    again.resume(dollars(25n));
    expect(again.flick(1)).toBe(true);
    expect(Math.max(...signed.map(Number))).toBe(Number(dollars(26n)));
    expect(phone.getState().accepted).toBe(dollars(25n));
  });

  it("has to show the phone's own signature for notes the phone forgot", () => {
    const { phone, flick } = setup();
    flick(5);
    phone.resume(dollars(25n));
    phone.hear({ t: "seated", channel: "C", total: usd(25), signature: "made up" });
    expect(flick(1)).toEqual([false]);
    phone.hear({ t: "seated", channel: "C", total: usd(25), signature: `signed ${usd(25)}` });
    expect(phone.getState().accepted).toBe(dollars(25n));
    expect(flick(1)).toEqual([true]);
  });

  it("can't make the phone forget what it acknowledged by claiming less", () => {
    const { phone, flick, deliver, saved } = setup();
    flick(20);
    deliver();
    phone.resume(dollars(5n));
    flick(1);
    expect(saved()).toMatchObject({
      accepted: dollars(5n),
      marks: { signed: dollars(20n), acknowledged: dollars(20n) },
    });
  });
});
