"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { accountSectionPath } from "../../lib/account-return";
import { bookingDate, bookingMonth, bookingWeekdays } from "../../lib/booking";
import { stayCalendarMonth } from "../../lib/stay-calendar";
import { Icon, type IconName } from "../Icon";
import { useI18n, useT } from "../i18n/LocaleProvider";
import { SuccessMark } from "../ui/SuccessMark";
import panel from "./booking-panel.module.css";
import styles from "./request-flow.module.css";

/** The parts a stay and a rented vehicle share when they are asked for (request-flow.module.css). */
export const requestFlow = styles;

/**
 * One thing a business offers for a period, a unit to stay in or a vehicle to rent, as a card:
 * its picture or the kind's sign, its name, what it is and the price the owner entered. On the
 * page the card opens the request sheet; inside the sheet the same card is one of a choice.
 */
export function OfferCard({
  picture,
  sign,
  name,
  meta,
  about,
  price,
  chosen,
  disabled,
  onPress,
}: {
  picture?: ReactNode;
  sign: IconName;
  name: string;
  meta: ReactNode;
  about?: string | null;
  price: ReactNode;
  /** Given inside the sheet's choice: whether this one is chosen. Left out on the page. */
  chosen?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const choice = chosen !== undefined;
  // In the sheet the card is one of several choices (a native radio cannot hold a picture and
  // details); on the page it is the button that opens the sheet.
  const semantics = choice
    ? ({ role: "radio", "aria-checked": chosen } as const)
    : ({ "aria-haspopup": "dialog" } as const);
  return (
    <button
      type="button"
      className={styles.offer}
      {...semantics}
      disabled={disabled}
      onClick={onPress}
    >
      <span className={styles.picture} aria-hidden="true">
        {picture ?? <Icon name={sign} />}
      </span>
      <span className={styles.offerText}>
        <strong dir="auto">{name}</strong>
        <span>{meta}</span>
        {about && (
          <span className={styles.offerAbout} dir="auto">
            {about}
          </span>
        )}
        <span className={styles.price}>{price}</span>
      </span>
      {choice ? (
        <span className={styles.mark} aria-hidden="true">
          <Icon name="check" />
        </span>
      ) : (
        <Icon name="chevron" className={styles.go} aria-hidden="true" />
      )}
    </button>
  );
}

/** What was chosen, said again at the top of the steps that follow. */
export function PickedOffer({
  picture,
  sign,
  name,
  meta,
  price,
}: {
  picture?: ReactNode;
  sign: IconName;
  name: string;
  meta: ReactNode;
  price?: ReactNode;
}) {
  return (
    <div className={styles.picked} data-card="">
      <span className={styles.picture} data-size="small" aria-hidden="true">
        {picture ?? <Icon name={sign} />}
      </span>
      <span className={styles.offerText}>
        <strong dir="auto">{name}</strong>
        <span>{meta}</span>
        {price && <span className={styles.price}>{price}</span>}
      </span>
    </div>
  );
}

/** How one day of the month stands for the period being chosen. */
export type RangeDayState = {
  role: "arrival" | "departure" | "between" | null;
  /** Taken for the whole day: struck out. */
  taken?: boolean;
  /** Taken for a part of the day: a mark under the number; the day can still be chosen. */
  part?: boolean;
  disabled: boolean;
};

/**
 * A month of days to choose a period from: the first press is its start, the second its end.
 * What a press means and how a day stands is the caller's (a night for a stay, a day with hours
 * for a vehicle); the calendar only draws it and steps through the months.
 */
export function RangeCalendar({
  month,
  today,
  loading,
  frozen,
  dayState,
  onMonth,
  onChoose,
}: {
  /** "2026-12"; empty until the device's clock has been read. */
  month: string;
  today: string;
  /** The month's taken days are not read yet: nothing can be chosen. */
  loading: boolean;
  frozen: boolean;
  dayState: (day: string) => RangeDayState;
  onMonth: (month: string) => void;
  onChoose: (day: string) => void;
}) {
  const { t, locale } = useI18n();
  const frame = month ? stayCalendarMonth(month) : null;
  const days = frame
    ? Array.from(
        { length: frame.days },
        (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`,
      )
    : [];
  return (
    <div className={styles.calendar}>
      <div className={styles.month}>
        <button
          type="button"
          className={styles.monthStep}
          data-back
          aria-label={t("Prethodni mjesec")}
          disabled={frozen || !frame?.previous || month <= today.slice(0, 7)}
          onClick={() => frame?.previous && onMonth(frame.previous)}
        >
          <Icon name="chevron" aria-hidden="true" />
        </button>
        <strong aria-live="polite">{month ? bookingMonth(month, locale) : "—"}</strong>
        <button
          type="button"
          className={styles.monthStep}
          aria-label={t("Sljedeći mjesec")}
          disabled={frozen || !frame?.next}
          onClick={() => frame?.next && onMonth(frame.next)}
        >
          <Icon name="chevron" aria-hidden="true" />
        </button>
      </div>
      <div className={styles.weekdays} aria-hidden="true">
        {bookingWeekdays(locale).map((letter, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: The seven weekdays never reorder.
          <span key={index}>{letter}</span>
        ))}
      </div>
      <div className={styles.days} aria-busy={loading}>
        {Array.from({ length: frame?.weekdayOffset ?? 0 }, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: Empty cells before the first day.
          <span key={`empty-${index}`} />
        ))}
        {days.map((day) => {
          const state = dayState(day);
          const date = bookingDate(`${day}T12:00:00Z`, "UTC", { locale });
          return (
            <button
              type="button"
              key={day}
              className={styles.day}
              aria-label={
                state.taken
                  ? t("{date}, zauzeto", { date })
                  : state.part
                    ? t("{date}, dijelom zauzeto", { date })
                    : date
              }
              aria-current={day === today ? "date" : undefined}
              aria-pressed={state.role === "arrival" || state.role === "departure"}
              data-role={state.role ?? undefined}
              data-taken={state.taken || undefined}
              data-part={(state.part && !state.role) || undefined}
              disabled={frozen || loading || state.disabled}
              onClick={() => onChoose(day)}
            >
              {Number(day.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * One end of the period as a tile: what it is, its day, and for a vehicle the hour under it. The
 * tile whose end the next press on a day sets has the ring.
 */
export function RangeEnd({
  label,
  day,
  current,
  disabled,
  onPress,
  children,
}: {
  label: string;
  /** The day in words; null while it is not chosen. */
  day: string | null;
  current: boolean;
  disabled?: boolean;
  onPress: () => void;
  /** The hour's list, where the period has hours. */
  children?: ReactNode;
}) {
  const t = useT();
  return (
    <div className={styles.end} data-current={current || undefined}>
      <button
        type="button"
        className={styles.endPress}
        aria-pressed={current}
        disabled={disabled}
        onClick={onPress}
      >
        <span className={styles.endLabel}>{label}</span>
        <strong className={styles.endDay} data-empty={!day || undefined}>
          {day ?? t("Izaberi")}
        </strong>
      </button>
      {children}
    </div>
  );
}

/**
 * The request is with the business (the sent screen of the fifth version, inside the sheet): the
 * mark, that it waits for the business, the period large, what was asked for, and where to follow
 * it. A state other than "waiting" is shown as it is, never "Potvrđeno" before the owner says so.
 */
export function RequestSent({
  businessId,
  businessTitle,
  state,
  waiting,
  day,
  large,
  what,
  note,
  detailHref,
  onDone,
}: {
  businessId: string;
  businessTitle: string;
  /** The state's word: "Čeka potvrdu djelatnosti" for a request that waits. */
  state: string;
  waiting: boolean;
  /** The line over the large one: the day it starts, written out. */
  day: string;
  /** The large line: the hour for a vehicle, the days for a stay. */
  large: string;
  what: ReactNode;
  /** What the request holds while it waits. */
  note: string;
  /** The request's own screen. */
  detailHref: string;
  onDone: () => void;
}) {
  const t = useT();
  return (
    <SuccessMark
      status
      focusTitle
      as="h3"
      className={`${panel.success} ${styles.sent}`}
      title={t("Zahtjev je poslan.")}
      summary={
        <>
          <p className={panel.doneName} dir="auto">
            {businessTitle}
          </p>
          <p>
            <span className={panel.waiting} data-status={waiting ? "requested" : "other"}>
              <Icon name="clock" />
              {state}
            </span>
          </p>
          <div className={panel.when}>
            <p className={panel.whenDay}>{day}</p>
            <p className={`${panel.whenTime} ${styles.sentRange}`}>{large}</p>
            <p className={panel.whenWhat}>{what}</p>
          </div>
          {waiting && <p className={panel.whenNote}>{note}</p>}
        </>
      }
      actions={
        <>
          <div className={panel.doneLinks}>
            <Link href={detailHref}>
              <span className={panel.doneIcon} aria-hidden="true">
                <Icon name="doc" />
              </span>
              <span>{t("Pogledaj zahtjev")}</span>
              <Icon name="chevron" />
            </Link>
            <Link href={accountSectionPath("appointments")}>
              <span className={panel.doneIcon} aria-hidden="true">
                <Icon name="calendar" />
              </span>
              <span>{t("Moji termini")}</span>
              <Icon name="chevron" />
            </Link>
            <Link href={`/djelatnosti/${businessId}/uputstva`}>
              <span className={panel.doneIcon} aria-hidden="true">
                <Icon name="route" />
              </span>
              <span>{t("Kako doći")}</span>
              <Icon name="chevron" />
            </Link>
          </div>
          <button type="button" className={panel.minor} onClick={onDone}>
            {t("Gotovo")}
          </button>
        </>
      }
    />
  );
}

/**
 * A link on the business's page that names this offer's section (the bar at the foot of the
 * profile, "Rezerviši") opens the request instead of only scrolling to it. Without script the
 * link still leads to the section.
 */
export function listenForOfferLink(anchor: string, open: () => void) {
  const pressed = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target?.closest(`a[href="#${anchor}"]`)) return;
    open();
  };
  document.addEventListener("click", pressed);
  return () => document.removeEventListener("click", pressed);
}
