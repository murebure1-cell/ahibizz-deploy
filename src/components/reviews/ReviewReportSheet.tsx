"use client";

import { useEffect, useId, useRef, useState } from "react";
import { localDate } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import {
  type PublicReview,
  type ReviewReportReason,
  type ReviewReportsApi,
  ReviewsClientError,
  reviewReportLimits,
  reviewReportReasonIds,
  reviewReportReasons,
} from "../../lib/reviews";
import { useI18n } from "../i18n/LocaleProvider";
import { moderationErrorText } from "../moderation/errors";
import styles from "../moderation/moderation.module.css";
import { Sheet } from "../ui/Sheet";

const imageTypes = "image/jpeg,image/png,image/webp";

/**
 * Recenzije, screen 3: the owner of the business reports a review he thinks is false. The review
 * is quoted, he picks a reason, explains, and may add one attachment that only the
 * administration sees. The review stays visible until the administration decides.
 */
export function ReviewReportSheet({
  review,
  accountId,
  api,
  onClose,
  onSent,
}: {
  review: PublicReview | null;
  accountId: string;
  api: ReviewReportsApi;
  onClose: () => void;
  /** The report was stored (or one was already open); the item then says "Prijava poslana". */
  onSent: (reviewId: string, notice: string) => void;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const [reason, setReason] = useState<ReviewReportReason | null>(null);
  const [explanation, setExplanation] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = useRef("");
  const reviewId = review?.id ?? null;
  useEffect(() => {
    if (!reviewId) return;
    key.current = crypto.randomUUID();
    setReason(null);
    setExplanation("");
    setFile(null);
    setError("");
    setBusy(false);
  }, [reviewId]);
  const length = Array.from(explanation.trim()).length;
  const [min, max] = reviewReportLimits.explanation;
  const ready = reason !== null && length >= min && length <= max && !busy;
  async function send() {
    if (!review || !reason || !ready) return;
    setBusy(true);
    setError("");
    try {
      const sent = await api.report(
        review.id,
        { reason, explanation: explanation.trim(), idempotencyKey: key.current },
        accountId,
      );
      let notice: string = msg("Prijava je poslana administraciji.");
      // The attachment goes after the report is stored; a failed upload keeps the report.
      if (file)
        try {
          await api.image(sent.id, file, accountId);
        } catch {
          notice = msg("Prijava je poslana, ali prilog nije sačuvan.");
        }
      onSent(review.id, notice);
    } catch (failure) {
      if (failure instanceof ReviewsClientError && failure.code === "REPORT_EXISTS")
        onSent(review.id, msg("Ova recenzija je već prijavljena."));
      else setError(moderationErrorText(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet
      open={review !== null}
      onClose={onClose}
      title={t("Prijavi recenziju")}
      closeLabel={t("Zatvori")}
    >
      {review && (
        <form
          className={styles.sheetForm}
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <blockquote className={styles.quote}>
            <small>
              <bdi>{review.author.name}</bdi>
              {review.visitDate &&
                ` · ${t("Posjeta {date}", { date: localDate(`${review.visitDate}T12:00:00Z`, locale) })}`}
              {" · "}
              <span
                className={styles.stars}
                role="img"
                aria-label={t("{value} od 5", { value: review.rating })}
              >
                {"★".repeat(review.rating)}
                <span aria-hidden="true">{"☆".repeat(5 - review.rating)}</span>
              </span>
            </small>
            <p dir="auto">„{review.text}”</p>
          </blockquote>
          <fieldset className={styles.field}>
            <legend>{t("Zašto misliš da nije tačna")}</legend>
            <div className={styles.chips}>
              {reviewReportReasonIds.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={reason === value}
                  disabled={busy}
                  onClick={() => setReason(value)}
                >
                  {t(reviewReportReasons[value])}
                </button>
              ))}
            </div>
          </fieldset>
          <div className={styles.field}>
            <label htmlFor={`${id}-explanation`}>{t("Objasni")}</label>
            <textarea
              id={`${id}-explanation`}
              rows={4}
              maxLength={max * 2}
              value={explanation}
              disabled={busy}
              onChange={(event) => setExplanation(event.target.value)}
              aria-describedby={`${id}-count`}
            />
            <small id={`${id}-count`} aria-live="polite">
              {length < min ? `${length} / ${min}` : `${length} / ${max}`}
            </small>
          </div>
          <div className={styles.field}>
            <label htmlFor={`${id}-file`}>{t("Dokaz")}</label>
            <input
              id={`${id}-file`}
              type="file"
              accept={imageTypes}
              disabled={busy}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <small>
              {file ? file.name : t("Npr. obavijest o zatvaranju. Vidi samo administracija.")}
            </small>
          </div>
          {error && (
            <p className={styles.alert} role="alert">
              {t(error)}
            </p>
          )}
          <button
            type="submit"
            className={`${styles.button} ${styles.wide}`}
            data-kind="main"
            disabled={!ready}
          >
            {busy ? t("Šaljem…") : t("Pošalji prijavu")}
          </button>
          <p className={styles.sheetText}>
            {t(
              "Recenzija ostaje vidljiva dok administracija ne odluči. Lažna recenzija se uklanja.",
            )}
          </p>
        </form>
      )}
    </Sheet>
  );
}
