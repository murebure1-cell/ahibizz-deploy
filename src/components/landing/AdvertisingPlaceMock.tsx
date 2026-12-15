import type { SponsoredKind } from "../../lib/sponsored";
import styles from "./advertising-mock.module.css";

type Labels = {
  sponsored: string;
  yours: string;
  kind: string;
  nearby: string;
  category: string;
  query: string;
  find: string;
};

/**
 * A phone screen drawn in the app's colours that shows where one "Sponzorisano" place stands
 * (board "Sponzorisano: gdje se vidi", 2026-12-07). The other listings are grey shapes, never
 * made-up businesses; only the visitor's own place carries text.
 */
export function AdvertisingPlaceMock({ kind, labels }: { kind: SponsoredKind; labels: Labels }) {
  const highlighted = (
    <div className={styles.row} data-own="">
      <span className={styles.thumb} />
      <span className={styles.rowText}>
        <span className={styles.tag}>{labels.sponsored}</span>
        <strong>{labels.yours}</strong>
        <small>{labels.kind}</small>
      </span>
    </div>
  );
  const grey = (key: number) => (
    <div key={key} className={styles.row}>
      <span className={styles.thumb} />
      <span className={styles.rowText}>
        <span className={styles.bar} />
        <span className={styles.barShort} />
      </span>
    </div>
  );
  return (
    <div className={styles.phone} aria-hidden="true">
      <div className={styles.screen}>
        {kind === "banner" && (
          <>
            <span className={styles.search}>{labels.find}</span>
            <div className={styles.banner}>
              <span className={styles.tag}>{labels.sponsored}</span>
              <strong>{labels.yours}</strong>
              <small>{labels.kind}</small>
            </div>
            <div className={styles.chips}>
              <span />
              <span />
              <span />
            </div>
            {grey(1)}
          </>
        )}
        {kind === "nearby" && (
          <>
            <span className={styles.title}>{labels.nearby}</span>
            <div className={styles.map}>
              <span className={styles.pin} data-own="" />
              <span className={styles.pin} />
              <span className={styles.pin} />
            </div>
            {highlighted}
            {grey(1)}
          </>
        )}
        {kind === "category" && (
          <>
            <span className={styles.title}>{labels.category}</span>
            {highlighted}
            {[1, 2, 3].map(grey)}
          </>
        )}
        {kind === "home" && (
          <>
            <span className={styles.search}>{labels.query}</span>
            {highlighted}
            {[1, 2, 3].map(grey)}
          </>
        )}
      </div>
      <div className={styles.dock}>
        <span />
        <span />
        <span data-main="" />
        <span />
        <span />
      </div>
    </div>
  );
}
