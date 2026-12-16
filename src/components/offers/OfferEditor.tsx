"use client";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import {
  lapsedUnitAllowance,
  membershipLapsedText,
  membershipPath,
  rentalPackageFullText,
  stayPackageFullText,
  unitLimitReached,
} from "../../lib/packages";
import { RENTAL_BRANDS, type RentalCatalog, type RentalVehicle } from "../../lib/rentals";
import type { StayCatalog, StayUnit } from "../../lib/stays";
import {
  doorsLabel,
  STAY_AMENITIES,
  STAY_UNIT_TYPES,
  stayAmenityLabels,
  stayUnitTypeLabels,
  VEHICLE_BODIES,
  VEHICLE_DOORS,
  VEHICLE_EXTRAS,
  vehicleBodyLabels,
  vehicleExtraLabels,
} from "../../lib/unit-choices";
import { useT } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { rentalError, useRentalRead, writeRental } from "../rentals/rental-client";
import { rentalFuels } from "../rentals/rental-labels";
import { stayError, useStayRead, writeStay } from "../stays/stay-client";
import { ChoiceChips } from "../ui/ChoiceChips";
import { rowStyles } from "../ui/Rows";
import { SendLabel } from "../ui/SendLabel";
import type { OfferKind } from "./OfferRequest";
import styles from "./offers.module.css";

/** "80" or "45,50" as minor units, or null. */
function cents(text: string): number | null {
  const cleaned = text.replace(/km/i, "").trim().replace(",", ".");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, part = ""] = cleaned.split(".");
  return Number(whole) * 100 + Number(part.padEnd(2, "0"));
}
const shown = (minor: number) => (minor / 100).toFixed(2).replace(".", ",").replace(/,00$/, "");

/**
 * "Uredi ponudu" as drawn (DodatnoApp, 2026-12-16): one vehicle, room or apartment the business
 * offers, with its price; saved, or taken out of the offer. Photos and the calendar stay in the
 * business's own manager (Automobili, Sobe i apartmani).
 */
export function OfferEditor({
  actor,
  businessId,
  kind,
  item,
}: {
  actor: string;
  businessId: string;
  kind: OfferKind;
  item?: string;
}) {
  const t = useT();
  const stays = kind === "stay";
  const rentals = useRentalRead<RentalCatalog>(stays ? null : `owner/${businessId}`, actor);
  const units = useStayRead<StayCatalog>(stays ? `owner/${businessId}` : null, actor);
  const state = stays ? units : rentals;
  if (!state) return <LoadingSkeleton label={t("Učitavanje…")} rows={3} />;
  if (!state.data)
    return (
      <p role="alert" className={`${rowStyles.footnote} ${styles.danger}`}>
        {state.error}
      </p>
    );
  const list: (RentalVehicle | StayUnit)[] = stays
    ? (units?.data?.units ?? [])
    : (rentals?.data?.vehicles ?? []);
  const current = item ? list.find((entry) => entry.id === item) : undefined;
  if (item && !current)
    return <p className={rowStyles.footnote}>{t("Automobil ili termin više nije dostupan.")}</p>;
  if (!state.data.eligible)
    return (
      <p className={rowStyles.footnote}>
        {stays
          ? t("Smještaj mogu nuditi djelatnosti u kategoriji smještaja.")
          : t("Najam vozila mogu nuditi djelatnosti u kategoriji „Rent a car“.")}
      </p>
    );
  const allowance = state.data.allowance;
  if (!current && allowance && unitLimitReached(list.length, allowance))
    return (
      <p className={rowStyles.footnote}>
        {t(
          lapsedUnitAllowance(allowance)
            ? membershipLapsedText
            : stays
              ? stayPackageFullText
              : rentalPackageFullText,
        )}{" "}
        <a href={membershipPath}>{t("Moja članarina")}</a>
      </p>
    );
  return (
    <Form
      actor={actor}
      businessId={businessId}
      stays={stays}
      vehicle={stays ? undefined : (current as RentalVehicle | undefined)}
      unit={stays ? (current as StayUnit | undefined) : undefined}
    />
  );
}

