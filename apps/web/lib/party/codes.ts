import { CODE_LENGTH } from "@largesse/core/wire";

export { CODE_LENGTH };

/** What a person typed, as a code: upper case, without spaces or dashes. */
export const cleanCode = (typed: string) =>
  typed
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, CODE_LENGTH);
