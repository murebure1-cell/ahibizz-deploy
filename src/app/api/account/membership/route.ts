import { AccountAccessError } from "../../../../server/auth/accounts";
import { readOwnMembership } from "../../../../server/membership-record";
import { logUnavailable } from "../../../../server/system-log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: Request) {
  try {
    return reply({ membership: await readOwnMembership(request.headers) });
  } catch (error) {
    if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
    logUnavailable("Membership request", error);
    return reply({ code: "ACCOUNT_UNAVAILABLE" }, 503);
  }
}
