import Image from "next/image";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { landingSections } from "../../lib/landing";
import type { FeatureItem } from "../../lib/landing-tour";
import { featuresPhone, landingFeatureGroups } from "../../lib/landing-tour";
import { localNumber } from "../../lib/number-format";
import { getLocale } from "../../server/i18n";
import { getLandingImage, getLandingTranslator } from "../../server/landing-content";
import shared from "./landing.module.css";
import styles from "./landing-features.module.css";
import { TourIcon } from "./tour-icons";

type Translate = Awaited<ReturnType<typeof getLandingTranslator>>;

/**
 * "Šta sve možeš" on the landing page (WebPocetna, approved 2026-12-02): four groups of what
 * AhiBizz does. On a wide screen the groups stand open in two columns beside a still phone with a
 * made-up profile that stays in view; on a phone each group folds (the first one open) and the
 * phone is left out. Only the "Zajednica" group links, and only to parts further down this page:
 * every page behind them is closed until the opening. Nothing here moves.
 */
export async function LandingFeatures() {
  const [t, locale, image] = await Promise.all([
    getLandingTranslator(),
    getLocale(),
    getLandingImage(),
  ]);
  const groups = landingFeatureGroups.groups.map((group) => ({
    ...group,
    tone: "warm" in group && group.warm ? styles.warm : undefined,
    items: (group.items as readonly FeatureItem[]).filter(
      (item) => !(item.webOnly && IS_PLAY_EDITION),
    ),
  }));
  const titleId = `${landingSections.features}-naslov`;
  return (
    <section className={styles.section} id={landingSections.features} aria-labelledby={titleId}>
      <div className={`${shared.wrap} ${styles.layout}`}>
        <div className={styles.aside}>
          <h2 className={shared.title} id={titleId}>
            {t(landingFeatureGroups.title)}
          </h2>
          <p className={styles.lead}>{t(landingFeatureGroups.lead)}</p>
          <div className={styles.phoneSlot}>
            <ProfilePhone t={t} locale={locale} image={image} />
          </div>
        </div>
        <div className={styles.groups}>
          {groups.map((group) => (
            <div
              className={`${styles.group}${group.tone ? ` ${group.tone}` : ""}`}
              key={group.title}
            >
              <div className={styles.groupHead}>
                <h3>{t(group.title)}</h3>
                <p>{t(group.text)}</p>
              </div>
              <ul className={styles.items}>
                {group.items.map((item) => (
                  <Item item={item} key={item.title} t={t} />
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className={styles.folds}>
          {groups.map((group, index) => (
            <details
              className={`${styles.fold}${group.tone ? ` ${group.tone}` : ""}`}
              key={group.title}
              open={index === 0}
            >
              <summary>
                <span className={styles.groupHead}>
                  <h3>{t(group.title)}</h3>
                  <span>{t(group.text)}</span>
                </span>
                <span className={styles.chevron}>
                  <TourIcon name="down" size={18} />
                </span>
              </summary>
              <ul className={styles.foldItems}>
                {group.items.map((item) => (
                  <Item item={item} key={item.title} t={t} tile />
                ))}
              </ul>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Item({ item, t, tile = false }: { item: FeatureItem; t: Translate; tile?: boolean }) {
  const body = (
    <>
      <span className={tile ? styles.tile : styles.icon}>
        <TourIcon name={item.icon} size={tile ? 20 : 22} />
      </span>
      <span className={styles.itemText}>
        <span className={styles.itemName}>{t(item.title)}</span>
        <span className={styles.itemBody}>{t(item.text)}</span>
      </span>
    </>
  );
  return (
    <li className={styles.item}>
      {item.anchor ? (
        <a className={styles.itemLink} href={`#${item.anchor}`}>
          {body}
        </a>
      ) : (
        body
      )}
    </li>
  );
}

/** A picture of a profile in the app: made-up business, example prices, nothing to press. */
function ProfilePhone({
  t,
  locale,
  image,
}: {
  t: Translate;
  image: (src: string) => string;
  locale: Awaited<ReturnType<typeof getLocale>>;
}) {
  const phone = featuresPhone;
  const km = (amount: number) =>
    t("{amount} KM", {
      amount: localNumber(locale, amount, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    });
  return (
    <div className={styles.phone} aria-hidden="true">
      <div className={styles.screen}>
        <div className={styles.cover}>
          <Image src={image(phone.photo)} alt="" width={268} height={168} unoptimized />
        </div>
        <div className={styles.profileHead}>
          <b>{phone.name}</b>
          <span className={styles.profileLine}>
            {t(phone.category)} · {phone.city} ·{" "}
            {t("{distance} km", { distance: localNumber(locale, phone.distanceKm) })}
          </span>
          <span className={styles.profileFacts}>
            <span className={styles.openChip}>
              <i />
              {t(phone.open)}
            </span>
            <span className={styles.rating}>
              <span className={styles.stars}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <svg aria-hidden="true" key={star} viewBox="0 0 24 24" width="11" height="11">
                    <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z" />
                  </svg>
                ))}
              </span>
              {localNumber(locale, phone.rating)}
              <span className={styles.reviews}>({phone.reviews})</span>
            </span>
          </span>
        </div>
        <div className={styles.actions}>
          <span className={styles.primary}>
            <TourIcon name="message" size={15} stroke={2} />
            {t(phone.message)}
          </span>
          <span className={styles.secondary}>
            <TourIcon name="calendar" size={15} stroke={2} />
            {t(phone.book)}
          </span>
        </div>
        <div className={styles.offers}>
          <span className={styles.caption}>{t(phone.offerTitle)}</span>
          {phone.offers.map((offer) => (
            <span className={styles.offer} key={offer.name}>
              <span>
                <b>{t(offer.name)}</b>
                <small>
                  {"minutes" in offer ? t(offer.note, { count: offer.minutes }) : t(offer.note)}
                </small>
              </span>
              <b>{km(offer.price)}</b>
            </span>
          ))}
        </div>
        <div className={styles.hours}>
          <span className={styles.hoursTitle}>
            <TourIcon name="clock" size={15} stroke={2} />
            {t(phone.hoursTitle)}
          </span>
          {phone.hours.map((row) => (
            <span className={styles.hoursRow} key={row.days}>
              <span>{t(row.days)}</span>
              <span>{t(row.time)}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
