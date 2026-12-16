"use client";
import { useState } from "react";
import { appointmentDate, appointmentMoment } from "../../lib/appointment-display";
import { bookingMoney } from "../../lib/booking";
import { ownerCalendarPath } from "../../lib/business-today";
import type { RentalBooking, RentalCatalog } from "../../lib/rentals";
import type { StayBooking, StayCatalog } from "../../lib/stays";
import { useI18n } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { rentalError, useRentalRead, writeRental } from "../rentals/rental-client";
import { stayError, useStayRead, writeStay } from "../stays/stay-client";
import { Row, RowGroup, rowStyles } from "../ui/Rows";
import styles from "./offers.module.css";

type Action = "approve" | "decline" | "cancel";
type Entry = {
  key: string;
  area: "rentals" | "stays";
  booking: RentalBooking | StayBooking;
  who: string;
  what: string;
  when: string;
  order: string;
};
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "?";

/**
 * "Zahtjevi za ponudu" as drawn (VlasnikDetaljiApp, 2026-12-16): the requests for the business's
 * vehicles and rooms, new ones first to confirm or decline, then the confirmed ones; under them
 * what the business offers, each leading to "Uredi ponudu".
 */
export function OfferRequests({ actor, businessId }: { actor: string; businessId: string }) {
  const { t, locale } = useI18n();
  const [view, setView] = useState<"new" | "answered">("new");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const rentals = useRentalRead<RentalCatalog>(`owner/${businessId}`, actor, revision);
  const stays = useStayRead<StayCatalog>(`owner/${businessId}`, actor, revision);
  if (!rentals || !stays) return <LoadingSkeleton label={t("Učitavanje…")} rows={3} />;
  const rental = rentals.data?.eligible || rentals.data?.vehicles.length ? rentals.data : undefined;
  const stay = stays.data?.eligible || stays.data?.units.length ? stays.data : undefined;
  if (!rental && !stay)
    return (
      <p role="alert" className={rowStyles.footnote}>
        {rentals.error && stays.error
          ? rentals.error
          : t("Ova djelatnost ne nudi najam vozila ni smještaj.")}
      </p>
    );
  const year = new Date().getFullYear().toString();
  const entries: Entry[] = [
    ...(rental?.upcoming ?? [])
      .filter((entry) => entry.kind === "customer")
      .map((entry) => ({
        key: `r-${entry.id}`,
        area: "rentals" as const,
        booking: entry,
        who: entry.customerName ?? t("Gost"),
        what: `${entry.vehicleName} · ${bookingMoney(entry.totalMinor)}`,
        when: `${appointmentMoment(entry.startsAt, entry.timezone, locale, year)} – ${appointmentMoment(entry.endsAt, entry.timezone, locale, year)}`,
        order: entry.startsAt,
      })),
    ...(stay?.upcoming ?? [])
      .filter((entry) => entry.kind === "customer")
      .map((entry) => ({
        key: `s-${entry.id}`,
        area: "stays" as const,
        booking: entry,
        who: entry.customerName ?? t("Gost"),
        what: `${entry.unitName} · ${bookingMoney(entry.totalMinor)}`,
        when: `${appointmentDate(entry.checkIn, locale, year)} – ${appointmentDate(entry.checkOut, locale, year)}`,
        order: entry.checkIn,
      })),
  ].sort((a, b) => a.order.localeCompare(b.order));
  const shown = entries.filter((entry) =>
    view === "new" ? entry.booking.status === "requested" : entry.booking.status === "confirmed",
  );

  async function decide(entry: Entry, action: Action) {
    if (busy) return;
    setBusy(entry.key);
    setError("");
    setNotice("");
    const path = `decide/${businessId}/${entry.booking.id}`;
    const body = { action, expectedVersion: entry.booking.version };
    try {
      if (entry.area === "rentals") await writeRental(path, actor, body);
      else await writeStay(path, actor, body);
      setNotice(
        action === "approve"
          ? t("Zahtjev je potvrđen.")
          : action === "decline"
            ? t("Zahtjev je odbijen.")
            : t("Otkazano"),
      );
      setAsking(null);
    } catch (failure) {
      setError(t(entry.area === "rentals" ? rentalError(failure) : stayError(failure)));
    } finally {
      setBusy(null);
      setRevision((value) => value + 1);
    }
  }

  const items = [
    ...(rental?.vehicles ?? []).map((car) => ({
      id: car.id,
      vrsta: "vozila",
      name: car.name,
      price: `${bookingMoney(car.priceMinor)} / ${t(car.priceUnit === "hour" ? "sat" : "dan")}`,
      off: !car.enabled,
    })),
    ...(stay?.units ?? []).map((unit) => ({
      id: unit.id,
      vrsta: "smjestaj",
      name: unit.name,
      price: `${bookingMoney(unit.priceMinor)} / ${t("noć")}`,
      off: !unit.enabled,
    })),
  ];
  return (
    <>
      <div className={rowStyles.segment} role="tablist" aria-label={t("Zahtjevi za ponudu")}>
        <button
          type="button"
          role="tab"
          aria-selected={view === "new"}
          onClick={() => setView("new")}
        >
          {t("Novi")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "answered"}
          onClick={() => setView("answered")}
        >
          {t("Potvrđeni")}
        </button>
      </div>
      {(notice || error) && (
        <p
          role={error ? "alert" : "status"}
          className={`${rowStyles.footnote} ${error ? styles.danger : ""}`}
        >
          {error || notice}
        </p>
      )}
      <div className={rowStyles.group} role="tabpanel" style={{ paddingTop: 14 }}>
        {shown.length > 0 ? (
          <div className={rowStyles.card}>
            {shown.map((entry) => (
              <div key={entry.key} className={styles.request}>
                <span className={styles.avatar} aria-hidden="true">
                  {initials(entry.who)}
                </span>
                <span className={styles.who}>
                  <strong dir="auto">{entry.who}</strong>
                  <span dir="auto">{entry.what}</span>
                  <small>{entry.when}</small>
                  <span className={styles.decide}>
                    {entry.booking.status === "requested" ? (
                      <>
                        <button
                          type="button"
                          data-primary=""
                          disabled={busy !== null}
                          onClick={() => void decide(entry, "approve")}
                        >
                          {t("Potvrdi")}
                        </button>
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => void decide(entry, "decline")}
                        >
                          {t("Odbij")}
                        </button>
                      </>
                    ) : asking === entry.key ? (
                      <>
                        <button
                          type="button"
                          data-tone="danger"
                          disabled={busy !== null}
                          onClick={() => void decide(entry, "cancel")}
                        >
                          {t("Otkaži zahtjev")}
                        </button>
                        <button type="button" onClick={() => setAsking(null)}>
                          {t("Odustani")}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-tone="danger"
                        disabled={busy !== null}
                        onClick={() => setAsking(entry.key)}
                      >
                        {t("Otkaži")}
                      </button>
                    )}
                  </span>
                </span>
                {entry.booking.status === "requested" && (
                  <span className={styles.unread} aria-hidden="true" />
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className={rowStyles.footnote} role="status">
            {view === "new" ? t("Nema novih zahtjeva.") : t("Nema potvrđenih zahtjeva.")}
          </p>
        )}
      </div>
      <p className={rowStyles.footnote}>
        {t("Zahtjev već drži to vrijeme. Odbijanje ga odmah oslobađa.")}
      </p>
      <RowGroup title={t("U ponudi")}>
        {items.map((item) => (
          <Row
            key={item.id}
            icon={item.vrsta === "vozila" ? "car" : "bed"}
            title={item.name}
            sub={item.off ? t("Ne prima zahtjeve") : undefined}
            value={item.price}
            href={`/nalog/ponuda?djelatnost=${businessId}&vrsta=${item.vrsta}&stavka=${item.id}`}
          />
        ))}
        {rental?.eligible && (
          <Row
            icon="plus"
            title={t("Dodaj vozilo")}
            href={`/nalog/ponuda?djelatnost=${businessId}&vrsta=vozila`}
          />
        )}
        {stay?.eligible && (
          <Row
            icon="plus"
            title={t("Dodaj sobu ili apartman")}
            href={`/nalog/ponuda?djelatnost=${businessId}&vrsta=smjestaj`}
          />
        )}
        <Row
          icon="calendar"
          title={t("Kalendar i fotografije")}
          href={ownerCalendarPath({ businessId, kind: rental ? "rental" : "stay" })}
        />
      </RowGroup>
    </>
  );
}
