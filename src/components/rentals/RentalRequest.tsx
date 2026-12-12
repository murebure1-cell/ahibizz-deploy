"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { appointmentClock, appointmentMoment } from "../../lib/appointment-display";
import { bookingMoney, bookingShortDate } from "../../lib/booking";
import { BookingRequestError, bookingAccountId } from "../../lib/booking-client";
import { addDays, dateKey, localInstant } from "../../lib/booking-time";
import { type BusinessMediaAsset, businessMediaUrl } from "../../lib/business-media";
import { appointmentPath } from "../../lib/customer-appointment";
import { msg } from "../../lib/i18n/translate";
import {
  type RentalChoice,
  rentalChooseDay,
  rentalDay,
  rentalDefaults,
  rentalInstant,
  rentalTimes,
  rentalUnits,
  rentalWhen,
} from "../../lib/rental-request";
import {
  type RentalIntent,
  RentalRecoveryRequired,
  rentalSubmissions,
} from "../../lib/rental-submission";
import {
  type RentalBooking,
  type RentalCatalog,
  type RentalInterval,
  type RentalVehicle,
  rentalQuote,
} from "../../lib/rentals";
import { stayCalendarMonth } from "../../lib/stay-calendar";
import { PayAtBusiness } from "../billing/BillingOffer";
import { appointmentLongDay } from "../booking/AppointmentCard";
import panel from "../booking/booking-panel.module.css";
import {
  requestFlow as flow,
  listenForOfferLink,
  OfferCard,
  PickedOffer,
  RangeCalendar,
  RangeEnd,
  RequestSent,
} from "../booking/RequestFlow";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { SendLabel } from "../ui/SendLabel";
import { Sheet } from "../ui/Sheet";
import { rentalError, useRentalRead, writeRental } from "./rental-client";
import { rentalFuels, rentalGears } from "./rental-labels";

type Photo = Pick<BusinessMediaAsset, "slot" | "kind" | "version" | "width" | "height">;
type Done = {
  id: string;
  name: string;
  businessTitle: string;
  status: RentalBooking["status"];
  from: string;
  to: string;
  total: number;
};
/** The sheet's steps: which vehicle, from when until when, the request before it goes, and that it went. */
type Step = "vehicle" | "dates" | "review" | "sent";

/** What a price is counted in, as it stands after the amount: "80,00 KM / 24 h". */
const per = { hour: "1 h", day: "24 h" } as const;
const states: Record<RentalBooking["status"], string> = {
  requested: msg("Čeka potvrdu djelatnosti"),
  confirmed: msg("Potvrđeno"),
  declined: msg("Odbijeno"),
  cancelled: msg("Otkazano"),
};
const noChoice: RentalChoice = { pickup: "", dropoff: "", choosingEnd: false };

/** The hour of one end of the rental: a list of half hours, under the end's day. */
function Hour({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  /** "09:00", or empty before the first offer is ready. */
  value: string;
  disabled: boolean;
  onChange: (hour: string) => void;
}) {
  const { t } = useI18n();
  return (
    <label className={flow.hour}>
      <select
        aria-label={`${label}: ${t("Vrijeme")}`}
        disabled={disabled || !value}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {/* Before the first offer is ready the tile shows a dash, not the first hour. */}
        {!value && <option value="">—</option>}
        {rentalTimes(value).map((time) => (
          <option key={time} value={time}>
            {t("u {time}", { time })}
          </option>
        ))}
      </select>
      <Icon name="chevron" aria-hidden="true" />
    </label>
  );
}

/**
 * Asking for a vehicle, as a visitor of the business's page sees it (fifth version, after
 * Airbnb's reservation): the vehicles as cards on the page, and a sheet that walks through the
 * request: which vehicle, pick-up and return in a month of days with their hours, the request
 * with what it comes to, and that it was sent and waits for the business. Nothing is paid in the
 * app and the price is the one the owner entered. The owner marks taken periods in the vehicle's
 * calendar instead (RentalCalendar).
 */
