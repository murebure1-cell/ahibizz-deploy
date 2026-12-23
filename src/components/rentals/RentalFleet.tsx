"use client";
import Image from "next/image";
import { type FormEvent, useRef, useState } from "react";
import { bookingMoney } from "../../lib/booking";
import { type BusinessMediaAsset, businessMediaUrl } from "../../lib/business-media";
import { msg } from "../../lib/i18n/translate";
import { ownerAgendaEmpty, ownerDecisionNotice } from "../../lib/owner-decision";
import {
  lapsedUnitAllowance,
  membershipLapsedText,
  membershipPath,
  rentalPackageFullText,
  unitLimitReached,
  unitLimitShown,
} from "../../lib/packages";
import type { RentalIntent } from "../../lib/rental-submission";
import {
  RENTAL_BRANDS,
  type RentalCatalog,
  type RentalVehicle,
  type RentalVehicleInput,
} from "../../lib/rentals";
import {
  doorsLabel,
  VEHICLE_BODIES,
  VEHICLE_DOORS,
  VEHICLE_EXTRAS,
  type VehicleBody,
  type VehicleExtra,
  vehicleBodyLabels,
  vehicleExtraLabels,
} from "../../lib/unit-choices";
import { OwnerAgenda } from "../booking/AppointmentCard";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { OfferList } from "../offers/OfferList";
import { vehicleFacts } from "../offers/offer-facts";
import { ChoiceChips } from "../ui/ChoiceChips";
import { RentalCalendar } from "./RentalCalendar";
import { RentalEntry } from "./RentalEntries";
import { RentalRecovery } from "./RentalRecovery";
import { rentalError, useRentalRead, writeRental } from "./rental-client";
import { rentalFuels as fuels, rentalGears as gears } from "./rental-labels";
import styles from "./rentals.module.css";

const units = { hour: "započeti sat", day: "započeta 24 sata" };
const paymentLabels = { hour: msg("Po započetom satu"), day: msg("Po započeta 24 sata") };
type Photo = Pick<BusinessMediaAsset, "slot" | "kind" | "version" | "width" | "height">;

