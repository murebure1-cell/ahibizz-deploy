"use client";

import { useEffect, useMemo, useState } from "react";
import { type OfferUse, type OwnOffer, offerBenefit, offerScanPath } from "../../lib/offers";
import { qrMatrix, qrPath } from "../../lib/qr";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./akcije.module.css";

type Counter = {
  offer: OwnOffer;
  code: { token: string; secondsLeft: number } | null;
  uses: OfferUse[];
};

/**
 * Kod na pultu (canvas: Akcija-pult): the code the customer scans, new every 30 seconds, and
 * today's uses with the check code the customer shows. It asks again every few seconds, so the
 * cashier sees a new use at once; the server alone makes the code.
 */
export function AkcijaCounter({
  accountId,
  offerId,
  origin,
  initial,
}: {
  accountId: string;
  offerId: string;
  origin: string;
  initial: Counter;
}) {
  const { t, locale } = useI18n();
  const [data, setData] = useState(initial);
  const [left, setLeft] = useState(initial.code?.secondsLeft ?? 0);
  const [lost, setLost] = useState(false);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        const response = await fetch(`/api/offers/${offerId}/counter`, {
          headers: { "X-AhiBizz-Account-ID": accountId },
          cache: "no-store",
        });
        if (!response.ok) throw new Error(String(response.status));
        const next = (await response.json()) as Counter;
        if (stop) return;
        setData(next);
        setLeft(next.code?.secondsLeft ?? 0);
        setLost(false);
      } catch {
        if (!stop) setLost(true);
      }
      // Ask again soon, and always right after the code turns.
      if (!stop) timer = setTimeout(ask, 4000);
    };
    timer = setTimeout(ask, 4000);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [accountId, offerId]);

  useEffect(() => {
    const tick = setInterval(() => setLeft((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(tick);
  }, []);

  const qr = useMemo(
    () => (data.code ? qrMatrix(`${origin}${offerScanPath(data.code.token)}`) : null),
    [data.code, origin],
  );
  const steps = Math.min(5, Math.ceil((left / 30) * 5));

  return (
    <div className={styles.screen}>
      <div className={styles.counter}>
        <p>{data.offer.businessTitle}</p>
        <h1>{t("{benefit} uz AhiBizz", { benefit: offerBenefit(data.offer, t, locale) })}</h1>
        {data.code && qr ? (
          <>
            <div className={styles.qr}>
              <svg
                viewBox={`-1 -1 ${qr.size + 2} ${qr.size + 2}`}
                role="img"
                aria-label={t("QR kod akcije")}
                shapeRendering="crispEdges"
              >
                <path d={qrPath(qr)} fill="#0b0d10" />
              </svg>
            </div>
            <div className={styles.progress} aria-hidden="true">
              {[0, 1, 2, 3, 4].map((step) => (
                <span key={step} data-on={step < steps ? "" : undefined} />
              ))}
            </div>
            <p className={styles.meta} aria-live="off">
              {lost
                ? t("Nema veze sa serverom. Kod se ne mijenja dok se veza ne vrati.")
                : t("Kod se mijenja za {seconds} s", { seconds: left })}
            </p>
          </>
        ) : (
          <p className={styles.empty}>{t("Akcija trenutno ne traje.")}</p>
        )}
      </div>
      <section className={`${styles.block} ${styles.uses}`} aria-live="polite">
        <h2>{t("Iskorišteno danas · {count}", { count: data.offer.usesToday })}</h2>
        {data.uses.length > 0 ? (
          <div className={styles.card}>
            {data.uses.map((use) => (
              <div key={`${use.at}${use.checkCode}`} className={styles.use}>
                <span>
                  {use.name}
                  <small>
                    {new Date(use.at).toLocaleTimeString("en-GB", {
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: "Europe/Sarajevo",
                    })}
                  </small>
                </span>
                <span className={styles.code}>{use.checkCode}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className={styles.hint}>
            {t("Kad kupac skenira kod, pojavi se ovdje s kontrolnim kodom.")}
          </p>
        )}
      </section>
    </div>
  );
}
