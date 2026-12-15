/**
 * One log line for a failure the server answers with "not available" (503), so the cause is
 * seen: the error's kind and its database code (e.g. 55P03 a lock wait, 57014 a cancelled
 * statement), and the fixed text of the database client's own faults (a full pool, a dropped
 * connection). Never the message of anything else, which may carry values or addresses.
 */
const clientFaults =
  /^(timeout exceeded when trying to connect|Connection terminated( unexpectedly)?|Query read timeout|Connection terminated due to connection timeout|Cannot use a pool after calling end on the pool)$/;

export function unavailableCause(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const code = (error as { code?: unknown }).code;
  return [
    error.name,
    typeof code === "string" && /^[A-Za-z0-9_]{1,40}$/.test(code) ? code : "",
    clientFaults.test(error.message) ? error.message : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function logUnavailable(where: string, error: unknown): void {
  console.error(`${where} unavailable: ${unavailableCause(error)}`);
}