function VehicleForm({
  car,
  businessId,
  actor,
  photos,
  mediaOnReview,
  done,
  cancel,
}: {
  car?: RentalVehicle;
  businessId: string;
  actor: string;
  photos: Photo[];
  mediaOnReview?: boolean;
  done: () => void;
  cancel: () => void;
}) {
  const t = useT();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [photo, setPhoto] = useState<number | null>(car?.photoSlot ?? null);
  const newId = useRef<string | null>(null);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const field = (key: string) => String(data.get(key) ?? "").trim();
    const amount = field("price").replace(",", ".");
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) {
      setError(t("Unesi cijenu u KM, s najviše dvije decimale."));
      return;
    }
    const [marke, feninga = ""] = amount.split(".");
    newId.current ??= crypto.randomUUID();
    const input: RentalVehicleInput = {
      id: car?.id ?? newId.current,
      expectedVersion: car?.version ?? 0,
      name: field("name"),
      brand: field("brand"),
      model: field("model"),
      year: field("year") ? Number(field("year")) : null,
      seats: Number(field("seats")),
      fuel: field("fuel") as RentalVehicle["fuel"],
      transmission: field("transmission") as RentalVehicle["transmission"],
      body: (field("body") || null) as VehicleBody | null,
      doors: field("doors") ? Number(field("doors")) : null,
      extras: data.getAll("extras") as VehicleExtra[],
      description: field("description") || null,
      priceMinor: Number(marke) * 100 + Number(feninga.padEnd(2, "0")),
      priceUnit: field("unit") as RentalVehicle["priceUnit"],
      enabled: data.has("enabled"),
      photoSlot: photo,
    };
    setSaving(true);
    setError("");
    try {
      await writeRental(`owner/${businessId}`, actor, input);
      done();
    } catch (failure) {
      setError(t(rentalError(failure)));
    } finally {
      setSaving(false);
    }
  }
  return (
    <form
      className={styles.form}
      onSubmit={save}
      aria-label={car ? t("Uredi automobil") : t("Novi automobil")}
    >
      <h3>{car ? t("Uredi automobil") : t("Novi automobil")}</h3>
      <fieldset disabled={saving} className={styles.fields}>
        <label className={styles.full}>
          {t("Naziv automobila")}
          <input
            name="name"
            required
            maxLength={100}
            defaultValue={car?.name}
            placeholder="npr. Golf 8 Comfortline"
          />
        </label>
        <label>
          {t("Marka")}
          <select aria-label={t("Marka")} name="brand" required defaultValue={car?.brand ?? ""}>
            <option disabled value="">
              {t("Izaberi marku")}
            </option>
            {RENTAL_BRANDS.map((brand) => (
              <option key={brand}>{brand}</option>
            ))}
          </select>
        </label>
        <label>
          {t("Model")}
          <input name="model" required maxLength={80} defaultValue={car?.model} />
        </label>
        <label>
          {t("Gorivo")}
          <select aria-label={t("Gorivo")} name="fuel" required defaultValue={car?.fuel ?? ""}>
            <option disabled value="">
              {t("Izaberi gorivo")}
            </option>
            {Object.entries(fuels).map(([v, label]) => (
              <option key={v} value={v}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Mjenjač")}
          <select
            aria-label={t("Mjenjač")}
            name="transmission"
            required
            defaultValue={car?.transmission ?? ""}
          >
            <option disabled value="">
              {t("Izaberi mjenjač")}
            </option>
            {Object.entries(gears).map(([v, label]) => (
              <option key={v} value={v}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Vrsta vozila")}
          <select aria-label={t("Vrsta vozila")} name="body" defaultValue={car?.body ?? ""}>
            <option value="">{t("Nije navedeno")}</option>
            {VEHICLE_BODIES.map((v) => (
              <option key={v} value={v}>
                {t(vehicleBodyLabels[v])}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Broj vrata")}
          <select aria-label={t("Broj vrata")} name="doors" defaultValue={car?.doors ?? ""}>
            <option value="">{t("Nije navedeno")}</option>
            {VEHICLE_DOORS.map((count) => (
              <option key={count} value={count}>
                {t(doorsLabel, { count })}
              </option>
            ))}
          </select>
        </label>
        <ChoiceChips
          className={styles.full}
          legend={t("Oprema")}
          name="extras"
          options={VEHICLE_EXTRAS}
          labels={vehicleExtraLabels}
          chosen={car?.extras ?? []}
        />
        <label>
          {t("Broj sjedišta")}
          <input type="number" name="seats" required min={1} max={99} defaultValue={car?.seats} />
        </label>
        <label>
          {t("Godište")}
          <input
            type="number"
            name="year"
            min={1886}
            max={new Date().getUTCFullYear() + 2}
            defaultValue={car?.year ?? ""}
          />
        </label>
        <label>
          {t("Cijena (KM)")}
          <input
            name="price"
            inputMode="decimal"
            required
            defaultValue={car ? (car.priceMinor / 100).toFixed(2) : ""}
          />
        </label>
        <label>
          {t("Obračun")}
          <select
            aria-label={t("Obračun")}
            name="unit"
            required
            defaultValue={car?.priceUnit ?? ""}
          >
            <option disabled value="">
              {t("Izaberi obračun")}
            </option>
            {Object.entries(paymentLabels).map(([v, label]) => (
              <option key={v} value={v}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.full}>
          {t("Opis")} <small>(opcionalno)</small>
          <textarea
            name="description"
            maxLength={1000}
            rows={2}
            defaultValue={car?.description ?? ""}
          />
        </label>
        {mediaOnReview && <p>{t("Novu fotografiju možeš odabrati nakon odobrenja.")}</p>}
        {photos.length > 0 ? (
          <fieldset className={styles.photoChoice}>
            <legend>{t("Fotografija automobila")}</legend>
            <label>
              <input
                type="radio"
                name="photo"
                checked={photo === null}
                onChange={() => setPhoto(null)}
              />{" "}
              {t("Bez fotografije")}
            </label>
            {photos.map((asset) => (
              <label key={asset.slot}>
                <input
                  type="radio"
                  name="photo"
                  checked={photo === asset.slot}
                  aria-label={`Fotografija ${asset.slot}`}
                  onChange={() => setPhoto(asset.slot)}
                />
                <Image
                  width={84}
                  height={52}
                  unoptimized
                  alt={`Fotografija ${asset.slot}`}
                  src={businessMediaUrl(businessId, asset, "mine")}
                />
              </label>
            ))}
          </fieldset>
        ) : (
          <p className={styles.full}>
            {mediaOnReview
              ? t("Automobil možeš sačuvati i bez fotografije.")
              : t("Fotografiju možeš dodati u galeriju djelatnosti i zatim odabrati ovdje.")}
          </p>
        )}
        <label className={styles.checkbox}>
          <input name="enabled" type="checkbox" defaultChecked={car?.enabled ?? true} />{" "}
          {t("Primaj zahtjeve za ovaj automobil")}
        </label>
        <div className={styles.actions}>
          <button type="submit" className={styles.primary}>
            {saving ? t("Čuvam…") : t("Sačuvaj automobil")}
          </button>
          <button type="button" className={styles.secondary} onClick={cancel}>
            {t("Odustani")}
          </button>
        </div>
      </fieldset>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

type FleetProps = {
  businessId: string;
  actor?: string;
  photos?: Photo[];
  mediaOnReview?: boolean;
  initialCatalog?: RentalCatalog;
  onPhotos?: () => void;
  /** Opened from the owner's mail link: say so when no request or agreed rental is ahead. */
  agenda?: boolean;
};
export function RentalFleet(props: FleetProps) {
  return (
    <RentalRecovery
      key={`${props.actor ?? "public"}:${props.businessId}`}
      actor={props.actor}
      businessId={props.businessId}
    >
      {(onUncertain) => <FleetContent {...props} onUncertain={onUncertain} />}
    </RentalRecovery>
  );
}
function FleetContent({
  businessId,
  actor,
  photos = [],
  mediaOnReview,
  initialCatalog,
  onPhotos,
  agenda,
  onUncertain,
}: FleetProps & {
  onUncertain: (intent: RentalIntent) => void;
}) {
  const t = useT();
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<RentalVehicle | null | undefined>();
  const [selected, setSelected] = useState<string | null>(null);
  const [archiveId, setArchiveId] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const state = useRentalRead<RentalCatalog>(
    initialCatalog && !actor && revision === 0
      ? null
      : `${actor ? "owner" : "public"}/${businessId}`,
    actor,
    revision,
  );
  // The actor/business key on RentalRecovery also scopes the last confirmed catalog.
  // Keep the open calendar mounted while its catalog refreshes after an owner decision.
  const retained = useRef<RentalCatalog | undefined>(undefined);
  const latest = state?.data ?? (!actor && !state && revision === 0 ? initialCatalog : undefined);
  if (state?.error) retained.current = undefined;
  else if (latest) retained.current = latest;
  const data = latest ?? retained.current;
  function refresh() {
    setRevision((v) => v + 1);
  }
  async function archive(car: RentalVehicle) {
    if (!actor || working) return;
    setWorking(true);
    setError("");
    try {
      await writeRental(`archive/${businessId}/${car.id}`, actor, { expectedVersion: car.version });
      setArchiveId(null);
      setSelected(null);
      refresh();
    } catch (failure) {
      setError(t(rentalError(failure)));
    } finally {
      setWorking(false);
    }
  }
  if (!state && !data)
    return actor ? <LoadingSkeleton label={t("Dohvaćanje automobila…")} rows={2} /> : null;
  if (!data)
    return (
      <p role="alert" className={styles.error}>
        {state?.error}{" "}
        <button type="button" className={styles.secondary} onClick={refresh}>
          {t("Pokušaj ponovo")}
        </button>
      </p>
    );
  if (!actor && !data.vehicles.length) return null;
  if (actor && !data.eligible && !data.vehicles.length) return null;
  // A visitor picks a vehicle here and asks for it on "Zatraži ponudu"; what follows is the owner's side.
  if (!actor) return <OfferList businessId={businessId} vehicles={data.vehicles} photos={photos} />;
  // The owner's package sets the ceiling (2026-11-30); Business shows the count alone.
  const allowance = data.allowance;
  const full = allowance ? unitLimitReached(data.vehicles.length, allowance) : false;
  // A lapsed account has no limit to show: the count stands alone.
  const ruled = allowance ? unitLimitShown(allowance) && !lapsedUnitAllowance(allowance) : false;
  return (
    <section className={styles.panel} aria-label={t("Automobili za najam")}>
      <div className={styles.topline}>
        <h2>{actor ? t("Automobili") : t("Automobili za najam")}</h2>
        {actor && (
          <span className={styles.badge}>
            {allowance && ruled
              ? t("{count} od {limit}", { count: data.vehicles.length, limit: allowance.limit })
              : data.vehicles.length}
          </span>
        )}
      </div>
      {actor && editor === undefined && Boolean(data.upcoming?.length) && (
        <OwnerAgenda
          entries={data.upcoming ?? []}
          holds={t("Zahtjev već drži to vrijeme. Odbijanje ga odmah oslobađa.")}
        >
          {(entry) => (
            <RentalEntry
              key={entry.id}
              entry={entry}
              owner
              actor={actor}
              changed={(action) => {
                setNotice(t(ownerDecisionNotice("rental", action)));
                refresh();
              }}
            />
          )}
        </OwnerAgenda>
      )}
      {actor && editor === undefined && agenda && !data.upcoming?.length && (
        <p className={styles.muted}>{t(ownerAgendaEmpty("rental"))}</p>
      )}
      {actor && editor === undefined && notice && (
        <p role="status" className={styles.success}>
          {notice}
        </p>
      )}
      {actor && editor === undefined && data.eligible && (
        <div className={styles.actions}>
          {!full && (
            <button type="button" className={styles.primary} onClick={() => setEditor(null)}>
              {t("Dodaj automobil")}
            </button>
          )}
          {onPhotos && (
            <button type="button" className={styles.secondary} onClick={onPhotos}>
              {t("Galerija djelatnosti")}
            </button>
          )}
        </div>
      )}
      {actor && editor === undefined && data.eligible && full && (
        <p className={styles.muted}>
          {lapsedUnitAllowance(allowance) ? (
            <>
              {t(membershipLapsedText)} <a href={membershipPath}>{t("Moja članarina")}</a>
            </>
          ) : ruled ? (
            t(rentalPackageFullText)
          ) : (
            t("Dosegnut je broj automobila za ovu djelatnost.")
          )}
        </p>
      )}
      {actor && editor !== undefined ? (
        <VehicleForm
          key={editor?.id ?? "new"}
          car={editor ?? undefined}
          businessId={businessId}
          actor={actor}
          photos={photos}
          mediaOnReview={mediaOnReview}
          done={() => {
            setEditor(undefined);
            refresh();
          }}
          cancel={() => setEditor(undefined)}
        />
      ) : (
        data.vehicles.map((car) => {
          const photo = photos.find((image) => image.slot === car.photoSlot);
          const open = selected === car.id;
          return (
            <article key={car.id} className={styles.card}>
              <div className={styles.carHeader}>
                {photo ? (
                  <Image
                    className={styles.carPhoto}
                    src={businessMediaUrl(businessId, photo, actor ? "mine" : "public")}
                    width={112}
                    height={80}
                    alt={car.name}
                    unoptimized
                  />
                ) : (
                  <div className={styles.carIcon}>
                    <Icon name="car" />
                  </div>
                )}
                <div className={styles.carTitle}>
                  <h3 dir="auto">{car.name}</h3>
                  <p>
                    {car.brand} {car.model}
                    {car.year ? ` · ${car.year}` : ""}
                  </p>
                </div>
                {actor && !car.enabled && (
                  <span className={styles.badge}>{t("Najam isključen")}</span>
                )}
              </div>
              <p className={styles.specs}>{vehicleFacts(car, t, true)}</p>
              {car.description && (
                <p className={styles.description} dir="auto">
                  {car.description}
                </p>
              )}
              <div className={styles.topline}>
                <span className={styles.rate}>
                  <strong>{bookingMoney(car.priceMinor)}</strong> / {units[car.priceUnit]}
                </span>
                <button
                  className={styles.secondary}
                  type="button"
                  aria-expanded={open}
                  onClick={() => {
                    setSelected(open ? null : car.id);
                    setError("");
                    setArchiveId(null);
                  }}
                >
                  <Icon name="calendar" /> {actor ? t("Kalendar") : t("Provjeri dostupnost")}
                </button>
              </div>
              {actor && (
                <div className={styles.actions}>
                  {data.eligible && (
                    <button
                      type="button"
                      className={styles.smallAction}
                      onClick={() => {
                        setEditor(car);
                        setArchiveId(null);
                      }}
                    >
                      {t("Uredi automobil")}
                    </button>
                  )}
                  {archiveId !== car.id ? (
                    <button
                      type="button"
                      className={styles.smallAction}
                      onClick={() => {
                        setArchiveId(car.id);
                        setError("");
                      }}
                    >
                      {t("Arhiviraj")}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={working}
                        className={styles.secondary}
                        onClick={() => void archive(car)}
                      >
                        {t("Potvrdi arhiviranje")}
                      </button>
                      <button
                        type="button"
                        disabled={working}
                        className={styles.smallAction}
                        onClick={() => setArchiveId(null)}
                      >
                        {t("Odustani")}
                      </button>
                    </>
                  )}
                </div>
              )}
              {open && (
                <RentalCalendar
                  key={`${car.id}:${car.version}:${actor ?? "public"}`}
                  car={car}
                  zone={data.timezone}
                  actor={actor}
                  catalogRevision={revision}
                  allowNew={data.eligible}
                  onChangedOffer={refresh}
                  onUncertain={onUncertain}
                />
              )}
            </article>
          );
        })
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </section>
  );
}
