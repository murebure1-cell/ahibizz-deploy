"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { accountSectionPath } from "../../lib/account-return";
import { appointmentDate } from "../../lib/appointment-display";
import { bookingMoney, bookingShortDate } from "../../lib/booking";
import { BookingRequestError, bookingAccountId } from "../../lib/booking-client";
import { dateKey } from "../../lib/booking-time";
import { type BusinessMediaAsset, businessMediaUrl } from "../../lib/business-media";
import { appointmentPath } from "../../lib/customer-appointment";
import { msg } from "../../lib/i18n/translate";
import { dayRange } from "../../lib/rental-request";
import { stayCalendarMonth } from "../../lib/stay-calendar";
import { noStayChoice, type StayChoice, stayChoose, stayDay } from "../../lib/stay-request";
import { type StayIntent, StayRecoveryRequired, staySubmissions } from "../../lib/stay-submission";
import {
  type StayBooking,
  type StayCatalog,
  type StayInterval,
  type StayRequestInput,
  type StayUnit,
  stayGuestLimit,
  stayGuestsFit,
  stayNights,
  stayQuote,
} from "../../lib/stays";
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
import { useI18n } from "../i18n/LocaleProvider";
import { SendLabel } from "../ui/SendLabel";
import { Sheet } from "../ui/Sheet";
import { GuestCounters } from "./GuestCounters";
import { StayRulesInRequest, StayRulesRows } from "./StayRulesView";
import { stayError, useStayRead, writeStay } from "./stay-client";
import {
  bedsText,
  capacitySentence,
  capacityText,
  guestsLine,
  guestsText,
  nightsText,
  unitKinds,
} from "./stay-labels";

type Photo = Pick<BusinessMediaAsset, "slot" | "kind" | "version" | "width" | "height">;
type Done = {
  id: string;
  name: string;
  businessTitle: string;
  status: StayBooking["status"];
  checkIn: string;
  checkOut: string;
  total: number;
  /** Everyone who comes, as the server kept it. */
  guests: number;
};
/**
 * The sheet's steps: which unit, which nights, who comes, the request before it goes, and that
 * it went.
 */
type Step = "unit" | "dates" | "guests" | "review" | "sent";
const oneAdult = { adults: 1, children: 0 };

const states: Record<StayBooking["status"], string> = {
  requested: msg("Čeka potvrdu djelatnosti"),
  confirmed: msg("Potvrđeno"),
  declined: msg("Odbijeno"),
  cancelled: msg("Otkazano"),
};

/**
 * Booking a stay, as a visitor of the business's page sees it (fifth version, after Airbnb's
 * reservation): the units as cards on the page, and a sheet that walks through the request:
 * which unit, arrival and departure in a month of nights, who comes ("Ko dolazi?", adults and
 * children within what the unit takes), the request with what it comes to and the business's
 * rules, and that it was sent and waits for the business. Nothing is paid in the app and the
 * price is the one the owner entered. The owner marks taken nights in the unit's calendar
 * (StayCalendar). Under the units stands "Šta treba znati": the business's house rules and its
 * rule of cancelling, where it entered them.
 */
