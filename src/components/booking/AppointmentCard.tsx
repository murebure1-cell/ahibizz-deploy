"use client";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { appointmentDay } from "../../lib/appointment-display";
import { homeDayLine } from "../../lib/display-date";
import type { Locale } from "../../lib/i18n/locales";
import { messageLink } from "../../lib/messaging";
import { Icon, type IconName } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import styles from "./appointments.module.css";

/** How a state reads at a glance: agreed, waiting for an answer, turned down, or simply over. */
export type AppointmentTone = "confirmed" | "waiting" | "refused" | "over";

/** The sign in the state's pill: agreed or over, waiting, or turned down. */
const toneIcon: Record<AppointmentTone, IconName> = {
  confirmed: "check",
  waiting: "clock",
  refused: "close",
  over: "check",
};

/**
 * The day an appointment starts on, written out as on the sent screen ("Subota, 5. decembar"),
 * with the year when it is not this one. Bosnian names are written by hand (homeDayLine).
 */
export function appointmentLongDay(value: Date, locale: Locale, timeZone: string): string {
  const line = homeDayLine(value, locale, timeZone);
  if (!line) return "—";
  const year = appointmentDay(value.toISOString(), timeZone)?.slice(0, 4);
  const now = appointmentDay(new Date().toISOString(), timeZone)?.slice(0, 4);
  if (!year || year === now) return line;
  return locale === "bs" ? `${line} ${year}.` : `${line} ${year}`;
}

/**
 * One appointment as drawn on "Termini" (prototype v5): a band with its state, the business, what
 * it is, the day in a tile with the day written out and the hours, and under them what can be done
 * with it. A service, a rented vehicle and a stay all use it, so the list reads as one. The
 * appointment carries no photograph of the business, so the band shows the kind's sign.
 */
export function AppointmentCard({
  tile,
  spoken,
  day,
  hours,
  icon = "calendar",
  title,
  detail,
  state,
  tone,
  past = false,
  problem,
  detailHref,
  children,
}: {
  /** The appointment's own screen: the row with its day leads there. */
  detailHref?: string;
  /** The short weekday and the day of the month it starts on. */
  tile: { weekday: string; number: string };
  /** The same day in words, for a reader who cannot see the tile, when `day` is not given. */
  spoken: string;
  /** The day written out beside the tile ("Subota, 5. decembar"). */
  day?: string;
  /** When on that day, or until when: "10:00–10:45". */
  hours?: string;
  /** The sign of the kind in the band: a service, a vehicle or a stay. */
  icon?: IconName;
  title: ReactNode;
  detail: ReactNode;
  state: string;
  tone: AppointmentTone;
  /** Behind us: the same card without the band's colour. */
  past?: boolean;
  problem?: string;
  /** The actions, as `AppointmentAction` buttons and links. */
  children?: ReactNode;
}) {
  const t = useT();
  const when = (
    <>
      <span className={styles.tile} aria-hidden="true">
        <span>{tile.weekday}</span>
        <strong>{tile.number}</strong>
      </span>
      <span className={styles.whenText}>
        {day ? <strong>{day}</strong> : <span className={styles.spoken}>{spoken}</span>}
        {hours && <span dir="ltr">{hours}</span>}
      </span>
    </>
  );
  return (
    <article className={styles.card} data-past={past || undefined} data-look="trip">
      <div className={styles.body}>
        {/* The business's name keeps its own direction inside (its link); the heading follows
            the page, so in Arabic it stands on the right like the rest. */}
        <h3>{title}</h3>
        <p className={styles.detail}>{detail}</p>
        {detailHref ? (
          <Link className={styles.when} href={detailHref} prefetch={false}>
            {when}
            <span className={styles.spoken}>{t("Detalji termina")}</span>
            <Icon name="chevron" className={styles.whenGo} aria-hidden="true" />
          </Link>
        ) : (
          <div className={styles.when}>{when}</div>
        )}
        {children && <div className={styles.actions}>{children}</div>}
        {problem && (
          <p role="alert" className={styles.problem}>
            {problem}
          </p>
        )}
      </div>
      <div className={styles.band}>
        <span className={styles.bandSign} aria-hidden="true">
          <Icon name={icon} />
        </span>
        <span className={styles.state} data-tone={tone}>
          <Icon name={toneIcon[tone]} aria-hidden="true" />
          {state}
        </span>
      </div>
    </article>
  );
}

/**
 * A person gives her appointment up in a sheet that comes up from the foot of the screen: the
 * question is its title, under it what is being given up and what follows, and two buttons, the
 * one that gives it up and the one that keeps it. A slip of a finger on the card only opens the
 * sheet. The press that answers closes the sheet first, so the card shows what happened.
 */
