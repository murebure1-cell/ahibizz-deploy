import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AdminScreen, Note } from "../../../../components/admin/AdminKit";
import { DesignCompare } from "../../../../components/design/DesignCompare";
import { VisualDesigner } from "../../../../components/design/VisualDesigner";
import { contentPaths } from "../../../../lib/admin-navigation";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getTranslator } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { getVisualDesignStore } from "../../../../server/visual-design-store";

export const dynamic = "force-dynamic";
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ prikaz?: string | string[] }>;
}) {
  const t = await getTranslator();
  const compare = (await searchParams).prikaz === "pregled";
  return { title: compare ? t("Pregled izgleda") : t("Izgled") };
}

/** Izgled, and with ?prikaz=pregled its Pregled izgleda; the same owner check reads both. */
export default async function DesignPage({
  searchParams,
}: {
  searchParams: Promise<{ prikaz?: string | string[] }>;
}) {
  await requireOpen();
  const compare = (await searchParams).prikaz === "pregled";
  const service = getVisualDesignStore();
  try {
    if (service) {
      const { actor, state } = await service.read(await headers());
      return compare ? (
        <DesignCompare initial={state} />
      ) : (
        <VisualDesigner actor={actor} initial={state} />
      );
    }
  } catch (error) {
    if (error instanceof AccountAccessError && error.status === 401)
      redirect(`/prijava?nastavi=${encodeURIComponent(contentPaths.design)}`);
    if (error instanceof AccountAccessError && error.status === 403) redirect("/nalog");
  }
  const t = await getTranslator();
  return (
    <AdminScreen title={t("Izgled")}>
      <Note tone="error" icon="warning" role="alert">
        {t("Uređivač trenutno nije dostupan.")}
      </Note>
    </AdminScreen>
  );
}
