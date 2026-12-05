import Link from "next/link";
import type { AhiCard } from "../../../lib/home-web";
import type { Translate } from "../../../lib/i18n/translate";
import { Icon } from "../../Icon";
import styles from "./web-home.module.css";

/**
 * "AHI zajednica" and "AHI Investment": two calm cards leading to their own pages. Neither page
 * exists in the Play edition, so there the row is left out (ahiCards). The texts say what the
 * pages say and promise nothing more: the community opens later, an investor's application is
 * no contract, and no money goes through the app.
 */
export function HomeWebAhi({ cards, t }: { cards: readonly AhiCard[]; t: Translate }) {
  if (!cards.length) return null;
  return (
    <nav className={styles.ahi} data-count={cards.length} aria-label={t("AHI ekosistem")}>
      {cards.map((card) => (
        <Link
          key={card.id}
          href={card.href}
          className={`${styles.card} ${styles.ahiCard}`}
          data-design={`home-web-${card.id}`}
          prefetch={false}
        >
          <span className={styles.ahiIcon} aria-hidden="true">
            <Icon name={card.icon} />
          </span>
          <span className={styles.ahiText}>
            <span className={styles.eyebrow}>
              {t(card.eyebrow)}
              {card.soon && <span className={styles.soon}>{t("Uskoro")}</span>}
            </span>
            <strong>{t(card.title)}</strong>
            <span>{t(card.text)}</span>
          </span>
          <span className={styles.ahiArrow} aria-hidden="true">
            <Icon name="arrow" />
          </span>
        </Link>
      ))}
    </nav>
  );
}
