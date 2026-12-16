"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { msg } from "../../lib/i18n/translate";
import { offerBenefit, offerRepeatLabel, type PublicOffer } from "../../lib/offers";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./akcije.module.css";

type Done = {
  redemptionId: string;
  /** "Popust na kasi": one code, one use, no terms of an offer. */
  counter?: boolean;
  offer: PublicOffer;
  name: string;
  checkCode: string;
  at: string;
};

const refusal: Record<string, string> = {
  OFFER_CODE_EXPIRED: msg("Kod je istekao. Skeniraj kod koji je sad na pultu."),
  COUNTER_CODE_USED: msg("Ovaj kod je već iskorišten. Zamoli prodavca za novi."),
  OFFER_CODE_INVALID: msg("Ovaj kod nije kod akcije na AhiBizzu."),
  OFFER_NOT_LIVE: msg("Ova akcija trenutno ne traje."),
  OFFER_OWN_BUSINESS: msg("Ne možeš iskoristiti akciju svoje djelatnosti."),
  OFFER_SOLD_OUT: msg("Akcija je iskorištena do kraja."),
  OFFER_ALREADY_USED: msg("Ova akcija je već iskorištena s tvog naloga. Važi jednom po osobi."),
  OFFER_USED_THIS_PERIOD: msg(
    "Ova akcija je s tvog naloga već iskorištena u ovom periodu. Pokušaj sljedeći put.",
  ),
  OFFER_DAILY_CAP: msg("Danas je s tvog naloga iskorišteno dovoljno akcija. Pokušaj sutra."),
  ACCOUNT_PENDING_APPROVAL: msg("Akciju možeš iskoristiti kad tvoj nalog bude odobren."),
  EMAIL_NOT_VERIFIED: msg("Potvrdi email adresu, pa skeniraj ponovo."),
};
const unknownRefusal = msg("Popust nije potvrđen. Pokušaj ponovo.");

/**
 * Popust potvrđen (canvas: Akcija-potvrda). The scan is sent once, as the page opens; the answer
 * is a check code the cashier also sees, the customer's name and a clock that runs, so a
 * screenshot shows itself (the clock stands still).
 */
export function AkcijaRedeem({ accountId, token }: { accountId: string; token: string }) {
  const { t, locale } = useI18n();
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => new Date());
  const [disputed, setDisputed] = useState<"" | "sent" | "failed">("");
  // Asked on the screen itself, never in a browser dialog.
  const [asking, setAsking] = useState(false);
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    void (async () => {
      try {
        const response = await fetch("/api/offers/redeem", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-AhiBizz-Account-ID": accountId },
          body: JSON.stringify({ token }),
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok) setDone(result as Done);
        else setError(t(refusal[String(result.code)] ?? unknownRefusal));
      } catch {
        setError(t(unknownRefusal));
      }
    })();
  }, [accountId, token, t]);

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(tick);
  }, []);

  async function dispute() {
    if (!done) return;
    setAsking(false);
    const response = await fetch(`/api/offers/uses/${done.redemptionId}/dispute`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-AhiBizz-Account-ID": accountId },
      body: "{}",
    }).catch(() => null);
    setDisputed(response?.ok ? "sent" : "failed");
  }

  if (!done)
    return (
      <div className={styles.screen}>
        <div className={styles.confirm}>
          {error ? (
            <>
              <p className={styles.error} role="alert">
                {error}
              </p>
              <Link className={styles.secondary} href="/akcije" prefetch={false}>
                {t("Akcije")}
              </Link>
            </>
          ) : (
            <p className={styles.meta} role="status">
              {t("Provjeravam kod…")}
            </p>
          )}
        </div>
      </div>
    );

  const clock = now.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Europe/Sarajevo",
  });
  return (
    <div className={styles.screen}>
      <div className={styles.confirm} role="status">
        <span className={styles.tick} aria-hidden="true">
          <Icon name="check" />
        </span>
        <h1>{t("Popust potvrđen")}</h1>
        <p className={styles.benefit}>{offerBenefit(done.offer, t, locale)}</p>
        <p className={styles.meta}>
          {t("{business} · uz AhiBizz", { business: done.offer.businessTitle })}
        </p>
        <div className={styles.show}>
          <p className={styles.meta}>{t("Pokaži kasiru")}</p>
          <span className={styles.code}>{done.checkCode}</span>
          <strong>{done.name}</strong>
          <span className={styles.clock}>{clock}</span>
          <p className={styles.meta}>{t("Sat teče uživo. Snimak ekrana stoji.")}</p>
        </div>
      </div>
      {!done.counter && (
        <section className={styles.block}>
          <h2>{t("Uslovi")}</h2>
          <div className={styles.card}>
            <p className={styles.offer}>
              {[done.offer.terms, t(offerRepeatLabel[done.offer.repeat])].filter(Boolean).join(" ")}
            </p>
          </div>
        </section>
      )}
      {disputed === "sent" ? (
        <p className={styles.ok} role="status">
          {t("Hvala. Administracija će pogledati prijavu.")}
        </p>
      ) : asking ? (
        <div className={styles.actions}>
          <p className={styles.meta}>{t("Prijaviti da djelatnost nije priznala popust?")}</p>
          <button type="button" className={styles.danger} onClick={() => void dispute()}>
            {t("Popust nije priznat")}
          </button>
          <button type="button" className={styles.secondary} onClick={() => setAsking(false)}>
            {t("Odustani")}
          </button>
        </div>
      ) : (
        <button type="button" className={styles.danger} onClick={() => setAsking(true)}>
          {t("Popust nije priznat")}
        </button>
      )}
      {disputed === "failed" && (
        <p className={styles.error} role="alert">
          {t("Prijava nije poslana. Pokušaj ponovo.")}
        </p>
      )}
      <Link className={styles.primary} href="/akcije" prefetch={false}>
        {t("Gotovo")}
      </Link>
    </div>
  );
}
