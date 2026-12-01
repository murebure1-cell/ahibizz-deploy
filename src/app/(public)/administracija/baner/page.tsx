import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { HomeBannerAdminScreen } from "../../../../components/admin/HomeBannerAdmin";
import {
  type HomeBannerAdmin,
  homeBannerFields,
  homeBannerId,
  homeBannerNotice,
  homeBannerPath,
  readHomeBannerInput,
} from "../../../../lib/home-banner";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getHomeBannerStore } from "../../../../server/home-banner";
import { titled } from "../../../../server/i18n";
import { boundToOperator } from "../../../../server/investment/applications";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Reklamni baner");

/** Back to the banner named in the form, or to the list when the form names none. */
const back = (id: unknown) => {
  const found = homeBannerId(id);
  return found ? `${homeBannerPath}?uredi=${found}&` : `${homeBannerPath}?`;
};

/** The home page reads the banner on every render; any rendered copy is refreshed too. */
function refreshHome() {
  revalidatePath("/pocetna");
  revalidatePath("/");
}

const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : undefined);

async function save(form: FormData) {
  "use server";
  const id = form.get("id");
  const read = readHomeBannerInput({
    business: text(form.get("business")),
    url: text(form.get("url")),
    title: text(form.get("title")),
    subtitle: text(form.get("subtitle")),
    ctaLabel: text(form.get("ctaLabel")),
    startsAt: text(form.get("startsAt")),
    endsAt: text(form.get("endsAt")),
    position: text(form.get("position")),
    active: text(form.get("active")),
  });
  if (!read.ok) redirect(`${back(id)}poruka=provjeri&polja=${read.fields.join(",")}`);
  const file = form.get("image");
  let saved: string;
  try {
    const store = getHomeBannerStore();
    if (!store) throw new AccountAccessError(503, "UNAVAILABLE");
    const image =
      file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : null;
    ({ id: saved } = await store.save(boundToOperator(await headers(), form.get("operator")), {
      ...read.value,
      id: homeBannerId(id),
      image,
      dropImage: form.get("dropImage") === "on",
      expectedVersion: homeBannerId(id) ? (text(form.get("version")) ?? null) : null,
    }));
  } catch (error) {
    const code = error instanceof AccountAccessError ? error.code : "";
    const notice =
      code === "BUSINESS_NOT_FOUND"
        ? "djelatnost"
        : code === "MEDIA_INVALID" || code === "MEDIA_TOO_LARGE"
          ? "slika"
          : code === "BANNER_CHANGED"
            ? "izmijenjen"
            : "provjeri";
    redirect(`${back(id)}poruka=${notice}`);
  }
  refreshHome();
  redirect(`${back(saved)}poruka=sacuvano`);
}

async function switchOff(form: FormData) {
  "use server";
  const id = form.get("id");
  try {
    const store = getHomeBannerStore();
    if (!store) throw new AccountAccessError(503, "UNAVAILABLE");
    await store.switchOff(boundToOperator(await headers(), form.get("operator")), id);
  } catch {
    redirect(`${back(id)}poruka=provjeri`);
  }
  refreshHome();
  redirect(`${back(id)}poruka=iskljuceno`);
}

async function remove(form: FormData) {
  "use server";
  const id = form.get("id");
  // The confirmation is the box on the page; without it nothing is deleted.
  if (form.get("confirm") !== "on") redirect(`${back(id)}poruka=potvrdi`);
  try {
    const store = getHomeBannerStore();
    if (!store) throw new AccountAccessError(503, "UNAVAILABLE");
    await store.remove(boundToOperator(await headers(), form.get("operator")), id);
  } catch {
    redirect(`${back(id)}poruka=provjeri`);
  }
  refreshHome();
  redirect(`${homeBannerPath}?poruka=obrisano`);
}

/**
 * "Reklamni baner", for the administration only: the store asks for the administrator's
 * account, as the other administration pages do; the address grants nothing.
 */
export default async function HomeBannerPage({
  searchParams,
}: {
  searchParams: Promise<{ uredi?: string; poruka?: string; polja?: string }>;
}) {
  await requireOpen();
  const params = await searchParams;
  let data: { operatorId: string; banners: HomeBannerAdmin[] } | null = null;
  try {
    data = (await getHomeBannerStore()?.list(await headers())) ?? null;
  } catch (error) {
    if (error instanceof AccountAccessError && error.status === 401)
      redirect(`/prijava?nastavi=${encodeURIComponent(homeBannerPath)}`);
    if (error instanceof AccountAccessError && error.status === 403) redirect("/nalog");
    // Anything else (the database, most likely) leaves `data` empty: said as unavailable.
  }
  const wanted = homeBannerId(params.uredi);
  const editing = (wanted && data?.banners.find((banner) => banner.id === wanted)) || null;
  return (
    <HomeBannerAdminScreen
      key={editing?.id ?? "new"}
      data={data}
      editing={editing}
      notice={homeBannerNotice(params.poruka)}
      fields={homeBannerFields(params.polja)}
      save={save}
      switchOff={switchOff}
      remove={remove}
    />
  );
}
