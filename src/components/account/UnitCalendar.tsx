"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { bookingDate, bookingMonth, bookingWeekdays } from "../../lib/booking";
import { BookingRequestError } from "../../lib/booking-client";
import { addDays, dateKey, localInstant } from "../../lib/booking-time";
import { msg } from "../../lib/i18n/translate";
import { ownerAgendaEmpty, ownerDecisionNotice } from "../../lib/owner-decision";
import { dayRange } from "../../lib/rental-request";
import {
  type RentalIntent,
  RentalRecoveryRequired,
  rentalSubmissions,
} from "../../lib/rental-submission";
import type { RentalBooking, RentalCatalog } from "../../lib/rentals";
import { stayCalendarMonth } from "../../lib/stay-calendar";
import { type StayIntent, StayRecoveryRequired, staySubmissions } from "../../lib/stay-submission";
import type { StayBooking, StayCatalog } from "../../lib/stays";
import {
  closePlan,
  type DayRange,
  daySummary,
  type KeptRange,
  openPlan,
  rentalDayInstants,
  rentalSpan,
  splitAfter,
  staySpan,
  type UnitDayState,
  type UnitSpan,
  unitDayState,
} from "../../lib/unit-calendar";
import type { DirectoryBusiness } from "../../server/directory/types";
import { OwnerAgenda } from "../booking/AppointmentCard";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { RentalEntry } from "../rentals/RentalEntries";
import { rentalError, useRentalRead, writeRental } from "../rentals/rental-client";
import { rentalFuels, rentalGears } from "../rentals/rental-labels";
import { StayEntry } from "../stays/StayEntries";
import { stayError, useStayRead, writeStay } from "../stays/stay-client";
import { bedsText, unitKinds } from "../stays/stay-labels";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import screen from "./screen.module.css";
import styles from "./unit-calendar.module.css";

const RentalFleet = dynamic(() => import("../rentals/RentalFleet").then((m) => m.RentalFleet));
const StayUnits = dynamic(() => import("../stays/StayUnits").then((m) => m.StayUnits));

type Unit = { id: string; name: string; version: number; detail: string };
type Entry = StayBooking | RentalBooking;
type Offer = {
  eligible: boolean;
  zone: string;
  units: Unit[];
  upcoming: Entry[];
};
/** The longest run of days one choice may hold: the server reads a year at most. */
const longestChoice = 180;
const stateLabels: Record<UnitDayState, string> = {
  free: msg("Slobodno"),
  closed: msg("Zatvoreno"),
  booked: msg("Potvrđeno"),
  requested: msg("Čeka odgovor"),
};
const legend: UnitDayState[] = ["free", "closed", "booked", "requested"];
const isLive = (entry: Entry) => entry.status === "requested" || entry.status === "confirmed";

/**
 * The owner's calendar of one room, apartment or vehicle (fifth version; Airbnb's host calendar
 * as the model): the unit at the top, a month of days coloured by what holds them, and a choice
 * of days that the sheet "Dostupnost" closes or opens. Requests that wait for an answer stand
 * above the month, agreed stays under it. There is no price by day. Units are added and edited on
 * the screen this one opens from the unit's sheet.
 */
