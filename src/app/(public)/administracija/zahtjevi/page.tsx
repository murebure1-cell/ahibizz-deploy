import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import admin from "../../../../components/admin/admin-screens.module.css";
import { ProfileVerification } from "../../../../components/admin/ProfileVerification";
import styles from "../../../../components/support/resources.module.css";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { adminSectionPath } from "../../../../lib/admin-navigation";
import { helpTicketLabel } from "../../../../lib/help-center";
import { warningRedirectPath } from "../../../../lib/moderation";
import { reelPath } from "../../../../lib/reel-navigation";
import { supportCaseTitle } from "../../../../lib/support-requests";
import { getAccountErasure } from "../../../../server/account-erasure";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getTranslator } from "../../../../server/i18n";
import { getJobsService } from "../../../../server/jobs-http";
import { requireOpen } from "../../../../server/opening-gate";
import { getPartnershipsService } from "../../../../server/partnerships-http";
import { getReelCommentService } from "../../../../server/reels/comments";
import { getSupportRequests, type OpenSupportRequest } from "../../../../server/support-requests";
import { resolveSupportRequest } from "../../../../server/support-resolution";

export const dynamic = "force-dynamic";
export const metadata = { title: "Zahtjevi i prijave" };
const route = "/administracija/zahtjevi";
const erasureStatuses: Record<string, string> = {
  potvrda: "Email za potvrdu mora odgovarati nalogu iz zahtjeva.",
  zasticen: "Brisanje administratorskog naloga treba obraditi kroz podršku.",
  termini: "Nalog ima buduće aktivne termine. Prvo dogovori njihovu obradu s učesnicima.",
  djelatnosti: "Prvo prenesi ili ukloni djelatnosti koje su još vezane za ovaj nalog.",
  zahtjev: "Zahtjev više nije otvoren. Provjeri red zahtjeva.",
  naplata: "Nalog ima uključenu naplatu. Prvo otkaži pretplatu u Dodo panelu.",
};
const erasureErrorStatus: Record<string, string> = {
  INVALID_ERASURE_CONFIRMATION: "potvrda",
  ERASURE_PROTECTED_ACCOUNT: "zasticen",
  ERASURE_BOOKING_PENDING: "termini",
  ERASURE_BUSINESS_PENDING: "djelatnosti",
  ERASURE_REQUEST_CHANGED: "zahtjev",
  SUBSCRIPTION_ACTIVE: "naplata",
};

async function closeReport(form: FormData) {
  "use server";
  try {
    await resolveSupportRequest(
      getSupportRequests(),
      await headers(),
      form.get("operator"),
      form.get("id"),
    );
  } catch {
    redirect(`${route}?status=provjeri`);
  }
  revalidatePath(route);
  redirect(route);
}

/** "Sakrij oglas" on a reported job ad: out of every public list, never deleted (migration 0112). */
async function hideJobAd(form: FormData) {
  "use server";
  const operatorId = form.get("operator");
  const service = getJobsService();
  if (!service || typeof operatorId !== "string" || !operatorId)
    redirect(`${route}?status=provjeri`);
  const requestHeaders = new Headers(await headers());
  requestHeaders.set("X-AhiBizz-Account-ID", operatorId);
  try {
    await service.adminHide(requestHeaders, { action: "hide", adId: form.get("ad") });
  } catch {
    redirect(`${route}?status=provjeri`);
  }
  revalidatePath(route);
  redirect(route);
}

/** "Sakrij ocjenu" on a reported partner rating: it stops showing and counting, never deleted (0113). */
async function hidePartnerRating(form: FormData) {
  "use server";
  const operatorId = form.get("operator");
  const service = getPartnershipsService();
  if (!service || typeof operatorId !== "string" || !operatorId)
    redirect(`${route}?status=provjeri`);
  const requestHeaders = new Headers(await headers());
  requestHeaders.set("X-AhiBizz-Account-ID", operatorId);
  try {
    await service.adminHide(requestHeaders, {
      action: "hide",
      partnershipId: form.get("partnership"),
      raterBusinessId: form.get("rater"),
    });
  } catch {
    redirect(`${route}?status=provjeri`);
  }
  revalidatePath(route);
  redirect(route);
}

