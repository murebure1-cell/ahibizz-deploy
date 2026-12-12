"use client";

import { useState } from "react";
import { type BusinessMenu, menuLimits, menuPrice, parseMenuPrice } from "../../lib/business-menu";
import form from "../account/form.module.css";
import { SubFoot } from "../account/SubScreen";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./menu-offer.module.css";

type ItemRow = { name: string; price: string };
type MeatRow = { kind: string; supplier: string };

/**
 * The owner writes the menu and where the meat comes from (prototype screen "jelovnik"): a dish
 * and its price per row with a bin, then the meat's kind and supplier, and "Sačuvaj" at the foot.
 */
export function MenuEditor({
  accountId,
  businessId,
  initial,
}: {
  accountId: string;
  businessId: string;
  initial: BusinessMenu;
}) {
  const { t } = useI18n();
  const [items, setItems] = useState<ItemRow[]>(
    initial.items.map((item) => ({
      name: item.name,
      price: item.priceCents === null ? "" : menuPrice(item.priceCents).replace(" KM", ""),
    })),
  );
  const [meat, setMeat] = useState<MeatRow[]>(initial.meat.map((row) => ({ ...row })));
  const [version, setVersion] = useState(initial.version);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function save() {
    const parsed = items
      .filter((row) => row.name.trim() || row.price.trim())
      .map((row) => ({ name: row.name.trim(), priceCents: parseMenuPrice(row.price) }));
    if (parsed.some((row) => !row.name || row.priceCents === undefined)) {
      setMessage({
        ok: false,
        text: t("Svako jelo treba naziv, a cijena broj, npr. 7 ili 16,50."),
      });
      return;
    }
    const sources = meat
      .filter((row) => row.kind.trim() || row.supplier.trim())
      .map((row) => ({ kind: row.kind.trim(), supplier: row.supplier.trim() }));
    if (sources.some((row) => !row.kind || !row.supplier)) {
      setMessage({ ok: false, text: t("Za meso upiši vrstu i dobavljača.") });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/business-menu/${businessId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-AhiBizz-Account-ID": accountId },
        body: JSON.stringify({ items: parsed, meat: sources, expectedVersion: version }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage({
          ok: false,
          text:
            result.code === "VERSION_CONFLICT"
              ? t("Jelovnik je u međuvremenu promijenjen. Osvježi stranicu.")
              : t("Spremanje nije uspjelo. Pokušaj ponovo."),
        });
        return;
      }
      setVersion(result.menu.version);
      setMessage({ ok: true, text: t("Jelovnik je sačuvan.") });
    } catch {
      setMessage({ ok: false, text: t("Spremanje nije uspjelo. Pokušaj ponovo.") });
    } finally {
      setBusy(false);
    }
  }

  const rows = (
    <section className={form.section}>
      {items.map((row, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows are edited in place by position.
        <div className={form.item} key={index}>
          <label className={form.frame}>
            <span className={form.name}>{t("Naziv jela")}</span>
            <input
              maxLength={menuLimits.name}
              value={row.name}
              onChange={(event) =>
                setItems((list) =>
                  list.map((item, i) =>
                    i === index ? { ...item, name: event.target.value } : item,
                  ),
                )
              }
            />
          </label>
          <label className={form.frame}>
            <span className={form.name}>{t("Cijena u KM")}</span>
            <input
              inputMode="decimal"
              value={row.price}
              onChange={(event) =>
                setItems((list) =>
                  list.map((item, i) =>
                    i === index ? { ...item, price: event.target.value } : item,
                  ),
                )
              }
            />
          </label>
          <button
            type="button"
            className={form.bin}
            aria-label={t("Ukloni {name}", { name: row.name.trim() || t("Naziv jela") })}
            onClick={() => setItems((list) => list.filter((_, i) => i !== index))}
          >
            <Icon name="trash" />
          </button>
        </div>
      ))}
      {items.length < menuLimits.items && (
        <button
          type="button"
          className={form.add}
          onClick={() => setItems((list) => [...list, { name: "", price: "" }])}
        >
          <Icon name="plus" />
          {t("Dodaj jelo")}
        </button>
      )}
    </section>
  );
  const sources = (
    <section className={form.section}>
      <h2>{t("Porijeklo mesa")}</h2>
      <p className={form.lead}>
        {t("Navod vlasnika")} · {t("Podatak o dobavljaču. Nije Halal certifikat.")}
      </p>
      {meat.length === 0 && <p className={form.lead}>{t("Za meso upiši vrstu i dobavljača.")}</p>}
      {meat.map((row, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows are edited in place by position.
        <div className={form.item} data-even="" key={index}>
          <label className={form.frame}>
            <span className={form.name}>{t("Vrsta mesa")}</span>
            <input
              placeholder={t("npr. Piletina")}
              maxLength={menuLimits.kind}
              value={row.kind}
              onChange={(event) =>
                setMeat((list) =>
                  list.map((item, i) =>
                    i === index ? { ...item, kind: event.target.value } : item,
                  ),
                )
              }
            />
          </label>
          <label className={form.frame}>
            <span className={form.name}>{t("Dobavljač")}</span>
            <input
              maxLength={menuLimits.supplier}
              value={row.supplier}
              onChange={(event) =>
                setMeat((list) =>
                  list.map((item, i) =>
                    i === index ? { ...item, supplier: event.target.value } : item,
                  ),
                )
              }
            />
          </label>
          <button
            type="button"
            className={form.bin}
            aria-label={t("Ukloni {name}", { name: row.kind.trim() || t("Vrsta mesa") })}
            onClick={() => setMeat((list) => list.filter((_, i) => i !== index))}
          >
            <Icon name="trash" />
          </button>
        </div>
      ))}
      {meat.length < menuLimits.meat && (
        <button
          type="button"
          className={form.add}
          onClick={() => setMeat((list) => [...list, { kind: "", supplier: "" }])}
        >
          <Icon name="plus" />
          {t("Dodaj dobavljača")}
        </button>
      )}
    </section>
  );
  return (
    <div className={`${styles.editor} ${form.fill}`}>
      {message && !message.ok && (
        <p className={form.note} data-tone="error" role="alert">
          <Icon name="warning" />
          {message.text}
        </p>
      )}
      {rows}
      {sources}
      {message?.ok && (
        <p className={form.note} data-tone="ok" role="status">
          <Icon name="check" />
          {message.text}
        </p>
      )}
      <SubFoot>
        <button
          type="button"
          className={`button button-ink ${form.save}`}
          disabled={busy}
          onClick={() => void save()}
        >
          {busy ? t("Trenutak…") : t("Sačuvaj")}
        </button>
      </SubFoot>
    </div>
  );
}
