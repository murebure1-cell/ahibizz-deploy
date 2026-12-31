import Link from "next/link";
import type { ReactNode } from "react";
import { billingPrice, kmAmount } from "../../lib/billing-theme";
import { localNumber } from "../../lib/number-format";
import {
  enterpriseOffer,
  type PackageId,
  packageIds,
  packageMonthlyPrice,
  packageName,
  packageRank,
} from "../../lib/packages";
import type { CreditPurchase, Invoice } from "../../server/billing/invoices";
import type { MembershipState } from "../../server/billing/standing";
import { useI18n } from "../i18n/LocaleProvider";
import { phCalendarBlank, phCreditCard, phDownloadSimple, phX } from "../ph-icons";
import { PanelGroup, PanelItem, PanelItemBody, PanelList, panel } from "../ui/Panel";
import { BillingHead } from "./BillingHead";
import { billingDay, membershipTexts, ownMembership, paidMonth } from "./own-membership";
import wide from "./wide.module.css";

const invoicePath = (id: string) => `/api/checkout/membership/invoices/${id}`;

/**
 * "Članarina i krediti" on a computer (drawing of 2026-12-23): the three memberships, the latest
 * payments and how they are paid, or all the invoices. The state, the requests and the two sheets
 * stay MembershipScreen's; below 1000 px only its own screen is drawn.
 */
