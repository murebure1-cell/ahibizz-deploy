import { channel } from "node:diagnostics_channel";
import type { IncomingMessage, ServerResponse } from "node:http";
import { socialPostsOffered } from "../lib/social-posts";
import { placeOf, type Watched } from "../lib/system-watch";
import { accountTransaction, createAccountAccess } from "./auth/accounts";
import { readAuthConfiguration } from "./auth/config";
import { getAuthDatabasePool, getAuthService } from "./auth/service";
import { billingConfiguration } from "./billing/config";
import {
  failed,
  readFaults,
  recordFailedAnswer,
  recordFault,
  tellProblems,
  unavailableCause,
  watchedNow,
  worked,
  writeFaults,
} from "./system-log";

/**
 * The site as a visitor sees it, through its public address: DNS, the certificate and the guard in
 * front of the server are on that way, and none of them shows from inside. Some networks do not
 * let a server reach its own address, so a failure counts only once this has worked.
 */
let reachable = false;
async function checkAddress(baseURL: string) {
  let fault = "";
  try {
    const answer = await fetch(new URL("/api/health/ready", baseURL), {
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    await answer.body?.cancel();
    if (!answer.ok) fault = `HTTP ${answer.status}`;
  } catch (error) {
    fault = unavailableCause(error);
  }
  if (!fault) {
    reachable = true;
    worked("address");
  } else if (reachable) failed("address", fault);
}

/** Jobs the configuration keeps switched off: they never run, and their silence is no fault. */
export function switchedOff(): Watched[] {
  const off: Watched[] = socialPostsOffered ? [] : ["social-posts"];
  if (!billingConfiguration())
    off.push("billing-events", "billing-sweep", "billing-reminders", "sponsored-mail");
  return off;
}

/** What "Stanje sistema" shows; the administration alone may read it. */
export async function readSystemStatus(headers: Headers) {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  if (!auth || !pool) return null;
  const access = createAccountAccess(auth);
  const current = await access.session(headers);
  return accountTransaction(pool, async (client) => {
    await access.authority(client, current, true, "read");
    return { ...watchedNow(), off: switchedOff(), faults: await readFaults(client) };
  });
}
export type SystemStatus = NonNullable<Awaited<ReturnType<typeof readSystemStatus>>>;

const runtime = globalThis as typeof globalThis & {
  __ahiSystemWatch?: ReturnType<typeof setInterval>;
};
/**
 * Watches the server from inside: every answer with a status of 500 or more, faults nobody caught,
 * and once a minute what the jobs said (system-log.ts). A server that is down, or without its
 * database, cannot tell anyone; that needs an eye outside it (docs/handover/OPERACIJE.md).
 */
export function startSystemWatch() {
  if (runtime.__ahiSystemWatch || !readAuthConfiguration()) return;
  channel("http.server.response.finish").subscribe((message) => {
    const { request, response } = message as { request: IncomingMessage; response: ServerResponse };
    if (response.statusCode >= 500)
      recordFailedAnswer(`${request.method} ${placeOf(request.url ?? "/")}`, response.statusCode);
  });
  // Next logs both and lets the server go on; here they are only counted.
  process.on("unhandledRejection", (error) =>
    recordFault("server", "unhandledRejection", unavailableCause(error)),
  );
  process.on("uncaughtExceptionMonitor", (error) =>
    recordFault("server", "uncaughtException", unavailableCause(error)),
  );
  let minutes = 0;
  runtime.__ahiSystemWatch = setInterval(async () => {
    const pool = getAuthDatabasePool(),
      config = readAuthConfiguration();
    if (!pool || !config) return;
    if (minutes++ % 5 === 0) await checkAddress(config.baseURL);
    try {
      await writeFaults(pool);
      await tellProblems(pool, watchedNow().problems);
    } catch (error) {
      console.error(`System log unavailable: ${unavailableCause(error)}`);
    }
  }, 60_000);
  runtime.__ahiSystemWatch.unref();
}
