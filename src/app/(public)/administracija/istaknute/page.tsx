import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { HomeFeaturedAdminScreen } from "../../../../components/admin/HomeFeaturedAdmin";
import {
  type HomeFeaturedAdmin,
  type HomeFeaturedCandidate,
  homeFeaturedNotice,
  homeFeaturedPath,
  readFeaturedBusiness,
  readFeaturedMove,
  readFeaturedQuery,
} from "../../../../lib/home-featured";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getHomeFeaturedStore } from "../../../../server/home-featured";
import { titled } from "../../../../server/i18n";
import { boundToOperator } from "../../../../server/investment/applications";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Istaknute na početnoj");

/** The home page reads the chosen businesses on every render; any rendered copy is refreshed. */
function refreshHome() {
  revalidatePath("/pocetna");
  revalidatePath("/");
}

/** The notice a refused change leaves in the address. */
function refusal(error: unknown) {
  const code = error instanceof AccountAccessError ? error.code : "";
  if (code === "BUSINESS_NOT_FOUND") return "djelatnost";
  if (code === "FEATURED_FULL") return "puno";
  if (code === "FEATURED_DUPLICATE") return "vec";
  return "provjeri";
}

async function add(form: FormData) {
  "use server";
  const business = readFeaturedBusiness(form.get("business"));
  if (!business) redirect(`${homeFeaturedPath}?poruka=djelatnost`);
  try {
    const store = getHomeFeaturedStore();
    if (!store) throw new AccountAccessError(503, "UNAVAILABLE");
    await store.add(boundToOperator(await headers(), form.get("operator")), business);
  } catch (error) {
    redirect(`${homeFeaturedPath}?poruka=${refusal(error)}`);
  }
  refreshHome();
  redirect(`${homeFeaturedPath}?poruka=dodano`);
}

async function move(form: FormData) {
  "use server";
  const direction = readFeaturedMove(form.get("direction"));
  if (!direction) redirect(`${homeFeaturedPath}?poruka=provjeri`);
  try {
    const store = getHomeFeaturedStore();
    if (!store) throw new AccountAccessError(503, "UNAVAILABLE");
    await store.move(
      boundToOperator(await headers(), form.get("operator")),
      form.get("business"),
      direction,
    );
  } catch (error) {
    redirect(`${homeFeaturedPath}?poruka=${refusal(error)}`);
  }
  refreshHome();
  redirect(`${homeFeaturedPath}?poruka=pomjereno`);
}

async function remove(form: FormData) {
  "use server";
  try {
    const store = getHomeFeaturedStore();
    if (!store) throw new AccountAccessError(503, "UNAVAILABLE");
    await store.remove(
      boundToOperator(await headers(), form.get("operator")),
      form.get("business"),
    );
  } catch (error) {
    redirect(`${homeFeaturedPath}?poruka=${refusal(error)}`);
  }
  refreshHome();
  redirect(`${homeFeaturedPath}?poruka=uklonjeno`);
}

/**
 * "Istaknute na početnoj", for the administration only: the store asks for the administrator's
 * account, as the banner page does; the address grants nothing.
 */
export default async function HomeFeaturedPage({
  searchParams,
}: {
  searchParams: Promise<{ trazi?: string; poruka?: string }>;
}) {
  await requireOpen();
  const params = await searchParams;
  let data: { operatorId: string; featured: HomeFeaturedAdmin[] } | null = null;
  let found: HomeFeaturedCandidate[] | null = null;
  const query = readFeaturedQuery(params.trazi);
  try {
    const store = getHomeFeaturedStore();
    const list = await store?.list(await headers());
    data = list ?? null;
    if (store && list && query) found = await store.search(await headers(), query);
  } catch (error) {
    if (error instanceof AccountAccessError && error.status === 401)
      redirect(`/prijava?nastavi=${encodeURIComponent(homeFeaturedPath)}`);
    if (error instanceof AccountAccessError && error.status === 403) redirect("/nalog");
    // Anything else (the database, most likely) is said as unavailable, or as no results.
  }
  return (
    <HomeFeaturedAdminScreen
      data={data}
      query={query ?? ""}
      found={found}
      notice={homeFeaturedNotice(params.poruka)}
      add={add}
      move={move}
      remove={remove}
    />
  );
}