/** "Ukloni komentar" on a reported Reel comment: the row is deleted (migration 0122). */
async function removeReelComment(form: FormData) {
  "use server";
  const operatorId = form.get("operator");
  const reel = form.get("reel");
  const comment = form.get("comment");
  if (
    typeof operatorId !== "string" ||
    !operatorId ||
    typeof reel !== "string" ||
    typeof comment !== "string"
  )
    redirect(`${route}?status=provjeri`);
  const requestHeaders = new Headers(await headers());
  requestHeaders.set("X-AhiBizz-Account-ID", operatorId);
  try {
    await getReelCommentService().remove(requestHeaders, reel, comment);
  } catch {
    redirect(`${route}?status=provjeri`);
  }
  revalidatePath(route);
  redirect(route);
}

async function eraseAccount(form: FormData) {
  "use server";
  const erase = getAccountErasure();
  const operatorId = form.get("operator");
  if (!erase || typeof operatorId !== "string" || !operatorId) redirect(`${route}?status=provjeri`);
  const requestHeaders = new Headers(await headers());
  requestHeaders.set("X-AhiBizz-Account-ID", operatorId);
  try {
    await erase(requestHeaders, form.get("request"), form.get("confirmation"));
  } catch (error) {
    const status = error instanceof AccountAccessError ? erasureErrorStatus[error.code] : undefined;
    redirect(`${route}?status=${status ?? "provjeri"}`);
  }
  revalidatePath(route);
  redirect(`${route}?status=obrisan`);
}

