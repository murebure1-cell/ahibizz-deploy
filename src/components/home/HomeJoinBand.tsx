import Link from "next/link";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { IS_PLAY_EDITION } from "../../lib/distribution";
import { joinBandLines } from "../../lib/home-cards";
import { type Translate, translator } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import home from "./home.module.css";
import styles from "./home-join.module.css";

export { joinBandLines };

/**
 * The web home's closing band (canvas Početna web, 2026-12-01): "Imaš djelatnost? Neka te
 * nađu." and "Objavi djelatnost". Web only; the phone home is unchanged. The free first Basic
 * year is a membership term, so the Play edition leaves that sentence out.
 */
export function HomeJoinBand({ t = translator("bs") }: { t?: Translate }) {
  const [title, ...lines] = joinBandLines(IS_PLAY_EDITION);
  return (
    <section
      className={`${home.container} ${styles.band}`}
      aria-labelledby="home-join-title"
      data-design="home-join"
    >
      <div className={styles.text}>
        <h2 id="home-join-title">{t(title ?? "")}</h2>
        <p>{lines.map((line) => t(line)).join(" ")}</p>
      </div>
      <Link href={accountShortcuts.newBusiness} className={styles.cta} prefetch={false}>
        <Icon name="plus" aria-hidden="true" />
        {t("Objavi djelatnost")}
      </Link>
    </section>
  );
}
