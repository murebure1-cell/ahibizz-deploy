import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SponsoredBannersAdmin } from "../../../../components/admin/SponsoredBannersAdmin";
import { bannerListOf } from "../../../../components/admin/sponsored-lists";
import { sponsoredBannersPath } from "../../../../lib/admin-navigation";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { titled } from "../../../../server/i18n";
import { boundToOperator } from "../../../../server/investment/applications";
import { requireOpen } from "../../../../server/opening-gate";
import {
  getSponsoredAdmin,
  type SponsoredAdminList,
} from "../../../../server/promotions/sponsored-http";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Sponzorisani baneri");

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
 * Banners bought with Ahi credits that wait for the administration: approved, a banner stands on
 * the home page in its city for the days paid, from now; rejected, its credits go back to the
 * owner. The approved and rejected ones are listed too (owner, 2026-12-11), a page at a time.
 * For the administration only: the store asks for the administrator's account itself.
 */
export default async function SponsoredBannersPage({
  searchParams,
}: {
  searchParams: Promise<{ poruka?: string; stanje?: string; stranica?: string }>;
}) {
  await requireOpen();
  const { poruka, stanje, stranica } = await searchParams;
  const state = bannerListOf(stanje);
  const asked = typeof stranica === "string" ? Number(stranica) : 1;
  const page =
    state !== "pending" && Number.isSafeInteger(asked) && asked >= 1 && asked <= 10000
      ? asked - 1
      : 0;
  let data: SponsoredAdminList | null = null;
  try {
    data = (await getSponsoredAdmin()?.list(await headers(), state, page)) ?? null;
  } catch (error) {
    if (error instanceof AccountAccessError && error.status === 401)
      redirect(`/prijava?nastavi=${encodeURIComponent(sponsoredBannersPath)}`);
    if (error instanceof AccountAccessError && error.status === 403) redirect("/nalog");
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
