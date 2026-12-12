"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { frameBreakdown, frameReportsSuccess } from "../../lib/billing-frame";
import { billingPrice } from "../../lib/billing-theme";
import type { CreditPackId } from "../../lib/credits";
import { accountDate } from "../../lib/display-date";
import { msg, type Translate } from "../../lib/i18n/translate";
import { isSponsoredKind, sponsoredNames, sponsoredPath } from "../../lib/sponsored";
import type { CreditsState } from "../../server/billing/credits";
import { ListGroup, ListRow } from "../account/AccountRows";
import { SubFoot } from "../account/SubScreen";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./billing.module.css";
import { creditCount } from "./credit-count";
import { DodoFrame, type FrameEvent } from "./DodoFrame";
import { readOrder } from "./PaymentScreen";

/**
 * "Ahi krediti": the balance, the three packs, Dodo's frame for the chosen pack, and the history.
 * Like the payment page of a package, the screen creates the order, opens the frame and then only
 * asks the server what happened; nothing the frame says is taken as the outcome.
 */
const historyTexts: Record<string, string> = {
  purchase: msg("Kupovina kredita"),
  refund: msg("Povrat uplate"),
  spend: msg("Sponzorisano"),
  spend_reversal: msg("Sponzorisano, vraćeni krediti"),
  admin: msg("Promjena stanja"),
};
/** A spend names its place and days ("Prvi u blizini, 7 dana"); a reversal says it came back. */
function historyText(t: Translate, entry: CreditsState["history"][number]): string {
  if (entry.place && isSponsoredKind(entry.place) && entry.days) {
    const name = t(sponsoredNames[entry.place]);
    return entry.kind === "spend_reversal"
      ? t("{place}, vraćeni krediti", { place: name })
      : t("{place}, {count} dana", { place: name, count: entry.days });
  }
  return t(historyTexts[entry.kind] ?? msg("Promjena stanja"));
}
type Problem = "generic" | "limit" | "declined" | "unpaid";

