import { AkcijaList } from "../../../components/akcije/AkcijaList";
import offerStyles from "../../../components/akcije/akcije.module.css";
import { EmptyState } from "../../../components/EmptyState";
import { rowStyles, ScreenBar } from "../../../components/ui/Rows";
import { getAuthDatabasePool } from "../../../server/auth/service";
import { getLocale, getTranslator, titled } from "../../../server/i18n";
import { readPublicOffers } from "../../../server/offers/service";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Akcije");

/** Every live offer, newest first: the customer's way to find a discount near her. */
export default async function OffersListPage() {
  await requireOpen();
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  const pool = getAuthDatabasePool();
  const offers = pool ? await readPublicOffers(pool, { limit: 100 }).catch(() => []) : [];
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar title={t("Akcije")} backHref="/pocetna" backLabel={t("Početna")} />
      <div className={offerStyles.screen}>
        {offers.length > 0 ? (
          <AkcijaList offers={offers} t={t} locale={locale} />
        ) : (
          <EmptyState
            icon="qr"
            title={t("Još ništa ovdje")}
            text={t("Trenutno nema akcija.")}
            action={{ href: "/pretraga", label: t("Pronađi djelatnost") }}
          />
        )}
        <p className={offerStyles.hint}>
          {t("Na pultu djelatnosti skeniraj kod kamerom telefona. Lokaciju ne tražimo.")}
        </p>
      </div>
    </main>
  );
}
