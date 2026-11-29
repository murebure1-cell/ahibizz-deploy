import { headers } from "next/headers";
import { cache } from "react";
import { getAuthService } from "./auth/service";

/**
 * Whether this request carries a session, read once per request. The front page and the two
 * pages beside it ask this to choose what to show; it guards nothing. A session that cannot be
 * read counts as none.
 */
export const visitorSignedIn = cache(async (): Promise<boolean> => {
  try {
    const auth = getAuthService();
    const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
    return Boolean(session?.user?.id);
  } catch {
    return false;
  }
});
