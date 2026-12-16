"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { appointmentDate, appointmentMoment } from "../../lib/appointment-display";
import { bookingMoney, bookingShortDate } from "../../lib/booking";
import { BookingRequestError, bookingAccountId } from "../../lib/booking-client";
import { addDays, dateKey } from "../../lib/booking-time";
import { type BusinessMediaAsset, businessMediaUrl } from "../../lib/business-media";
import { rentalInstant } from "../../lib/rental-request";
import { RentalRecoveryRequired, rentalSubmissions } from "../../lib/rental-submission";
import { type RentalCatalog, rentalQuote } from "../../lib/rentals";
import { type StayIntent, StayRecoveryRequired, staySubmissions } from "../../lib/stay-submission";
import type { StayBooking, StayCatalog, StayRequestInput } from "../../lib/stays";
import { stayQuote } from "../../lib/stays";
import { PayAtBusiness } from "../billing/BillingOffer";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { RentalRecovery } from "../rentals/RentalRecovery";
import { rentalError, useRentalRead, writeRental } from "../rentals/rental-client";
import { rentalFuels, rentalGears } from "../rentals/rental-labels";
import { stayError, useStayRead, writeStay } from "../stays/stay-client";
import { bedsText, unitKinds } from "../stays/stay-labels";
import { rowStyles } from "../ui/Rows";
import { SendLabel } from "../ui/SendLabel";
import { SuccessMark } from "../ui/SuccessMark";
import styles from "./offers.module.css";

type Photo = Pick<BusinessMediaAsset, "slot" | "kind" | "version" | "width" | "height">;
export type OfferKind = "rental" | "stay";
type Offer = {
  id: string;
  title: string;
  facts: string;
  priceMinor: number;
  unit: "hour" | "day" | "night";
  version: number;
  photo?: number | null;
};

/** The days that can be chosen: today and the next four weeks, as chips. */
const DAYS = 30;
/** The hours of a working day for taking over a vehicle; shortcut: whole hours keep the grid short, add half hours if owners ask. */
const TIMES = Array.from({ length: 12 }, (_, i) => `${String(8 + i).padStart(2, "0")}:00`);
/** How many days, hours or nights: the same choices as the app (ponuda.tsx). */
const COUNTS = [1, 2, 3, 4, 5, 6, 7, 10, 14];
const unitWord = { hour: "sat", day: "dan", night: "noć" } as const;

/**
 * "Zatraži ponudu" as drawn (DodatnoApp, 2026-12-16): the vehicle or the room, from which day, at
 * what hour, for how long, and the button that sends the request. The business confirms it.
 */
export function OfferRequest(props: {
  businessId: string;
  kind: OfferKind;
  rental?: RentalCatalog;
  stay?: StayCatalog;
  photos?: Photo[];
  chosen?: string;
}) {
  if (props.kind === "stay") return <Request {...props} />;
  return (
    <RentalRecovery businessId={props.businessId}>
      {(onUncertain) => <Request {...props} onUncertain={onUncertain} />}
    </RentalRecovery>
  );
}