export function CreditsScreen({
  accountId,
  initial,
}: {
  accountId: string;
  initial: CreditsState;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [chosen, setChosen] = useState<CreditPackId | null>(null);
  const [picked, setPicked] = useState<CreditPackId | null>(
    () => initial.packs[1]?.id ?? initial.packs[0]?.id ?? null,
  );
  const pickedPack = initial.packs.find((entry) => entry.id === picked);
  const packsTitle = useId();
  const [attempt, setAttempt] = useState(0);
  const [order, setOrder] = useState<ReturnType<typeof readOrder>>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const current = useRef<string | null>(null);
  const polling = useRef<{ orderId: string; timer: number | undefined; count: number } | null>(
    null,
  );
  const errorTimer = useRef<number | undefined>(undefined);
  // Another request of the same account is making its order right now: read again shortly.
  const waits = useRef(0);
  const pack = initial.packs.find((entry) => entry.id === chosen) ?? null;

  const stopPolling = useCallback(() => {
    if (polling.current) window.clearTimeout(polling.current.timer);
    polling.current = null;
    window.clearTimeout(errorTimer.current);
    errorTimer.current = undefined;
  }, []);
  /** Back to the packs, with the reason when there is one. */
  const leave = useCallback(
    (reason: Problem | null) => {
      stopPolling();
      current.current = null;
      setOrder(null);
      setChosen(null);
      setProblem(reason);
    },
    [stopPolling],
  );
  useEffect(() => stopPolling, [stopPolling]);

  // The order and its checkout session. A new attempt makes a new request id.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` asks for a new order.
  useEffect(() => {
    if (!chosen) return;
    let cancelled = false;
    let again: number | undefined;
    const theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    void (async () => {
      try {
        const response = await fetch("/api/checkout/credits", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "Content-Type": "application/json", "X-AhiBizz-Account-ID": accountId },
          body: JSON.stringify({ requestId: crypto.randomUUID(), pack: chosen, theme }),
        });
        const body: unknown = await response.json().catch(() => null);
        if (cancelled) return;
        const made = response.ok ? readOrder(body) : null;
        const code = (body as { code?: unknown } | null)?.code;
        if (made) {
          waits.current = 0;
          current.current = made.orderId;
          setOrder(made);
        } else if (code === "ORDER_IN_PROGRESS" && waits.current < 10) {
          waits.current++;
          again = window.setTimeout(() => setAttempt((value) => value + 1), 1000);
        } else leave(code === "TOO_MANY_ORDERS" ? "limit" : "generic");
      } catch {
        if (!cancelled) leave("generic");
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(again);
    };
  }, [attempt, accountId, chosen, leave]);

  // Ask the server, every five seconds, at most sixty times, one request at a time. The return
  // page takes over as soon as there is something to show: it verifies the order itself.
  const poll = useCallback(
    (immediately: boolean) => {
      const orderId = current.current;
      if (!orderId || polling.current?.orderId === orderId) return;
      const state = { orderId, timer: undefined as number | undefined, count: 0 };
      polling.current = state;
      const ask = async () => {
        if (polling.current !== state) return;
        state.count++;
        let outcome: unknown = null;
        try {
          const response = await fetch(`/api/checkout/credits/orders/${orderId}`, {
            credentials: "same-origin",
            cache: "no-store",
            headers: { "X-AhiBizz-Account-ID": accountId },
          });
          outcome = response.ok ? ((await response.json()) as { state?: unknown }).state : null;
        } catch {
          outcome = null;
        }
        if (polling.current !== state) return;
        if (outcome === "failed") leave("declined");
        else if ((outcome !== null && outcome !== "pending") || state.count >= 60) {
          stopPolling();
          router.replace(`/naplata/krediti/povratak?narudzba=${orderId}`);
        } else state.timer = window.setTimeout(ask, 5000);
      };
      if (immediately) void ask();
      else state.timer = window.setTimeout(ask, 5000);
    },
    [accountId, leave, router, stopPolling],
  );

  const onEvent = useCallback(
    (event: FrameEvent) => {
      switch (event.event_type) {
        case "checkout.breakdown": {
          const charge = frameBreakdown(event);
          // The frame must ask for the pack's own amount; anything else is not paid here.
          if (charge && (charge.currency !== "EUR" || charge.amount !== pack?.chargeEurCents))
            leave("generic");
          return;
        }
        case "checkout.pay_button_clicked":
          poll(false);
          return;
        case "checkout.status":
        case "checkout.redirect_requested": {
          // Never the address the event carries, and never its word about the outcome: when the
          // frame says the payment went through, the return page asks the server.
          const orderId = current.current;
          if (frameReportsSuccess(event) && orderId) {
            stopPolling();
            router.replace(`/naplata/krediti/povratak?narudzba=${orderId}`);
          } else poll(true);
          return;
        }
        case "checkout.error": {
          poll(true);
          const orderId = current.current;
          window.clearTimeout(errorTimer.current);
          errorTimer.current = window.setTimeout(() => {
            if (current.current === orderId) leave("unpaid");
          }, 15000);
          return;
        }
        case "checkout.link_expired":
          setAttempt((value) => value + 1);
          return;
        default:
          return;
      }
    },
    [leave, pack, poll, router, stopPolling],
  );
  const onUnavailable = useCallback(() => leave("generic"), [leave]);

  return (
    <div className={`${styles.page} ${styles.membership}`}>
      <div className={styles.top} data-screen-bar="">
        <Link
          className={`${styles.round} ${styles.phoneOnly}`}
          href="/naplata"
          aria-label={t("Nazad")}
        >
          <Icon name="chevron" aria-hidden="true" />
        </Link>
        <Link className={`${styles.back} ${styles.desktopOnly}`} href="/naplata">
          <Icon name="chevron" aria-hidden="true" />
          {t("Moja članarina")}
        </Link>
      </div>
      <div className={styles.column}>
        <h1 className={styles.title}>{t("Ahi krediti")}</h1>
        <p className={styles.lead}>
          {t(
            "Ahi krediti se troše na Sponzorisano. Ne ističu, ne mogu se isplatiti ni prenijeti na drugi nalog.",
          )}
        </p>
        {/* The balance in its own card, as drawn (prototype "krediti"). */}
        <section className={styles.balance}>
          <span>{t("Stanje")}</span>
          <strong>{initial.unlimited ? "∞" : creditCount(t, locale, initial.balance)}</strong>
        </section>
        <ListGroup className={styles.rowGroup}>
          <ListRow icon="megaphone" title={t("Uključi Sponzorisano")} href={sponsoredPath} />
        </ListGroup>
        {(problem === "declined" || problem === "unpaid") && (
          <div role="alert" className={styles.alert}>
            <Icon name="info" aria-hidden="true" />
            <div>
              <strong>{t("Plaćanje nije prošlo")}</strong>
              {problem === "declined" && <p>{t("Banka je odbila karticu. Novac nije skinut.")}</p>}
            </div>
          </div>
        )}
        {(problem === "generic" || problem === "limit") && (
          <p role="alert" className={styles.problem}>
            {t(
              problem === "limit"
                ? msg("Previše pokušaja zaredom. Sačekaj nekoliko minuta pa pokušaj ponovo.")
                : msg("Trenutno ne možemo završiti ovu radnju. Pokušaj ponovo."),
            )}
          </p>
        )}
        {pack ? (
          <section className={styles.group}>
            <h2 className={styles.groupTitle}>{t("Plaćanje karticom")}</h2>
            <div className={styles.card}>
              <div className={styles.row}>
                <span>{creditCount(t, locale, pack.credits)}</span>
                <strong className={styles.total}>
                  {billingPrice(pack.price, pack.chargeEurCents)}
                </strong>
              </div>
              <p className={styles.fine}>{t("Naplaćuje se u eurima · 1 € = 1,95583 KM")}</p>
            </div>
            <section
              className={styles.frameCard}
              aria-label={t("Plaćanje karticom, okvir Dodo Payments")}
            >
              <div className={styles.frameHead}>
                <strong>
                  <Icon name="card" aria-hidden="true" />
                  {t("Kartica")}
                </strong>
                <span>
                  <Icon name="lock" aria-hidden="true" />
                  Dodo Payments
                </span>
              </div>
              {order ? (
                <DodoFrame
                  key={order.orderId}
                  checkoutUrl={order.checkoutUrl}
                  mode={order.mode}
                  onEvent={onEvent}
                  onUnavailable={onUnavailable}
                />
              ) : (
                <div className={styles.frameBody}>
                  <div className={styles.frameSkeleton} aria-hidden="true" />
                </div>
              )}
            </section>
            <p className={styles.note}>
              {t("Plaćanje obrađuje Dodo Payments. AhiBizz ne vidi broj tvoje kartice.")}
            </p>
            <button type="button" className={styles.textAction} onClick={() => leave(null)}>
              {t("Odustani")}
            </button>
          </section>
        ) : (
          <section className={styles.group}>
            <h2 className={styles.groupTitle} id={packsTitle}>
              {t("Kupi kredite")}
            </h2>
            {/* A pack is chosen first and paid from the foot (prototype "krediti"). */}
            <fieldset className={styles.packs} aria-labelledby={packsTitle}>
              {initial.packs.map((entry) => (
                <label key={entry.id} className={styles.pack}>
                  <input
                    type="radio"
                    name="paket-kredita"
                    value={entry.id}
                    checked={picked === entry.id}
                    onChange={() => setPicked(entry.id)}
                  />
                  <strong>{creditCount(t, locale, entry.credits)}</strong>
                  <span>{billingPrice(entry.price, entry.chargeEurCents)}</span>
                </label>
              ))}
            </fieldset>
            <p className={styles.note}>
              {t("Plaćanje obrađuje Dodo Payments. AhiBizz ne vidi broj tvoje kartice.")}
            </p>
          </section>
        )}
        {initial.history.length > 0 && (
          <section className={styles.group}>
            <h2 className={styles.groupTitle}>{t("Historija")}</h2>
            {/* What happened first, the day under it, the change at the end (prototype "krediti"). */}
            <ul className={styles.history}>
              {initial.history.map((entry) => (
                <li key={`${entry.at}${entry.kind}${entry.delta}`}>
                  <span>
                    <strong>{historyText(t, entry)}</strong>
                    <span>{accountDate(entry.at)}</span>
                  </span>
                  <strong className={styles.delta}>
                    {entry.delta > 0 ? "+" : "−"}
                    {creditCount(t, locale, Math.abs(entry.delta))}
                  </strong>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className={styles.resultFine}>{t("Krediti ne daju oznaku provjere ni Halal oznaku.")}</p>
        {/* Paid from the foot, under everything, as drawn. */}
        {!pack && pickedPack && (
          <SubFoot
            info={
              <>
                <strong>{billingPrice(pickedPack.price, pickedPack.chargeEurCents)}</strong>
                {creditCount(t, locale, pickedPack.credits)}
              </>
            }
          >
            <button
              type="button"
              className={`button button-primary ${styles.footAction}`}
              onClick={() => {
                setProblem(null);
                setChosen(pickedPack.id);
              }}
            >
              {t("Plati karticom")}
            </button>
          </SubFoot>
        )}
      </div>
    </div>
  );
}

/** The return page once the order is paid. */
export function CreditsPaid({ credits }: { credits: number }) {
  const { t, locale } = useI18n();
  return (
    <div className={styles.result}>
      {/* The reward coin (LogoAnimSkok): it jumps up, turns once and lands. */}
      <svg className={styles.coin} viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="18" fill="var(--member-gold)" />
        <circle
          cx="20"
          cy="20"
          r="13"
          fill="none"
          stroke="var(--member-gold-deep)"
          strokeWidth="2"
        />
        <path
          d="M12.5 17a8 8 0 0 1 6-6"
          fill="none"
          stroke="var(--member-gold-light)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      <h1 className={styles.title}>{t("Ahi krediti")}</h1>
      <p className={styles.resultText}>
        {t("Uplata je primljena. Dodali smo {credits}.", {
          credits: creditCount(t, locale, credits),
        })}
      </p>
      <div className={styles.actions}>
        <Link className="button button-primary" href="/naplata/krediti">
          {t("Ahi krediti")}
        </Link>
      </div>
    </div>
  );
}
