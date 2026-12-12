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
import type { Invoice } from "../../server/billing/invoices";
import type { MembershipState } from "../../server/billing/standing";
import { ListGroup, ListRow } from "../account/AccountRows";
import { SubFoot, SubScreen } from "../account/SubScreen";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { MemberCard } from "../membership/MemberCard";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import styles from "./billing.module.css";
import { type CarouselPlan, MembershipCarousel } from "./MembershipCarousel";
import { packageLimitTexts } from "./PaymentScreen";

/**
 * "Moja članarina" (boards WebMojPaket / MWebMojPaket): the package the account holds and how it
 * stands, a change of package from the next payment, the invoices, and cancelling. Everything
 * it changes goes through the server, which asks Dodo; the screen redraws from the answer.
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
  invoices,
  credits,
  api,
  memberName,
  memberSince,
  choosing: startChoosing = false,
}: {
  accountId: string;
  initial: MembershipState;
  invoices: Invoice[];
  /** The member's card at the top (prototype "moja-clanarina"): her name and year of joining. */
  memberName?: string;
  memberSince?: number;
  /** The balance of Ahi credits; absent while credits are not offered. */
  credits?: number;
  api?: MembershipApi;
  /** Opens on "Članarine", the row of cards: the way back from paying for one. */
  choosing?: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const [state, setState] = useState(initial);
  const [sheet, setSheet] = useState<"change" | "cancel" | null>(null);
  const [chosen, setChosen] = useState<PackageId | null>(null);
  // "Članarine", the row of cards (prototype "clanarine"), opened from "Promijeni članarinu".
  const [choosing, setChoosing] = useState(startChoosing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"sheet" | "page" | null>(null);
  const held = state.package ?? "basic";
  const name = packageName(held);
  const limits = t(packageLimitTexts[held]);
  const paid = state.standing === "paid";
  const freeYear = state.standing === "free" && state.freeUntil !== null;
  const lapsed = state.standing === "lapsed";
  const generic = t("Trenutno ne možemo završiti ovu radnju. Pokušaj ponovo.");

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
        : state.nextChargeAt && state.card
          ? t("{limits} · sljedeće plaćanje {date} · {card}", {
              limits,
              date: accountDate(state.nextChargeAt),
              card: `${state.card.network ? cardName(state.card.network) : t("Kartica")} •••• ${state.card.last4}`,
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
          <span className={styles.badge}>{cancelled ? t("Otkazano") : t("Aktivan")}</span>
          <h2 className={styles.currentName}>{name}</h2>
          {paid && (
            <p className={styles.currentStrong}>
              {t("{price} mjesečno", { price: packagePrice(held) })}
            </p>
          )}
          <p className={styles.currentLine}>{third}</p>
        </div>
        {paid && (
          <div className={styles.meters}>
            {meter(t("Djelatnosti"), businesses.used, businesses.limit)}
            {meter(
              reels.per === "day" ? t("Reels danas") : t("Reels ove sedmice"),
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
  const pending =
    paid &&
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
          onClick={() => void act("page", (calls) => calls.cancelChange())}
        >
          {busy ? t("Sačekaj…") : t("Odustani")}
        </button>
      </p>
    ) : (
      <p className={styles.note}>{t("Nova članarina važi od sljedećeg plaćanja.")}</p>
    ));
  const plans: CarouselPlan[] = [
    ...packageIds
      .filter((id) => id === held || offered.includes(id))
      .map((id): CarouselPlan => {
        const own = id === held;
        // The account's own card leads back to "Moja članarina"; the others are a way to them.
        const action = own ? (
          <button
            key={id}
            type="button"
            className={`button ${styles.footAction}`}
            onClick={() => setChoosing(false)}
          >
            {t("Moja članarina")}
          </button>
        ) : !paid ? (
          <Link
            key={id}
            className={`button button-primary ${styles.footAction}`}
            href={`/naplata/placanje?paket=${id}`}
          >
            {t("Pređi na {name}", { name: packageName(id) })}
          </Link>
        ) : (
          <button
            key={id}
            type="button"
            className={`button button-primary ${styles.footAction}`}
            disabled={!changing || !state.canChange}
            onClick={() => open(id)}
          >
            {t("Pređi na {name}", { name: packageName(id) })}
          </button>
        );
        return { tier: id, own, action };
      }),
    {
      tier: "enterprise",
      own: false,
      action: (
        <Link
          className={`button button-ink ${styles.footAction}`}
          href={enterpriseOffer.contactHref}
        >
          {t("Piši nam")}
        </Link>
      ),
    },
  ];
  const sheets = (
    <>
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
    </>
  );
  if (choosing)
    return (
      <div className={`${styles.page} ${styles.membership}`}>
        <div className={styles.chooser}>
          <SubScreen
            title={t("Članarine")}
            intro={t("Izaberi koliko djelatnosti i reelsa ti treba. Prevuci kartice.")}
            onBack={() => setChoosing(false)}
            hidesTabBar={false}
          >
            <MembershipCarousel
              plans={plans}
              memberName={memberName ?? ""}
              memberSince={memberSince ?? new Date().getFullYear()}
              basicFree={held === "basic" && freeYear}
              foot={(plan, planName) => (
                <SubFoot
                  info={
                    plan.own ? (
                      <>
                        <strong className={plan.tier === "business" ? styles.gold : undefined}>
                          {planName}
                        </strong>
                        {t("Tvoja članarina")}
                      </>
                    ) : plan.tier === "enterprise" ? (
                      <>
                        <strong>{t("Po dogovoru")}</strong>
                        {t("Javi nam se.")}
                      </>
                    ) : (
                      <>
                        <strong>{packagePrice(plan.tier)}</strong>
                        {t("mjesečno")}
                      </>
                    )
                  }
                >
                  {plan.action}
                </SubFoot>
              )}
            />
            {pending}
          </SubScreen>
        </div>
        {sheets}
      </div>
    );

  return (
    <div className={`${styles.page} ${styles.membership}`}>
      <div className={styles.top} data-screen-bar="">
        <Link
          className={`${styles.round} ${styles.phoneOnly}`}
          href="/nalog"
          aria-label={t("Nazad")}
        >
          <Icon name="chevron" aria-hidden="true" />
        </Link>
        <h1 className={styles.title}>{t("Moja članarina")}</h1>
      </div>
      <div className={styles.withNav}>
        <nav className={`${styles.nav} ${styles.desktopOnly}`} aria-label={t("Moja članarina")}>
          <Link href="/naplata" aria-current="page">
            {t("Članarina")}
          </Link>
          <Link href="/naplata#racuni">{t("Računi")}</Link>
          <Link href="/nalog">{t("Nalog")}</Link>
        </nav>
        <div className={styles.column}>
          {memberName && memberSince && (
            <div className={styles.hero} data-card-host>
              <MemberCard
                tier={held}
                name={memberName}
                sinceYear={memberSince}
                size="fill"
                showcase
                shimmer
                decorative
                t={t}
              />
            </div>
          )}
          {card}
          {error === "page" && (
            <p role="alert" className={styles.problem}>
              {generic}
            </p>
          )}
          <ListGroup>
            <ListRow
              icon="star"
              title={t("Promijeni članarinu")}
              onClick={() => {
                setChoosing(true);
                window.scrollTo({ top: 0 });
              }}
            />
            {invoices.length > 0 && (
              <ListRow icon="doc" title={t("Računi")} href="/naplata#racuni" />
            )}
            {credits !== undefined && (
              <>
                <ListRow
                  icon="coin"
                  title={t("Ahi krediti")}
                  value={credits}
                  href="/naplata/krediti"
                />
                <ListRow icon="megaphone" title={t("Sponzorisano")} href={sponsoredPath} />
              </>
            )}
          </ListGroup>
          {paid && state.nextPackage && pending}
          {invoices.length > 0 && (
            <section className={styles.group} id="racuni">
              <h2 className={styles.groupTitle}>{t("Računi")}</h2>
              <ul className={styles.invoices}>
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
                onClick={() => {
                  setError(null);
                  setSheet("cancel");
                }}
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

      {sheets}
    </div>
  );
}