export function CancelInSheet({
  label,
  disabled,
  question,
  about,
  note,
  extra,
  confirmLabel,
  keepLabel,
  className = styles.action,
  onConfirm,
}: {
  /** What stands on the button that opens the sheet ("Otkaži"). */
  label: ReactNode;
  disabled?: boolean;
  /** The sheet's title: "Otkazati termin?". */
  question: string;
  /** What is being given up: the business, what and when. */
  about?: ReactNode;
  /** What giving it up means. */
  note: string;
  /** Said under it where there is more to know: the business's own rule for a stay. */
  extra?: ReactNode;
  confirmLabel: string;
  keepLabel: string;
  /** The look of the opening button; a card's action unless the screen has its own. */
  className?: string;
  onConfirm: () => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        data-danger
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={question} closeLabel={t("Zatvori")}>
        <div className={styles.ask} data-design="cancel-sheet">
          {about && <p className={styles.askAbout}>{about}</p>}
          <p className={styles.askNote}>{note}</p>
          {extra}
          <div className={styles.askButtons}>
            <button
              type="button"
              className="button button-danger button-block"
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                onConfirm();
              }}
            >
              {confirmLabel}
            </button>
            <button
              type="button"
              className="button button-soft button-block"
              onClick={() => setOpen(false)}
            >
              {keepLabel}
            </button>
          </div>
        </div>
      </Sheet>
    </>
  );
}

/**
 * The owner's cards and a unit's archiving still ask on the button itself, in two presses: the
 * first turns the button into a question, the second answers it. The question goes away by itself
 * after a few seconds or when focus leaves. A person's own appointment asks in a sheet
 * (CancelInSheet).
 */
export function CancelAppointment({
  label,
  disabled,
  onConfirm,
}: {
  label: string;
  disabled?: boolean;
  onConfirm: () => void;
}) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const timer = window.setTimeout(() => setAsking(false), 5000);
    return () => window.clearTimeout(timer);
  }, [asking]);
  return (
    <button
      type="button"
      className={styles.action}
      data-danger
      data-asking={asking || undefined}
      disabled={disabled}
      onBlur={() => setAsking(false)}
      onClick={() => {
        setAsking(!asking);
        if (asking) onConfirm();
      }}
    >
      <span aria-live="polite">{asking ? t("Sigurno?") : label}</span>
    </button>
  );
}

/** "LH" for "Lejla Hodžić": the first letters of the first two words. */
export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * A request or a booking as the owner sees it, as drawn on the board "Zahtjevi i termini": who
 * asked (or a lock for a period the owner closed by hand), what and when, the amount or the
 * state, and the owner's actions under them.
 */
export function OwnerCard({
  who,
  detail,
  more,
  amount,
  state,
  tone,
  problem,
  children,
}: {
  /** The guest's name; null for a period the owner closed by hand. */
  who: string | null;
  detail: string;
  /** A second line under it: who comes to a stay. */
  more?: string;
  amount?: string;
  state?: string;
  tone?: AppointmentTone;
  problem?: string;
  children?: ReactNode;
}) {
  const t = useT();
  return (
    <article className={styles.card}>
      <div className={styles.top}>
        <span className={styles.avatar} aria-hidden="true" data-block={who === null || undefined}>
          {who === null ? <Icon name="lock" /> : initials(who) || "?"}
        </span>
        <div className={styles.what}>
          <h3 dir="auto">{who ?? t("Ručni unos")}</h3>
          <p dir="auto">{detail}</p>
          {more && <p>{more}</p>}
        </div>
        {state ? (
          <span className={styles.state} data-tone={tone}>
            {state}
          </span>
        ) : (
          amount && <strong className={styles.amount}>{amount}</strong>
        )}
      </div>
      {children && <div className={styles.actions}>{children}</div>}
      {problem && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
    </article>
  );
}

/**
 * The owner's coming requests and bookings, in the board's two groups: what waits for an answer,
 * with a word on what a request holds, and what is agreed or closed by hand.
 */
export function OwnerAgenda<T extends { id: string; status: string }>({
  entries,
  holds,
  children,
}: {
  entries: readonly T[];
  /** What a waiting request already holds, said under the waiting group. */
  holds: string;
  children: (entry: T) => ReactNode;
}) {
  const t = useT();
  const waiting = entries.filter((entry) => entry.status === "requested");
  const agreed = entries.filter((entry) => entry.status !== "requested");
  return (
    <div className={styles.list}>
      {waiting.length > 0 && (
        <section className={styles.group} aria-label={t("Čeka odgovor")}>
          <h3>
            {t("Čeka odgovor")} · {waiting.length}
          </h3>
          <div className={styles.cards}>{waiting.map(children)}</div>
          <p className={styles.lead}>{holds}</p>
        </section>
      )}
      {agreed.length > 0 && (
        <section className={styles.group} aria-label={t("Potvrđeno uskoro")}>
          <h3>{t("Potvrđeno uskoro")}</h3>
          <div className={styles.cards}>{agreed.map(children)}</div>
        </section>
      )}
    </div>
  );
}

/** The two ways to the business that every kind of appointment offers. */
export function BusinessActions({
  businessId,
  directions,
}: {
  businessId: string;
  /** Agreed and still ahead: the way there is worth showing. */
  directions: boolean;
}) {
  const t = useT();
  let messages: string | null = null;
  try {
    messages = messageLink({ kind: "business", targetId: businessId });
  } catch {
    // An id no message can go to: the card stays, without the link.
  }
  return (
    <>
      {directions && (
        <Link className={styles.action} href={`/djelatnosti/${businessId}/uputstva`}>
          <Icon name="route" aria-hidden="true" />
          {t("Uputstva")}
        </Link>
      )}
      {messages && (
        <Link className={styles.action} href={messages}>
          <Icon name="message" aria-hidden="true" />
          {t("Poruka")}
        </Link>
      )}
    </>
  );
}

export const appointmentAction = styles.action;