export function MembershipPanel({
  state,
  part,
  invoices,
  purchases,
  credits,
  aid,
  year,
  card,
  busy,
  failed,
  onChange,
  onKeep,
  onCancel,
}: {
  state: MembershipState;
  part?: "invoices";
  /** Null when they could not be read, which is not the same as having none. */
  invoices: Invoice[] | null;
  purchases: CreditPurchase[] | null;
  credits?: number;
  aid?: boolean;
  /** "Članarina" in motion: what was paid, month by month. */
  year: ReactNode;
  /** "Visa •••• 4242" of the latest payment. */
  card: string | null;
  busy: boolean;
  failed: boolean;
  onChange: (next: PackageId) => void;
  onKeep: () => void;
  onCancel: () => void;
}) {
  const { t, locale } = useI18n();
  const day = (at: string) => billingDay(at, locale);
  const km = (price: number) => `${kmAmount(price)} KM`;
  const month = (invoice: Invoice) =>
    paidMonth(packageName(invoice.package), invoice.paidAt, t, locale);
  const unread = (
    <p className={panel.empty}>
      {t("Podaci trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
    </p>
  );
  const rate = t("Naplaćuje se u eurima · 1 € = 1,95583 KM");

  if (part === "invoices")
    return (
      <div className={wide.wide}>
        <BillingHead current="invoices" credits={credits} aid={aid} />
        <PanelList>
          {!invoices && unread}
          {invoices?.length === 0 && <p className={panel.empty}>{t("Još nema računa.")}</p>}
          {invoices?.map((invoice) => (
            <a
              key={invoice.id}
              className={panel.item}
              data-icon=""
              href={invoicePath(invoice.id)}
              download
            >
              <PanelItemBody
                icon={phDownloadSimple}
                title={month(invoice)}
                sub={day(invoice.paidAt)}
                end={`${billingPrice(invoice.kmPrice, invoice.eurMinor)} · PDF`}
              />
            </a>
          ))}
        </PanelList>
        <p className={panel.note}>{rate}</p>
      </div>
    );

  const held = state.package ?? "basic";
  const own = ownMembership(state, t, locale);
  const paid = state.standing === "paid";
  const payments =
    invoices &&
    purchases &&
    [
      ...invoices.map((row) => ({ ...row, title: month(row), invoice: true })),
      ...purchases.map((row) => ({
        ...row,
        title: t("{count} Ahi kredita", { count: localNumber(locale, row.credits) }),
        invoice: false,
      })),
    ]
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt))
      .slice(0, 5);

  return (
    <div className={wide.wide}>
      <BillingHead current="membership" credits={credits} aid={aid} />
      {year}
      <div className={wide.plans}>
        {packageIds.map((id) => {
          const name = packageName(id);
          const higher = packageRank(id) > packageRank(held);
          // One main button: while the membership held is unpaid, that is the one to press.
          const look = higher && !own.pay ? panel.main : panel.quiet;
          return (
            <div key={id} className={wide.plan} data-own={id === held || undefined}>
              <div className={wide.facts}>
                <h2 data-gold={id === "business" || undefined}>{name}</h2>
                <p className={wide.price}>
                  {t("{price} mjesečno", { price: `${packageMonthlyPrice(id)} KM` })}
                </p>
                <p>{t(membershipTexts[id])}</p>
              </div>
              {id === held ? (
                <>
                  <p className={`${panel.tone} ${wide.own}`} data-tone={own.tone}>
                    {own.line}
                  </p>
                  {own.help && <p className={wide.help}>{own.help}</p>}
                  {own.pay && (
                    <Link className={panel.main} href={own.pay}>
                      {t("Plati {name}", { name })}
                    </Link>
                  )}
                </>
              ) : paid ? (
                <button
                  type="button"
                  className={look}
                  disabled={!state.canChange}
                  onClick={() => onChange(id)}
                >
                  {t("Pređi na {name}", { name })}
                </button>
              ) : (
                higher && (
                  <Link className={look} href={`/naplata/placanje?paket=${id}`}>
                    {t("Pređi na {name}", { name })}
                  </Link>
                )
              )}
            </div>
          );
        })}
      </div>
      {state.nextPackage && state.nextPackageAt ? (
        <p className={`${panel.note} ${wide.line}`}>
          {t("{name} važi od sljedećeg plaćanja, {date}.", {
            name: packageName(state.nextPackage),
            // The sentence brings its own full stop.
            date: day(state.nextPackageAt).replace(/\.$/, ""),
          })}
          <button type="button" className={panel.link} disabled={busy} onClick={onKeep}>
            {busy ? t("Sačekaj…") : t("Odustani")}
          </button>
        </p>
      ) : (
        state.canChange && (
          <p className={panel.note}>{t("Nova članarina važi od sljedećeg plaćanja.")}</p>
        )
      )}
      {failed && (
        <p role="alert" className={panel.error}>
          {t("Trenutno ne možemo završiti ovu radnju. Pokušaj ponovo.")}
        </p>
      )}
      <div className={wide.groups}>
        <PanelGroup title={t("Zadnje uplate")}>
          {!payments && unread}
          {payments?.length === 0 && <p className={panel.empty}>{t("Još nema uplata.")}</p>}
          {payments?.map(({ id, title, paidAt, kmPrice, invoice }) => {
            const look = { title, sub: day(paidAt), end: km(kmPrice) };
            return invoice ? (
              <a key={id} className={panel.item} href={invoicePath(id)} download>
                <PanelItemBody {...look} chevron />
                <span className={panel.srOnly}>PDF</span>
              </a>
            ) : (
              <PanelItem key={id} {...look} />
            );
          })}
        </PanelGroup>
        {paid && (
          <PanelGroup title={t("Način plaćanja")}>
            <PanelItem
              icon={phCreditCard}
              title={card ?? t("Kartica")}
              sub={t("Plaćanje ide preko Doda")}
              // Dodo takes another card only for a charge that failed.
              {...(state.paymentProblem && { end: t("Promijeni"), href: own.pay })}
            />
            {state.nextChargeAt && (
              <PanelItem
                icon={phCalendarBlank}
                title={t("Sljedeće plaćanje")}
                sub={day(state.nextChargeAt)}
                end={km(packageMonthlyPrice(state.nextPackage ?? held))}
              />
            )}
            {state.canCancel && (
              <PanelItem
                icon={phX}
                title={t("Prekini članarinu")}
                sub={
                  state.nextChargeAt
                    ? t("Vrijedi do {date}", { date: day(state.nextChargeAt) })
                    : t("Važi do kraja plaćenog mjeseca.")
                }
                onClick={onCancel}
              />
            )}
          </PanelGroup>
        )}
        {state.standing === "free" && state.freeUntil && (
          <PanelGroup title={t("Način plaćanja")}>
            <PanelItem
              icon={phCreditCard}
              title={t("Besplatna godina")}
              sub={
                own.pay
                  ? t("Nakon toga {price} mjesečno · 1 djelatnost", {
                      price: km(packageMonthlyPrice("basic")),
                    })
                  : t("Besplatno do {date}. Kartica ne treba.", {
                      date: day(state.freeUntil).replace(/\.$/, ""),
                    })
              }
            />
          </PanelGroup>
        )}
      </div>
      <PanelList>
        <PanelItem
          title={enterpriseOffer.name}
          sub={t("Po dogovoru")}
          end={t("Piši nam")}
          href={enterpriseOffer.contactHref}
        />
      </PanelList>
      <p className={panel.note}>
        {t(
          "Članarina vrijedi za cijeli nalog, na webu i u aplikaciji. Članarina ne daje oznaku provjere ni Halal oznaku.",
        )}{" "}
        {rate}
      </p>
    </div>
  );
}