function Request({
  businessId,
  kind,
  rental,
  stay,
  photos = [],
  chosen,
  onUncertain,
}: Parameters<typeof OfferRequest>[0] & {
  onUncertain?: (intent: RentalRecoveryRequired["intent"]) => void;
}) {
  const { t, locale } = useI18n();
  const stays = kind === "stay";
  const zone = (stays ? stay?.timezone : rental?.timezone) ?? "Europe/Sarajevo";
  const offers: Offer[] = stays
    ? (stay?.units ?? []).map((unit) => ({
        id: unit.id,
        title: unit.name,
        facts: `${t(unitKinds[unit.type])} · ${t(bedsText(unit.beds), { count: unit.beds })}`,
        priceMinor: unit.priceMinor,
        unit: "night",
        version: unit.version,
        photo: unit.photoSlots[0] ?? null,
      }))
    : (rental?.vehicles ?? []).map((car) => ({
        id: car.id,
        title: car.year ? `${car.name} · ${car.year}` : car.name,
        facts: `${t(rentalFuels[car.fuel])} · ${t(rentalGears[car.transmission])} · ${t("{count} sjedišta", { count: car.seats })}`,
        priceMinor: car.priceMinor,
        unit: car.priceUnit,
        version: car.version,
        photo: car.photoSlot,
      }));
  const [offerId, setOfferId] = useState(
    offers.find((offer) => offer.id === chosen)?.id ?? offers[0]?.id ?? "",
  );
  const offer = offers.find((item) => item.id === offerId) ?? offers[0];
  // Today depends on the device's clock, so it is read after the page is drawn.
  const [today, setToday] = useState("");
  const [day, setDay] = useState("");
  const [time, setTime] = useState("10:00");
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [login, setLogin] = useState(false);
  const [pending, setPending] = useState<StayIntent | null>(null);
  const [done, setDone] = useState<{ name: string; when: string; total: number } | null>(null);
  const [revision, setRevision] = useState(0);
  const writing = useRef(false);
  useEffect(() => {
    const now = dateKey(new Date(), zone);
    setToday(now);
    setDay(now);
  }, [zone]);

  const from = !offer || !day ? null : stays ? day : rentalInstant(`${day}T${time}`, zone);
  const to =
    !offer || !day || !from
      ? null
      : stays
        ? addDays(day, count)
        : offer.unit === "hour"
          ? new Date(Date.parse(from) + count * 3_600_000).toISOString()
          : rentalInstant(`${addDays(day, count)}T${time}`, zone);
  const future = Boolean(from && (stays ? from >= today : Date.parse(from) > Date.now()));
  const query =
    offer && from && to && future
      ? `public/${businessId}/${offer.id}/availability?${new URLSearchParams({ from, to })}`
      : null;
  const rentalFree = useRentalRead<{ available: boolean }>(
    stays ? null : query,
    undefined,
    revision,
  );
  const stayFree = useStayRead<{ available: boolean }>(stays ? query : null, undefined, revision);
  const free = stays ? stayFree : rentalFree;
  if (!offer)
    return (
      <p className={rowStyles.footnote}>
        {stays
          ? t("Ova djelatnost trenutno nema ponudu za smještaj.")
          : t("Ova djelatnost trenutno nema ponudu za najam.")}
      </p>
    );

  const total =
    from && to && future
      ? stays
        ? stayQuote(offer.priceMinor, from, to)
        : rentalQuote(offer.priceMinor, offer.unit as "hour" | "day", from, to)
      : null;
  const taken = free?.data?.available === false;
  const ready = Boolean(free?.data?.available && total !== null);
  const year = today.slice(0, 4) || undefined;
  const price = (item: Offer) =>
    `${bookingMoney(item.priceMinor).replace(/,00 KM$/, " KM")} / ${t(unitWord[item.unit])}`;

  async function submit(recover = false) {
    if (writing.current || !offer || !from || !to) return;
    if (recover ? !pending : !ready || total === null) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setLogin(false);
    try {
      const account = await bookingAccountId();
      if (stays) {
        if (recover && pending && pending.account !== account)
          throw new BookingRequestError("ACCOUNT_IDENTITY_CHANGED", 401);
        const send = (path: string, id: string, body: StayRequestInput) =>
          writeStay<{ entry: StayBooking }>(path, id, body);
        const receipt =
          recover && pending
            ? await staySubmissions.retry(pending, send)
            : await staySubmissions.submit(
                {
                  account,
                  businessId,
                  unitId: offer.id,
                  kind: "customer",
                  body: {
                    requestId: crypto.randomUUID(),
                    expectedUnitVersion: offer.version,
                    checkIn: from,
                    checkOut: to,
                  },
                },
                send,
              );
        setPending(null);
        setDone({
          name: receipt.unitName || offer.title,
          when: `${appointmentDate(receipt.checkIn, locale, year)} – ${appointmentDate(receipt.checkOut, locale, year)}`,
          total: receipt.totalMinor,
        });
      } else {
        await rentalSubmissions.submit(
          {
            account,
            businessId,
            vehicleId: offer.id,
            vehicleName: rental?.vehicles.find((car) => car.id === offer.id)?.name ?? offer.title,
            timezone: zone,
            kind: "customer",
            body: {
              requestId: crypto.randomUUID(),
              startsAt: from,
              endsAt: to,
              expectedVehicleVersion: offer.version,
            },
          },
          writeRental,
        );
        setDone({
          name: offer.title,
          when: `${appointmentMoment(from, zone, locale, year)} – ${appointmentMoment(to, zone, locale, year)}`,
          total: total ?? 0,
        });
      }
      setRevision((value) => value + 1);
    } catch (failure) {
      if (failure instanceof RentalRecoveryRequired) {
        onUncertain?.(failure.intent);
        return;
      }
      if (failure instanceof StayRecoveryRequired) {
        setPending(failure.intent);
        return;
      }
      if (recover && pending && !staySubmissions.pending(pending.account)) setPending(null);
      setError(t(stays ? stayError(failure) : rentalError(failure)));
      if (failure instanceof BookingRequestError) {
        if (failure.status === 401) setLogin(true);
        if (failure.status === 409) setRevision((value) => value + 1);
      }
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  if (done)
    return (
      <SuccessMark
        status
        focusTitle
        title={t("Zahtjev je poslan.")}
        summary={
          <>
            <p dir="auto">{done.name}</p>
            <p>{done.when}</p>
            <p>
              {bookingMoney(done.total)} · {t("Čeka potvrdu")}
            </p>
          </>
        }
        actions={
          <div className={rowStyles.actions}>
            <Link className="button button-primary" href="/nalog/moji-zahtjevi">
              {t("Moji zahtjevi")}
            </Link>
            <button type="button" className="button" onClick={() => setDone(null)}>
              {t("Novi zahtjev")}
            </button>
          </div>
        }
      />
    );

  const frozen = busy || Boolean(pending);
  const days = today ? Array.from({ length: DAYS }, (_, i) => addDays(today, i)) : [];
  const countLabel = stays
    ? t("Koliko noći")
    : offer.unit === "hour"
      ? t("Koliko sati")
      : t("Koliko dana");
  const here = `/djelatnosti/${businessId}/ponuda?vrsta=${stays ? "smjestaj" : "vozila"}&stavka=${offer.id}`;
  return (
    <div data-design="offer-request">
      <div
        className={`${rowStyles.card} ${styles.cards}`}
        role="radiogroup"
        aria-label={stays ? t("Smještaj") : t("Vozilo")}
      >
        {offers.map((item) => {
          const photo = photos.find((image) => image.slot === item.photo);
          return (
            // biome-ignore lint/a11y/useSemanticElements: An offer is a card with a picture and details, which a native radio cannot hold.
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={offers.length > 1 ? item.id === offer.id : undefined}
              className={styles.offer}
              disabled={frozen}
              onClick={() => {
                setOfferId(item.id);
                setError("");
              }}
            >
              <span className={styles.thumb} aria-hidden="true">
                {photo ? (
                  <Image
                    src={businessMediaUrl(businessId, photo, "public")}
                    width={56}
                    height={56}
                    alt=""
                    unoptimized
                  />
                ) : (
                  <Icon name={stays ? "bed" : "car"} />
                )}
              </span>
              <span className={styles.name}>
                <strong dir="auto">{item.title}</strong>
                <span>{item.facts}</span>
              </span>
              <span className={styles.price}>{price(item)}</span>
            </button>
          );
        })}
      </div>
      <h2 className={styles.heading} id="offer-day">
        {t("Od kada")}
      </h2>
      <fieldset className={styles.chips} aria-labelledby="offer-day" disabled={frozen}>
        {days.map((value) => (
          <button
            key={value}
            type="button"
            className={styles.chip}
            aria-pressed={value === day}
            onClick={() => {
              setDay(value);
              setError("");
            }}
          >
            {bookingShortDate(value, locale)}
          </button>
        ))}
      </fieldset>
      {!stays && (
        <>
          <h2 className={styles.heading} id="offer-time">
            {t("U koliko sati")}
          </h2>
          <fieldset className={styles.times} aria-labelledby="offer-time" disabled={frozen}>
            {TIMES.map((value) => (
              <button
                key={value}
                type="button"
                className={styles.time}
                aria-pressed={value === time}
                disabled={
                  day === today &&
                  (rentalInstant(`${day}T${value}`, zone) ?? "") <= new Date().toISOString()
                }
                onClick={() => {
                  setTime(value);
                  setError("");
                }}
              >
                {value}
              </button>
            ))}
          </fieldset>
        </>
      )}
      <h2 className={styles.heading} id="offer-count">
        {countLabel}
      </h2>
      <fieldset className={styles.chips} aria-labelledby="offer-count" disabled={frozen}>
        {COUNTS.map((value) => (
          <button
            key={value}
            type="button"
            className={styles.chip}
            aria-pressed={value === count}
            onClick={() => {
              setCount(value);
              setError("");
            }}
          >
            {value}
          </button>
        ))}
      </fieldset>
      {day && (
        <p
          className={styles.state}
          role="status"
          data-tone={taken || !future ? "danger" : undefined}
        >
          {!future || !from || !to
            ? t("Izaberi kasnije vrijeme.")
            : !free
              ? t("Provjeravam dostupnost…")
              : taken
                ? stays
                  ? t("Smještaj je zauzet u tom periodu. Izaberi drugi datum.")
                  : t("Automobil je zauzet u tom periodu.")
                : total !== null && free.data
                  ? t("Slobodno · ukupno {total}", { total: bookingMoney(total) })
                  : free.error}
        </p>
      )}
      {pending && (
        <div role="alert" className={styles.state}>
          <p>{t("Nije potvrđeno da je zahtjev stigao. Provjeri ga prije novog slanja.")}</p>
          <div className={rowStyles.actions}>
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => void submit(true)}
            >
              <SendLabel busy={busy} label={t("Provjeri zahtjev")} busyLabel={t("Slanje…")} />
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className={`${styles.state} ${styles.danger}`}>
          {error}{" "}
          {login && (
            <Link href={`/prijava?nastavi=${encodeURIComponent(here)}`}>{t("Prijavi se")}</Link>
          )}
        </p>
      )}
      <div className={rowStyles.actions}>
        <button
          type="button"
          className="button button-primary"
          disabled={frozen || !ready}
          onClick={() => void submit()}
        >
          <SendLabel busy={busy} label={t("Pošalji zahtjev")} busyLabel={t("Slanje…")} />
        </button>
      </div>
      <p className={rowStyles.footnote}>
        {stays
          ? t("Zahtjev odmah zauzima smještaj. Vlasnik ga potvrđuje ili odbija.")
          : t("Zahtjev odmah zauzima vozilo. Vlasnik ga potvrđuje ili odbija.")}{" "}
        <PayAtBusiness /> {t("Tvoje ime i email dijele se s vlasnikom radi dogovora.")}
      </p>
    </div>
  );
}
