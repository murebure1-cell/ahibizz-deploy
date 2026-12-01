"use client";
import { reviewFirstVisitDay, reviewTextLength, reviewTextMin } from "../../lib/reviews";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./business-reviews.module.css";

/** The proof a person may add: one raster image, sent to the administration only. */
export const proofTypes = "image/jpeg,image/png,image/webp";

/**
 * The fields every review has (board "Opomene, inspekcija i recenzije", R1): stars, a concrete
 * description of at least 40 characters with a live count, the visit day and an optional proof.
 * A guest's own fields (name, e-mail) are added by the guest form around these.
 */
export function ReviewFields({
  id,
  rating,
  onRating,
  text,
  onText,
  visitDate,
  onVisitDate,
  today,
  proof,
  onProof,
  proofNote,
  disabled,
}: {
  id: string;
  rating: number;
  onRating: (value: number) => void;
  text: string;
  onText: (value: string) => void;
  visitDate: string;
  onVisitDate: (value: string) => void;
  today: string;
  proof: File | null;
  onProof: ((file: File | null) => void) | null;
  /** Shown instead of the proof field, e.g. when a proof was already sent. */
  proofNote?: string;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const length = reviewTextLength(text);
  return (
    <>
      <fieldset disabled={disabled}>
        <legend>{t("Ocjena")}</legend>
        <div className={styles.rating}>
          {[1, 2, 3, 4, 5].map((value) => (
            <label key={value} data-selected={value <= rating}>
              <input
                type="radio"
                name={`${id}-rating`}
                value={value}
                checked={rating === value}
                onChange={() => onRating(value)}
              />
              <span aria-hidden="true">★</span>
              <span className={styles.sr}>{t("{value} od 5", { value })}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className={styles.text}>
        {t("Šta je bilo dobro, a šta loše")}
        <textarea
          value={text}
          onChange={(event) => onText(event.target.value)}
          maxLength={2000}
          required
          disabled={disabled}
          rows={4}
          aria-describedby={`${id}-hint`}
        />
      </label>
      <p className={styles.hint} id={`${id}-hint`}>
        <span>{t("Napiši konkretno: šta, kada i kako. Najmanje 40 znakova.")}</span>
        <span className={styles.count} data-short={length < reviewTextMin} aria-live="polite">
          {length < reviewTextMin ? `${length} / ${reviewTextMin}` : length}
        </span>
      </p>
      <label className={styles.field}>
        {t("Datum posjete")}
        <input
          type="date"
          value={visitDate}
          min={reviewFirstVisitDay}
          max={today}
          required
          disabled={disabled}
          onChange={(event) => onVisitDate(event.target.value)}
        />
      </label>
      {proofNote ? (
        <p className={styles.hint}>{proofNote}</p>
      ) : onProof ? (
        <label className={styles.field}>
          {t("Dodaj dokaz (nije obavezno)")}
          <input
            type="file"
            accept={proofTypes}
            disabled={disabled}
            onChange={(event) => onProof(event.target.files?.[0] ?? null)}
          />
          <span className={styles.hint}>
            {proof ? proof.name : t("Račun ili slika. Vidi ga samo administracija.")}
          </span>
        </label>
      ) : null}
    </>
  );
}
