"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { frameBreakdown, frameReportsSuccess } from "../../lib/billing-frame";
import { billingPrice, kmAmount, packagePrice } from "../../lib/billing-theme";
import { msg } from "../../lib/i18n/translate";
import {
  enterpriseOffer,
  type PackageId,
  packageIds,
  packageMonthlyChargeEurCents,
  packageMonthlyPrice,
  packageName,
  packageRank,
} from "../../lib/packages";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { useToast } from "../ui/Toast";
import styles from "./billing.module.css";
import { DodoFrame, type FrameEvent } from "./DodoFrame";

/**
 * "Plaćanje" and "Plaćanje · greška" (boards WebPlacanje / MWebPlacanje and their error boards):
 * the package, what is paid today, and Dodo's frame with the card fields. The screen creates the
 * order, opens the frame and then only asks the server what happened; nothing the frame says is
 * taken as the outcome, and nothing is kept in the browser's storage.
 */
export const packageLimitTexts: Record<PackageId, string> = {
  basic: msg("1 djelatnost"),
  startup: msg("do 3 djelatnosti"),
  business: msg("do 10 djelatnosti"),
};
const businessCountTexts: Record<PackageId, string> = {
  basic: "1",
  startup: msg("do 3"),
  business: msg("do 10"),
};
const genericError = msg("Trenutno ne možemo završiti ovu radnju. Pokušaj ponovo.");
const lateConfirmation = msg(
  "Plaćanje je primljeno. Potvrda kasni; članarina će se uključiti čim stigne.",
);
const limitError = msg("Previše pokušaja zaredom. Sačekaj nekoliko minuta pa pokušaj ponovo.");

type Order = { orderId: string; checkoutUrl: string; mode: "test" | "live" };
export function readOrder(value: unknown): Order | null {
  if (!value || typeof value !== "object") return null;
  const { orderId, checkoutUrl, mode } = value as Record<string, unknown>;
  return typeof orderId === "string" &&
    typeof checkoutUrl === "string" &&
    (mode === "test" || mode === "live")
    ? { orderId, checkoutUrl, mode }
    : null;
}

export type PaymentScreenProps = {
  accountId: string;
  name: string;
  email: string;
  package: PackageId;
  /** The package the account holds: a lower one cannot be chosen. */
  held: PackageId;
  /** Whether Basic can be bought now; otherwise its pill leads to the free-year page. */
  basicOffered: boolean;
  /** Basic bought with free days left: nothing is charged today. */
  trial: boolean;
  /** The next payment's date, already written for the reader. */
  nextPayment: string;
  /** A new card after a failed charge: Dodo's own page for it instead of a new order. */
  cardUpdate?: boolean;
  /** For the preview pages only: no request is made and this stands where Dodo's frame would. */
  stage?: { frame: ReactNode; failure?: "verified" | "unverified" };
};

