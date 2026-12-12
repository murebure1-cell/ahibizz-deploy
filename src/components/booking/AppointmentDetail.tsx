"use client";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { appointmentClock } from "../../lib/appointment-display";
import { bookingMoney, bookingStatusLabels } from "../../lib/booking";
import {
  bookingActorRequest,
  bookingError,
  bookingRequest,
  bookingWrite,
} from "../../lib/booking-client";
import { dateKey } from "../../lib/booking-time";
import { initialLocationPoint } from "../../lib/business-location";
import {
  type AppointmentKind,
  type AppointmentStatus,
  appointmentActions,
  type CustomerAppointment,
  cancelConfirm,
  cancelKeep,
  cancelTexts,
} from "../../lib/customer-appointment";
import { msg } from "../../lib/i18n/translate";
import { messageLink } from "../../lib/messaging";
import { stayNights } from "../../lib/stays";
import { PayAtBusiness } from "../billing/BillingOffer";
import { Icon, type IconName } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { rentalError, writeRental } from "../rentals/rental-client";
import { CancelRule, CancelRuleReminder } from "../stays/StayRulesView";
import { stayError, writeStay } from "../stays/stay-client";
import { guestsLine, nightsText } from "../stays/stay-labels";
import { Row, RowGroup, rowStyles } from "../ui/Rows";
import { type AppointmentTone, appointmentLongDay, CancelInSheet } from "./AppointmentCard";
import styles from "./appointment-detail.module.css";
import cards from "./appointments.module.css";

const LocationMap = dynamic(
  () => import("../directory/LocationMap").then((module) => module.LocationMap),
  { ssr: false },
);

const signs: Record<AppointmentKind, IconName> = {
  service: "calendar",
  rental: "car",
  stay: "bed",
};
const kinds: Record<AppointmentKind, string> = {
  service: msg("Usluga"),
  rental: msg("Vozilo"),
  stay: msg("Jedinica"),
};
/** A stay and a rental are asked for and agreed; a service's appointment is held as well. */
const requestStates: Record<AppointmentStatus, string> = {
  requested: msg("Čeka potvrdu"),
  confirmed: msg("Potvrđeno"),
  declined: msg("Odbijeno"),
  cancelled: msg("Otkazano"),
  completed: msg("Održan"),
};
const tones: Record<AppointmentStatus, AppointmentTone> = {
  requested: "waiting",
  confirmed: "confirmed",
  declined: "refused",
  cancelled: "refused",
  completed: "over",
};
const cancelled: Record<AppointmentKind, string> = {
  service: msg("Termin je otkazan."),
  rental: msg("Najam je otkazan."),
  stay: msg("Boravak je otkazan."),
};
const cancelLabels: Record<AppointmentKind, string> = {
  service: msg("Otkaži termin"),
  rental: msg("Otkaži najam"),
  stay: msg("Otkaži boravak"),
};

/**
 * One appointment, rental or stay on its own screen, opened from its card in "Termini": the state,
 * when it is, what was asked for and at what price, where the business is with its place on the
 * map, and under them what the card offers too: a message, the way there, a review once it was
 * held, and giving it up, asked in a sheet. A stay also says who comes and, where the business
 * stated one, the rule of cancelling the request was sent under; the sheet reminds of it and the
 * button works as it always did. It changes nothing but the cancelling the card already does, by
 * the same calls.
 */
