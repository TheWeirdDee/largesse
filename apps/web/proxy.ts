import { type NextRequest, NextResponse } from "next/server";
import { RELAY_URL } from "./lib/party/relay";
import { policyFor } from "./lib/policy";

const NAME = "Content-Security-Policy";

/** Gives every page a policy with a number nobody can guess. Next.js puts it on its own scripts. */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = policyFor(nonce, RELAY_URL, process.env.NODE_ENV === "development");
  const headers = new Headers(request.headers);
  headers.set(NAME, policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set(NAME, policy);
  return response;
}

/** Pages only. Pictures, sounds and scripts are the same for everybody and are kept by browsers. */
export const config = {
  matcher: [{ source: "/((?!_next/static|_next/image|.*\\.[a-z0-9]+$).*)" }],
};
