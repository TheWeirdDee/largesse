import { useSyncExternalStore } from "react";

const never = () => () => {};

/** The address this page was opened at, or an empty string while rendering on the server. */
export const useOrigin = () =>
  useSyncExternalStore(
    never,
    () => window.location.origin,
    () => "",
  );
