import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import {
  entersBeforeOpening,
  type Opening,
  type OpeningVisitor,
  openingState,
  sentWhileClosed,
} from "../lib/opening";
import { getAuthDatabasePool, getAuthService } from "./auth/service";

/** Whether the app is closed right now; the server setting is read at each request. */
export function currentOpening(): Opening {
  return openingState(process.env.AHIBIZZ_OPENING_AT, Date.now());
}

/**
 * The visitor of this request, read once per request from the session and the account's own
 * row. Whatever cannot be read never counts as the administration: no session is a guest, and
 * a session whose row cannot be read is an ordinary person.
 */
export const openingVisitor = cache(async (): Promise<OpeningVisitor> => {
  let id: string | undefined;
  try {
    const auth = getAuthService();
    const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
    id = session?.user?.id;
  } catch {
    return "guest";
  }
  if (!id) return "guest";
  try {
    const row = await getAuthDatabasePool()?.query<{
      role: string;
      founder: boolean;
      approval: string;
      emailVerified: boolean;
    }>(
      'SELECT role, founder, approval, "emailVerified" FROM auth_user WHERE id = $1 AND erased_at IS NULL LIMIT 1',
      [id],
    );
    return entersBeforeOpening(row?.rows[0] ?? null) ? "administration" : "member";
  } catch {
    return "member";
  }
});

/** Whether the app is closed for this request's visitor. With the app open nothing is read. */
export async function closedToVisitor(): Promise<boolean> {
  return currentOpening().closed && sentWhileClosed("app", await openingVisitor()) !== null;
}

/**
 * The gate of the app's pages while it is closed: everyone but the administration is sent to
 * "Uskoro otvaramo", as a path (see src/proxy.ts for why never a rewrite). It is called in two
 * places, and both are needed:
 *
 * - first thing in every page of the app, the pages under app/(public) and app/(viewer). The
 *   framework draws a layout and its page side by side, so a gate in the layout alone would
 *   still run the page and, for a page asked for as data, send its content beside the redirect;
 * - in the layouts of those two groups, so the app's frame is not drawn either.
 *
 * Those groups must hold no page that stays open: a layout is not run again when a visitor moves
 * between pages under it. tests/opening.test.ts walks the pages and fails on one in the wrong
 * group or without the call. The visitor is read once per request, so the second call costs
 * nothing.
 */
export async function requireOpen(): Promise<void> {
  if (!currentOpening().closed) return;
  const on = sentWhileClosed("app", await openingVisitor());
  if (on) redirect(on);
}
