"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { frameBreakdown, frameReportsSuccess } from "../../lib/billing-frame";
import { billingPrice, eurAmount } from "../../lib/billing-theme";
import type { CreditPackId } from "../../lib/credits";
import { accountDate } from "../../lib/display-date";
import type { Locale } from "../../lib/i18n/locales";
import { bosnianForm, msg, type Translate } from "../../lib/i18n/translate";
import { localNumber } from "../../lib/number-format";
import { isSponsoredKind, sponsoredNames, sponsoredPath } from "../../lib/sponsored";
import type { CreditsState } from "../../server/billing/credits";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { PanelGroup, PanelHead, PanelItem, panel } from "../ui/Panel";
import { RowGroup, rowStyles, ScreenBar } from "../ui/Rows";
import { BillingHead } from "./BillingHead";
import styles from "./billing.module.css";
import { DodoFrame, type FrameEvent } from "./DodoFrame";
import { billingDay } from "./own-membership";
import { readOrder } from "./PaymentScreen";
import { FrameCard, Glyph, ResultBar, Secure, StepBar } from "./PayParts";
import pay from "./pay.module.css";
import wide from "./wide.module.css";

/**
 * "Ahi krediti": the balance, the three packs, Dodo's frame for the chosen pack, and the history.
 * Like the payment page of a package, the screen creates the order, opens the frame and then only
 * asks the server what happened; nothing the frame says is taken as the outcome.
 */
