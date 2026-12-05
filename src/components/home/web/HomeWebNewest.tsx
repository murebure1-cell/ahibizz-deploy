import Link from "next/link";
import { accountShortcuts } from "../../../lib/account-shortcuts";
import { businessInitials } from "../../../lib/home-cards";
import { isNewBusiness } from "../../../lib/home-web";
import type { Translate } from "../../../lib/i18n/translate";
import { type PublicBusinessView, safeBusinessImage } from "../../../lib/public-business";
import { DotCharacter } from "../../brand/DotCharacter";
import { BusinessLogo } from "../../directory/BusinessLogo";
import { Icon } from "../../Icon";
import { VerificationBadge } from "../../VerificationBadge";
import { HomeInviteShare } from "./HomeInviteShare";
import styles from "./web-home.module.css";

type Newest = { business: PublicBusinessView; publishedAt: string | null };

/** One newest business: its logo or photo, or its initials, its kind and place. */
function MiniCard({ item, now, t }: { item: Newest; now: Date; t: Translate }) {
  const { business } = item;
  const kind = business.subcategoryName || business.categoryName;
  const city = business.city?.trim() || null;
  const picture = safeBusinessImage(business.logo) ?? safeBusinessImage(business.image);
  return (
    <Link href={`/djelatnosti/${business.id}`} className={styles.mini} prefetch={false}>
      <span className={styles.avatar} aria-hidden="true">
        <BusinessLogo
          src={picture?.src}
          alt=""
          monogram={businessInitials(business.title)}
          sizes="56px"
        />
      </span>
      <span className={styles.miniText}>
        <span className={styles.miniName}>
          <span dir="auto">{business.title}</span>
          {business.verified && <VerificationBadge kind="business" />}
        </span>
        <span className={styles.meta}>
          {kind && <span>{t(kind)}</span>}
          {city && <span dir="auto">{city}</span>}
        </span>
      </span>
      {isNewBusiness(item.publishedAt, now) && <span className={styles.pill}>{t("Novo")}</span>}
    </Link>
  );
}

/**
 * "Novo na AhiBizzu": the newest businesses the administration approved. While there are few,
 * they stand beside the invitation to bring a business that should be here ("Pozovi djelatnost"
 * shares the registration page, "Objavi svoju" opens the existing way to publish one); once
 * there are more, the newest six fill the row.
 */
export function HomeWebNewest({
  layout,
  showBusinessInvite,
  businesses,
  now,
  shareLink,
  t,
}: {
  layout: "young" | "grown";
  showBusinessInvite: boolean;
  businesses: readonly Newest[];
  now: Date;
  shareLink: string | null;
  t: Translate;
}) {
  if (layout === "grown")
    return (
      <section className={styles.section} aria-labelledby="home-web-newest">
        <div className={styles.head}>
          <h2 id="home-web-newest">{t("Novo na AhiBizzu")}</h2>
          <Link className={styles.headLink} href="/pretraga" prefetch={false}>
            {t("Sve djelatnosti")}
            <Icon name="arrow" />
          </Link>
        </div>
        <div className={styles.newGrid} data-stagger="">
          {businesses.slice(0, 6).map((item) => (
            <MiniCard key={item.business.id} item={item} now={now} t={t} />
          ))}
        </div>
      </section>
    );
  return (
    <div className={styles.newRow}>
      {showBusinessInvite && (
        <section className={`${styles.card} ${styles.bring}`} aria-labelledby="home-web-bring">
          <p className={styles.eyebrow}>{t("AhiBizz tek otvara vrata")}</p>
          <h2 id="home-web-bring">{t("Znaš djelatnost koja treba biti ovdje?")}</h2>
          <p>
            {t(
              "Pošalji joj poziv. Svaka nova djelatnost čini AhiBizz korisnijim za sve u tvom gradu.",
            )}
          </p>
          <HomeInviteShare link={shareLink}>
            <Link className={styles.ghost} href={accountShortcuts.newBusiness} prefetch={false}>
              <Icon name="plus" />
              {t("Objavi svoju")}
            </Link>
          </HomeInviteShare>
        </section>
      )}
      <section className={styles.newest} aria-labelledby="home-web-newest">
        <div className={styles.head}>
          <h2 id="home-web-newest">{t("Novo na AhiBizzu")}</h2>
        </div>
        {businesses.map((item) => (
          <MiniCard key={item.business.id} item={item} now={now} t={t} />
        ))}
        {businesses.length < 3 && (
          <p className={styles.note}>
            <DotCharacter className={styles.noteDot} still />
            <span>
              {t("Ovdje se pojavljuje svaka nova djelatnost čim je administracija odobri.")}
            </span>
          </p>
        )}
      </section>
    </div>
  );
}