export function AppointmentDetail({
  appointment,
  accountId,
  now,
  request = bookingRequest,
}: {
  appointment: CustomerAppointment;
  accountId: string;
  /** The moment the page was read, so the server and the device offer the same actions. */
  now: string;
  request?: typeof bookingRequest;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [clock] = useState(() => new Date(now));
  const [change, setChange] = useState<{ status: AppointmentStatus; version: number } | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const current =
    change && change.version >= appointment.version ? { ...appointment, ...change } : appointment;
  const { kind, businessId, timezone } = current;
  const actions = appointmentActions(current, clock);
  const point = initialLocationPoint(current.place?.latitude, current.place?.longitude);
  const street = current.place?.addressLine?.trim();
  const city = current.place?.city?.trim();
  let messages: string | null = null;
  try {
    messages = messageLink({ kind: "business", targetId: businessId });
  } catch {
    // An id no message can go to: the screen stays, without the row.
  }

  const stay = kind === "stay";
  const from = stay ? new Date(`${current.startsAt}T12:00:00Z`) : new Date(current.startsAt);
  const to = stay ? new Date(`${current.endsAt}T12:00:00Z`) : new Date(current.endsAt);
  const zone = stay ? "UTC" : timezone;
  const fromDay = appointmentLongDay(from, locale, zone);
  const toDay = appointmentLongDay(to, locale, zone);
  const nights = stay ? stayNights(current.startsAt, current.endsAt) : 0;
  // The business's rule of cancelling, on the business's own clock.
  const rule = stay ? current.cancelRule : null;
  const today = dateKey(clock, timezone);
  const hours = stay
    ? ""
    : `${appointmentClock(current.startsAt, timezone)}–${appointmentClock(current.endsAt, timezone)}`;
  const state =
    kind === "service" ? t(bookingStatusLabels[current.status]) : t(requestStates[current.status]);

  async function cancel() {
    if (working) return;
    setWorking(true);
    setError("");
    setNotice("");
    const body = { action: "cancel", expectedVersion: current.version };
    try {
      if (kind === "service")
        await bookingActorRequest(accountId, request)(
          `entries/${current.id}/action`,
          bookingWrite("POST", body),
        );
      else if (kind === "rental")
        await writeRental(`decide/${businessId}/${current.id}`, accountId, body);
      else await writeStay(`decide/${businessId}/${current.id}`, accountId, body);
      setChange({ status: "cancelled", version: current.version + 1 });
      setNotice(t(cancelled[kind]));
    } catch (failure) {
      setError(
        t(
          kind === "service"
            ? bookingError(failure)
            : kind === "rental"
              ? rentalError(failure)
              : stayError(failure),
        ),
      );
    } finally {
      setWorking(false);
      // What the server holds now is read again: the state, the version and the place.
      router.refresh();
    }
  }

  const end = (label: string, day: string, time?: string): ReactNode => (
    <div className={styles.end}>
      <span className={styles.endLabel}>{label}</span>
      <strong className={styles.endDay}>{day}</strong>
      {time && <span className={styles.endTime}>{t("u {time}", { time })}</span>}
    </div>
  );

  return (
    <div className={styles.detail} data-design="appointment-detail" data-status={current.status}>
      <div className={styles.head}>
        <span className={styles.sign} aria-hidden="true">
          <Icon name={signs[kind]} />
        </span>
        <span className={cards.state} data-tone={tones[current.status]}>
          {state}
        </span>
      </div>
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className={styles.problem}>
          {error}
        </p>
      )}

      <section className={rowStyles.group} aria-label={t("Kada")}>
        <h2>{t("Kada")}</h2>
        {kind === "service" ? (
          <p className={styles.when}>
            <strong>{fromDay}</strong>
            <span dir="ltr">{hours}</span>
          </p>
        ) : (
          <div className={styles.ends}>
            {end(
              stay ? t("Dolazak") : t("Preuzimanje"),
              fromDay,
              stay ? undefined : appointmentClock(current.startsAt, timezone),
            )}
            {end(
              stay ? t("Odlazak") : t("Vraćanje"),
              toDay,
              stay ? undefined : appointmentClock(current.endsAt, timezone),
            )}
          </div>
        )}
      </section>

      <section className={rowStyles.group} aria-label={t("Detalji")}>
        <h2>{t("Detalji")}</h2>
        <dl className={styles.rows}>
          <div>
            <dt>{t(kinds[kind])}</dt>
            <dd dir="auto">{current.name ?? t("Termin")}</dd>
          </div>
          {current.durationMinutes ? (
            <div>
              <dt>{t("Trajanje")}</dt>
              <dd>
                <bdi>{current.durationMinutes} min</bdi>
              </dd>
            </div>
          ) : null}
          {stay && Number.isInteger(nights) && nights > 0 && (
            <div>
              <dt>{t("Trajanje")}</dt>
              <dd>{t(nightsText(nights), { count: nights })}</dd>
            </div>
          )}
          {stay && current.guests && (
            <div>
              <dt>{t("Ko dolazi")}</dt>
              <dd>
                {t(guestsLine(current.guests.children), {
                  adults: current.guests.adults,
                  children: current.guests.children,
                })}
              </dd>
            </div>
          )}
          {current.staffName && (
            <div>
              <dt>{t("Osoblje")}</dt>
              <dd dir="auto">
                {current.staffName}
                {current.womenOnly && ` · ${t("Samo žensko osoblje")}`}
              </dd>
            </div>
          )}
          {!current.staffName && current.womenOnly && (
            <div>
              <dt>{t("Osoblje")}</dt>
              <dd>{t("Samo žensko osoblje")}</dd>
            </div>
          )}
          <div>
            <dt>{kind === "service" ? t("Cijena") : t("Ukupno")}</dt>
            <dd>
              <bdi>{bookingMoney(current.amountMinor)}</bdi>
            </dd>
          </div>
        </dl>
        <p className={styles.note}>
          <PayAtBusiness />
        </p>
      </section>

      {rule && (
        <section className={rowStyles.group} aria-label={t("Pravila otkazivanja")}>
          <h2>{t("Pravila otkazivanja")}</h2>
          <div className={styles.rule}>
            <CancelRule
              days={rule.days}
              note={rule.note}
              stay={{ checkIn: current.startsAt, today }}
            />
          </div>
        </section>
      )}

      <section className={rowStyles.group} aria-label={t("Gdje")}>
        <h2>{t("Gdje")}</h2>
        <p className={styles.where}>
          <strong dir="auto">{street || current.businessTitle}</strong>
          {city && <span dir="auto">{city}</span>}
        </p>
        {point && (
          <div className={styles.map}>
            <LocationMap
              point={point}
              disabled
              readOnly
              category={current.place?.categoryName}
              onPoint={() => {}}
            />
          </div>
        )}
      </section>

      <RowGroup>
        {actions.directions && (
          <Row icon="route" title={t("Kako doći")} href={`/djelatnosti/${businessId}/uputstva`} />
        )}
        {messages && <Row icon="message" title={t("Poruka")} href={messages} />}
        {current.place && (
          <Row icon="shop" title={t("Profil djelatnosti")} href={`/djelatnosti/${businessId}`} />
        )}
        {actions.review && current.place && (
          <Row
            icon="star"
            title={t("Napiši recenziju")}
            href={`/djelatnosti/${businessId}#recenzije`}
          />
        )}
        {actions.cancel && (
          <CancelInSheet
            className={rowStyles.row}
            label={
              <>
                <Icon name="close" className={`${rowStyles.icon} ${styles.danger}`} />
                <span className={rowStyles.text}>
                  <span className={`${rowStyles.title} ${styles.danger}`}>
                    {t(cancelLabels[kind])}
                  </span>
                </span>
              </>
            }
            disabled={working}
            question={t(cancelTexts[kind].question)}
            about={
              <>
                <span dir="auto">{current.businessTitle}</span>
                {" · "}
                <span dir="auto">{current.name ?? t("Termin")}</span>
                {" · "}
                {fromDay}
                {kind === "service" ? (
                  <>
                    {" "}
                    <bdi dir="ltr">{hours}</bdi>
                  </>
                ) : (
                  `, ${t("do {when}", { when: toDay })}`
                )}
              </>
            }
            note={t(cancelTexts[kind].note)}
            extra={
              rule && (
                <CancelRuleReminder
                  days={rule.days}
                  note={rule.note}
                  checkIn={current.startsAt}
                  today={today}
                />
              )
            }
            confirmLabel={t(cancelConfirm)}
            keepLabel={t(cancelKeep)}
            onConfirm={() => void cancel()}
          />
        )}
      </RowGroup>
    </div>
  );
}
