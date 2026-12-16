import Link from "next/link";
import type { Locale } from "../../lib/i18n/locales";
import type { Translate } from "../../lib/i18n/translate";
import { offerBenefit, offerRepeatLabel, type PublicOffer } from "../../lib/offers";
import { getAuthDatabasePool } from "../../server/auth/service";
import { getLocale, getTranslator } from "../../server/i18n";
import { readPublicOffers } from "../../server/offers/service";
import styles from "./akcije.module.css";

/** Live offers as cards: the business, the offer, the benefit; each leads to the business. */
export function AkcijaList({
  offers,
  t,
  locale,
  showBusiness = true,
}: {
  offers: PublicOffer[];
  t: Translate;
  locale: Locale;
  showBusiness?: boolean;
}) {
  return (
    <ul className={styles.list}>
      {offers.map((offer) => (
        <li key={offer.id}>
          <Link
            className={styles.listItem}
            href={`/djelatnosti/${offer.businessId}`}
            prefetch={false}
          >
            {showBusiness && (
              <small>{[offer.businessTitle, offer.city].filter(Boolean).join(" · ")}</small>
            )}
            <strong>{offer.title}</strong>
            <small>
              {[offer.terms, t(offerRepeatLabel[offer.repeat])].filter(Boolean).join(" ")}
            </small>
            <em>{offerBenefit(offer, t, locale)}</em>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** "Akcije" on a business's own page: its live offers, if it has any. */
export async function BusinessAkcijeBlock({ businessId }: { businessId: string }) {
  const pool = getAuthDatabasePool();
  if (!pool) return null;
  const offers = await readPublicOffers(pool, { businessId, limit: 10 }).catch(() => []);
  if (offers.length === 0) return null;
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  return (
    <section aria-labelledby="business-offers-heading">
      <h2 id="business-offers-heading" className={styles.sectionTitle}>
        {t("Akcije")}
      </h2>
      <AkcijaList offers={offers} t={t} locale={locale} showBusiness={false} />
      <p className={styles.hint}>{t("Na pultu skeniraj kod kamerom telefona.")}</p>
    </section>
  );
}
