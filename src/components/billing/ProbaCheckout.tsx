"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { FrameEvent } from "../../lib/billing-frame";
import { billingPrice, eurAmount } from "../../lib/billing-theme";
import { isPackageId, packageName } from "../../lib/packages";
import { type ProbaCheckoutView, readProbaCheckoutView } from "../../lib/proba-checkout";
import { useI18n } from "../i18n/LocaleProvider";
import { creditCount } from "./credit-count";
import styles from "./proba-checkout.module.css";

/**
 * The trial app's checkout (docs/handover/PROBA.md, part 7): the panel that stands where Dodo's
 * frame stands on the live app. It says plainly that it is a trial and that nothing is charged,
 * names what is bought and for how much, and offers the two outcomes a card can have.
 *
 * Inside a payment screen it speaks to the screen as Dodo's frame does (`onEvent`): what would
 * be charged, then that the payment went through or failed. Like the frame's, its word decides
 * nothing: the screen asks the server, which was told by the simulator the way Dodo tells it.
 * Opened as a page of its own it sends the person where Dodo would, to the app's return page.
 */
export function ProbaCheckout({
  sessionId,
  initial,
  onEvent,
  onUnavailable,
  onCancel,
}: {
  sessionId: string;
  /** Read by the server for the page of its own; inside a payment screen the panel asks for it. */
  initial?: ProbaCheckoutView;
  onEvent?: (event: FrameEvent) => void;
  /** The session could not be read: the screen shows its own error. */
  onUnavailable?: () => void;
  /** "Odustani" inside a payment screen; the page of its own links back instead. */
  onCancel?: () => void;
}) {
  const { t, locale } = useI18n();
  const [view, setView] = useState<ProbaCheckoutView | null>(initial ?? null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);
  const embedded = onEvent !== undefined;
  const handlers = useRef({ onEvent, onUnavailable });
  handlers.current = { onEvent, onUnavailable };

  useEffect(() => {
    if (initial) return;
    let active = true;
    void (async () => {
      let read: ProbaCheckoutView | null = null;
      try {
        const response = await fetch(`/api/checkout/proba/${sessionId}`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        read = response.ok ? readProbaCheckoutView(await response.json()) : null;
      } catch {
        read = null;
      }
      if (!active) return;
      if (read) setView(read);
      else handlers.current.onUnavailable?.();
    })();
    return () => {
      active = false;
    };
  }, [initial, sessionId]);

  // What Dodo's frame would report: the amount once, and the outcome once there is one.
  const told = useRef({ amount: false, outcome: false });
  useEffect(() => {
    const emit = handlers.current.onEvent;
    if (!view || !emit) return;
    if (!told.current.amount) {
      told.current.amount = true;
      emit({
        event_type: "checkout.breakdown",
        data: {
          message: {
            total: view.eurCents,
            finalTotal: view.todayEurCents,
            currency: "EUR",
            finalTotalCurrency: "EUR",
          },
        },
      });
    }
    if (view.status !== "open" && !told.current.outcome) {
      told.current.outcome = true;
      emit({
        event_type: "checkout.status",
        data: { message: { status: view.status === "paid" ? "succeeded" : "failed" } },
      });
    }
  }, [view]);

  const act = async (action: "pay" | "decline") => {
    if (busy) return;
    setBusy(true);
    setProblem(false);
    let next: ProbaCheckoutView | null = null;
    try {
      const response = await fetch(`/api/checkout/proba/${sessionId}`, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      next = response.ok ? readProbaCheckoutView(await response.json()) : null;
    } catch {
      next = null;
    }
    if (!next) {
      setBusy(false);
      setProblem(true);
      return;
    }
    setView(next);
    // On its own page the person goes where Dodo would send her: the app's return page, which
    // asks the server what happened.
    if (!embedded && next.status === "paid") window.location.assign(next.returnPath);
    else setBusy(false);
  };

  if (!view) return <div className={styles.skeleton} aria-hidden="true" />;
  const membership = view.item.kind === "membership";
  const name =
    view.item.kind === "membership"
      ? t("Članarina {name}", {
          name: isPackageId(view.item.package) ? packageName(view.item.package) : view.item.package,
        })
      : creditCount(t, locale, view.item.credits);
  return (
    <section className={styles.panel} aria-label={t("Probno plaćanje")}>
      <div className={styles.head}>
        <span className={styles.badge}>{t("Probno plaćanje")}</span>
        <strong className={styles.lead}>{t("Ništa se ne naplaćuje")}</strong>
        <p className={styles.text}>
          {t(
            "Na živoj aplikaciji ovdje stoji okvir Dodo Payments s poljima za karticu. U probi ne unosiš karticu, nego biraš kako plaćanje završava.",
          )}
        </p>
      </div>
      <div className={styles.summary}>
        <div className={styles.row}>
          <span>{name}</span>
          <span>{billingPrice(view.kmPrice, view.eurCents)}</span>
        </div>
        {view.todayEurCents !== view.eurCents && (
          <div className={styles.row}>
            <span>{t("Danas, dok traje besplatni period")}</span>
            <span>{eurAmount(view.todayEurCents)}&nbsp;€</span>
          </div>
        )}
      </div>
      {problem && (
        <p role="alert" className={styles.problem}>
          {t("Trenutno ne možemo završiti ovu radnju. Pokušaj ponovo.")}
        </p>
      )}
      {view.status === "open" ? (
        <div className={styles.actions}>
          <button
            type="button"
            className="button button-primary button-block"
            disabled={busy}
            onClick={() => void act("pay")}
          >
            {t("Plati (proba)")}
          </button>
          <button
            type="button"
            className="button button-soft button-block"
            disabled={busy}
            onClick={() => void act("decline")}
          >
            {t("Kartica odbijena (proba)")}
          </button>
          {onCancel ? (
            <button
              type="button"
              className={`button-link ${styles.cancel}`}
              disabled={busy}
              onClick={onCancel}
            >
              {t("Odustani")}
            </button>
          ) : (
            !embedded && (
              <Link className={`button-link ${styles.cancel}`} href={view.backPath}>
                {t("Odustani")}
              </Link>
            )
          )}
        </div>
      ) : (
        <div className={styles.actions}>
          <p role="status" className={styles.status}>
            {view.status === "paid"
              ? t("Probno plaćanje je prošlo. Ništa nije naplaćeno.")
              : t("Probna kartica je odbijena. Ništa nije naplaćeno.")}
          </p>
          {!embedded &&
            (view.status === "paid" ? (
              <Link className="button button-primary button-block" href={view.returnPath}>
                {t("Nastavi")}
              </Link>
            ) : (
              <Link className="button button-primary button-block" href={view.retryPath}>
                {t("Pokušaj ponovo")}
              </Link>
            ))}
        </div>
      )}
      {membership && (
        <p className={styles.text}>
          {t(
            "Uz probnu članarinu se upisuje probna kartica Visa •••• 4242, da vidiš kako stoji na ekranu „Moja članarina”.",
          )}
        </p>
      )}
    </section>
  );
}

/** The simulator's checkout as a page of its own: the panel alone, under its title. */
export function ProbaCheckoutPage({ view }: { view: ProbaCheckoutView }) {
  const { t } = useI18n();
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t("Probno plaćanje")}</h1>
      <ProbaCheckout sessionId={view.sessionId} initial={view} />
    </div>
  );
}

/**
 * Under "Plaćeno" and the credits added, on the trial app only: what was shown took no money.
 *
 * The trial payment is over in a moment, where a person needs longer to type a card into Dodo's
 * frame. The screens opened just before it ("Moja članarina", the balance) are then still kept
 * by the browser as they were, and the link back would show the state before the payment. They
 * are asked for again here.
 */
export function ProbaReturnNote() {
  const { t } = useI18n();
  const router = useRouter();
  useEffect(() => {
    router.refresh();
  }, [router]);
  return (
    <p className={styles.returnNote}>
      <strong>{t("Probno plaćanje")}</strong>
      {" · "}
      {t("Novac nije skinut i račun nije poslan. Na živoj aplikaciji račun šalje Dodo Payments.")}
    </p>
  );
}
