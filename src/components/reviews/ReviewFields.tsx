"use client";
import { useRef } from "react";
import { intlLocale, type Locale } from "../../lib/i18n/locales";
import {
  readVisitDate,
  reviewFirstVisitDay,
  reviewTextLength,
  reviewTextMin,
} from "../../lib/reviews";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./business-reviews.module.css";

/** The proof a person may add: one raster image, sent to the administration only. */
export const proofTypes = "image/jpeg,image/png,image/webp";

export type ReviewFieldErrors = Partial<Record<"rating" | "text" | "visitDate", string>>;

/** The day before a YYYY-MM-DD day, in the same form. */
export function dayBefore(day: string): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date - 1)).toISOString().slice(0, 10);
}

const bosnianWeekdays = ["Ned", "Pon", "Uto", "Sri", "Čet", "Pet", "Sub"];

/**
 * The visit day on its pill: "Sub, 5. 12." in Bosnian (prototype v5), the device's own short
 * form in the other languages, always with Latin digits.
 */
export function visitDayLabel(day: string, locale: Locale): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const moment = new Date(Date.UTC(year, month - 1, date));
  if (!Number.isFinite(moment.getTime())) return day;
  if (locale === "bs") return `${bosnianWeekdays[moment.getUTCDay()]}, ${date}. ${month}.`;
  return new Intl.DateTimeFormat(`${intlLocale[locale]}-u-nu-latn`, {
    weekday: "short",
    day: "numeric",
    month: "numeric",
    timeZone: "UTC",
  }).format(moment);
}

/**
 * The fields every review has, as drawn in the fifth version (prototype v5, Napiši recenziju):
 * five big stars, the visit day as pills (Danas, Juče, another day from the calendar), the
 * description with its hint and live count, and an optional proof as an outlined button. A field
 * the form refused names its own error under it. A guest's own fields (name, e-mail) are added by
 * the guest form around these.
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
  errors = {},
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
  errors?: ReviewFieldErrors;
}) {
  const { t, locale } = useI18n();
  const length = reviewTextLength(text);
  const picker = useRef<HTMLInputElement>(null);
  const yesterday = dayBefore(today);
  const other = Boolean(visitDate) && visitDate !== today && visitDate !== yesterday;
  return (
    <>
      <fieldset disabled={disabled} className={styles.group}>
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
                aria-describedby={errors.rating ? `${id}-rating-error` : undefined}
              />
              <Icon name="star" aria-hidden="true" />
              <span className={styles.sr}>{t("{value} od 5", { value })}</span>
            </label>
          ))}
        </div>
        {errors.rating && (
          <p className={styles.fieldError} id={`${id}-rating-error`}>
            {errors.rating}
          </p>
        )}
      </fieldset>
      <fieldset disabled={disabled} className={styles.group}>
        <legend>{t("Datum posjete")}</legend>
        <div className={styles.days}>
          {[
            { day: today, label: t("Danas") },
            ...(readVisitDate(yesterday, today) ? [{ day: yesterday, label: t("Jučer") }] : []),
          ].map((choice) => (
            <button
              key={choice.day}
              type="button"
              className="ui-pill"
              aria-pressed={visitDate === choice.day}
              onClick={() => onVisitDate(choice.day)}
            >
              {choice.label}
            </button>
          ))}
          {/* Another day: the calendar's own field lies over the pill, so a tap opens it and a
              keyboard or a screen reader types the day into it. */}
          <span className={`ui-pill ${styles.otherDay}`} data-on={other || undefined}>
            <Icon name="calendar" aria-hidden="true" />
            {other ? visitDayLabel(visitDate, locale) : t("Drugi dan")}
            <input
              ref={picker}
              id={`${id}-day`}
              type="date"
              value={other ? visitDate : ""}
              min={reviewFirstVisitDay}
              max={today}
              aria-label={t("Drugi dan")}
              aria-describedby={errors.visitDate ? `${id}-day-error` : undefined}
              onClick={() => {
                try {
                  picker.current?.showPicker?.();
                } catch {
                  // A browser without showPicker opens its own way.
                }
              }}
              onChange={(event) => onVisitDate(event.target.value)}
            />
          </span>
        </div>
        {errors.visitDate && (
          <p className={styles.fieldError} id={`${id}-day-error`}>
            {errors.visitDate}
          </p>
        )}
      </fieldset>
      <label className={styles.fieldLabel} htmlFor={`${id}-text`}>
        {t("Šta je bilo dobro, a šta loše")}
      </label>
      <textarea
        id={`${id}-text`}
        className={`ui-input ${styles.textarea}`}
        value={text}
        onChange={(event) => onText(event.target.value)}
        maxLength={2000}
        required
        disabled={disabled}
        rows={5}
        aria-invalid={Boolean(errors.text) || undefined}
        aria-describedby={`${id}-hint${errors.text ? ` ${id}-text-error` : ""}`}
      />
      <p className={styles.hint} id={`${id}-hint`}>
        <span>{t("Napiši konkretno: šta, kada i kako.")}</span>
        <span className={styles.count} data-short={length < reviewTextMin} aria-live="polite">
          {length}
        </span>
      </p>
      {errors.text && (
        <p className={styles.fieldError} id={`${id}-text-error`}>
          {errors.text}
        </p>
      )}
      {proofNote ? (
        <p className={styles.hint}>{proofNote}</p>
      ) : onProof ? (
        <div className={styles.proof}>
          <label className={`button ${styles.proofButton}`} aria-disabled={disabled || undefined}>
            <Icon name="camera" aria-hidden="true" />
            {t("Dodaj dokaz (nije obavezno)")}
            <input
              type="file"
              accept={proofTypes}
              disabled={disabled}
              onChange={(event) => onProof(event.target.files?.[0] ?? null)}
            />
          </label>
          <span className={styles.hint}>
            {proof ? proof.name : t("Račun ili slika. Vidi ga samo administracija.")}
          </span>
        </div>
      ) : null}
    </>
  );
}
