import Link from "next/link";
import type { MouseEvent } from "react";
import type { AppNewsChrome, AppNewsView } from "../../lib/app-news";
import { Icon } from "../Icon";
import styles from "./app-news.module.css";

/**
 * What stands in the sheet of an announcement under its title: a line saying whose word it is,
 * the text, the button that leads to a page of the app (if the announcement has one) and "U
 * redu". The person's sheet and the administration's preview both draw this, so the preview is
 * what the person gets. The text is the administration's own: it takes its direction from its
 * own letters, whatever the language of the interface around it.
 */
export function AppNewsCard({
  news,
  words,
  onClose,
  onFollow,
}: {
  news: Pick<AppNewsView, "body" | "button">;
  /** The sheet's own words in the reader's language (appNewsChrome). */
  words: Pick<AppNewsChrome, "kicker" | "done">;
  /** "U redu". */
  onClose: () => void;
  /** A press on the announcement's own button, just before the page changes. */
  onFollow: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  return (
    <div className={styles.news} data-design="app-news">
      <p className={styles.kicker}>
        <Icon name="megaphone" aria-hidden="true" />
        <span>{words.kicker}</span>
      </p>
      <p className={styles.text} dir="auto">
        {news.body}
      </p>
      <div className={styles.actions}>
        {news.button && (
          <Link
            className="button button-ink button-block"
            href={news.button.target}
            prefetch={false}
            onClick={onFollow}
          >
            <bdi>{news.button.label}</bdi>
          </Link>
        )}
        <button
          type="button"
          className={`button button-block ${news.button ? "button-soft" : "button-ink"}`}
          onClick={onClose}
        >
          {words.done}
        </button>
      </div>
    </div>
  );
}

/**
 * The title as the sheet's own title: wrapped in the marks that let a line of plain text take
 * its direction from its first letter, as `dir="auto"` does for an element.
 */
export const isolatedTitle = (title: string) => `\u2068${title}\u2069`;