export function PaymentScreen(props: PaymentScreenProps) {
  const { accountId, package: pkg, trial, cardUpdate = false, stage } = props;
  const toast = useToast();
  const t = useT();
  const router = useRouter();
  const name = packageName(pkg);
  const expected = trial ? 0 : packageMonthlyChargeEurCents(pkg);

  const [attempt, setAttempt] = useState(0);
  const retry = useRef(false);
  const [order, setOrder] = useState<Order | null>(null);
  const [problem, setProblem] = useState(false);
  // The server refused another order for now: too many were made in a short time.
  const [limited, setLimited] = useState(false);
  // The error layout: after a failure the server confirmed, or without one.
  const [failure, setFailure] = useState<"verified" | "unverified" | null>(stage?.failure ?? null);
  const [todayCents, setTodayCents] = useState(expected);
  const current = useRef<string | null>(null);
  const polling = useRef<{ orderId: string; timer: number | undefined; count: number } | null>(
    null,
  );
  const errorTimer = useRef<number | undefined>(undefined);
  // The frame said the payment went through; and the confirmation from the server is late.
  const reported = useRef(false);
  const [delayed, setDelayed] = useState(false);
  // Another request of the same account is making its order right now: read again shortly.
  const waits = useRef(0);

  const stopPolling = useCallback(() => {
    if (polling.current) window.clearTimeout(polling.current.timer);
    polling.current = null;
    window.clearTimeout(errorTimer.current);
    errorTimer.current = undefined;
  }, []);

  // Step 1: the order and its checkout session. A new attempt makes a new request id.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` asks for a new order.
  useEffect(() => {
    if (stage) return;
    let cancelled = false;
    let again: number | undefined;
    const requestId = crypto.randomUUID();
    const theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    stopPolling();
    current.current = null;
    setOrder(null);
    setProblem(false);
    void (async () => {
      try {
        const address = cardUpdate ? "/api/checkout/membership/card" : "/api/checkout/membership";
        const response = await fetch(address, {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "Content-Type": "application/json", "X-AhiBizz-Account-ID": accountId },
          body: JSON.stringify(
            cardUpdate ? {} : { requestId, package: pkg, theme, retry: retry.current },
          ),
        });
        const body: unknown = await response.json().catch(() => null);
        if (cancelled) return;
        // The page for a new card belongs to no order; it gets a name of its own here.
        const answered =
          cardUpdate && body && typeof body === "object" ? { ...body, orderId: "kartica" } : body;
        const made = response.ok ? readOrder(answered) : null;
        const code = (body as { code?: unknown } | null)?.code;
        if (made) {
          waits.current = 0;
          current.current = made.orderId;
          setOrder(made);
        } else if (code === "ORDER_IN_PROGRESS" && waits.current < 10) {
          // Two tabs, or the same screen drawn twice: the other request's order is taken over
          // as soon as it is open. Nothing is shown meanwhile.
          waits.current++;
          again = window.setTimeout(() => setAttempt((value) => value + 1), 1000);
        } else if (code === "ALREADY_SUBSCRIBED" || code === "NO_PAYMENT_PROBLEM")
          router.replace("/naplata");
        else if (code === "BASIC_FREE") router.replace("/naplata/basic");
        else {
          setLimited(code === "TOO_MANY_ORDERS");
          setProblem(true);
        }
      } catch {
        if (!cancelled) setProblem(true);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(again);
    };
  }, [attempt, accountId, cardUpdate, pkg, router, stage, stopPolling]);
  useEffect(() => stopPolling, [stopPolling]);

  const fail = useCallback(
    (kind: "verified" | "unverified") => {
      stopPolling();
      setFailure(kind);
      // A new order and a new, empty frame whose button reads "Pokušaj ponovo".
      retry.current = true;
      setAttempt((value) => value + 1);
    },
    [stopPolling],
  );

  // Step 5: ask the server, every five seconds, at most sixty times, one request at a time.
  const poll = useCallback(
    (immediately: boolean) => {
      const orderId = current.current;
      if (!orderId || polling.current?.orderId === orderId) return;
      const state = { orderId, timer: undefined as number | undefined, count: 0, failures: 0 };
      polling.current = state;
      const result = `/naplata/povratak?narudzba=${orderId}`;
      const ask = async () => {
        if (polling.current !== state) return;
        state.count++;
        let answer: unknown = null;
        try {
          const address = cardUpdate
            ? "/api/checkout/membership"
            : `/api/checkout/membership/orders/${orderId}`;
          const response = await fetch(address, {
            credentials: "same-origin",
            cache: "no-store",
            headers: { "X-AhiBizz-Account-ID": accountId },
          });
          answer = response.ok ? await response.json() : null;
        } catch {
          answer = null;
        }
        if (polling.current !== state) return;
        // The check itself failed (not "still pending"). After the frame said the payment went
        // through, three in a row mean the confirmation is late: say so calmly, never as an
        // error, and keep asking, more slowly.
        state.failures = answer === null ? state.failures + 1 : 0;
        const late = reported.current && state.failures >= 3;
        if (late) setDelayed(true);
        const wait = late ? 15000 : 5000;
        if (cardUpdate) {
          // A new card: the charge went through once the membership has no payment problem.
          const solved = (answer as { paymentProblem?: unknown } | null)?.paymentProblem === false;
          if (solved || state.count >= 60) {
            stopPolling();
            if (solved) toast(t("Članarina {name} je aktivna", { name }));
            router.replace("/naplata");
          } else state.timer = window.setTimeout(ask, 5000);
          return;
        }
        const outcome = (answer as { state?: unknown } | null)?.state;
        if (outcome === "paid" || outcome === "held") {
          stopPolling();
          router.replace(result);
        } else if (outcome === "failed") fail("verified");
        else if (state.count >= 60) {
          stopPolling();
          router.replace(result);
        } else state.timer = window.setTimeout(ask, wait);
      };
      if (immediately) void ask();
      else state.timer = window.setTimeout(ask, 5000);
    },
    [accountId, cardUpdate, fail, name, router, stopPolling, t, toast],
  );

  const onEvent = useCallback(
    (event: FrameEvent) => {
      switch (event.event_type) {
        case "checkout.breakdown": {
          // What is due after a failed charge is Dodo's to say; there is no amount to compare.
          if (cardUpdate) return;
          const charge = frameBreakdown(event);
          if (!charge) return;
          const { amount, currency } = charge;
          if (currency !== "EUR" || amount !== expected) {
            stopPolling();
            current.current = null;
            setOrder(null);
            setProblem(true);
          } else setTodayCents(amount);
          return;
        }
        case "checkout.pay_button_clicked":
          poll(false);
          return;
        case "checkout.status":
        case "checkout.redirect_requested":
          // Never the address the event carries, and never its word about the outcome. That the
          // frame said "succeeded" only decides how a wait is worded.
          if (frameReportsSuccess(event)) reported.current = true;
          poll(true);
          return;
        case "checkout.error": {
          poll(true);
          if (cardUpdate) return;
          const orderId = current.current;
          window.clearTimeout(errorTimer.current);
          errorTimer.current = window.setTimeout(() => {
            if (current.current === orderId) fail("unverified");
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
    [cardUpdate, expected, fail, poll, stopPolling],
  );
  const onUnavailable = useCallback(() => {
    stopPolling();
    current.current = null;
    setOrder(null);
    setProblem(true);
  }, [stopPolling]);

  const today = billingPrice(trial ? 0 : packageMonthlyPrice(pkg), todayCents);
  const limits = t(packageLimitTexts[pkg]);
  const secure = (
    <span className={styles.secure}>
      <Icon name="lock" aria-hidden="true" />
      {t("Sigurno plaćanje")}
    </span>
  );
  const frameCard = (
    <section className={styles.frameCard} aria-label={t("Plaćanje karticom, okvir Dodo Payments")}>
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
      {delayed ? (
        <p role="status" className={styles.calm}>
          {t(lateConfirmation)} <Link href="/naplata">{t("Moja članarina")}</Link>
        </p>
      ) : problem ? (
        <p role="alert" className={styles.problem}>
          {t(limited ? limitError : genericError)}
        </p>
      ) : stage ? (
        stage.frame
      ) : order ? (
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
  );
  const dodoLine = (
    <p className={styles.note}>
      {t("Plaćanje obrađuje Dodo Payments. AhiBizz ne vidi broj tvoje kartice.")}
    </p>
  );
  const support = enterpriseOffer.contactHref;

  if (failure)
    return (
      <div className={styles.page}>
        <div className={styles.top}>
          <span />
          {secure}
        </div>
        <div className={styles.columns}>
          <div className={`${styles.column} ${styles.desktopOnly}`}>
            <h1 className={styles.title}>{t("Članarina {name}", { name })}</h1>
            <div className={styles.card}>
              <div className={styles.row}>
                <span>
                  {name} · {limits}
                </span>
                <span>{kmAmount(packageMonthlyPrice(pkg))}&nbsp;KM</span>
              </div>
              <hr className={styles.divider} />
              <div className={styles.row}>
                <span>{t("Danas plaćaš")}</span>
                <strong className={styles.total}>{today}</strong>
              </div>
              <p className={styles.fine}>{t("Naplaćuje se u eurima · 1 € = 1,95583 KM")}</p>
            </div>
          </div>
          <div className={styles.column}>
            <div role="alert" className={styles.alert}>
              <Icon name="info" aria-hidden="true" />
              <div>
                <strong>{t("Plaćanje nije prošlo")}</strong>
                {failure === "verified" && (
                  <>
                    <p className={styles.phoneOnly}>
                      {t("Banka je odbila karticu. Novac nije skinut.")}
                    </p>
                    <p className={styles.desktopOnly}>
                      {t(
                        "Banka je odbila karticu. Novac nije skinut. Provjeri podatke ili pokušaj drugom karticom.",
                      )}
                    </p>
                  </>
                )}
              </div>
            </div>
            <div className={`${styles.row} ${styles.phoneOnly}`}>
              <span>{t("{name} · mjesečno", { name })}</span>
              <strong>{packagePrice(pkg)}</strong>
            </div>
            {frameCard}
            {dodoLine}
            <p className={`${styles.note} ${styles.phoneOnly}`}>
              {t("Provjeri podatke ili pokušaj drugom karticom. Ako se ponovi, piši podršci.")}
            </p>
            <p className={styles.phoneOnly}>
              <Link className={styles.textButton} href={support}>
                {t("Piši podršci")}
              </Link>
            </p>
            <p className={`${styles.note} ${styles.desktopOnly}`}>
              {t("Ako se ponovi,")} <Link href={support}>{t("piši podršci")}</Link>.{" "}
              {t("Članarina se ne uključuje dok plaćanje ne prođe.")}
            </p>
          </div>
        </div>
      </div>
    );

  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <Link className={`${styles.back} ${styles.desktopOnly}`} href="/naplata">
          <Icon name="chevron" aria-hidden="true" />
          {t("Nazad na članarine")}
        </Link>
        <Link
          className={`${styles.round} ${styles.phoneOnly}`}
          href="/naplata"
          aria-label={t("Zatvori")}
        >
          <Icon name="close" aria-hidden="true" />
        </Link>
        {secure}
      </div>
      <div className={styles.columns}>
        <div className={styles.column}>
          <h1 className={styles.title}>{t("Članarina {name}", { name })}</h1>
          <p className={`${styles.lead} ${styles.phoneOnly}`}>
            {t("{email} · članarina ide na ovaj nalog", { email: props.email })}
          </p>
          <div className={styles.switch} hidden={cardUpdate}>
            {packageIds.map((id) => {
              const label = (
                <span className={id === "business" && id !== pkg ? styles.gold : undefined}>
                  {packageName(id)}
                </span>
              );
              if (id === pkg)
                return (
                  <button key={id} type="button" className={styles.pillCurrent} aria-pressed="true">
                    {label}
                  </button>
                );
              if (packageRank(id) < packageRank(props.held))
                return (
                  <button key={id} type="button" className={styles.pill} disabled>
                    {label}
                  </button>
                );
              return (
                <Link
                  key={id}
                  className={styles.pill}
                  href={
                    id === "basic" && !props.basicOffered
                      ? "/naplata/basic"
                      : `/naplata/placanje?paket=${id}`
                  }
                >
                  {label}
                </Link>
              );
            })}
          </div>
          <div className={`${styles.card} ${styles.account} ${styles.desktopOnly}`}>
            <span className={styles.avatar} aria-hidden="true">
              {props.name.trim().slice(0, 1).toUpperCase()}
            </span>
            <div>
              <strong>{props.name}</strong>
              <p className={styles.fine}>
                {t("{email} · članarina ide na ovaj nalog", { email: props.email })}
              </p>
            </div>
          </div>
          <div className={styles.card}>
            <div className={`${styles.row} ${styles.phoneOnly}`}>
              <span>{t("Članarina")}</span>
              <span className={pkg === "business" ? styles.gold : undefined}>{name}</span>
            </div>
            <div className={`${styles.row} ${styles.phoneOnly}`}>
              <span>{t("Djelatnosti")}</span>
              <span>{t(businessCountTexts[pkg])}</span>
            </div>
            <div className={`${styles.row} ${styles.desktopOnly}`}>
              <span>
                {name} · {limits}
              </span>
              <span>{kmAmount(packageMonthlyPrice(pkg))}&nbsp;KM</span>
            </div>
            <div className={styles.row}>
              <span>{t("Period")}</span>
              <span>{t("mjesečno")}</span>
            </div>
            <hr className={styles.divider} />
            {/* A new card: what is due is Dodo's to say (its frame reports a total of 0 for this
                page), so no amount is promised here. */}
            {!cardUpdate && (
              <div className={styles.row}>
                <span>{t("Danas plaćaš")}</span>
                <strong className={styles.total}>{today}</strong>
              </div>
            )}
            <p className={styles.fine}>{t("Naplaćuje se u eurima · 1 € = 1,95583 KM")}</p>
            <p className={styles.fine}>
              {t("Sljedeće plaćanje {date}. Račun stiže na email.", { date: props.nextPayment })}
            </p>
          </div>
        </div>
        <div className={styles.column}>
          <h2 className={`${styles.heading} ${styles.desktopOnly}`}>{t("Plaćanje karticom")}</h2>
          {frameCard}
          {dodoLine}
          <p className={styles.note}>{t("Članarina ne daje oznaku provjere ni Halal oznaku.")}</p>
        </div>
      </div>
    </div>
  );
}
