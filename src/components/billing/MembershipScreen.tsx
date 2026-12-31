"use client";

import Link from "next/link";
import { type ReactNode, useCallback, useState } from "react";
import { billingPrice, packagePrice } from "../../lib/billing-theme";
import { accountDate, accountDateInSentence } from "../../lib/display-date";
import {
  enterpriseOffer,
  type PackageId,
  packageIds,
  packageName,
  packageRank,
} from "../../lib/packages";
import { sponsoredPath } from "../../lib/sponsored";
import type { CreditPurchase, Invoice } from "../../server/billing/invoices";
import type { MembershipState } from "../../server/billing/standing";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { ScreenBar } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import styles from "./billing.module.css";
import { MembershipPanel } from "./MembershipPanel";
import { packageLimitTexts } from "./PaymentScreen";
import wide from "./wide.module.css";

/**
 * "Moja članarina" (boards WebMojPaket / MWebMojPaket): the package the account holds and how it
 * stands, a change of package from the next payment, the invoices, and cancelling. Everything
 * it changes goes through the server, which asks Dodo; the screen redraws from the answer.
 * From 1000 px on the same state is drawn by MembershipPanel; the two sheets serve both.
 */
export type MembershipApi = {
  change(next: PackageId): Promise<MembershipState>;
  cancelChange(): Promise<MembershipState>;
  cancel(): Promise<MembershipState>;
};
class ActionError extends Error {}
function isState(value: unknown): value is MembershipState {
  return !!value && typeof value === "object" && "standing" in value && "usage" in value;
}
/** The real interfaces; the preview pages hand in a stand-in instead. */
export function membershipApi(accountId: string): MembershipApi {
  const call = async (path: string, method: "POST" | "DELETE", body?: unknown) => {
    const response = await fetch(`/api/checkout/membership/${path}`, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "X-AhiBizz-Account-ID": accountId,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const answer: unknown = await response.json().catch(() => null);
    if (!response.ok || !isState(answer)) throw new ActionError();
    return answer;
  };
  return {
    change: (next) => call("change", "POST", { package: next }),
    cancelChange: () => call("change", "DELETE"),
    cancel: () => call("cancel", "POST", {}),
  };
}

const cardName = (network: string) => network.slice(0, 1).toUpperCase() + network.slice(1);

export function MembershipScreen({
  accountId,
  initial,
  part,
  invoices,
  purchases,
  credits,
  aid,
  year,
  api,
}: {
  accountId: string;
  initial: MembershipState;
  /** The invoices alone, on a computer; the phone has them under the membership. */
  part?: "invoices";
  /** Null when they could not be read. */
  invoices: Invoice[] | null;
  /** The packs of credits paid for, for the computer's "Zadnje uplate". */
  purchases: CreditPurchase[] | null;
  /** The balance of Ahi credits; absent while credits are not offered. */
  credits?: number;
  /** The member received "Pomoć udruženja". */
  aid?: boolean;
  /** "Članarina" in motion; absent when it could not be read. */
  year?: ReactNode;
  api?: MembershipApi;
}) {
  const t = useT();
  const toast = useToast();
  const [state, setState] = useState(initial);
  const [sheet, setSheet] = useState<"change" | "cancel" | null>(null);
  const [chosen, setChosen] = useState<PackageId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"sheet" | "page" | null>(null);
  const held = state.package ?? "basic";
  const name = packageName(held);
  const limits = t(packageLimitTexts[held]);
  const paid = state.standing === "paid";
  const freeYear = state.standing === "free" && state.freeUntil !== null;
  const lapsed = state.standing === "lapsed";
  const unpaid = lapsed || state.paymentProblem;
  const generic = t("Trenutno ne možemo završiti ovu radnju. Pokušaj ponovo.");
  const paidCard = state.card
    ? `${state.card.network ? cardName(state.card.network) : t("Kartica")} •••• ${state.card.last4}`
    : null;

  const act = useCallback(
    async (where: "sheet" | "page", run: (api: MembershipApi) => Promise<MembershipState>) => {
      setBusy(true);
      setError(null);
      try {
        setState(await run(api ?? membershipApi(accountId)));
        setSheet(null);
        return true;
      } catch {
        setError(where);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [accountId, api],
  );
  const open = (next: PackageId) => {
    setChosen(next);
    setError(null);
    setSheet("change");
  };
  const openCancel = () => {
    setError(null);
    setSheet("cancel");
  };
  const keepPackage = () => void act("page", (calls) => calls.cancelChange());

  let card: ReactNode;
  if (state.paymentProblem || lapsed)
    card = (
      <section className={`${styles.current} ${styles.currentNeutral}`}>
        <span className={`${styles.badge} ${styles.badgeDanger}`}>{t("Nije plaćeno")}</span>
        <h2 className={styles.currentName}>{name}</h2>
        <p className={styles.currentStrong}>
          {lapsed ? t("Besplatna godina je istekla.") : t("Plaćanje nije prošlo")}
        </p>
        <p className={styles.currentLine}>
          {lapsed
            ? t("Plati Basic da dodaješ djelatnosti, sobe i vozila. Ništa nije obrisano.")
            : t("Provjeri podatke ili pokušaj drugom karticom. Ako se ponovi, piši podršci.")}
        </p>
        <Link
          className={`button button-primary ${styles.pay}`}
          href={lapsed ? "/naplata/placanje?paket=basic" : "/naplata/placanje?kartica=1"}
        >
          {t("Plati {name}", { name })}
        </Link>
        <p className={styles.payPrice}>{t("{price} mjesečno", { price: packagePrice(held) })}</p>
      </section>
    );
  else if (freeYear && state.freeUntil)
    card = (
      <section className={styles.current}>
        <span className={styles.badge}>{t("Besplatna godina")}</span>
        <h2 className={styles.currentName}>{name}</h2>
        <p className={styles.currentStrong}>
          {/* With the pay button under it, "no card needed" would contradict the card. */}
          {state.canBuy.includes("basic")
            ? t("Besplatno do {date}.", { date: accountDateInSentence(state.freeUntil) })
            : t("Besplatno do {date}. Kartica ne treba.", {
                date: accountDateInSentence(state.freeUntil),
              })}
        </p>
        <p className={styles.currentLine}>
          {t("Nakon toga {price} mjesečno · 1 djelatnost", { price: packagePrice("basic") })}
        </p>
        {/* The reminder mails lead here: Basic can be ordered in the last 30 free days. */}
        {state.canBuy.includes("basic") && (
          <Link
            className={`button button-primary ${styles.pay}`}
            href="/naplata/placanje?paket=basic"
          >
            {t("Plati {name}", { name })}
          </Link>
        )}
      </section>
    );
  else {
    const cancelled = paid && state.cancelAtPeriodEnd;
    const third = !paid
      ? limits
      : cancelled && state.paidThrough
        ? t("{limits} · važi do {date}", { limits, date: accountDate(state.paidThrough) })
        : state.nextChargeAt && paidCard
          ? t("{limits} · sljedeće plaćanje {date} · {card}", {
              limits,
              date: accountDate(state.nextChargeAt),
              card: paidCard,
            })
          : state.nextChargeAt
            ? t("{limits} · sljedeće plaćanje {date}", {
                limits,
                date: accountDate(state.nextChargeAt),
              })
            : limits;
    const { businesses, reels } = state.usage;
    const meter = (label: string, used: number, limit: number) => (
      <div className={styles.meter}>
        <div className={styles.row}>
          <span>{label}</span>
          <span>{t("{used} od {limit}", { used, limit })}</span>
        </div>
        <div className={styles.meterBar} aria-hidden="true">
          <span style={{ width: `${limit > 0 ? Math.min(100, (used / limit) * 100) : 0}%` }} />
        </div>
      </div>
    );
    card = (
      <section className={`${styles.current} ${styles.currentSplit}`}>
        <div>
          <span className={styles.badge}>{cancelled ? t("Otkazano") : t("Aktivna")}</span>
          <h2 className={styles.currentName}>{name}</h2>
          {paid && (
            <p className={styles.currentStrong}>
              {t("{price} mjesečno", { price: packagePrice(held) })}
            </p>
          )}
          <p className={styles.currentLine}>{third}</p>
        </div>
        {paid && (
          <div className={`${styles.meters} ${styles.desktopOnly}`}>
            {meter(t("Djelatnosti"), businesses.used, businesses.limit)}
            {meter(
              reels.per === "day" ? t("Reelovi danas") : t("Reelovi ove sedmice"),
              reels.used,
              reels.limit,
            )}
          </div>
        )}
      </section>
    );
  }

  // The other packages: a change of the running subscription, or a first purchase.
  const changing = paid && !state.paymentProblem;
  const offered = packageIds.filter((id) =>
    paid ? true : freeYear || lapsed ? id !== "basic" : packageRank(id) > packageRank(held),
  );
  const choices = (
    <section className={styles.group}>
      <h2 className={styles.groupTitle}>{t("Promijeni članarinu")}</h2>
      <div className={styles.choices}>
        {offered.map((id) => {
          const own = id === held;
          const body = (
            <>
              <Icon
                name="layers"
                aria-hidden="true"
                className={`${styles.tile} ${styles.phoneOnly}`}
              />
              <span className={styles.choiceText}>
                <strong className={id === "business" ? styles.gold : undefined}>
                  {packageName(id)}
                </strong>
                <span>
                  {t("{price} mjesečno · {limits}", {
                    price: packagePrice(id),
                    limits: t(packageLimitTexts[id]),
                  })}
                </span>
                <span className={`${styles.choiceAction} ${styles.desktopOnly}`}>
                  {own ? t("Tvoja članarina") : t("Promijeni na ovu")}
                </span>
              </span>
              {!own && <Icon name="chevron" aria-hidden="true" className={styles.phoneOnly} />}
            </>
          );
          if (own)
            return (
              <div
                key={id}
                className={`${styles.choice} ${styles.choiceOwn} ${styles.desktopOnly}`}
              >
                {body}
              </div>
            );
          if (!paid)
            return (
              <Link key={id} className={styles.choice} href={`/naplata/placanje?paket=${id}`}>
                {body}
              </Link>
            );
          return (
            <button
              key={id}
              type="button"
              className={styles.choice}
              disabled={!changing || !state.canChange}
              onClick={() => open(id)}
            >
              {body}
            </button>
          );
        })}
        <Link className={styles.choice} href={enterpriseOffer.contactHref}>
          <Icon name="layers" aria-hidden="true" className={`${styles.tile} ${styles.phoneOnly}`} />
          <span className={styles.choiceText}>
            <strong>{enterpriseOffer.name}</strong>
            <span className={styles.phoneOnly}>{t("Po dogovoru · piši nam")}</span>
            <span className={styles.desktopOnly}>{t("Po dogovoru")}</span>
            <span className={styles.desktopOnly}>{t("Javi nam se.")}</span>
            <span className={`${styles.choiceAction} ${styles.desktopOnly}`}>{t("Piši nam")}</span>
          </span>
          <Icon name="chevron" aria-hidden="true" className={styles.phoneOnly} />
        </Link>
      </div>
      {paid &&
        (state.nextPackage && state.nextPackageAt ? (
          <p className={styles.note}>
            {t("{name} važi od sljedećeg plaćanja, {date}.", {
              name: packageName(state.nextPackage),
              date: accountDateInSentence(state.nextPackageAt),
            })}{" "}
            <button
              type="button"
              className={styles.inlineButton}
              disabled={busy}
              onClick={keepPackage}
            >
              {busy ? t("Sačekaj…") : t("Odustani")}
            </button>
          </p>
        ) : (
          <p className={styles.note}>{t("Nova članarina važi od sljedećeg plaćanja.")}</p>
        ))}
    </section>
  );

  return (
    <div className={`${styles.page} ${styles.membership} ${wide.host}`}>
      <ScreenBar title={t("Moja članarina")} backHref="/nalog" backLabel={t("Moj profil")} />
      <div className={styles.withNav}>
        <nav className={`${styles.nav} ${styles.desktopOnly}`} aria-label={t("Moja članarina")}>
          <Link href="/naplata" aria-current="page">
            {t("Članarina")}
          </Link>
          <Link href="/naplata#racuni">{t("Računi")}</Link>
          <Link href="/nalog">{t("Nalog")}</Link>
        </nav>
        <div className={styles.column}>
          {/* What has to be paid stands first. */}
          {unpaid && card}
          {year}
          {!unpaid && card}
          {error === "page" && (
            <p role="alert" className={styles.problem}>
              {generic}
            </p>
          )}
          {choices}
          {credits !== undefined && (
            <div className={styles.choices}>
              <Link className={styles.choice} href="/naplata/krediti">
                <Icon name="card" aria-hidden="true" className={styles.tile} />
                <span className={styles.choiceText}>
                  <strong className={styles.plain}>
                    {t("Ahi krediti")} · {credits}
                  </strong>
                </span>
                <Icon name="chevron" aria-hidden="true" />
              </Link>
              <Link className={styles.choice} href={sponsoredPath}>
                <Icon name="layers" aria-hidden="true" className={styles.tile} />
                <span className={styles.choiceText}>
                  <strong className={styles.plain}>{t("Sponzorisano")}</strong>
                </span>
                <Icon name="chevron" aria-hidden="true" />
              </Link>
            </div>
          )}
          {aid && (
            <div className={styles.choices}>
              <Link className={styles.choice} href="/naplata/pomoc">
                <Icon name="user" aria-hidden="true" className={styles.tile} />
                <span className={styles.choiceText}>
                  <strong className={styles.plain}>{t("Pomoć udruženja")}</strong>
                </span>
                <Icon name="chevron" aria-hidden="true" />
              </Link>
            </div>
          )}
          {invoices && invoices.length > 0 && (
            <section className={styles.group} id="racuni">
              <h2 className={styles.groupTitle}>{t("Računi")}</h2>
              <ul className={styles.invoices} data-stagger="">
                {invoices.map((invoice) => (
                  <li key={invoice.id}>
                    <Icon name="doc" aria-hidden="true" className={styles.phoneOnly} />
                    <span className={styles.choiceText}>
                      <strong>
                        {accountDate(invoice.paidAt)} ·{" "}
                        {billingPrice(invoice.kmPrice, invoice.eurMinor)}
                      </strong>
                      <span>{t("{name} · mjesečno", { name: packageName(invoice.package) })}</span>
                    </span>
                    <a
                      className={styles.pdf}
                      href={`/api/checkout/membership/invoices/${invoice.id}`}
                      download
                    >
                      <Icon name="download" aria-hidden="true" className={styles.desktopOnly} />
                      PDF
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {paid && (
            <p className={styles.cancel}>
              <button
                type="button"
                className={styles.inlineButton}
                disabled={!state.canCancel}
                onClick={openCancel}
              >
                {t("Otkaži članarinu")}
              </button>
              <span className={styles.fine}>{t("Važi do kraja plaćenog mjeseca.")}</span>
            </p>
          )}
          <p className={styles.fine}>
            {t(
              "Članarina vrijedi za cijeli nalog, na webu i u aplikaciji. Članarina ne daje oznaku provjere ni Halal oznaku.",
            )}{" "}
            <span className={styles.footRate}>{t("Naplaćuje se u eurima · 1 € = 1,95583 KM")}</span>
          </p>
        </div>
      </div>

      <MembershipPanel
        state={state}
        part={part}
        invoices={invoices}
        purchases={purchases}
        credits={credits}
        aid={aid}
        year={year}
        card={paidCard}
        busy={busy}
        failed={error === "page"}
        onChange={open}
        onKeep={keepPackage}
        onCancel={openCancel}
      />

      <Sheet
        open={sheet === "change"}
        onClose={() => setSheet(null)}
        title={t("Promijeni članarinu")}
        closeLabel={t("Zatvori")}
      >
        <div className={styles.sheetBody}>
          {packageIds.map((id) => (
            <label
              key={id}
              className={`${styles.option} ${chosen === id ? styles.optionChosen : ""}`}
            >
              <input
                type="radio"
                name="paket"
                value={id}
                checked={chosen === id}
                disabled={id === held}
                onChange={() => setChosen(id)}
              />
              <span className={styles.choiceText}>
                <strong>
                  <span className={id === "business" ? styles.gold : undefined}>
                    {packageName(id)}
                  </span>
                  {id === held && <span className={styles.own}> · {t("tvoja članarina")}</span>}
                </strong>
                <span>
                  {t("{price} · {limits}", {
                    price: packagePrice(id),
                    limits: t(packageLimitTexts[id]),
                  })}
                </span>
              </span>
            </label>
          ))}
          <p className={styles.note}>{t("Nova članarina važi od sljedećeg plaćanja.")}</p>
          {error === "sheet" && (
            <p role="alert" className={styles.problem}>
              {generic}
            </p>
          )}
          <button
            type="button"
            className={`button button-primary ${styles.pay}`}
            disabled={busy || !chosen || chosen === held}
            onClick={() => {
              if (!chosen) return;
              void act("sheet", (calls) => calls.change(chosen)).then((done) => {
                if (done) toast(t("Nova članarina važi od sljedećeg plaćanja."));
              });
            }}
          >
            {busy
              ? t("Sačekaj…")
              : t("Pređi na {name}", {
                  name: packageName(chosen && chosen !== held ? chosen : held),
                })}
          </button>
          <button type="button" className={styles.textAction} onClick={() => setSheet(null)}>
            {t("Odustani")}
          </button>
        </div>
      </Sheet>
      <Sheet
        open={sheet === "cancel"}
        onClose={() => setSheet(null)}
        title={t("Otkaži članarinu")}
        closeLabel={t("Zatvori")}
      >
        <div className={styles.sheetBody}>
          <p className={styles.resultText}>{t("Važi do kraja plaćenog mjeseca.")}</p>
          {error === "sheet" && (
            <p role="alert" className={styles.problem}>
              {generic}
            </p>
          )}
          <button
            type="button"
            className={`button button-primary ${styles.pay}`}
            disabled={busy}
            onClick={() => void act("sheet", (calls) => calls.cancel())}
          >
            {busy ? t("Sačekaj…") : t("Otkaži članarinu")}
          </button>
          <button type="button" className={styles.textAction} onClick={() => setSheet(null)}>
            {t("Odustani")}
          </button>
        </div>
      </Sheet>
    </div>
  );
}
