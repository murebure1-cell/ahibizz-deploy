"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { reportPath, reportsPath } from "../../lib/admin-navigation";
import { supportAnswerLimit } from "../../lib/support-requests";
import { getAccountErasure } from "../../server/account-erasure";
import { AccountAccessError } from "../../server/auth/accounts";
import { getJobsService } from "../../server/jobs-http";
import { getPartnershipsService } from "../../server/partnerships-http";
import { getReelCommentService } from "../../server/reels/comments";
import { getSupportRequests } from "../../server/support-requests";
import { resolveSupportRequest } from "../../server/support-resolution";

/** The request's headers, bound to the operator who saw the form. */
async function bound(form: FormData): Promise<Headers> {
  const operator = form.get("operator");
  if (typeof operator !== "string" || !operator)
    throw new AccountAccessError(401, "ACCOUNT_IDENTITY_CHANGED");
  const requestHeaders = new Headers(await headers());
  requestHeaders.set("X-AhiBizz-Account-ID", operator);
  return requestHeaders;
}

const erasureProblems: Record<string, string> = {
  INVALID_ERASURE_CONFIRMATION: "potvrda",
  ERASURE_PROTECTED_ACCOUNT: "zasticen",
  ERASURE_BOOKING_PENDING: "termini",
  ERASURE_BUSINESS_PENDING: "djelatnosti",
  ERASURE_REQUEST_CHANGED: "zahtjev",
  SUBSCRIPTION_ACTIVE: "naplata",
};
/**
 * Runs one decision and shows the queue again with a word about it (the page's `status`): what
 * comes next when the case is closed, the same case when it is not or the decision failed.
 */
async function decide(form: FormData, run: () => Promise<unknown>, status: string, stays = false) {
  let at = stays;
  let said = status;
  try {
    await run();
  } catch (error) {
    at = true;
    said = (error instanceof AccountAccessError && erasureProblems[error.code]) || "provjeri";
  }
  revalidatePath(reportsPath);
  const id = form.get("id");
  redirect(
    at && typeof id === "string" && id
      ? `${reportPath(id)}&status=${said}`
      : `${reportsPath}?status=${said}`,
  );
}

/** "Zatvori": the request is done, without an answer or a decision of its own. */
export async function closeRequest(form: FormData) {
  await decide(
    form,
    async () =>
      resolveSupportRequest(
        getSupportRequests(),
        await headers(),
        form.get("operator"),
        form.get("id"),
      ),
    "rijeseno",
  );
}

/** "Pošalji i zatvori" on a question; what went wrong comes back, so the typed words stay. */
export async function answerQuestion(_previous: string, form: FormData): Promise<string> {
  try {
    const service = getSupportRequests();
    if (!service) throw new AccountAccessError(503, "SUPPORT_UNAVAILABLE");
    await service.answer(await bound(form), String(form.get("id")), form.get("answer"));
  } catch (error) {
    const status = error instanceof AccountAccessError ? error.status : 500;
    if (status === 400) return `Odgovor može imati najviše ${supportAnswerLimit} znakova.`;
    if (status === 401 || status === 403) return "Nisi više u ovom nalogu. Osvježi stranicu.";
    if (status === 409) return "Ovo pitanje je već zatvoreno. Osvježi stranicu.";
    return "Odgovor nije poslan. Pokušaj ponovo.";
  }
  revalidatePath(reportsPath);
  redirect(`${reportsPath}?status=odgovoreno`);
}

/** "Sakrij oglas" on a reported job ad: out of every public list, never deleted (migration 0112). */
export async function hideJobAd(form: FormData) {
  await decide(
    form,
    async () => {
      const service = getJobsService();
      if (!service) throw new Error("jobs_unavailable");
      await service.adminHide(await bound(form), { action: "hide", adId: form.get("ad") });
    },
    "sakriveno",
    true,
  );
}

/** "Sakrij ocjenu" on a reported partner rating: it stops showing and counting, never deleted (0113). */
export async function hidePartnerRating(form: FormData) {
  await decide(
    form,
    async () => {
      const service = getPartnershipsService();
      if (!service) throw new Error("partnerships_unavailable");
      await service.adminHide(await bound(form), {
        action: "hide",
        partnershipId: form.get("partnership"),
        raterBusinessId: form.get("rater"),
      });
    },
    "sakriveno",
    true,
  );
}

/** "Ukloni komentar" on a reported Reel comment: the row is deleted (migration 0122). */
export async function removeReelComment(form: FormData) {
  await decide(
    form,
    async () =>
      getReelCommentService().remove(
        await bound(form),
        String(form.get("reel")),
        String(form.get("comment")),
      ),
    "uklonjeno",
    true,
  );
}

/** "Trajno obriši nalog": the operator types the account's e-mail; the server checks everything. */
export async function eraseAccount(form: FormData) {
  await decide(
    form,
    async () => {
      const erase = getAccountErasure();
      if (!erase) throw new Error("erasure_unavailable");
      await erase(await bound(form), form.get("id"), form.get("confirmation"));
    },
    "obrisan",
  );
}