export function UnitCalendar({
  kind,
  business,
  accountId,
}: {
  kind: "stay" | "rental";
  business: DirectoryBusiness;
  accountId: string;
}) {
  const { t, locale } = useI18n();
  const toast = useToast();
  const stay = kind === "stay";
  const [revision, setRevision] = useState(0);
  const [unitId, setUnitId] = useState<string | null>(null);
  const [chosenMonth, setMonth] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [sheet, setSheet] = useState<"unit" | "availability" | null>(null);
  const [choice, setChoice] = useState<"open" | "closed" | null>(null);
  const [managing, setManaging] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<StayIntent | RentalIntent | null>(null);
  const writing = useRef(false);

  // Whatever the last write left without an answer is asked again before anything new is sent.
  useEffect(() => {
    const submissions = stay ? staySubmissions : rentalSubmissions;
    if (submissions.previouslyUsed()) setPending(submissions.pending(accountId));
  }, [stay, accountId]);

  const stayOffer = useStayRead<StayCatalog>(
    stay ? `owner/${business.id}` : null,
    accountId,
    revision,
  );
  const rentalOffer = useRentalRead<RentalCatalog>(
    stay ? null : `owner/${business.id}`,
    accountId,
    revision,
  );
  const offerRead = stay ? stayOffer : rentalOffer;
  const lastOffer = useRef<Offer | null>(null);
  if (stayOffer?.data)
    lastOffer.current = {
      eligible: stayOffer.data.eligible,
      zone: stayOffer.data.timezone,
      upcoming: stayOffer.data.upcoming ?? [],
      units: stayOffer.data.units.map((unit) => ({
        id: unit.id,
        name: unit.name,
        version: unit.version,
        detail: `${t(unitKinds[unit.type])} · ${t(bedsText(unit.beds), { count: unit.beds })}`,
      })),
    };
  else if (rentalOffer?.data)
    lastOffer.current = {
      eligible: rentalOffer.data.eligible,
      zone: rentalOffer.data.timezone,
      upcoming: rentalOffer.data.upcoming ?? [],
      units: rentalOffer.data.vehicles.map((car) => ({
        id: car.id,
        name: car.name,
        version: car.version,
        detail: [car.year, t(rentalFuels[car.fuel]), t(rentalGears[car.transmission])]
          .filter(Boolean)
          .join(" · "),
      })),
    };
  else if (offerRead?.error) lastOffer.current = null;
  const offer = lastOffer.current;
  const zone = offer?.zone ?? "Europe/Sarajevo";
  const now = Date.now();
  const today = dateKey(new Date(now), zone);
  const unit = offer?.units.find((item) => item.id === unitId) ?? offer?.units[0];
  const month = chosenMonth ?? today.slice(0, 7);
  const { first, end, next, previous, days, weekdayOffset } = stayCalendarMonth(month);

  /** The server takes local days for a stay and instants for a vehicle. */
  function period(start: string, stop: string) {
    if (stay) return `from=${start}&to=${stop}`;
    const a = localInstant(start, 0, zone);
    const b = localInstant(stop, 0, zone);
    return a && b ? new URLSearchParams({ from: a, to: b }).toString() : null;
  }
  const base = unit && !managing ? `owner/${business.id}/${unit.id}/calendar?` : null;
  const monthPeriod = period(first, end);
  const monthPath = base && monthPeriod ? base + monthPeriod : null;
  // A choice that runs out of the shown month is read on its own, so the plan sees all of it.
  const beyond = from && (from < first || addDays(until, 1) > end);
  const choicePeriod = beyond ? period(from, addDays(until, 1)) : null;
  const choicePath = base && choicePeriod ? base + choicePeriod : null;
  const stayMonth = useStayRead<{ entries: StayBooking[] }>(
    stay ? monthPath : null,
    accountId,
    revision,
  );
  const rentalMonth = useRentalRead<{ entries: RentalBooking[] }>(
    stay ? null : monthPath,
    accountId,
    revision,
  );
  const stayChoice = useStayRead<{ entries: StayBooking[] }>(
    stay ? choicePath : null,
    accountId,
    revision,
  );
  const rentalChoice = useRentalRead<{ entries: RentalBooking[] }>(
    stay ? null : choicePath,
    accountId,
    revision,
  );
  const monthRead = stay ? stayMonth : rentalMonth;
  const choiceRead = stay ? stayChoice : rentalChoice;
  // The month keeps its last days while it is read again after a change.
  const lastMonth = useRef<{ path: string; entries: Entry[] } | null>(null);
  if (monthPath && monthRead?.data)
    lastMonth.current = { path: monthPath, entries: monthRead.data.entries };
  const monthEntries =
    monthRead?.data?.entries ??
    (lastMonth.current?.path === monthPath && !monthRead?.error ? lastMonth.current.entries : null);
  const entries: Entry[] = [...(monthEntries ?? [])];
  for (const entry of choiceRead?.data?.entries ?? [])
    if (!entries.some((known) => known.id === entry.id)) entries.push(entry);
  const spans: UnitSpan[] = entries.map((entry) =>
    "checkIn" in entry ? staySpan(entry, today) : rentalSpan(entry, zone, now),
  );
  const ready = Boolean(monthRead?.data && (!beyond || choiceRead?.data));
  const summary = from ? daySummary(from, until, spans, today) : null;
  const count = from
    ? (Date.parse(`${until}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1
    : 0;
  const canSave =
    ready &&
    !working &&
    !pending &&
    Boolean(offer?.eligible) &&
    summary !== null &&
    (choice === "closed" ? summary.free > 0 : choice === "open" && summary.closed > 0);
  const failureText = stay ? stayError : rentalError;

  function refresh() {
    setRevision((value) => value + 1);
  }
  function clear() {
    setFrom("");
    setUntil("");
    setError("");
  }
  function pick(day: string) {
    if (day < today) return;
    setError("");
    if (from && from === until && day > from) {
      const last = addDays(from, longestChoice - 1);
      setUntil(day > last ? last : day);
    } else if (from && from === until && day === from) clear();
    else {
      setFrom(day);
      setUntil(day);
    }
  }
  function browse(target: string | null) {
    if (target) setMonth(target);
  }
  function openAvailability() {
    if (!summary) return;
    const closed = summary.closed + summary.locked;
    setChoice(
      summary.free > 0 && closed === 0
        ? "open"
        : summary.free === 0 && closed > 0
          ? "closed"
          : null,
    );
    setError("");
    setSheet("availability");
  }

  const sendStay = (path: string, account: string, body: StayIntent["body"]) =>
    writeStay<{ entry: StayBooking }>(path, account, body);
  /** One closed period; a part kept from a withdrawn one keeps that one's own outer edge. */
  async function close(target: Unit, range: DayRange, kept?: KeptRange) {
    if (stay) {
      await staySubmissions.submit(
        {
          account: accountId,
          businessId: business.id,
          unitId: target.id,
          kind: "block",
          body: {
            requestId: crypto.randomUUID(),
            expectedUnitVersion: target.version,
            checkIn: range.from,
            checkOut: range.to,
          },
        },
        sendStay,
      );
      return;
    }
    let instants = rentalDayInstants(range, zone, Date.now());
    if (kept) {
      const original = entries.find((entry) => entry.id === kept.of.id);
      const edge = localInstant(kept.side === "before" ? range.to : range.from, 0, zone);
      instants =
        original && "startsAt" in original && edge
          ? kept.side === "before"
            ? { startsAt: original.startsAt, endsAt: edge }
            : { startsAt: edge, endsAt: original.endsAt }
          : null;
    }
    if (!instants || instants.startsAt >= instants.endsAt)
      throw new BookingRequestError("INVALID_RENTAL_INTERVAL", 400);
    await rentalSubmissions.submit(
      {
        account: accountId,
        businessId: business.id,
        vehicleId: target.id,
        vehicleName: target.name,
        timezone: zone,
        kind: "block",
        body: {
          requestId: crypto.randomUUID(),
          expectedVehicleVersion: target.version,
          ...instants,
        },
      },
      writeRental,
    );
  }
  async function save() {
    if (writing.current || !unit || !from || !choice || !canSave) return;
    writing.current = true;
    setWorking(true);
    setError("");
    let closingAgain = false;
    try {
      if (choice === "closed") {
        const runs = closePlan(from, until, spans, today);
        for (const run of stay ? runs : splitAfter(runs, today)) await close(unit, run);
      } else {
        const plan = openPlan(from, until, spans, today);
        const write = stay ? writeStay : writeRental;
        for (const span of plan.cancel)
          await write(`decide/${business.id}/${span.id}`, accountId, {
            action: "cancel",
            expectedVersion: span.version,
          });
        closingAgain = true;
        for (const kept of plan.keep) await close(unit, kept, kept);
      }
      setSheet(null);
      clear();
      toast(choice === "closed" ? t("Dani su zatvoreni.") : t("Dani su otvoreni."));
    } catch (failure) {
      if (failure instanceof StayRecoveryRequired || failure instanceof RentalRecoveryRequired) {
        setPending(failure.intent);
        setSheet(null);
      } else {
        const text = t(failureText(failure));
        setError(
          closingAgain
            ? `${t("Dio perioda nije ponovo zatvoren. Provjeri kalendar.")} ${text}`
            : text,
        );
      }
    } finally {
      writing.current = false;
      setWorking(false);
      refresh();
    }
  }
  async function recover() {
    if (writing.current || !pending) return;
    writing.current = true;
    setWorking(true);
    setError("");
    try {
      if ("unitId" in pending) await staySubmissions.retry(pending, sendStay);
      else await rentalSubmissions.retry(pending, writeRental);
      setPending(null);
      toast(t("Prethodni zahtjev je potvrđen u evidenciji."));
    } catch (failure) {
      if (failure instanceof StayRecoveryRequired || failure instanceof RentalRecoveryRequired)
        return;
      const submissions = "unitId" in pending ? staySubmissions : rentalSubmissions;
      if (!submissions.pending(pending.account)) setPending(null);
      setError(t(failureText(failure)));
    } finally {
      writing.current = false;
      setWorking(false);
      refresh();
    }
  }

  if (offerRead?.error && !offer)
    return (
      <div className={screen.failure} role="status">
        <p>{offerRead.error}</p>
        <button type="button" className={screen.textButton} onClick={refresh}>
          {t("Pokušaj ponovo")}
        </button>
      </div>
    );
  if (!offer)
    return (
      <div
        className={`ui-skeleton ${styles.loading}`}
        role="status"
        aria-label={t("Učitavanje kalendara")}
      />
    );
  // With nothing to show a calendar of, or on the way from the unit's sheet: the screen that
  // adds and edits rooms or vehicles, as before.
  if (!unit || managing)
    return (
      <div className={styles.calendar}>
        {unit && (
          <button
            type="button"
            className={`${screen.textButton} ${styles.backToCalendar}`}
            onClick={() => {
              setManaging(false);
              refresh();
            }}
          >
            {t("Nazad na kalendar")}
          </button>
        )}
        {stay ? (
          <StayUnits
            agenda={!unit}
            businessId={business.id}
            businessTitle={business.title}
            actor={accountId}
            photos={business.media?.gallery}
            mediaOnReview={business.pendingMedia}
          />
        ) : (
          <RentalFleet
            agenda={!unit}
            businessId={business.id}
            actor={accountId}
            photos={business.media?.gallery}
            mediaOnReview={business.pendingMedia}
          />
        )}
      </div>
    );

  const waiting = offer.upcoming.filter((entry) => entry.status === "requested");
  const agreed = offer.upcoming.filter(
    (entry) => entry.status !== "requested" && entry.kind !== "block",
  );
  const stop = from ? addDays(until, 1) : "";
  const chosenEntries = from
    ? entries.filter((entry, index) => {
        const span = spans[index];
        return isLive(entry) && span && span.from < stop && span.to > from;
      })
    : [];
  const decided = (action: "approve" | "decline" | "cancel") => {
    toast(t(ownerDecisionNotice(kind, action)));
    refresh();
  };
  const card = (entry: Entry) =>
    "checkIn" in entry ? (
      <StayEntry key={entry.id} owner actor={accountId} entry={entry} changed={decided} />
    ) : (
      <RentalEntry key={entry.id} owner actor={accountId} entry={entry} changed={decided} />
    );
  const rangeText = from ? dayRange(from, until, locale) : "";
  const countText = t(stay ? "Odabrano noći: {count}" : "Odabrano dana: {count}", { count });

  return (
    <div className={styles.calendar} data-design="unit-calendar">
      {waiting.length > 0 && (
        <OwnerAgenda
          entries={waiting}
          holds={
            stay
              ? t("Zahtjev već drži te noći. Odbijanje ih odmah oslobađa.")
              : t("Zahtjev već drži to vrijeme. Odbijanje ga odmah oslobađa.")
          }
        >
          {card}
        </OwnerAgenda>
      )}
      <button
        type="button"
        className={styles.unit}
        aria-haspopup="dialog"
        aria-label={`${t(stay ? "Jedinica" : "Vozilo")}: ${unit.name}`}
        onClick={() => setSheet("unit")}
      >
        <span className={styles.unitIcon} aria-hidden="true">
          <Icon name={stay ? "bed" : "car"} />
        </span>
        <span className={styles.unitText}>
          <strong dir="auto">{unit.name}</strong>
          {unit.detail && <small dir="auto">{unit.detail}</small>}
        </span>
        <Icon name="chevron" className={styles.unitChevron} aria-hidden="true" />
      </button>

      <section className={styles.monthBlock} aria-label={bookingMonth(month, locale)}>
        <div className={styles.month}>
          <h3 aria-live="polite">{bookingMonth(month, locale)}</h3>
          <span className={styles.arrows}>
            <button
              type="button"
              className={screen.round}
              aria-label={t("Prethodni mjesec")}
              disabled={!previous}
              onClick={() => browse(previous)}
            >
              <Icon name="chevron" className={styles.previous} />
            </button>
            <button
              type="button"
              className={screen.round}
              aria-label={t("Sljedeći mjesec")}
              disabled={!next}
              onClick={() => browse(next)}
            >
              <Icon name="chevron" />
            </button>
          </span>
        </div>
        <div className={styles.weekdays} aria-hidden="true">
          {bookingWeekdays(locale).map((name, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: The seven weekdays never reorder.
            <span key={index}>{name}</span>
          ))}
        </div>
        {monthRead?.error ? (
          <div className={screen.failure} role="alert">
            <p>{monthRead.error}</p>
            <button type="button" className={screen.textButton} onClick={refresh}>
              {t("Pokušaj ponovo")}
            </button>
          </div>
        ) : (
          <div className={styles.days} data-loading={monthEntries ? undefined : ""}>
            {Array.from({ length: weekdayOffset }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: Empty cells before the first day.
              <span key={`empty-${index}`} />
            ))}
            {Array.from({ length: days }, (_, index) => {
              const day = `${month}-${String(index + 1).padStart(2, "0")}`;
              const state = monthEntries ? unitDayState(day, spans) : "free";
              const inChoice = Boolean(from) && day >= from && day <= until;
              return (
                <button
                  type="button"
                  key={day}
                  className={styles.day}
                  data-state={state}
                  data-past={day < today ? "" : undefined}
                  data-edge={inChoice && (day === from || day === until) ? "" : undefined}
                  aria-current={day === today ? "date" : undefined}
                  aria-pressed={inChoice}
                  aria-label={`${bookingDate(`${day}T12:00:00Z`, "UTC", { locale })}, ${t(stateLabels[state])}`}
                  disabled={day < today || !monthEntries}
                  onClick={() => pick(day)}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
        )}
        <ul className={styles.legend}>
          {legend.map((state) => (
            <li key={state}>
              <span className={styles.swatch} data-state={state} aria-hidden="true" />
              {t(stateLabels[state])}
            </li>
          ))}
        </ul>
      </section>

      {pending && (
        <section className={`${screen.card} ${styles.choice}`} aria-live="polite">
          <div className={styles.choiceText}>
            <strong>{t("Ishod zahtjeva još nije potvrđen.")}</strong>
          </div>
          <div className={styles.choiceActions}>
            <button
              type="button"
              className="button button-ink"
              disabled={working}
              onClick={() => void recover()}
            >
              {t("Provjeri isti zahtjev")}
            </button>
          </div>
          {error && sheet === null && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
        </section>
      )}
      {from ? (
        <section className={`${screen.card} ${styles.choice}`} aria-live="polite">
          <div className={styles.choiceText}>
            <strong>{rangeText}</strong>
            <span className={screen.muted}>{countText}</span>
          </div>
          <div className={styles.choiceActions}>
            {offer.eligible && (
              <button
                type="button"
                className="button button-ink"
                disabled={Boolean(pending) || !ready}
                onClick={openAvailability}
              >
                {t("Dostupnost")}
              </button>
            )}
            <button type="button" className={screen.textButton} onClick={clear}>
              {t("Poništi odabir")}
            </button>
          </div>
        </section>
      ) : (
        <p className={screen.muted}>
          {offer.eligible
            ? t("Odaberi dane u kalendaru da ih zatvoriš ili otvoriš.")
            : t("Kalendar se trenutno može samo pregledati.")}
        </p>
      )}
      {chosenEntries.length > 0 && (
        <section className={styles.entries} aria-label={t("Na odabrane dane")}>
          <h3>{t("Na odabrane dane")}</h3>
          {chosenEntries.map(card)}
        </section>
      )}
      {agreed.length > 0 && (
        <OwnerAgenda entries={agreed} holds="">
          {card}
        </OwnerAgenda>
      )}
      {waiting.length === 0 && agreed.length === 0 && (
        <p className={screen.muted}>{t(ownerAgendaEmpty(kind))}</p>
      )}

      <Sheet
        open={sheet === "unit"}
        onClose={() => setSheet(null)}
        title={t(stay ? "Jedinica" : "Vozilo")}
        closeLabel={t("Zatvori")}
      >
        <div
          className={styles.options}
          role="radiogroup"
          aria-label={t(stay ? "Jedinica" : "Vozilo")}
        >
          {offer.units.map((item) => (
            // biome-ignore lint/a11y/useSemanticElements: A row with two lines of text is the radio.
            <button
              type="button"
              role="radio"
              key={item.id}
              className={styles.option}
              aria-checked={item.id === unit.id}
              onClick={() => {
                setUnitId(item.id);
                clear();
                setSheet(null);
              }}
            >
              <span className={styles.optionText}>
                <strong dir="auto">{item.name}</strong>
                {item.detail && <small dir="auto">{item.detail}</small>}
              </span>
              <span className={styles.radio} aria-hidden="true" />
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`${screen.textButton} ${styles.manage}`}
          onClick={() => {
            setSheet(null);
            clear();
            setManaging(true);
          }}
        >
          {t(stay ? "Uredi jedinice" : "Uredi vozila")}
        </button>
      </Sheet>

      <Sheet
        open={sheet === "availability"}
        onClose={() => {
          if (!working) setSheet(null);
        }}
        title={t("Dostupnost")}
        closeLabel={t("Zatvori")}
      >
        <p className={styles.sheetLead}>
          <strong>{rangeText}</strong>
          <span>{countText}</span>
        </p>
        <div className={styles.options} role="radiogroup" aria-label={t("Dostupnost")}>
          {(["open", "closed"] as const).map((value) => (
            // biome-ignore lint/a11y/useSemanticElements: A row with two lines of text is the radio.
            <button
              type="button"
              role="radio"
              key={value}
              className={styles.option}
              aria-checked={choice === value}
              disabled={working}
              onClick={() => {
                setChoice(value);
                setError("");
              }}
            >
              <span className={styles.optionText}>
                <strong>{t(value === "open" ? "Otvoreno" : "Zatvoreno")}</strong>
                <small>
                  {value === "open"
                    ? t("Ljudi mogu poslati zahtjev za odabrane datume.")
                    : t("Niko ne može rezervisati odabrane datume.")}
                </small>
              </span>
              <span className={styles.radio} aria-hidden="true" />
            </button>
          ))}
        </div>
        {summary && summary.taken > 0 && (
          <p className={styles.note}>
            {t("Dani koje neko drži ili je zatražio ostaju kakvi jesu.")}
          </p>
        )}
        {summary && summary.locked > 0 && (
          <p className={styles.note}>
            {t("Zatvoreni period koji je već počeo ne može se otvoriti.")}
          </p>
        )}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <button
          type="button"
          className="button button-ink button-block"
          disabled={!canSave}
          onClick={() => void save()}
        >
          {working ? t("Čuvanje…") : t("Sačuvaj")}
        </button>
      </Sheet>
    </div>
  );
}