export function creditCount(t: Translate, locale: Locale, count: number): string {
  return t(
    bosnianForm(count, msg("{count} kredit"), msg("{count} kredita"), msg("{count} kredita")),
    { count: localNumber(locale, count) },
  );
}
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
  aid,
}: {
  accountId: string;
  initial: CreditsState;
  /** The member received "Pomoć udruženja". */
  aid?: boolean;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [chosen, setChosen] = useState<CreditPackId | null>(null);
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

  const unpaid = problem === "declined" || problem === "unpaid";
  const refusal = t(
    problem === "limit"
      ? msg("Previše pokušaja zaredom. Sačekaj nekoliko minuta pa pokušaj ponovo.")
      : msg("Trenutno ne možemo završiti ovu radnju. Pokušaj ponovo."),
  );
  const problemNote = (
    <>
      {unpaid && (
        <div role="alert" className={`${pay.card} ${pay.alert} ${pay.spaced}`}>
          <span className={pay.alertIcon}>
            <Glyph name="alert" />
          </span>
          <span>
            <strong>{t("Plaćanje nije prošlo")}</strong>
            {problem === "declined" && <p>{t("Banka je odbila karticu. Novac nije skinut.")}</p>}
          </span>
        </div>
      )}
      {(problem === "generic" || problem === "limit") && (
        <p role="alert" className={pay.problem}>
          {refusal}
        </p>
      )}
    </>
  );

  // Paying for a pack is a step of its own, as drawn ("Plaćanje karticom").
  if (pack)
    return (
      <div className={rowStyles.screen} data-design="credits-card">
        <StepBar title={t("Ahi krediti")} backLabel={t("Ahi krediti")} onBack={() => leave(null)}>
          <Secure />
        </StepBar>
        <h2 className={`${pay.heading} ${pay.headingFirst}`}>{t("Plaćanje karticom")}</h2>
        <div className={pay.card}>
          <div className={pay.line}>
            <span>{creditCount(t, locale, pack.credits)}</span>
            <strong>{billingPrice(pack.price, pack.chargeEurCents)}</strong>
          </div>
          <p className={pay.fine}>{t("Naplaćuje se u eurima · 1 € = 1,95583 KM")}</p>
        </div>
        <FrameCard>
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
        </FrameCard>
        <p className={rowStyles.footnote}>
          {t("Plaćanje obrađuje Dodo Payments. AhiBizz ne vidi broj tvoje kartice.")}
        </p>
        <button type="button" className={pay.textButton} onClick={() => leave(null)}>
          {t("Odustani")}
        </button>
      </div>
    );

  const balance = t("Stanje: {credits}", {
    credits: initial.unlimited ? "∞" : creditCount(t, locale, initial.balance),
  });
  const purpose = t(
    "Ahi krediti se troše na Sponzorisano. Ne ističu, ne mogu se isplatiti ni prenijeti na drugi nalog.",
  );
  const choose = (id: CreditPackId) => {
    setProblem(null);
    setChosen(id);
  };

  return (
    <div className={`${rowStyles.screen} ${wide.host}`} data-design="credits">
      <ScreenBar title={t("Ahi krediti")} backHref="/naplata" backLabel={t("Moja članarina")} />
      <section className={pay.card}>
        <div className={pay.balanceHead}>
          <span className={pay.coinTile}>
            <Glyph name="coin" />
          </span>
          <h2 className={pay.balanceValue}>{balance}</h2>
        </div>
        <p className={pay.body}>{purpose}</p>
        <Link className={`button button-primary ${pay.btn}`} href={sponsoredPath}>
          <Glyph name="megaphone" />
          {t("Uključi Sponzorisano")}
        </Link>
      </section>
      {problemNote}
      <RowGroup title={t("Kupi kredite")}>
        {initial.packs.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={rowStyles.row}
            data-two=""
            onClick={() => choose(entry.id)}
          >
            <Glyph name="coin" className={rowStyles.icon} />
            <span className={rowStyles.text}>
              <span className={`${rowStyles.title} ${pay.strong}`}>
                {creditCount(t, locale, entry.credits)}
              </span>
              <span className={rowStyles.sub}>
                {billingPrice(entry.price, entry.chargeEurCents)}
              </span>
            </span>
            <Icon name="chevron" className={rowStyles.chevron} />
          </button>
        ))}
      </RowGroup>
      {initial.history.length > 0 && (
        <RowGroup title={t("Historija")}>
          {initial.history.map((entry) => (
            <div
              key={`${entry.at}${entry.kind}${entry.delta}`}
              className={rowStyles.row}
              data-two=""
            >
              <Glyph
                name={
                  entry.kind === "spend" || entry.kind === "spend_reversal" ? "megaphone" : "coin"
                }
                className={rowStyles.icon}
              />
              <span className={rowStyles.text}>
                <span className={`${rowStyles.title} ${pay.strong}`}>
                  {entry.delta > 0 ? "+" : "−"}
                  {creditCount(t, locale, Math.abs(entry.delta))}
                </span>
                <span className={rowStyles.sub}>
                  {accountDate(entry.at)} · {historyText(t, entry)}
                </span>
              </span>
            </div>
          ))}
        </RowGroup>
      )}

      {/* A computer: the same balance, packs and history under the head of "Članarina i krediti". */}
      <div className={wide.wide}>
        {/* The founder pays no membership, so there is no other part to go to. */}
        {initial.unlimited ? (
          <PanelHead title={t("Članarina i krediti")} />
        ) : (
          <BillingHead current="credits" credits={initial.balance} aid={aid} />
        )}
        {problem && (
          <p role="alert" className={panel.error}>
            {unpaid ? <strong>{t("Plaćanje nije prošlo")}</strong> : refusal}
            {problem === "declined" && t("Banka je odbila karticu. Novac nije skinut.")}
          </p>
        )}
        <section className={`${panel.card} ${wide.balance}`}>
          <div className={wide.facts}>
            <h2 className={wide.price}>{balance}</h2>
            <p>{purpose}</p>
          </div>
          <Link className={panel.main} href={sponsoredPath}>
            {t("Uključi Sponzorisano")}
          </Link>
        </section>
        <section className={panel.group} aria-label={t("Kupi kredite")}>
          <h2>{t("Kupi kredite")}</h2>
          <div className={wide.plans}>
            {initial.packs.map((entry) => {
              const credits = creditCount(t, locale, entry.credits);
              return (
                <div key={entry.id} className={wide.plan}>
                  <div className={wide.facts}>
                    <h3>{credits}</h3>
                    <p className={wide.price}>{entry.price} KM</p>
                    <p>{eurAmount(entry.chargeEurCents)} €</p>
                  </div>
                  <button type="button" className={panel.quiet} onClick={() => choose(entry.id)}>
                    {t("Kupi {credits}", { credits })}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
        {initial.history.length > 0 && (
          <PanelGroup title={t("Historija")}>
            {initial.history.map((entry) => (
              <PanelItem
                key={`${entry.at}${entry.kind}${entry.delta}`}
                title={historyText(t, entry)}
                sub={billingDay(entry.at, locale)}
                end={`${entry.delta > 0 ? "+" : "−"}${creditCount(t, locale, Math.abs(entry.delta))}`}
              />
            ))}
          </PanelGroup>
        )}
        <p className={panel.note}>{t("Naplaćuje se u eurima · 1 € = 1,95583 KM")}</p>
      </div>
    </div>
  );
}

/** The return page once the order is paid. */
export function CreditsPaid({ credits }: { credits: number }) {
  const { t, locale } = useI18n();
  return (
    <div className={`${rowStyles.screen} ${pay.result}`} data-design="credits-paid">
      <ResultBar title={t("Ahi krediti")} />
      <div className={pay.empty}>
        <span className={`${pay.mark} ${pay.round} ${pay.coin}`}>
          <Glyph name="coin" />
        </span>
        <h1>{t("Ahi krediti")}</h1>
        <p>
          {t("Uplata je primljena. Dodali smo {credits}.", {
            credits: creditCount(t, locale, credits),
          })}
        </p>
      </div>
      <div className={pay.wide}>
        <Link className="button button-primary" href="/naplata/krediti">
          {t("Ahi krediti")}
        </Link>
      </div>
    </div>
  );
}