export function RentalRequest({
  businessId,
  catalog,
  photos = [],
  catalogRevision,
  onChangedOffer,
  onUncertain,
  useRead = useRentalRead,
  write = writeRental,
  account = bookingAccountId,
}: {
  businessId: string;
  catalog: RentalCatalog;
  photos?: Photo[];
  catalogRevision: number;
  /** The offer is no longer what was shown: read it again. */
  onChangedOffer: () => void;
  /** A request whose outcome is not known is handed to the recovery around this screen. */
  onUncertain: (intent: RentalIntent) => void;
  /** The three below are replaced only by the local preview, which has no server. */
  useRead?: typeof useRentalRead;
  write?: typeof writeRental;
  account?: () => Promise<string>;
}) {
  const { t, locale } = useI18n();
  const zone = catalog.timezone;
  const [carId, setCarId] = useState(catalog.vehicles[0]?.id ?? "");
  const car: RentalVehicle | undefined =
    catalog.vehicles.find((item) => item.id === carId) ?? catalog.vehicles[0];
  // The first offer depends on today's date, so it is made on the device, after the page is
  // drawn: the server and the device may stand on two sides of midnight.
  const [today, setToday] = useState("");
  const [month, setMonth] = useState("");
  const [when, setWhen] = useState<RentalChoice>(noChoice);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("dates");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState("");
  const [login, setLogin] = useState(false);
  const [revision, setRevision] = useState(0);
  const writing = useRef(false);
  useEffect(() => {
    const day = dateKey(new Date(), zone);
    const first = rentalDefaults(day);
    setToday(day);
    setWhen({ ...first, choosingEnd: false });
    setMonth(first.pickup.slice(0, 7));
  }, [zone]);

  const from = rentalInstant(when.pickup, zone);
  const to = rentalInstant(when.dropoff, zone);
  const valid = Boolean(from && to && Date.parse(from) >= Date.now() && from < to);
  const base = car ? `public/${businessId}/${car.id}` : null;
  const availability = useRead<{ available: boolean }>(
    base && valid && from && to
      ? `${base}/availability?${new URLSearchParams({ from, to })}`
      : null,
    undefined,
    revision + catalogRevision,
  );
  // The taken periods of the month on the calendar, a day wider on each side for its first and
  // last day on the clock of the business.
  const frame = month ? stayCalendarMonth(month) : null;
  const shown = frame
    ? {
        from: localInstant(addDays(frame.first, -1), 0, zone),
        to: localInstant(addDays(frame.end, 1), 0, zone),
      }
    : null;
  const calendar = useRead<{ entries: RentalInterval[] }>(
    base && shown?.from && shown.to
      ? `${base}/calendar?${new URLSearchParams({ from: shown.from, to: shown.to })}`
      : null,
    undefined,
    revision + catalogRevision,
  );
  // The bar at the foot of the profile ("Rezerviši") opens the request where it would only scroll.
  const several = catalog.vehicles.length > 1;
  const start = useRef<() => void>(() => {});
  start.current = () => {
    if (busy) return;
    setError("");
    setLogin(false);
    if (done) setDone(null);
    setStep(several ? "vehicle" : "dates");
    setOpen(true);
  };
  useEffect(() => listenForOfferLink("business-rentals", () => start.current()), []);
  if (!car) return null;

  const entries = calendar?.data?.entries ?? [];
  const occupied = valid && availability?.data?.available === false;
  const ready = Boolean(valid && availability?.data);
  const units = valid && from && to ? rentalUnits(car.priceUnit, from, to) : 0;
  const total = valid && from && to ? rentalQuote(car.priceMinor, car.priceUnit, from, to) : null;
  const sendable = ready && !occupied && total !== null;
  const year = today.slice(0, 4) || undefined;
  const pickupDay = when.pickup.slice(0, 10);
  const dropoffDay = when.dropoff.slice(0, 10);
  const marked =
    frame !== null &&
    Array.from({ length: frame.days }, (_, index) =>
      rentalDay(when, `${month}-${String(index + 1).padStart(2, "0")}`, entries, zone, today),
    ).some((day) => day.taken || day.part);
  const change = (next: Partial<{ pickup: string; dropoff: string }>) => {
    setWhen((current) => ({ ...current, ...rentalWhen(current, next) }));
    setError("");
  };
  const price = (item: RentalVehicle) => (
    <>
      <b>{bookingMoney(item.priceMinor)}</b> / {per[item.priceUnit]}
    </>
  );
  const traits = (item: RentalVehicle) =>
    [
      t(rentalFuels[item.fuel]),
      t(rentalGears[item.transmission]),
      item.year ? `${item.year}.` : "",
      t("{count} sjedišta", { count: item.seats }),
    ]
      .filter(Boolean)
      .join(" · ");
  const picture = (item: RentalVehicle, size: number) => {
    const photo = photos.find((image) => image.slot === item.photoSlot);
    return photo ? (
      <Image
        src={businessMediaUrl(businessId, photo, "public")}
        width={size}
        height={size}
        alt=""
        unoptimized
      />
    ) : undefined;
  };

  function openFor(item: RentalVehicle) {
    if (busy) return;
    setError("");
    setLogin(false);
    if (done) setDone(null);
    setCarId(item.id);
    setStep("dates");
    setOpen(true);
  }
  async function submit() {
    if (!car || !valid || !from || !to || !sendable || total === null || writing.current) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setLogin(false);
    try {
      const receipt = await rentalSubmissions.submit(
        {
          account: await account(),
          businessId,
          vehicleId: car.id,
          vehicleName: car.name,
          timezone: zone,
          kind: "customer",
          body: {
            requestId: crypto.randomUUID(),
            startsAt: from,
            endsAt: to,
            expectedVehicleVersion: car.version,
          },
        },
        write,
      );
      setDone({
        id: receipt.id,
        name: receipt.vehicleName || car.name,
        businessTitle: receipt.businessTitle,
        status: receipt.status,
        from,
        to,
        total,
      });
      setStep("sent");
      setRevision((value) => value + 1);
    } catch (failure) {
      if (failure instanceof RentalRecoveryRequired) {
        onUncertain(failure.intent);
        return;
      }
      setError(t(rentalError(failure)));
      if (failure instanceof BookingRequestError) {
        if (failure.status === 401) setLogin(true);
        if (failure.status === 409) {
          setRevision((value) => value + 1);
          if (failure.code.includes("VERSION") || failure.code.includes("OFFER")) onChangedOffer();
        }
      }
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const problem = (error || (valid && availability?.error)) && (
    <div role="alert" className={panel.error}>
      <p>{error || availability?.error}</p>
      <div className={panel.actions}>
        {login ? (
          <Link
            className={panel.minor}
            href={`/prijava?nastavi=${encodeURIComponent(`/djelatnosti/${businessId}#business-rentals`)}`}
          >
            {t("Prijavi se")}
          </Link>
        ) : (
          <button
            type="button"
            className={panel.minor}
            disabled={busy}
            onClick={() => {
              setError("");
              setRevision((value) => value + 1);
            }}
          >
            {t("Pokušaj ponovo")}
          </button>
        )}
      </div>
    </div>
  );
  const taken = occupied && (
    <p role="status" className={flow.taken}>
      {t("Automobil je zauzet u tom periodu.")}
    </p>
  );
  const titles: Record<Step, string> = {
    vehicle: t("Izaberi vozilo"),
    dates: t("Preuzimanje i vraćanje"),
    review: t("Pregled zahtjeva"),
    sent: t("Najam vozila"),
  };

  return (
    <section className={panel.panel} aria-label={t("Najam vozila")} data-design="rental-request">
      <header className={panel.head}>
        <h2>{t("Najam vozila")}</h2>
      </header>
      <div className={flow.offers}>
        {catalog.vehicles.map((item) => (
          <OfferCard
            key={item.id}
            picture={picture(item, 176)}
            sign="car"
            name={item.name}
            meta={traits(item)}
            about={item.description}
            price={price(item)}
            disabled={busy}
            onPress={() => openFor(item)}
          />
        ))}
      </div>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={titles[step]}
        closeLabel={t("Zatvori")}
        onBack={
          busy
            ? undefined
            : step === "review"
              ? () => setStep("dates")
              : step === "dates" && several
                ? () => setStep("vehicle")
                : undefined
        }
        backLabel={t("Nazad")}
      >
        {step === "vehicle" && (
          <div
            role="radiogroup"
            aria-label={t("Vozilo")}
            className={flow.offers}
            data-step="vehicle"
          >
            {catalog.vehicles.map((item) => (
              <OfferCard
                key={item.id}
                picture={picture(item, 176)}
                sign="car"
                name={item.name}
                meta={traits(item)}
                about={item.description}
                price={price(item)}
                chosen={item.id === car.id}
                disabled={busy}
                onPress={() => openFor(item)}
              />
            ))}
          </div>
        )}

        {step === "dates" && (
          <div className={flow.step} data-step="dates">
            <PickedOffer
              picture={picture(car, 112)}
              sign="car"
              name={car.name}
              meta={traits(car)}
              price={price(car)}
            />
            <div className={flow.ends}>
              <RangeEnd
                label={t("Preuzimanje")}
                day={pickupDay ? bookingShortDate(pickupDay, locale) : null}
                current={!when.choosingEnd}
                disabled={busy || !when.pickup}
                onPress={() => setWhen((current) => ({ ...current, choosingEnd: false }))}
              >
                <Hour
                  label={t("Preuzimanje")}
                  value={when.pickup.slice(11, 16)}
                  disabled={busy}
                  onChange={(hour) => change({ pickup: `${pickupDay}T${hour}` })}
                />
              </RangeEnd>
              <RangeEnd
                label={t("Vraćanje")}
                day={dropoffDay ? bookingShortDate(dropoffDay, locale) : null}
                current={when.choosingEnd}
                disabled={busy || !when.dropoff}
                onPress={() => setWhen((current) => ({ ...current, choosingEnd: true }))}
              >
                <Hour
                  label={t("Vraćanje")}
                  value={when.dropoff.slice(11, 16)}
                  disabled={busy}
                  onChange={(hour) => change({ dropoff: `${dropoffDay}T${hour}` })}
                />
              </RangeEnd>
            </div>
            <RangeCalendar
              month={month}
              today={today}
              loading={!when.pickup}
              frozen={busy}
              dayState={(day) => rentalDay(when, day, entries, zone, today)}
              onMonth={setMonth}
              onChoose={(day) => {
                setWhen((current) => rentalChooseDay(current, day, today));
                setError("");
              }}
            />
            <p className={flow.hint} aria-live="polite">
              {when.pickup && when.dropoff && !valid
                ? !from || !to
                  ? t("Izaberi drugi sat zbog promjene vremena.")
                  : t("Početak mora biti u budućnosti, a kraj nakon početka.")
                : marked
                  ? t("Precrtani dani su zauzeti. Crtica označava dan koji je zauzet dijelom.")
                  : when.choosingEnd
                    ? t("Izaberi dan vraćanja.")
                    : ""}
            </p>
            {taken}
            {problem}
            <div className={flow.foot}>
              <button
                type="button"
                className="button-link"
                disabled={busy || !today}
                onClick={() => {
                  const first = rentalDefaults(today);
                  setWhen({ ...first, choosingEnd: false });
                  setMonth(first.pickup.slice(0, 7));
                  setError("");
                }}
              >
                {t("Očisti datume")}
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={busy || !sendable}
                onClick={() => {
                  setError("");
                  setStep("review");
                }}
              >
                {t("Dalje")}
              </button>
            </div>
          </div>
        )}

        {step === "review" && (
          <div className={flow.step} data-step="review">
            <PickedOffer
              picture={picture(car, 112)}
              sign="car"
              name={car.name}
              meta={traits(car)}
            />
            <dl className={flow.rows}>
              <div>
                <dt>{t("Preuzimanje")}</dt>
                <dd>{from ? appointmentMoment(from, zone, locale, year) : "—"}</dd>
              </div>
              <div>
                <dt>{t("Vraćanje")}</dt>
                <dd>{to ? appointmentMoment(to, zone, locale, year) : "—"}</dd>
              </div>
            </dl>
            {total !== null && (
              <dl className={panel.summary}>
                <div>
                  <dt dir="auto">{car.name}</dt>
                  <dd>
                    {units} × {per[car.priceUnit]}
                  </dd>
                </div>
                <div>
                  <dt>{t("Cijena")}</dt>
                  <dd>
                    {bookingMoney(car.priceMinor)} / {per[car.priceUnit]}
                  </dd>
                </div>
                <div className={panel.total}>
                  <dt>{t("Ukupno")}</dt>
                  <dd>{bookingMoney(total)}</dd>
                </div>
              </dl>
            )}
            <div className={flow.notes}>
              <p>
                {car.priceUnit === "hour"
                  ? t("Obračun po započetom satu.")
                  : t("Obračun po započeta 24 sata.")}{" "}
                <PayAtBusiness /> {t("Tvoje ime i email dijele se s vlasnikom radi dogovora.")}
              </p>
              <p>{t("Zahtjev odmah zauzima vozilo. Vlasnik ga potvrđuje ili odbija.")}</p>
            </div>
            {taken}
            {problem}
            <div className={flow.foot}>
              <button
                type="button"
                className="button button-primary button-block"
                disabled={busy || !sendable}
                onClick={() => void submit()}
              >
                <SendLabel busy={busy} label={t("Pošalji zahtjev")} busyLabel={t("Slanje…")} />
              </button>
            </div>
          </div>
        )}

        {step === "sent" && done && (
          <RequestSent
            businessId={businessId}
            businessTitle={done.businessTitle}
            state={t(states[done.status])}
            waiting={done.status === "requested"}
            day={appointmentLongDay(new Date(done.from), locale, zone)}
            large={appointmentClock(done.from, zone)}
            what={
              <>
                <span dir="auto">{done.name}</span>
                {" · "}
                {t("do {when}", { when: appointmentMoment(done.to, zone, locale, year) })}
                {" · "}
                {bookingMoney(done.total)}
              </>
            }
            note={t("Vozilo je zauzeto za tebe dok {ime} ne potvrdi ili odbije zahtjev.", {
              ime: done.businessTitle,
            })}
            detailHref={appointmentPath("rental", done.id)}
            onDone={() => setOpen(false)}
          />
        )}
      </Sheet>
    </section>
  );
}