export function StayRequest({
  businessId,
  catalog,
  photos = [],
  catalogRevision,
  onChangedOffer,
  useRead = useStayRead,
  write = writeStay,
  account = bookingAccountId,
}: {
  businessId: string;
  catalog: StayCatalog;
  photos?: Photo[];
  catalogRevision: number;
  /** The offer is no longer what was shown: read it again. */
  onChangedOffer: () => void;
  /** The three below are replaced only by the local preview, which has no server. */
  useRead?: typeof useStayRead;
  write?: typeof writeStay;
  account?: () => Promise<string>;
}) {
  const { t, locale } = useI18n();
  const zone = catalog.timezone;
  const [unitId, setUnitId] = useState(catalog.units[0]?.id ?? "");
  const unit = catalog.units.find((item) => item.id === unitId) ?? catalog.units[0];
  // Today depends on the device's clock, so it is read after the page is drawn: the server
  // and the device may stand on two sides of midnight.
  const [today, setToday] = useState("");
  const [month, setMonth] = useState("");
  const [choice, setChoice] = useState<StayChoice>(noStayChoice);
  const [guests, setGuests] = useState(oneAdult);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("dates");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [login, setLogin] = useState(false);
  const [pending, setPending] = useState<StayIntent | null>(null);
  const [revision, setRevision] = useState(0);
  const writing = useRef(false);
  useEffect(() => {
    const day = dateKey(new Date(), zone);
    setToday(day);
    setMonth(day.slice(0, 7));
  }, [zone]);
  // A request whose outcome was never confirmed, kept from an earlier visit, is checked first.
  useEffect(() => {
    if (!staySubmissions.previouslyUsed()) return;
    let live = true;
    void account()
      .then((id) => {
        const saved = staySubmissions.pending(id);
        if (live && saved && saved.businessId === businessId) setPending(saved);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [account, businessId]);

  const frame = month ? stayCalendarMonth(month) : null;
  const base = unit ? `public/${businessId}/${unit.id}` : null;
  const calendar = useRead<{ entries: (StayBooking | StayInterval)[] }>(
    base && frame ? `${base}/calendar?from=${frame.first}&to=${frame.end}` : null,
    undefined,
    revision + catalogRevision,
  );
  const entries = (calendar?.data?.entries ?? []).filter(
    (entry) => !("status" in entry) || entry.status === "requested" || entry.status === "confirmed",
  );
  const { arrival, departure } = choice;
  const valid = Boolean(today && arrival >= today && departure > arrival);
  const crossesMonth = Boolean(valid && frame && (arrival < frame.first || departure > frame.end));
  const availability = useRead<{ available: boolean }>(
    base && crossesMonth ? `${base}/availability?from=${arrival}&to=${departure}` : null,
    undefined,
    revision + catalogRevision,
  );
  const frozen = busy || Boolean(pending);
  // The bar at the foot of the profile ("Rezerviši") opens the request where it would only scroll.
  const several = catalog.units.length > 1;
  const start = useRef<() => void>(() => {});
  start.current = () => {
    if (frozen) return;
    clear();
    if (done) setDone(null);
    setStep(several ? "unit" : "dates");
    setOpen(true);
  };
  useEffect(() => listenForOfferLink("business-stays", () => start.current()), []);
  if (!unit) return null;

  const occupied =
    valid &&
    (crossesMonth
      ? availability?.data?.available === false
      : entries.some((entry) => entry.checkIn < departure && entry.checkOut > arrival));
  const ready = Boolean(valid && calendar?.data && (!crossesMonth || availability?.data));
  const nights = valid ? stayNights(arrival, departure) : 0;
  const total = valid ? stayQuote(unit.priceMinor, arrival, departure) : null;
  // Who comes is held to what this unit takes; a count kept from a larger unit starts again.
  const limit = stayGuestLimit(unit);
  const { adults, children } = stayGuestsFit(guests.adults, guests.children, limit)
    ? guests
    : oneAdult;
  const sendable = ready && !occupied && total !== null;
  const year = today.slice(0, 4) || undefined;
  const price = (minor: number) => (
    <>
      <b>{bookingMoney(minor)}</b> / {t("noć")}
    </>
  );
  const kind = (item: StayUnit) =>
    [
      t(unitKinds[item.type]),
      t(bedsText(item.beds), { count: item.beds }),
      item.maxGuests === null ? "" : t(capacityText(item.maxGuests), { count: item.maxGuests }),
    ]
      .filter(Boolean)
      .join(" · ");
  const cover = (item: StayUnit, size: number) => {
    const photo = item.photoSlots
      .map((slot) => photos.find((image) => image.slot === slot))
      .find(Boolean);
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
  const longDay = (day: string) => appointmentLongDay(new Date(`${day}T12:00:00Z`), locale, "UTC");

  function clear() {
    setError("");
    setNotice("");
    setLogin(false);
  }
  function openFor(item: StayUnit) {
    if (frozen) return;
    clear();
    if (done) setDone(null);
    if (item.id !== unit?.id) {
      setUnitId(item.id);
      setChoice(noStayChoice);
    }
    setStep("dates");
    setOpen(true);
  }
  function choose(day: string) {
    setChoice((current) => stayChoose(current, day, entries, today));
    clear();
  }
  async function submit(recover = false) {
    if (writing.current || !unit) return;
    if (recover ? !pending : pending || !valid || !sendable || total === null) return;
    writing.current = true;
    setBusy(true);
    clear();
    try {
      const id = await account();
      if (recover && pending && pending.account !== id)
        throw new BookingRequestError("ACCOUNT_IDENTITY_CHANGED", 401);
      const send = (path: string, accountId: string, body: StayRequestInput) =>
        write<{ entry: StayBooking }>(path, accountId, body);
      const receipt =
        recover && pending
          ? await staySubmissions.retry(pending, send)
          : await staySubmissions.submit(
              {
                account: id,
                businessId,
                unitId: unit.id,
                kind: "customer",
                body: {
                  requestId: crypto.randomUUID(),
                  expectedUnitVersion: unit.version,
                  checkIn: arrival,
                  checkOut: departure,
                  adults,
                  children,
                  // The rules as read on this page; changed ones are read again before sending.
                  expectedRulesVersion: catalog.rules?.version ?? 0,
                },
              },
              send,
            );
      setPending(null);
      setChoice(noStayChoice);
      setGuests(oneAdult);
      setRevision((value) => value + 1);
      if (recover) setNotice(t("Prethodni zahtjev je potvrđen u evidenciji."));
      else {
        setDone({
          id: receipt.id,
          name: receipt.unitName || unit.name,
          businessTitle: receipt.businessTitle,
          status: receipt.status,
          checkIn: receipt.checkIn,
          checkOut: receipt.checkOut,
          total: total ?? 0,
          guests: (receipt.adults ?? adults) + (receipt.children ?? children),
        });
        setStep("sent");
      }
    } catch (failure) {
      if (failure instanceof StayRecoveryRequired) {
        // The page says what is not known yet and offers to check the same request.
        setPending(failure.intent);
        setOpen(false);
        return;
      }
      if (recover && pending && !staySubmissions.pending(pending.account)) setPending(null);
      setError(t(stayError(failure)));
      if (failure instanceof BookingRequestError) {
        if (failure.status === 401) setLogin(true);
        if (failure.status === 409) {
          setRevision((value) => value + 1);
          if (failure.code.includes("VERSION") || failure.code.includes("OFFER")) onChangedOffer();
        }
        // The unit takes fewer people than were asked for: back to the count.
        if (failure.code === "STAY_GUEST_LIMIT") {
          onChangedOffer();
          setStep("guests");
        }
      }
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const chosenPhotos = unit.photoSlots.flatMap((slot) =>
    photos.filter((photo) => photo.slot === slot),
  );
  const hint = !arrival
    ? t("Izaberi dan dolaska.")
    : choice.choosingEnd
      ? t("Izaberi dan odlaska.")
      : valid
        ? `${dayRange(arrival, departure, locale)} · ${t(nightsText(nights), { count: nights })}`
        : "";
  const problem = (error || (crossesMonth && availability?.error)) && (
    <div role="alert" className={panel.error}>
      <p>{error || availability?.error}</p>
      <div className={panel.actions}>
        {login ? (
          <Link
            className={panel.minor}
            href={`/prijava?nastavi=${encodeURIComponent(`/djelatnosti/${businessId}#business-stays`)}`}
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
      {t("Smještaj je zauzet u tom periodu.")}
    </p>
  );
  const titles: Record<Step, string> = {
    unit: t("Izaberi jedinicu"),
    dates: t("Dolazak i odlazak"),
    guests: t("Ko dolazi?"),
    review: t("Pregled zahtjeva"),
    sent: t("Rezerviši boravak"),
  };

  return (
    <section className={panel.panel} aria-label={t("Rezerviši boravak")} data-design="stay-request">
      <header className={panel.head}>
        <h2>{t("Rezerviši boravak")}</h2>
      </header>
      {pending && (
        <div role="alert" className={panel.error}>
          <p>
            {t("Ishod zahtjeva još nije potvrđen.")}{" "}
            {appointmentDate(pending.body.checkIn, locale, year)} –{" "}
            {appointmentDate(pending.body.checkOut, locale, year)}
          </p>
          <div className={panel.actions}>
            <button
              type="button"
              className={panel.minor}
              disabled={busy}
              onClick={() => void submit(true)}
            >
              {busy ? t("Provjera…") : t("Provjeri isti zahtjev")}
            </button>
            <Link className={panel.minor} href={accountSectionPath("appointments")}>
              {t("Moji termini")}
            </Link>
          </div>
        </div>
      )}
      {!open && problem}
      {notice && (
        <p role="status" className={panel.note}>
          {notice}
        </p>
      )}
      <div className={flow.offers}>
        {catalog.units.map((item) => (
          <OfferCard
            key={item.id}
            picture={cover(item, 176)}
            sign="bed"
            name={item.name}
            meta={kind(item)}
            about={item.description}
            price={price(item.priceMinor)}
            disabled={frozen}
            onPress={() => openFor(item)}
          />
        ))}
      </div>
      <StayRulesRows rules={catalog.rules} />

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={titles[step]}
        closeLabel={t("Zatvori")}
        onBack={
          busy
            ? undefined
            : step === "review"
              ? () => setStep("guests")
              : step === "guests"
                ? () => setStep("dates")
                : step === "dates" && several
                  ? () => setStep("unit")
                  : undefined
        }
        backLabel={t("Nazad")}
      >
        {step === "unit" && (
          <div
            role="radiogroup"
            aria-label={t("Jedinica")}
            className={flow.offers}
            data-step="unit"
          >
            {catalog.units.map((item) => (
              <OfferCard
                key={item.id}
                picture={cover(item, 176)}
                sign="bed"
                name={item.name}
                meta={kind(item)}
                about={item.description}
                price={price(item.priceMinor)}
                chosen={item.id === unit.id}
                disabled={frozen}
                onPress={() => openFor(item)}
              />
            ))}
          </div>
        )}

        {step === "dates" && (
          <div className={flow.step} data-step="dates">
            <PickedOffer
              picture={cover(unit, 112)}
              sign="bed"
              name={unit.name}
              meta={kind(unit)}
              price={price(unit.priceMinor)}
            />
            {chosenPhotos.length > 1 && (
              <ul className={flow.photos}>
                {chosenPhotos.slice(1).map((photo, index) => (
                  <li key={photo.slot}>
                    <Image
                      src={businessMediaUrl(businessId, photo, "public")}
                      width={264}
                      height={176}
                      alt={t("{name}, fotografija {number}", {
                        name: unit.name,
                        number: index + 2,
                      })}
                      unoptimized
                    />
                  </li>
                ))}
              </ul>
            )}
            <div className={flow.ends}>
              <RangeEnd
                label={t("Dolazak")}
                day={arrival ? bookingShortDate(arrival, locale) : null}
                current={!choice.choosingEnd}
                disabled={frozen}
                onPress={() => setChoice((current) => ({ ...current, choosingEnd: false }))}
              />
              <RangeEnd
                label={t("Odlazak")}
                day={departure ? bookingShortDate(departure, locale) : null}
                current={choice.choosingEnd}
                disabled={frozen || !arrival}
                onPress={() => setChoice((current) => ({ ...current, choosingEnd: true }))}
              />
            </div>
            <RangeCalendar
              month={month}
              today={today}
              loading={!calendar?.data}
              frozen={frozen}
              dayState={(day) => stayDay(choice, day, entries, today)}
              onMonth={setMonth}
              onChoose={choose}
            />
            {calendar?.error ? (
              <div role="alert" className={panel.error}>
                <p>{calendar.error}</p>
                <div className={panel.actions}>
                  <button
                    type="button"
                    className={panel.minor}
                    onClick={() => setRevision((value) => value + 1)}
                  >
                    {t("Pokušaj ponovo")}
                  </button>
                </div>
              </div>
            ) : (
              <p className={flow.hint} aria-live="polite">
                {hint}
              </p>
            )}
            {taken}
            {problem}
            <div className={flow.foot}>
              <button
                type="button"
                className="button-link"
                disabled={frozen || !arrival}
                onClick={() => {
                  setChoice(noStayChoice);
                  clear();
                }}
              >
                {t("Očisti datume")}
              </button>
              <button
                type="button"
                className="button button-primary"
                disabled={frozen || !sendable}
                onClick={() => {
                  clear();
                  setStep("guests");
                }}
              >
                {t("Dalje")}
              </button>
            </div>
          </div>
        )}

        {step === "guests" && (
          <div className={flow.step} data-step="guests">
            <PickedOffer picture={cover(unit, 112)} sign="bed" name={unit.name} meta={kind(unit)} />
            <GuestCounters
              adults={adults}
              kids={children}
              limit={limit}
              frozen={frozen}
              onChange={(next) => {
                setGuests(next);
                clear();
              }}
            />
            {unit.maxGuests !== null && (
              <p className={flow.hint}>
                {t(capacitySentence(unit.maxGuests), { count: unit.maxGuests })}
              </p>
            )}
            {problem}
            <div className={flow.foot}>
              <span className={flow.footSum}>
                <b>{t(guestsText(adults + children), { count: adults + children })}</b>
                {hint}
              </span>
              <button
                type="button"
                className="button button-primary"
                disabled={frozen || !sendable}
                onClick={() => {
                  clear();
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
            <PickedOffer picture={cover(unit, 112)} sign="bed" name={unit.name} meta={kind(unit)} />
            <dl className={flow.rows}>
              <div>
                <dt>{t("Dolazak")}</dt>
                <dd>{arrival ? longDay(arrival) : "—"}</dd>
              </div>
              <div>
                <dt>{t("Odlazak")}</dt>
                <dd>{departure ? longDay(departure) : "—"}</dd>
              </div>
              <div>
                <dt>{t("Ko dolazi")}</dt>
                <dd>{t(guestsLine(children), { adults, children })}</dd>
              </div>
            </dl>
            {total !== null && (
              <dl className={panel.summary}>
                <div>
                  <dt dir="auto">{unit.name}</dt>
                  <dd>{t(nightsText(nights), { count: nights })}</dd>
                </div>
                <div>
                  <dt>{t("Cijena")}</dt>
                  <dd>
                    {bookingMoney(unit.priceMinor)} / {t("noć")}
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
                <PayAtBusiness /> {t("Tvoje ime i email dijele se s vlasnikom radi dogovora.")}
              </p>
              <p>{t("Zahtjev odmah zauzima jedinicu. Vlasnik ga potvrđuje ili odbija.")}</p>
            </div>
            <StayRulesInRequest
              rules={catalog.rules}
              stay={valid ? { checkIn: arrival, today } : undefined}
            />
            {taken}
            {problem}
            <div className={flow.foot}>
              <button
                type="button"
                className="button button-primary button-block"
                disabled={frozen || !sendable}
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
            day={longDay(done.checkIn)}
            large={dayRange(done.checkIn, done.checkOut, locale)}
            what={
              <>
                <span dir="auto">{done.name}</span>
                {" · "}
                {t(nightsText(stayNights(done.checkIn, done.checkOut)), {
                  count: stayNights(done.checkIn, done.checkOut),
                })}
                {" · "}
                {t(guestsText(done.guests), { count: done.guests })}
                {" · "}
                {bookingMoney(done.total)}
              </>
            }
            note={t("Jedinica je zauzeta za tebe dok {ime} ne potvrdi ili odbije zahtjev.", {
              ime: done.businessTitle,
            })}
            detailHref={appointmentPath("stay", done.id)}
            onDone={() => setOpen(false)}
          />
        )}
      </Sheet>
    </section>
  );
}