function Form({
  actor,
  businessId,
  stays,
  vehicle,
  unit,
}: {
  actor: string;
  businessId: string;
  stays: boolean;
  vehicle?: RentalVehicle;
  unit?: StayUnit;
}) {
  const t = useT();
  const router = useRouter();
  const existing = vehicle ?? unit;
  const [gear, setGear] = useState<RentalVehicle["transmission"]>(
    vehicle?.transmission ?? "manual",
  );
  const [per, setPer] = useState<RentalVehicle["priceUnit"]>(vehicle?.priceUnit ?? "day");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const newId = useRef<string | null>(null);
  const list = `/nalog/zahtjevi-ponude?djelatnost=${businessId}`;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const field = (key: string) => String(data.get(key) ?? "").trim();
    const priceMinor = cents(field("price"));
    const count = Number(field("count"));
    const year = field("year") ? Number(field("year")) : null;
    if (priceMinor === null) return setError(t("Unesi cijenu u KM, s najviše dvije decimale."));
    if (!Number.isInteger(count) || count < 1 || count > 99)
      return setError(t("Provjeri unesene podatke."));
    if (year !== null && (!Number.isInteger(year) || year < 1886))
      return setError(t("Upiši godinu kao 2021 ili je ostavi praznu."));
    newId.current ??= crypto.randomUUID();
    const common = {
      id: existing?.id ?? newId.current,
      expectedVersion: existing?.version ?? 0,
      name: field("name"),
      description: existing?.description ?? null,
      priceMinor,
      enabled: existing?.enabled ?? true,
    };
    setBusy(true);
    setError("");
    try {
      if (stays)
        await writeStay(`owner/${businessId}`, actor, {
          ...common,
          type: field("type"),
          beds: count,
          amenities: data.getAll("amenities"),
        });
      else
        await writeRental(`owner/${businessId}`, actor, {
          ...common,
          brand: field("brand"),
          model: field("model"),
          year,
          seats: count,
          fuel: field("fuel"),
          transmission: gear,
          body: field("body") || null,
          doors: field("doors") ? Number(field("doors")) : null,
          extras: data.getAll("extras"),
          priceUnit: per,
        });
      router.push(list);
    } catch (failure) {
      setError(t(stays ? stayError(failure) : rentalError(failure)));
      setBusy(false);
    }
  }

  async function remove() {
    if (!existing || busy) return;
    setBusy(true);
    setError("");
    try {
      const path = `archive/${businessId}/${existing.id}`;
      const body = { expectedVersion: existing.version };
      if (stays) await writeStay(path, actor, body);
      else await writeRental(path, actor, body);
      router.push(list);
    } catch (failure) {
      setError(t(stays ? stayError(failure) : rentalError(failure)));
      setAsking(false);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} data-design="offer-editor">
      <fieldset disabled={busy} style={{ display: "contents" }}>
        <fieldset className={rowStyles.segment} aria-label={t("Vrsta")}>
          <button type="button" aria-pressed={!stays} disabled={stays}>
            {t("Vozilo")}
          </button>
          <button type="button" aria-pressed={stays} disabled={!stays}>
            {t("Smještaj")}
          </button>
        </fieldset>
        <div className={rowStyles.group} style={{ paddingTop: 14 }}>
          <div className={rowStyles.card}>
            <label className={rowStyles.field}>
              <span>{t("Naziv")}</span>
              <input name="name" required maxLength={100} defaultValue={existing?.name} />
            </label>
            {stays && (
              <label className={rowStyles.field}>
                <span>{t("Vrsta smještaja")}</span>
                <select name="type" className={styles.select} defaultValue={unit?.type ?? "room"}>
                  {STAY_UNIT_TYPES.map((value) => (
                    <option key={value} value={value}>
                      {t(stayUnitTypeLabels[value])}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!stays && (
              <>
                <label className={rowStyles.field}>
                  <span>{t("Marka")}</span>
                  <select
                    name="brand"
                    required
                    className={styles.select}
                    defaultValue={vehicle?.brand ?? ""}
                  >
                    <option disabled value="">
                      {t("Izaberi marku")}
                    </option>
                    {RENTAL_BRANDS.map((brand) => (
                      <option key={brand}>{brand}</option>
                    ))}
                  </select>
                </label>
                <label className={rowStyles.field}>
                  <span>{t("Model")}</span>
                  <input name="model" required maxLength={80} defaultValue={vehicle?.model} />
                </label>
                <label className={rowStyles.field}>
                  <span>{t("Godina")}</span>
                  <input
                    name="year"
                    inputMode="numeric"
                    maxLength={4}
                    defaultValue={vehicle?.year ?? ""}
                  />
                </label>
              </>
            )}
            <label className={rowStyles.field}>
              <span>{stays ? t("Kreveta") : t("Sjedišta")}</span>
              <input
                name="count"
                required
                inputMode="numeric"
                maxLength={2}
                defaultValue={stays ? (unit?.beds ?? "") : (vehicle?.seats ?? 5)}
              />
            </label>
          </div>
        </div>
        {!stays && (
          <>
            <h2 className={styles.heading}>{t("Gorivo i mjenjač")}</h2>
            <div className={`${rowStyles.card} ${styles.cards}`}>
              <label className={rowStyles.row}>
                <span className={rowStyles.text}>
                  <span className={rowStyles.title}>{t("Gorivo")}</span>
                </span>
                <select
                  name="fuel"
                  required
                  className={`${rowStyles.value} ${styles.select}`}
                  style={{ border: 0, background: "none", textAlign: "end" }}
                  defaultValue={vehicle?.fuel ?? "diesel"}
                >
                  {Object.entries(rentalFuels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {t(label)}
                    </option>
                  ))}
                </select>
              </label>
              <label className={rowStyles.row}>
                <span className={rowStyles.text}>
                  <span className={rowStyles.title}>{t("Vrsta vozila")}</span>
                </span>
                <select
                  name="body"
                  className={`${rowStyles.value} ${styles.select}`}
                  style={{ border: 0, background: "none", textAlign: "end" }}
                  defaultValue={vehicle?.body ?? ""}
                >
                  <option value="">{t("Nije navedeno")}</option>
                  {VEHICLE_BODIES.map((value) => (
                    <option key={value} value={value}>
                      {t(vehicleBodyLabels[value])}
                    </option>
                  ))}
                </select>
              </label>
              <label className={rowStyles.row}>
                <span className={rowStyles.text}>
                  <span className={rowStyles.title}>{t("Broj vrata")}</span>
                </span>
                <select
                  name="doors"
                  className={`${rowStyles.value} ${styles.select}`}
                  style={{ border: 0, background: "none", textAlign: "end" }}
                  defaultValue={vehicle?.doors ?? ""}
                >
                  <option value="">{t("Nije navedeno")}</option>
                  {VEHICLE_DOORS.map((count) => (
                    <option key={count} value={count}>
                      {t(doorsLabel, { count })}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <fieldset
              className={rowStyles.segment}
              aria-label={t("Mjenjač")}
              style={{ marginTop: 8 }}
            >
              <button
                type="button"
                aria-pressed={gear === "manual"}
                onClick={() => setGear("manual")}
              >
                {t("Ručni")}
              </button>
              <button
                type="button"
                aria-pressed={gear === "automatic"}
                onClick={() => setGear("automatic")}
              >
                {t("Automatik")}
              </button>
            </fieldset>
            <ChoiceChips
              className={styles.choices}
              legend={t("Oprema")}
              name="extras"
              options={VEHICLE_EXTRAS}
              labels={vehicleExtraLabels}
              chosen={vehicle?.extras ?? []}
            />
          </>
        )}
        {stays && (
          <ChoiceChips
            className={styles.choices}
            legend={t("Sadržaji")}
            name="amenities"
            options={STAY_AMENITIES}
            labels={stayAmenityLabels}
            chosen={unit?.amenities ?? []}
          />
        )}
        <h2 className={styles.heading}>{t("Cijena")}</h2>
        <div className={`${rowStyles.card} ${styles.cards}`}>
          <label className={rowStyles.field}>
            <span>{stays ? t("Cijena za noć (KM)") : t("Cijena (KM)")}</span>
            <input
              name="price"
              required
              inputMode="decimal"
              maxLength={9}
              defaultValue={existing ? shown(existing.priceMinor) : ""}
            />
          </label>
        </div>
        {!stays && (
          <fieldset
            className={rowStyles.segment}
            aria-label={t("Cijena vrijedi za")}
            style={{ marginTop: 8 }}
          >
            <button type="button" aria-pressed={per === "day"} onClick={() => setPer("day")}>
              {t("Dan")}
            </button>
            <button type="button" aria-pressed={per === "hour"} onClick={() => setPer("hour")}>
              {t("Sat")}
            </button>
          </fieldset>
        )}
        {error && (
          <p role="alert" className={`${rowStyles.footnote} ${styles.danger}`}>
            {error}
          </p>
        )}
        <div className={rowStyles.actions}>
          <button type="submit" className="button button-primary">
            <SendLabel busy={busy && !asking} label={t("Sačuvaj")} busyLabel={t("Čuvam…")} />
          </button>
          {existing &&
            (asking ? (
              <>
                <button
                  type="button"
                  className={`button ${styles.remove}`}
                  onClick={() => void remove()}
                >
                  {t("Potvrdi uklanjanje")}
                </button>
                <button type="button" className="button" onClick={() => setAsking(false)}>
                  {t("Odustani")}
                </button>
              </>
            ) : (
              <button
                type="button"
                className={`button ${styles.remove}`}
                onClick={() => setAsking(true)}
              >
                {t("Ukloni iz ponude")}
              </button>
            ))}
        </div>
      </fieldset>
    </form>
  );
}
