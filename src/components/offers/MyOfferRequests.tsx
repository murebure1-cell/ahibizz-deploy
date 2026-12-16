"use client";
import { useState } from "react";
import { appointmentClock, appointmentDate, appointmentDay } from "../../lib/appointment-display";
import { bookingShortDate } from "../../lib/booking";
import { dateKey } from "../../lib/booking-time";
import type { RentalBooking } from "../../lib/rentals";
import { type StayBooking, stayNights } from "../../lib/stays";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { RentalRecovery } from "../rentals/RentalRecovery";
import { rentalError, useRentalRead, writeRental } from "../rentals/rental-client";
import { stayError, useStayRead, writeStay } from "../stays/stay-client";
import { nightsText } from "../stays/stay-labels";
import { rowStyles } from "../ui/Rows";
import { offerStatuses } from "./offer-status";
import styles from "./offers.module.css";

type Page<T> = { entries: T[]; hasMore: boolean };
type View = "upcoming" | "history";
type Entry = {
  key: string;
  area: "rentals" | "stays";
  booking: RentalBooking | StayBooking;
  name: string;
  when: string;
  order: string;
  cancellable: boolean;
};

/**
 * "Moji zahtjevi" as drawn (DodatnoApp, 2026-12-16): the person's own requests for vehicles and
 * stays, upcoming or past, each with its state and, while it can still be called off, "Otkaži".
 */
export function MyOfferRequests({ actor }: { actor: string }) {
  const { t, locale } = useI18n();
  const [view, setView] = useState<View>("upcoming");
  const [revision, setRevision] = useState(0);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // shortcut: only the first page (20 of each) is shown; add paging when someone has more.
  const rentals = useRentalRead<Page<RentalBooking>>(`mine?page=1&view=${view}`, actor, revision);
  const stays = useStayRead<Page<StayBooking>>(`mine?page=1&view=${view}`, actor, revision);
  const now = Date.now();
  const entries: Entry[] = [
    ...(rentals?.data?.entries ?? []).map((entry) => {
      const day = appointmentDay(entry.startsAt, entry.timezone);
      return {
        key: `r-${entry.id}`,
        area: "rentals" as const,
        booking: entry,
        name: entry.vehicleName,
        when: `${day ? bookingShortDate(day, locale) : "—"} · ${appointmentClock(entry.startsAt, entry.timezone)}`,
        order: entry.startsAt,
        cancellable:
          Date.parse(entry.startsAt) > now &&
          (entry.status === "requested" || entry.status === "confirmed"),
      };
    }),
    ...(stays?.data?.entries ?? []).map((entry) => {
      const nights = stayNights(entry.checkIn, entry.checkOut);
      return {
        key: `s-${entry.id}`,
        area: "stays" as const,
        booking: entry,
        name: entry.unitName,
        when: `${t(nightsText(nights), { count: nights })} · ${appointmentDate(entry.checkIn, locale)}`,
        order: entry.checkIn,
        cancellable:
          entry.checkIn >= dateKey(new Date(now), entry.timezone) &&
          (entry.status === "requested" || entry.status === "confirmed"),
      };
    }),
  ].sort((a, b) =>
    view === "upcoming" ? a.order.localeCompare(b.order) : b.order.localeCompare(a.order),
  );
  const loading = !rentals || !stays;
  const problem = rentals?.error || stays?.error;

  async function cancel(entry: Entry) {
    if (busy) return;
    setBusy(true);
    setError("");
    const path = `decide/${entry.booking.businessId}/${entry.booking.id}`;
    const body = { action: "cancel", expectedVersion: entry.booking.version };
    try {
      if (entry.area === "rentals") await writeRental(path, actor, body);
      else await writeStay(path, actor, body);
      setAsking(null);
    } catch (failure) {
      setError(t(entry.area === "rentals" ? rentalError(failure) : stayError(failure)));
    } finally {
      setBusy(false);
      setRevision((value) => value + 1);
    }
  }

  return (
    <>
      <RentalRecovery actor={actor} onResolved={() => setRevision((value) => value + 1)} />
      <div className={rowStyles.segment} role="tablist" aria-label={t("Najam i smještaj")}>
        {(["upcoming", "history"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={view === value}
            onClick={() => {
              setView(value);
              setAsking(null);
              setError("");
            }}
          >
            {value === "upcoming" ? t("Predstojeće") : t("Historija")}
          </button>
        ))}
      </div>
      {loading ? (
        <div className={rowStyles.group}>
          <LoadingSkeleton label={t("Provjeravam najam i smještaj…")} rows={2} />
        </div>
      ) : (
        <div className={rowStyles.group} role="tabpanel">
          {entries.length > 0 && (
            <div className={rowStyles.card}>
              {entries.map((entry) => (
                <div key={entry.key} className={rowStyles.row} data-two="">
                  <Icon
                    name={entry.area === "rentals" ? "car" : "home"}
                    className={rowStyles.icon}
                  />
                  <span className={rowStyles.text}>
                    <span className={rowStyles.title} dir="auto">
                      {entry.name}
                    </span>
                    <span className={rowStyles.sub}>
                      {entry.when} · {t(offerStatuses[entry.booking.status])}
                    </span>
                  </span>
                  {view === "upcoming" &&
                    entry.cancellable &&
                    (asking === entry.key ? (
                      <>
                        <button
                          type="button"
                          className={styles.cancel}
                          disabled={busy}
                          onClick={() => void cancel(entry)}
                        >
                          {t("Otkaži zahtjev")}
                        </button>
                        <button
                          type="button"
                          className={styles.cancel}
                          style={{ color: "var(--ui-muted)" }}
                          disabled={busy}
                          onClick={() => setAsking(null)}
                        >
                          {t("Odustani")}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className={styles.cancel}
                        aria-label={`${t("Otkaži")}: ${entry.name}`}
                        disabled={busy}
                        onClick={() => setAsking(entry.key)}
                      >
                        {t("Otkaži")}
                      </button>
                    ))}
                </div>
              ))}
            </div>
          )}
          {entries.length === 0 && !problem && (
            <p className={rowStyles.footnote} role="status">
              {view === "upcoming"
                ? t("Nemaš zahtjeva za najam ni smještaj.")
                : t("Još nema prošlih zahtjeva.")}
            </p>
          )}
          {(problem || error) && (
            <p role="alert" className={`${rowStyles.footnote} ${styles.danger}`}>
              {error || problem}
            </p>
          )}
        </div>
      )}
      <p className={rowStyles.footnote}>
        {t("Zahtjev možeš otkazati do preuzimanja vozila ili dolaska u smještaj.")}
      </p>
    </>
  );
}