export default async function SupportQueue({
  searchParams,
}: {
  searchParams: Promise<{ strana?: string; status?: string }>;
}) {
  await requireOpen();
  const [params, t] = await Promise.all([searchParams, getTranslator()]);
  const index = /^\d{1,5}$/.test(params.strana ?? "") ? Math.max(0, Number(params.strana) - 1) : 0;
  const service = getSupportRequests();
  let data: { requests: OpenSupportRequest[]; more: boolean; operatorId: string } | undefined;
  try {
    data = await service?.pending(await headers(), index);
  } catch (error) {
    if (error instanceof AccountAccessError && error.status === 401)
      redirect("/prijava?nastavi=%2Fadministracija%2Fzahtjevi");
    if (error instanceof AccountAccessError && error.status === 403) redirect("/nalog");
  }
  const erasureStatus =
    params.status &&
    Object.hasOwn(erasureStatuses, params.status) &&
    erasureStatuses[params.status];
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title="Zahtjevi i prijave"
        backHref={adminSectionPath("rules")}
        backLabel={t("Prijave i pravila")}
      />
      {params.status === "provjeri" && (
        <p className={admin.notice} role="alert">
          Provjeri status prijave prije ponovnog pokušaja.
        </p>
      )}
      {erasureStatus && (
        <p className={admin.notice} role="alert">
          {erasureStatus}
        </p>
      )}
      {params.status === "obrisan" && data && (
        <p className={admin.notice} role="status">
          Zahtjev za brisanje je obrađen.
        </p>
      )}
      {!data ? (
        <p className={admin.notice} role="alert">
          Zahtjevi trenutno nisu dostupni.
        </p>
      ) : (
        <div className={admin.items}>
          {!data.requests.length && (
            <p className={admin.item}>Nema otvorenih zahtjeva na ovoj stranici.</p>
          )}
          {data.requests.map((item) => (
            <article key={item.id} className={admin.item}>
              <h2>{supportCaseTitle(item.subject, item.name)}</h2>
              <p>
                {item.name} · {item.email}
              </p>
              {item.subject === "deletion" ? (
                <details>
                  <summary>Obradi zahtjev za brisanje</summary>
                  <p>
                    Provjeri vlasništvo naloga. Obrada trajno uklanja pristup i lične podatke.
                    Evidencija potvrđenih uplata i obrada zahtjeva se čuvaju.
                  </p>
                  <form action={eraseAccount} className={styles.form}>
                    <input type="hidden" name="operator" value={data.operatorId} />
                    <input type="hidden" name="request" value={item.id} />
                    <label>
                      Upiši email naloga
                      <input
                        name="confirmation"
                        type="email"
                        autoComplete="off"
                        maxLength={254}
                        required
                      />
                    </label>
                    <button className="button button-primary" type="submit">
                      Trajno obriši nalog
                    </button>
                  </form>
                </details>
              ) : (
                <>
                  <p>
                    {item.subject === "help"
                      ? helpTicketLabel(item.reference)
                      : item.warning
                        ? `${item.warning.title} · ${t("Opomena {count} od 3", { count: item.warning.sequence })}`
                        : item.review
                          ? `${item.review.title} · ${item.review.rating}★`
                          : item.job
                            ? item.job.title
                            : item.partnerRating
                              ? item.partnerRating.title
                              : item.reelComment
                                ? item.reelComment.title
                                : item.reference}
                  </p>
                  {item.review && <blockquote dir="auto">{item.review.text}</blockquote>}
                  {item.job?.text && <blockquote dir="auto">{item.job.text}</blockquote>}
                  {item.partnerRating?.text && (
                    <blockquote dir="auto">{item.partnerRating.text}</blockquote>
                  )}
                  {item.reelComment && <blockquote dir="auto">{item.reelComment.text}</blockquote>}
                  <p>{item.details}</p>
                  {item.subject === "verification" && (
                    // The decision closes this request; "Označi kao obrađeno" leaves her unverified.
                    <ProfileVerification
                      kind="person"
                      id={item.reference}
                      actorId={data.operatorId}
                    />
                  )}
                  {item.review && (
                    <Link href={`/djelatnosti/${item.review.businessId}`}>
                      Otvori djelatnost s recenzijom
                    </Link>
                  )}
                  {item.subject === "reel" && (
                    <Link href={reelPath(item.reference)}>Otvori prijavljeni Reel</Link>
                  )}
                  {item.subject === "warning" && (
                    <Link href={warningRedirectPath(item.reference)}>
                      {t("Otvori opomene djelatnosti")}
                    </Link>
                  )}
                  {item.subject === "help" && (
                    <a
                      href={`mailto:${encodeURIComponent(item.email).replace("%40", "@")}?subject=Zahtjev%20AhiBizz`}
                    >
                      Odgovori emailom
                    </a>
                  )}
                  {item.job?.adId &&
                    (item.job.hidden ? (
                      <p>Oglas je sakriven.</p>
                    ) : (
                      <form action={hideJobAd}>
                        <input type="hidden" name="operator" value={data.operatorId} />
                        <input type="hidden" name="ad" value={item.job.adId} />
                        <button className="button" type="submit">
                          Sakrij oglas
                        </button>
                      </form>
                    ))}
                  {item.partnerRating &&
                    (item.partnerRating.hidden ? (
                      <p>Ocjena je sakrivena.</p>
                    ) : (
                      <form action={hidePartnerRating}>
                        <input type="hidden" name="operator" value={data.operatorId} />
                        <input
                          type="hidden"
                          name="partnership"
                          value={item.partnerRating.partnershipId}
                        />
                        <input
                          type="hidden"
                          name="rater"
                          value={item.partnerRating.raterBusinessId}
                        />
                        <button className="button" type="submit">
                          Sakrij ocjenu
                        </button>
                      </form>
                    ))}
                  {item.subject === "reel_comment" &&
                    (item.reelComment ? (
                      <form action={removeReelComment}>
                        <input type="hidden" name="operator" value={data.operatorId} />
                        <input type="hidden" name="reel" value={item.reelComment.reelId} />
                        <input type="hidden" name="comment" value={item.reelComment.commentId} />
                        <button className="button" type="submit">
                          Ukloni komentar
                        </button>
                      </form>
                    ) : (
                      <p>Komentar je uklonjen.</p>
                    ))}
                  <form action={closeReport}>
                    <input type="hidden" name="operator" value={data.operatorId} />
                    <input type="hidden" name="id" value={item.id} />
                    <button className="button button-primary" type="submit">
                      Označi kao obrađeno
                    </button>
                  </form>
                </>
              )}
            </article>
          ))}
          {(index > 0 || data.more) && (
            <nav className={admin.pager} aria-label="Stranice zahtjeva">
              {index > 0 && <Link href={`${route}?strana=${index}`}>Prethodna</Link>}{" "}
              {data.more && <Link href={`${route}?strana=${index + 2}`}>Sljedeća</Link>}
            </nav>
          )}
        </div>
      )}
    </main>
  );
}
