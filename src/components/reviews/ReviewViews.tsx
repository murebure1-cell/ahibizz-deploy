"use client";

import Link from "next/link";
import { localDate } from "../../lib/display-date";
import { bosnianForm, msg, type Translate } from "../../lib/i18n/translate";
import { localNumber } from "../../lib/number-format";
import type { PublicReview, ReviewStars, ReviewSummary } from "../../lib/reviews";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./public-reviews.module.css";

/** "1 recenzija", "2 recenzije", "5 recenzija", in the reader's language. */
export function reviewCountText(t: Translate, count: number) {
  return t(
    bosnianForm(
      count,
      msg("{count} recenzija"),
      msg("{count} recenzije"),
      msg("{count} recenzija"),
    ),
    { count },
  );
}

/** The rating as five small stars, read out as "4 od 5". */
export function ReviewRating({ rating }: { rating: number }) {
  const { t } = useI18n();
  return (
    <span className={styles.stars} role="img" aria-label={t("{value} od 5", { value: rating })}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Icon key={value} name="star" aria-hidden="true" data-on={value <= rating} />
      ))}
    </span>
  );
}

/** Who wrote the review and when the visit was: the picture or the first letter, the name, the day. */
export function ReviewAuthor({ review }: { review: PublicReview }) {
  const { t, locale } = useI18n();
  return (
    <header className={styles.author}>
      {review.author.id && review.author.photoVersion ? (
        // biome-ignore lint/performance/noImgElement: Already normalized public avatar route; no image optimizer authentication or cache.
        <img
          src={`/api/connections/people/${encodeURIComponent(review.author.id)}/media/photo?v=${review.author.photoVersion}`}
          width={40}
          height={40}
          loading="lazy"
          alt=""
        />
      ) : (
        <span className={styles.avatar} aria-hidden="true">
          {Array.from(review.author.name)[0]}
        </span>
      )}
      <div>
        {review.author.id ? (
          <Link href={`/ljudi/${encodeURIComponent(review.author.id)}`} prefetch={false}>
            <bdi>{review.author.name}</bdi>
          </Link>
        ) : (
          <strong dir="auto">{review.author.name}</strong>
        )}
        {review.visitDate ? (
          <time dateTime={review.visitDate}>
            {t("Posjeta {date}", { date: localDate(`${review.visitDate}T12:00:00Z`, locale) })}
          </time>
        ) : (
          <time dateTime={review.createdAt}>{localDate(review.createdAt, locale)}</time>
        )}
      </div>
    </header>
  );
}

/** One review as a card in the row on the business page: four lines of its text at most. */
export function ReviewCard({ review }: { review: PublicReview }) {
  const { t } = useI18n();
  return (
    <article className={styles.card}>
      <ReviewAuthor review={review} />
      <ReviewRating rating={review.rating} />
      <p dir="auto">{review.text}</p>
      {review.withProof && <span className={styles.proof}>{t("Uz dokaz")}</span>}
    </article>
  );
}

/**
 * The rating of a business written large, the number of reviews under it and how the reviews
 * spread over five to one star. Every number is counted from the visible reviews; a spread the
 * server did not send is left out, never guessed from the reviews on the screen.
 */
export function ReviewOverall({ summary, stars }: { summary: ReviewSummary; stars?: ReviewStars }) {
  const { t, locale } = useI18n();
  if (summary.count < 1) return null;
  const value = localNumber(locale, summary.sum / summary.count, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const count = reviewCountText(t, summary.count);
  return (
    <div className={styles.overall}>
      <p className={styles.big}>
        <span className={styles.srOnly}>
          {t("{value} od 5", { value })} · {count}
        </span>
        <Icon name="star" aria-hidden="true" />
        <strong aria-hidden="true">{value}</strong>
      </p>
      <p className={styles.overallCount} aria-hidden="true">
        {count}
      </p>
      {stars && (
        <ul className={styles.spread} aria-label={t("Raspodjela ocjena")}>
          {[5, 4, 3, 2, 1].map((rating) => {
            const given = stars[rating - 1] ?? 0;
            return (
              <li key={rating}>
                <span className={styles.srOnly}>
                  {t("Ocjena {value}", { value: rating })}: {reviewCountText(t, given)}
                </span>
                <span className={styles.spreadLabel} aria-hidden="true">
                  {rating}
                </span>
                <span className={styles.spreadBar} aria-hidden="true">
                  <span style={{ inlineSize: `${(given / summary.count) * 100}%` }} />
                </span>
                <span className={styles.spreadCount} aria-hidden="true">
                  {localNumber(locale, given)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
