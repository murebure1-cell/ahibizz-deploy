import Link from "next/link";
import { accountShortcuts } from "../../../lib/account-shortcuts";
import { homeLine, reelAge, type reelsLayout } from "../../../lib/home-web";
import type { Locale } from "../../../lib/i18n/locales";
import type { Translate } from "../../../lib/i18n/translate";
import { packageName } from "../../../lib/packages";
import type { ReelAllowance } from "../../../lib/reel-allowance";
import { reelCardPath } from "../../../lib/reel-navigation";
import { compactCount, type PublicReel, reelMedia } from "../../../lib/reels";
import { DotCharacter } from "../../brand/DotCharacter";
import { Icon } from "../../Icon";
import styles from "./web-home.module.css";

/** "Basic: jedan reel sedmično." in the account's own package, as the reels' rule counts them. */
function reelRuleText(rule: ReelAllowance | null, t: Translate): string | null {
  if (!rule || rule.limit === null) return null;
  const name = packageName(rule.package);
  if (rule.period === "day") return t("{name}: jedan reel dnevno.", { name });
  return rule.limit === 1
    ? t("{name}: jedan reel sedmično.", { name })
    : t("{name}: {count} reelsa sedmično.", { name, count: rule.limit });
}

/**
 * "Reels": the newest live reels with their counted views. While they are few, the owner of a
 * published business is invited to show it in one, with Dot beside the invitation; nobody else
 * is invited, and without reels the block stays out for them.
 */
export function HomeWebReels({
  reels,
  plan,
  business,
  reelRule,
  now,
  t,
  locale,
}: {
  reels: readonly PublicReel[];
  plan: ReturnType<typeof reelsLayout>;
  business: string | null;
  reelRule: ReelAllowance | null;
  now: Date;
  t: Translate;
  locale: Locale;
}) {
  const rule = reelRuleText(reelRule, t);
  return (
    <section className={styles.section} aria-labelledby="home-web-reels">
      <div className={styles.head}>
        <h2 id="home-web-reels">{t("Reels")}</h2>
        <span className={styles.headSub}>{t("kratki videi djelatnosti")}</span>
        <Link className={styles.headLink} href="/reels" prefetch={false}>
          {t("Svi reelsi")}
          <Icon name="arrow" />
        </Link>
      </div>
      <div className={styles.reels}>
        {reels.map((reel) => {
          const age = reelAge(reel.publishedAt, now);
          const views = compactCount(locale, reel.views);
          return (
            <Link
              key={reel.id}
              href={reelCardPath(reel.id, null, "pocetna")}
              className={styles.reel}
              prefetch={false}
            >
              {reel.hasPoster && (
                // biome-ignore lint/performance/noImgElement: The poster is already normalized and served with live publication checks, as on the reels shelf.
                <img src={reelMedia(reel.id, "poster")} alt="" loading="lazy" decoding="async" />
              )}
              <span className={styles.reelViews}>
                <Icon name="play" />
                <span className={styles.srOnly}>{t("Pregledi:")} </span>
                <bdi>{views}</bdi>
              </span>
              <span className={styles.reelBody}>
                <strong dir="auto">{reel.title}</strong>
                <span className={styles.reelMeta}>
                  <bdi>{reel.businessTitle}</bdi>
                  {age && ` · ${homeLine([age], t)}`}
                </span>
              </span>
            </Link>
          );
        })}
        {plan.invite && business && (
          <div className={`${styles.card} ${styles.reelInvite}`} data-span={plan.inviteSpan}>
            <DotCharacter className={styles.inviteDot} mood="happy" still />
            <div className={styles.inviteText}>
              <p className={styles.eyebrow}>{t("Reels tek počinju")}</p>
              <h3>{t("Pokaži {name} u 30 sekundi.", { name: business })}</h3>
              <p>
                {t("Kratki video tvoje djelatnosti stoji 24 sata ovdje, na profilu i u Reelsima.")}
                {rule && ` ${rule}`}
              </p>
              <div className={styles.actions}>
                <Link
                  className={styles.button}
                  href={accountShortcuts.manageReels}
                  prefetch={false}
                >
                  <Icon name="plus" />
                  {t("Objavi reel")}
                </Link>
                <Link className={styles.ghost} href="/pomoc?tema=reels" prefetch={false}>
                  {t("Kako objaviti")}
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
