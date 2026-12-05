import Link from "next/link";
import { type ForYouCard, homeLine } from "../../../lib/home-web";
import type { Translate } from "../../../lib/i18n/translate";
import { Icon } from "../../Icon";
import styles from "./web-home.module.css";

/**
 * "Za tebe": the next appointment, the unread conversations, the person's business and the
 * recorded membership, each with its real state or the drawn empty state, and one link. The
 * link is the card's only control; the whole card answers to it.
 */
export function HomeForYou({ cards, t }: { cards: readonly ForYouCard[]; t: Translate }) {
  return (
    <section className={styles.section} aria-labelledby="home-web-for-you">
      <div className={styles.head}>
        <h2 id="home-web-for-you">{t("Za tebe")}</h2>
      </div>
      <div className={styles.forYou} data-count={cards.length} data-stagger="">
        {cards.map((card) => {
          const line = homeLine(card.line, t);
          return (
            <article
              key={card.id}
              className={`${styles.card} ${styles.mine}`}
              data-accent={card.accent ? "" : undefined}
              data-design={`home-for-you-${card.id}`}
            >
              <div className={styles.mineHead}>
                <span className={styles.mineIcon} aria-hidden="true">
                  <Icon name={card.icon} />
                </span>
                <span>{t(card.label)}</span>
                {card.badge !== null && (
                  <span className={styles.badge}>
                    <span aria-hidden="true">{card.badge > 99 ? "99+" : card.badge}</span>
                    <span className={styles.srOnly}>
                      {t("Nepročitanih razgovora: {count}", { count: card.badge })}
                    </span>
                  </span>
                )}
              </div>
              <p className={styles.mineTitle}>
                {card.packageId === "business" ? (
                  <span className={styles.gold}>{homeLine(card.title, t)}</span>
                ) : (
                  <bdi>{homeLine(card.title, t)}</bdi>
                )}
              </p>
              {line && <p className={styles.mineLine}>{line}</p>}
              <Link
                className={`${styles.link} ${styles.stretch}`}
                href={card.link.href}
                prefetch={false}
              >
                {t(card.link.text, card.link.vars)}
                <Icon name="arrow" />
              </Link>
            </article>
          );
        })}
      </div>
    </section>
  );
}
