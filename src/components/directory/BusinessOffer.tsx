"use client";

import { useState } from "react";
import { type BusinessDetails, businessAmenities } from "../../lib/business-details";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import { AmenityIcon } from "./BusinessDetails";
import styles from "./business-offer.module.css";
import profileStyles from "./public-profile.module.css";

/** How many rows the page itself shows; the rest wait in the sheet. */
const shown = 4;

/**
 * "Šta ova djelatnost nudi" on a business page (the listing's amenities of the model the fifth
 * version follows): what the owner ticked, a row each with its sign, a few on the page and all of
 * them in a sheet. Only what the business has is listed; nothing is shown as missing.
 */
export function BusinessOffer({ details }: { details?: BusinessDetails | null }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const amenities = businessAmenities.filter((entry) => details?.amenities.includes(entry.id));
  if (!amenities.length) return null;
  const rows = (entries: typeof amenities) =>
    entries.map((entry) => (
      <li key={entry.id}>
        <AmenityIcon id={entry.id} />
        <span>{t(entry.label)}</span>
      </li>
    ));
  return (
    <section
      className={profileStyles.section}
      id="business-offer"
      aria-labelledby="business-offer-heading"
    >
      <div className={profileStyles.sectionHeading}>
        <h2 id="business-offer-heading">{t("Šta ova djelatnost nudi")}</h2>
      </div>
      <ul className={styles.rows}>{rows(amenities.slice(0, shown))}</ul>
      {amenities.length > shown && (
        <>
          <button
            type="button"
            className={`button ${styles.all}`}
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            {t("Prikaži sve pogodnosti ({n})", { n: amenities.length })}
          </button>
          <Sheet
            open={open}
            onClose={() => setOpen(false)}
            title={t("Šta ova djelatnost nudi")}
            closeLabel={t("Zatvori")}
          >
            <ul className={styles.rows} data-all="">
              {rows(amenities)}
            </ul>
          </Sheet>
        </>
      )}
    </section>
  );
}
