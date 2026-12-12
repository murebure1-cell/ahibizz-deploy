import styles from "./home-skeleton.module.css";

const pills = ["a", "b", "c", "d", "e"] as const;
const cards = ["a", "b", "c", "d"] as const;

/** The row of category pills while the categories load: five soft pills in their place. */
export function HomePillsSkeleton() {
  return (
    <div className={styles.pills} aria-hidden="true" data-design="home-skeleton-pills">
      {pills.map((key) => (
        <span key={key} className={`ui-skeleton ${styles.pill}`} />
      ))}
    </div>
  );
}

/** A row of the home while it loads: its heading and cards shaped like the ones that come. */
export function HomeCardsSkeleton() {
  return (
    <div className={styles.row} aria-hidden="true" data-design="home-skeleton-cards">
      <span className={`ui-skeleton ${styles.heading}`} />
      <div className={styles.cards}>
        {cards.map((key) => (
          <div key={key} className={styles.card}>
            <span className={`ui-skeleton ${styles.photo}`} />
            <span className={`ui-skeleton ${styles.line}`} />
            <span className={`ui-skeleton ${styles.line}`} data-short="" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Početna while the server prepares it (the fifth version, Airbnb's home skeleton): the search
 * pill, the category pills and two rows of cards, in the places the real ones take. The label is
 * hidden text inside the status, so a screen reader says what is loading.
 */
export function HomeSkeleton({ label }: { label: string }) {
  return (
    <main id="glavni-sadrzaj" className={styles.page} aria-busy="true" data-design="home-skeleton">
      <div role="status">
        <span className={styles.label}>{label}</span>
      </div>
      <span className={`ui-skeleton ${styles.search}`} aria-hidden="true" />
      <HomePillsSkeleton />
      <HomeCardsSkeleton />
      <HomeCardsSkeleton />
    </main>
  );
}
