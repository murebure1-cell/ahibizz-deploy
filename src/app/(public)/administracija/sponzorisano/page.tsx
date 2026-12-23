import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SponsoredBannersAdmin } from "../../../../components/admin/SponsoredBannersAdmin";
import { sponsoredBannersPath } from "../../../../lib/admin-navigation";
import { type ActivePlace, readActivePlaces } from "../../../../server/admin/places";
import { sendAway } from "../../../../server/administrator";
import { AccountAccessError, getAccountService } from "../../../../server/auth/accounts";
import { boundToOperator } from "../../../../server/investment/applications";
import { requireOpen } from "../../../../server/opening-gate";
import type { PendingBanner } from "../../../../server/promotions/sponsored";
import { getSponsoredAdmin } from "../../../../server/promotions/sponsored-http";
import { logUnavailable } from "../../../../server/system-log";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plaćena mjesta" };

async function decide(form: FormData, approve: boolean) {
  let notice = approve ? "odobreno" : "odbijeno";
  try {
    const admin = getSponsoredAdmin();
    if (!admin) throw new AccountAccessError(503, "UNAVAILABLE");
    await admin.decide(
      boundToOperator(await headers(), form.get("operator")),
      form.get("id"),
      approve,
    );
  } catch (error) {
    notice =
      error instanceof AccountAccessError && error.code === "PLACE_TAKEN" ? "zauzeto" : "provjeri";
  }
  // The home reads the banner on every render; any rendered copy is refreshed.
  revalidatePath("/pocetna");
  revalidatePath("/");
  redirect(`${sponsoredBannersPath}?poruka=${notice}`);
}
async function approve(form: FormData) {
  "use server";
  await decide(form, true);
}
async function reject(form: FormData) {
  "use server";
  await decide(form, false);
}

/**
 * "Plaćena mjesta": banners bought with Ahi credits that wait for a decision (approved, a banner
 * stands for the days paid, from now; rejected, its credits go back), and every place that
 * stands now. Both reads ask for the administrator's account themselves.
 */
export default async function PaidPlacesPage({
  searchParams,
}: {
  searchParams: Promise<{ poruka?: string }>;
}) {
  await requireOpen();
  const { poruka } = await searchParams;
  const admin = getSponsoredAdmin(),
    service = getAccountService();
  let data: { operatorId: string; banners: PendingBanner[]; places: ActivePlace[] } | null = null;
  if (admin && service)
    try {
      const given = await headers();
      const places = await service.adminRead(given, readActivePlaces, false);
      data = { ...(await admin.list(given)), places };
    } catch (error) {
      sendAway(error, sponsoredBannersPath);
      logUnavailable("Paid places", error);
    }
  return (
    <SponsoredBannersAdmin
      data={data}
      notice={typeof poruka === "string" ? poruka : null}
      approve={approve}
      reject={reject}
    />
  );
}
