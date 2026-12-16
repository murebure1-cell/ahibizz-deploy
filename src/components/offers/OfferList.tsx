"use client";
import Image from "next/image";
import Link from "next/link";
import { bookingMoney } from "../../lib/booking";
import { type BusinessMediaAsset, businessMediaUrl } from "../../lib/business-media";
import type { RentalVehicle } from "../../lib/rentals";
import type { StayUnit } from "../../lib/stays";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { rentalFuels, rentalGears } from "../rentals/rental-labels";
import { bedsText, unitKinds } from "../stays/stay-labels";
import { rowStyles } from "../ui/Rows";
import styles from "./offers.module.css";

type Photo = Pick<BusinessMediaAsset, "slot" | "kind" | "version" | "width" | "height">;

/**
 * The vehicles or rooms on a business's page: each leads to "Zatraži ponudu" for it, where the
 * day, the hour and the length are chosen and the request is sent.
 */
export function OfferList({
  businessId,
  vehicles,
  units,
  photos = [],
}: {
  businessId: string;
  vehicles?: RentalVehicle[];
  units?: StayUnit[];
  photos?: Photo[];
}) {
  const t = useT();
  const stays = Boolean(units);
  const money = (minor: number) => bookingMoney(minor).replace(/,00 KM$/, " KM");
  const items = units
    ? units.map((unit) => ({
        id: unit.id,
        title: unit.name,
        facts: `${t(unitKinds[unit.type])} · ${t(bedsText(unit.beds), { count: unit.beds })}`,
        price: `${money(unit.priceMinor)} / ${t("noć")}`,
        photo: unit.photoSlots[0] ?? null,
      }))
    : (vehicles ?? []).map((car) => ({
        id: car.id,
        title: car.year ? `${car.name} · ${car.year}` : car.name,
        facts: `${t(rentalFuels[car.fuel])} · ${t(rentalGears[car.transmission])}`,
        price: `${money(car.priceMinor)} / ${t(car.priceUnit === "hour" ? "sat" : "dan")}`,
        photo: car.photoSlot,
      }));
  return (
    <div data-design="offer-list">
      <h2 className={styles.heading}>{stays ? t("Smještaj") : t("Najam vozila")}</h2>
      <div className={`${rowStyles.card} ${styles.cards}`}>
        {items.map((item) => {
          const photo = photos.find((image) => image.slot === item.photo);
          return (
            <Link
              key={item.id}
              className={styles.offer}
              href={`/djelatnosti/${businessId}/ponuda?vrsta=${stays ? "smjestaj" : "vozila"}&stavka=${item.id}`}
              prefetch={false}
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
              <span className={styles.price}>{item.price}</span>
            </Link>
          );
        })}
      </div>
      <p className={rowStyles.footnote}>
        {t("Izaberi i zatraži ponudu. Vlasnik potvrđuje ili odbija zahtjev.")}
      </p>
    </div>
  );
}
