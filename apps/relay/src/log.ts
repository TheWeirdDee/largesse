/** One JSON line per event. Callers pass codes and ids, never tokens, signatures or keys. */
export function log(event: string, details: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...details }));
}
