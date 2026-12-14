"use client";

import { useState } from "react";
import { type BusinessMenu, menuPrice } from "../../lib/business-menu";
import profileStyles from "../directory/public-profile.module.css";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import styles from "./business-menu.module.css";

/** How many dishes and how many suppliers the page itself shows; the rest wait in a sheet. */
const shownItems = 5;
const shownSources = 3;

/**
 * "Jelovnik" and "Porijeklo mesa" on a business page, in the place where the page says what the
 * business offers: a few rows on the page and a button that opens all of them in a sheet. The
 * origin of the meat stays the owner's own statement about a supplier, said under the rows, and
 * never a Halal certificate.
 */
export function BusinessMenuView({ menu }: { menu: BusinessMenu }) {
  const t = useT();
  const [open, setOpen] = useState<"menu" | "meat" | null>(null);
  const close = () => setOpen(null);
  const items = (list: BusinessMenu["items"]) => (
    <ul className={styles.items}>
      {list.map((item, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the owner's order is the order shown.
        <li key={index}>
          <span dir="auto">{item.name}</span>
          {item.priceCents !== null && <strong>{menuPrice(item.priceCents)}</strong>}
        </li>
      ))}
    </ul>
  );
  const sources = (list: BusinessMenu["meat"]) => (
    <ul className={styles.sources}>
      {list.map((source, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the owner's order is the order shown.
        <li key={index}>
          <span>
            <small dir="auto">{source.kind}</small>
            <strong dir="auto">{source.supplier}</strong>
          </span>
          <em>{t("Navod vlasnika")}</em>
        </li>
      ))}
    </ul>
  );
  const note = <p className={styles.note}>{t("Podatak o dobavljaču. Nije Halal certifikat.")}</p>;
  return (
    <>
      {menu.items.length > 0 && (
        <section
          className={profileStyles.section}
          id="business-menu"
          aria-labelledby="business-menu-heading"
        >
          <div className={profileStyles.sectionHeading}>
            <h2 id="business-menu-heading">{t("Jelovnik")}</h2>
          </div>
          {items(menu.items.slice(0, shownItems))}
          {menu.items.length > shownItems && (
            <button
              type="button"
              className={`button ${styles.all}`}
              aria-haspopup="dialog"
              onClick={() => setOpen("menu")}
            >
              {t("Prikaži cijeli jelovnik ({n})", { n: menu.items.length })}
            </button>
          )}
        </section>
      )}
      {menu.meat.length > 0 && (
        <section
          className={profileStyles.section}
          id="business-meat"
          aria-labelledby="business-meat-heading"
        >
          <div className={profileStyles.sectionHeading}>
            <h2 id="business-meat-heading">{t("Porijeklo mesa")}</h2>
          </div>
          {sources(menu.meat.slice(0, shownSources))}
          {note}
          {menu.meat.length > shownSources && (
            <button
              type="button"
              className={`button ${styles.all}`}
              aria-haspopup="dialog"
              onClick={() => setOpen("meat")}
            >
              {t("Prikaži sve dobavljače ({n})", { n: menu.meat.length })}
            </button>
          )}
        </section>
      )}
      {menu.items.length > shownItems && (
        <Sheet
          open={open === "menu"}
          onClose={close}
          title={t("Jelovnik")}
          closeLabel={t("Zatvori")}
        >
          {items(menu.items)}
        </Sheet>
      )}
      {menu.meat.length > shownSources && (
        <Sheet
          open={open === "meat"}
          onClose={close}
          title={t("Porijeklo mesa")}
          closeLabel={t("Zatvori")}
        >
          {sources(menu.meat)}
          {note}
        </Sheet>
      )}
    </>
  );
}
