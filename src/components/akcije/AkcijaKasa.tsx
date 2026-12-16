"use client";

import { useEffect, useMemo, useState } from "react";
import { msg } from "../../lib/i18n/translate";
import { offerLimits, offerScanPath } from "../../lib/offers";
import { qrMatrix, qrPath } from "../../lib/qr";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./akcije.module.css";

type Code = { id: string; token: string; percent: number; expiresAt: string };
type State = {
  state: "waiting" | "used" | "expired";
  name: string | null;
  checkCode: string | null;
  usedAt: string | null;
};
const presets = [5, 10, 15, 20] as const;
const refusal: Record<string, string> = {
  OFFER_BUSINESS_NOT_PUBLISHED: msg("Popust na kasi može dati samo objavljena djelatnost."),
  COUNTER_DISCOUNT_RATE: msg("Previše kodova u jednom satu. Pokušaj malo kasnije."),
  INVALID_COUNTER_DISCOUNT: msg("Popust je od 5 do 50%."),
};
const failed = msg("Kod nije napravljen. Pokušaj ponovo.");

/**
 * Popust na kasi (canvas: Popust-kasa): the seller picks a percentage and shows a code that lives
 * two minutes and is used once; the screen asks every few seconds whether it was scanned and then
 * shows the customer's first name and check code. The amount of the purchase is not asked.
 */
export function AkcijaKasa({
  accountId,
  businessId,
  businessTitle,
  origin,
}: {
  accountId: string;
  businessId: string;
  businessTitle: string;
  origin: string;
}) {
  const { t } = useI18n();
  const [percent, setPercent] = useState(10);
  const [own, setOwn] = useState("");
  const [code, setCode] = useState<Code | null>(null);
  const [state, setState] = useState<State | null>(null);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const chosen = own ? Number(own) : percent;
  const valid =
    Number.isInteger(chosen) &&
    chosen >= offerLimits.percentMin &&
    chosen <= offerLimits.percentMax;

  async function show() {
    if (!valid) {
      setError(t("Popust je od 5 do 50%."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/offers/businesses/${businessId}/counter`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-AhiBizz-Account-ID": accountId },
        body: JSON.stringify({ percent: chosen }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(t(refusal[String(result.code)] ?? failed));
        return;
      }
      setCode(result as Code);
      setState({ state: "waiting", name: null, checkCode: null, usedAt: null });
    } catch {
      setError(t(failed));
    } finally {
      setBusy(false);
    }
  }

  // The countdown and, while the code waits, a question every three seconds.
  useEffect(() => {
    if (!code) return;
    const tick = () =>
      setLeft(Math.max(0, Math.ceil((Date.parse(code.expiresAt) - Date.now()) / 1000)));
    tick();
    const clock = setInterval(tick, 1000);
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        const response = await fetch(`/api/offers/counter/${code.id}`, {
          headers: { "X-AhiBizz-Account-ID": accountId },
          cache: "no-store",
        });
        if (response.ok && !stop) {
          const next = (await response.json()) as State;
          setState(next);
          if (next.state !== "waiting") return;
        }
      } catch {}
      if (!stop) timer = setTimeout(ask, 3000);
    };
    timer = setTimeout(ask, 3000);
    return () => {
      stop = true;
      clearInterval(clock);
      clearTimeout(timer);
    };
  }, [code, accountId]);

  const qr = useMemo(
    () => (code ? qrMatrix(`${origin}${offerScanPath(code.token)}`) : null),
    [code, origin],
  );
  const waiting = code && state?.state === "waiting" && left > 0;

  return (
    <div className={styles.screen}>
      <div className={styles.counter}>
        <p>{businessTitle}</p>
        {!code ? (
          <>
            <h1>{t("Popust na kasi")}</h1>
            <section className={`${styles.block} ${styles.uses}`}>
              <h2>{t("Koliko popusta")}</h2>
              <div className={styles.card}>
                <div className={styles.segmentsWrap}>
                  <fieldset className={styles.segments}>
                    <legend className={styles.hidden}>{t("Koliko popusta")}</legend>
                    {presets.map((value) => (
                      <label key={value}>
                        <input
                          type="radio"
                          name="counter-percent"
                          checked={!own && percent === value}
                          onChange={() => {
                            setPercent(value);
                            setOwn("");
                          }}
                        />
                        {value}%
                      </label>
                    ))}
                  </fieldset>
                </div>
                <div className={styles.field}>
                  <label htmlFor="counter-own">{t("Svoj postotak")}</label>
                  <input
                    id="counter-own"
                    inputMode="numeric"
                    placeholder="5–50"
                    value={own}
                    onChange={(event) => setOwn(event.target.value.replace(/\D/g, "").slice(0, 2))}
                  />
                </div>
              </div>
              <p className={styles.hint}>{t("Kupac skenira. Kod vrijedi 2 minute i jednom.")}</p>
            </section>
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <button
              type="button"
              className={`${styles.primary} ${styles.wide}`}
              disabled={busy}
              onClick={() => void show()}
            >
              <Icon name="qr" /> {busy ? t("Trenutak…") : t("Pokaži kod")}
            </button>
          </>
        ) : (
          <>
            <h1>{t("{percent}% popusta uz AhiBizz", { percent: code.percent })}</h1>
            {state?.state === "used" ? (
              <div className={styles.show} role="status">
                <span className={styles.tick} aria-hidden="true">
                  <Icon name="check" />
                </span>
                <p className={styles.meta}>{t("Kupac je skenirao kod")}</p>
                <span className={styles.code}>{state.checkCode}</span>
                <strong>{state.name}</strong>
                <p className={styles.meta}>{t("Provjeri da kupac pokazuje isti kontrolni kod.")}</p>
              </div>
            ) : waiting && qr ? (
              <>
                <div className={styles.qr}>
                  <svg
                    viewBox={`-1 -1 ${qr.size + 2} ${qr.size + 2}`}
                    role="img"
                    aria-label={t("QR kod za popust na kasi")}
                    shapeRendering="crispEdges"
                  >
                    <path d={qrPath(qr)} fill="#0b0d10" />
                  </svg>
                </div>
                <p className={styles.meta} aria-live="off">
                  {t("Kod vrijedi još {seconds} s i jednom.", { seconds: left })}
                </p>
              </>
            ) : (
              <p className={styles.empty} role="status">
                {t("Kod je istekao. Napravi novi.")}
              </p>
            )}
            <button
              type="button"
              className={`${styles.primary} ${styles.wide}`}
              onClick={() => {
                setCode(null);
                setState(null);
              }}
            >
              {t("Novi kod")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
