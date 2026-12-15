import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { BadgeMark } from "../../../../components/badges/BadgeMedal";
import styles from "../../../../components/badges/badges.module.css";
import { ScreenBar } from "../../../../components/ui/Rows";
import rowStyles from "../../../../components/ui/rows.module.css";
import { badgeLook, badgesFrom } from "../../../../lib/badges";
import { readBadgeCounts } from "../../../../server/account-badges";
import { getAuthDatabasePool, getAuthService } from "../../../../server/auth/service";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Bedževi", { robots: { index: false, follow: false } });

/** "Bedževi", opened from "Moj profil": earned ones as medals, the rest with how far along. */
export default async function BadgesPage() {
  await requireOpen();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent("/nalog/bedzevi")}`);
  const t = await getTranslator();
  const pool = getAuthDatabasePool();
  const counts = pool ? await readBadgeCounts(pool, session.user.id).catch(() => null) : null;
  const badges = counts ? badgesFrom(counts) : [];
  const earned = badges.filter((badge) => badge.earned);
  const open = badges.filter((badge) => !badge.earned);
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar title={t("Bedževi")} backHref="/nalog" backLabel={t("Moj profil")} />
      <p className={styles.lead}>
        {t(
          "Bedževi se zarađuju onim što radiš na AhiBizzu. Ne kupuju se i ne dolaze s članarinom.",
        )}
      </p>
      {!counts ? (
        <p className={styles.lead}>
          {t("Podaci trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
        </p>
      ) : (
        <>
          {/* As drawn (canvas NalogApp, BEDŽEVI): two columns of cards, the badge's mark in a
              tile, in the accent once earned and quiet before that. */}
          <h2 className={styles.heading}>
            {t("Osvojeni")}{" "}
            <span>{t("{count} od {total}", { count: earned.length, total: badges.length })}</span>
          </h2>
          {earned.length ? (
            <ul className={styles.grid}>
              {earned.map((badge) => {
                const look = badgeLook[badge.id];
                return (
                  <li key={badge.id} className={styles.tile} data-earned="">
                    <BadgeMark icon={look.icon} />
                    <strong>{t(look.name)}</strong>
                    <span>{t(look.rule)}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={styles.lead}>{t("Prvi bedž je bliže nego što misliš.")}</p>
          )}
          {open.length > 0 && (
            <>
              <h2 className={styles.heading}>{t("Još nisu tvoji")}</h2>
              <ul className={styles.grid}>
                {open.map((badge) => {
                  const look = badgeLook[badge.id];
                  return (
                    <li key={badge.id} className={styles.tile}>
                      <BadgeMark icon={look.icon} />
                      <strong>{t(look.name)}</strong>
                      <span>{t(look.rule)}</span>
                      {badge.goal !== undefined && (
                        <span className={styles.progress}>
                          <span className={styles.track} aria-hidden="true">
                            <span
                              style={{
                                width: `${Math.round(((badge.progress ?? 0) / badge.goal) * 100)}%`,
                              }}
                            />
                          </span>
                          <span className={styles.count}>
                            {t("{count} od {total}", {
                              count: badge.progress ?? 0,
                              total: badge.goal,
                            })}
                          </span>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}
    </main>
  );
}
