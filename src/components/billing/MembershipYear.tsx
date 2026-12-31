"use client";

import { type CSSProperties, useEffect, useState } from "react";
import { barDay } from "../../lib/display-date";
import type { MembershipMonth, MembershipRecord } from "../../lib/membership-record";
import { localNumber } from "../../lib/number-format";
import { packageName } from "../../lib/packages";
import { useI18n } from "../i18n/LocaleProvider";
import { Odometer } from "../live/Odometer";
import { MemberCard } from "../membership/MemberCard";
import { billingDay, monthName, paidMonth } from "./own-membership";
import styles from "./year.module.css";

const check = "m3 8.5 3.2 3.2L13 4.5";
/** Bosnian counts days by the last digit: 1, 21 and 31 take "dan". */
const single = (count: number) => count % 10 === 1 && count % 100 !== 11;

/**
 * "Članarina" in motion (the example the owner approved on 2026-12-31): the member's card, how the
 * membership stands, what was paid in all, and twelve months that fill up one after another. A
 * press on a month says what was paid for it and when.
 */
export function MembershipYear({
  record,
  name,
  sinceYear,
}: {
  record: MembershipRecord;
  name: string;
  sinceYear: number;
}) {
  const { t, locale } = useI18n();
  const { months, late, standing } = record;
  const [roll, setRoll] = useState(0);
  useEffect(() => setRoll(1), []);
  const paid = months.filter(({ state }) => state === "paid");
  const [open, setOpen] = useState(
    () =>
      (months.find(({ state }) => state === "late") ?? paid.at(-1) ?? months.find(Boolean))
        ?.month ?? null,
  );
  const shown = months.find(({ month }) => month === open);
  const km = (value: number) => `${localNumber(locale, value)} KM`;
  const day = (value: string) => billingDay(value, locale);
  const unpaid = months.find(({ state }) => state === "late");
  const words = late
    ? unpaid
      ? t("{month} nije plaćen", { month: monthName(`${unpaid.month}-01`, locale, true) })
      : t("Nije plaćeno")
    : record.cancelled
      ? t("Otkazano")
      : standing === "free"
        ? t("Besplatno")
        : standing === "paid"
          ? t("Plaćeno")
          : t("Aktivna");
  const count = late ? late.days : record.daysLeft;
  const left =
    count === null
      ? null
      : late
        ? single(count)
          ? t("Kasni {count} dan", { count })
          : t("Kasni {count} dana", { count })
        : single(count)
          ? t("Još {count} dan", { count })
          : t("Još {count} dana", { count });
  /** What stands in the tile under the month's name. */
  const tile = ({ state, km: amount, month }: MembershipMonth) =>
    state === "paid" && amount !== null
      ? km(amount)
      : state === "free" || state === "ahead"
        ? t("besplatno")
        : state === "late"
          ? t("kasni")
          : state === "next"
            ? t("sljedeća")
            : month.slice(0, 4);
  const about = ({ state, day: on }: MembershipMonth) =>
    state === "paid" && on
      ? t("Uplaćeno {date}", { date: day(on) })
      : state === "late" && on
        ? t("Rok je bio {date}", { date: day(on) })
        : state === "next" && on
          ? t("Dolazi {date}", { date: day(on) })
          : state === "none"
            ? t("Nema uplate")
            : t("Besplatan mjesec");
  let filled = 0;
  return (
    <div className={styles.year}>
      <div className={styles.side}>
        {record.package && (
          <div className={styles.stage}>
            <MemberCard
              className={styles.card}
              tier={record.package}
              name={name}
              sinceYear={sinceYear}
              size="fill"
              metal
              t={t}
            />
          </div>
        )}
        <section className={styles.state} data-late={late ? "" : undefined}>
          <span className={styles.mark} aria-hidden="true">
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d={late ? "M8 3v5.6M8 12.6v.1" : check} />
            </svg>
          </span>
          <strong>{words}</strong>
          {left && <span className={styles.left}>{left}</span>}
          {(late || record.gone !== null) && (
            <span className={styles.bar} aria-hidden="true">
              <i style={{ "--gone": late ? 1 : record.gone } as CSSProperties} />
            </span>
          )}
          {record.until && !late && (
            <span className={styles.until}>
              {t("Vrijedi do {date}", { date: day(record.until) })}
            </span>
          )}
        </section>
      </div>
      {months.length > 0 && (
        <section className={styles.paid}>
          <p>{t("Ukupno uplaćeno")}</p>
          <p className={styles.sum}>
            {Number.isInteger(record.paidKm) && record.paidKm < 1000 ? (
              <Odometer value={record.paidKm} roll={roll} delay={1300} />
            ) : (
              localNumber(locale, record.paidKm)
            )}{" "}
            KM
          </p>
          <div className={styles.months}>
            {months.map((item) => {
              const on = item.state === "paid" || item.state === "free";
              return (
                <button
                  key={item.month}
                  type="button"
                  className={styles.month}
                  data-state={item.state}
                  aria-pressed={item.month === open}
                  style={{ "--at": on ? filled++ : 0 } as CSSProperties}
                  onClick={() => setOpen(item.month)}
                >
                  <span className={styles.fill} aria-hidden="true" />
                  <strong>{barDay(`${item.month}-01`, "month", locale)}</strong>
                  <span>{tile(item)}</span>
                  {on && (
                    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                      <path pathLength="1" d={check} />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>
          {shown && (
            <div className={styles.detail} key={shown.month} aria-live="polite">
              <span>
                <strong>
                  {shown.package
                    ? paidMonth(packageName(shown.package), `${shown.month}-02`, t, locale)
                    : monthName(`${shown.month}-01`, locale, true)}
                </strong>
                <span>{about(shown)}</span>
              </span>
              {shown.km !== null && <b>{km(shown.km)}</b>}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
