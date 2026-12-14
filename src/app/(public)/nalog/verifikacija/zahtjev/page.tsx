import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { VerificationRequest } from "../../../../../components/account/VerificationRequest";
import {
  mayRequestVerification,
  verificationPath,
  verificationRequestPath,
} from "../../../../../lib/profile-verification";
import { getAuthDatabasePool, getAuthService } from "../../../../../server/auth/service";
import { titled } from "../../../../../server/i18n";
import { requireOpen } from "../../../../../server/opening-gate";
import { readVerificationState } from "../../../../../server/profile-verification-state";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Zatraži verifikaciju", {
  robots: { index: false, follow: false },
});

/**
 * The request for profile verification, in steps. A member who has the mark has nothing to send
 * and returns to the state screen; one whose request is waiting reads that it was sent.
 */
export default async function VerificationRequestPage() {
  await requireOpen();
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id)
    redirect(`/prijava?nastavi=${encodeURIComponent(verificationRequestPath)}`);
  const state = pool ? await readVerificationState(pool, session.user.id) : null;
  // A waiting request is the flow's own last screen: the server draws this page again right
  // after the request is stored, and the member reads that it was sent.
  if (!state || (!mayRequestVerification(state) && state.kind !== "waiting"))
    redirect(verificationPath);
  return (
    <VerificationRequest
      actor={session.user.id}
      requestId={randomUUID()}
      email={session.user.email}
      waiting={state.kind === "waiting"}
    />
  );
}
