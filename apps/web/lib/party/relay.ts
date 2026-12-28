import type {
  AccountReply,
  ApiError,
  BudgetReply,
  JoinBody,
  NewPartyBody,
  PasskeyBody,
  PlaceBody,
  PlaceNews,
  SignedTotals,
  SponsoredBudgetBody,
  SponsorReply,
} from "@largesse/core/wire";

export const RELAY_URL = process.env.NEXT_PUBLIC_RELAY_URL ?? "http://localhost:8787";
/** Creating a party waits for a transaction, so this is longer than one ledger by a wide margin. */
const TIMEOUT_MS = 90_000;

/** The party server said no, or couldn't be reached at all. */
export class RelayError extends Error {
  override readonly name = "RelayError";
  constructor(
    readonly reason: ApiError | "unreachable",
    /** Seconds until it's worth asking again, when the server said. */
    readonly wait: number | null = null,
  ) {
    super(reason);
  }
}

async function call<T>(path: string, body?: object, token?: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(RELAY_URL + path, {
      method: body ? "POST" : "GET",
      headers: {
        ...(body ? { "content-type": "application/json" } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new RelayError("unreachable");
  }
  const reply = await response.json().catch(() => null);
  if (!response.ok) {
    const wait = response.headers.get("retry-after");
    throw new RelayError(reply?.error ?? "unreachable", wait === null ? null : Number(wait));
  }
  return reply;
}

export type HostAction = "pause" | "resume" | "end" | "retry";

export const relay = {
  createParty: (party: NewPartyBody) => call<{ code: string }>("/parties", party),
  startDemo: (token: string) => call<{ code: string }>("/demo", { token }),
  fundDemoGuest: (code: string, commitmentKey: string) =>
    call<BudgetReply>(`/parties/${code}/demo-budget`, { commitmentKey }),
  reserve: (code: string, place: PlaceBody) => call(`/parties/${code}/places`, place),
  placeNews: (code: string, channel: string, news: PlaceNews) =>
    call(`/parties/${code}/places/${channel}`, news),
  join: (code: string, guest: JoinBody) => call<{ id: string }>(`/parties/${code}/guests`, guest),
  act: (code: string, token: string, action: HostAction) =>
    call(`/parties/${code}`, { do: action }, token),
  setHidden: (code: string, token: string, guest: string, hidden: boolean) =>
    call(`/parties/${code}/guests/${guest}`, { hidden }, token),
  signedTotals: (code: string, token: string) =>
    call<SignedTotals>(`/parties/${code}/totals`, undefined, token),
  account: (address: string) => call<AccountReply>(`/accounts/${address}`),
  /** Opens the account on testnet, or gives it lumens for its fees. */
  openAccount: (address: string) => call<AccountReply>(`/accounts/${address}/open`, {}),
  /** Gives an account that can hold them test dollars. */
  setUpWallet: (address: string) => call<AccountReply>(`/accounts/${address}/dollars`, {}),
  /** Which of our accounts will open the next passkey's account. */
  passkeySponsor: () => call<SponsorReply>("/passkeys/sponsor"),
  openPasskey: (passkey: PasskeyBody) => call<AccountReply>("/passkeys", passkey),
  /** Pays the fee for a budget that a passkey approved. */
  openBudget: (code: string, budget: SponsoredBudgetBody) =>
    call<BudgetReply>(`/parties/${code}/budgets`, budget),
  liveUrl: (code: string) => `${RELAY_URL.replace(/^http/, "ws")}/parties/${code}/live`,
};

/** 32 random bytes in hex. Whoever holds a party's token is its host. */
export const newToken = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
