"use client";

import { type ReactNode, useState } from "react";
import { type Aid, type AidPlan, aidPlan } from "../../lib/association-aid";
import { localNumber } from "../../lib/number-format";
import { useI18n } from "../i18n/LocaleProvider";
import { PanelGroup, PanelItem, PanelList, panel } from "../ui/Panel";
import { ScreenBar } from "../ui/Rows";
import styles from "./aid.module.css";
import { BillingHead } from "./BillingHead";
import { billingDay } from "./own-membership";

/**
 * "Pomoć udruženja" (drawings of 2026-12-31): what the member received from the association, what
 * came back and what is next. Only somebody who has it ever sees it, and only on the web; nothing
 * is paid here.
 */
export function AidScreen({
  aids,
  today,
  credits,
}: {
  aids: Aid[];
  today: string;
  /** The balance of Ahi credits; absent while credits are not offered. */
  credits?: number;
}) {
  const { t, locale } = useI18n();
  return (
    <div className={styles.screen}>
      <div className={styles.phone}>
        <ScreenBar title={t("Pomoć udruženja")} backHref="/nalog" backLabel={t("Moj profil")} />
      </div>
      <div className={styles.computer}>
        <BillingHead current="aid" credits={credits} aid />
      </div>
      {aids.map((aid) => {
        const plan = aidPlan(aid, today);
        return (
          <section key={aid.id} className={styles.aid}>
            {aids.length > 1 && (
              <h2>{t("Pomoć od {date}", { date: billingDay(aid.givenOn, locale) })}</h2>
            )}
            <Plan aid={aid} plan={plan} />
          </section>
        );
      })}
    </div>
  );
}

function Plan({ aid, plan }: { aid: Aid; plan: AidPlan }) {
  const { t, locale } = useI18n();
  const [all, setAll] = useState(false);
  const km = (minor: number) => `${localNumber(locale, minor / 100)} KM`;
  const day = (value: string) => billingDay(value, locale);
  const { instalments } = plan;
  const total = instalments.length;
  const done = plan.leftMinor === 0;
  const last = aid.payments.at(-1);
  const lateOnes = instalments.filter(({ late }) => late);
  const firstLate = lateOnes[0];
  // Repaid whole, the newest first; before that, from the last two that came back.
  const listed = done ? [...instalments].reverse() : instalments;
  const waiting = instalments.findIndex((item) => item.paidMinor < item.amountMinor);
  const from = done ? 0 : Math.max(0, Math.min(waiting - 2, total - 4));
  const seen = all || total <= 5 ? listed : listed.slice(from, from + 4);
  const end = (amount: ReactNode, under?: ReactNode, tone?: "danger" | "accent") => (
    <span className={styles.end}>
      <strong className={panel.tone} data-tone={tone}>
        {amount}
      </strong>
      {under && <span>{under}</span>}
    </span>
  );
  return (
    <div className={styles.columns}>
      <div className={styles.column}>
        <div className={styles.sum}>
          <p>{done ? t("Sve je vraćeno") : t("Još vraćaš")}</p>
          <strong data-done={done || undefined}>
            {km(done ? aid.amountMinor : plan.leftMinor)}
          </strong>
          <span className={styles.bar} aria-hidden="true">
            <i style={{ width: `${(plan.paidMinor / aid.amountMinor) * 100}%` }} />
          </span>
          <p className={styles.two}>
            {done && last ? (
              <>
                <span>
                  {t("Zadnja uplata")} <b>{day(last.paidOn)}</b>
                </span>
                <span>
                  {t("Broj rata")} <b>{total}</b>
                </span>
              </>
            ) : (
              <>
                <span>
                  {t("Vraćeno")} <b>{km(plan.paidMinor)}</b>
                </span>
                <span>
                  {t("Primljeno")} <b>{km(aid.amountMinor)}</b>
                </span>
              </>
            )}
          </p>
        </div>
        {!done && (
          <PanelList>
            {plan.late && firstLate && (
              <PanelItem
                title={
                  <span className={panel.tone} data-tone="danger">
                    {lateOnes.length > 1
                      ? t("Kasne rate: {count}", { count: lateOnes.length })
                      : t("Rata kasni")}
                  </span>
                }
                sub={t("{number}. od {total} rata, {date}", {
                  number: firstLate.number,
                  total,
                  date: day(firstLate.due),
                })}
                end={end(
                  km(plan.late.amountMinor),
                  plan.late.days % 10 === 1 && plan.late.days % 100 !== 11
                    ? t("{count} dan", { count: plan.late.days })
                    : t("{count} dana", { count: plan.late.days }),
                  "danger",
                )}
              />
            )}
            {plan.next && (
              <PanelItem
                title={t("Sljedeća rata")}
                sub={t("{number}. od {total} rata", { number: plan.next.number, total })}
                end={end(km(plan.next.amountMinor - plan.next.paidMinor), day(plan.next.due))}
              />
            )}
          </PanelList>
        )}
        {!done && (
          <p className={styles.foot}>
            {t(
              "Bez kamate i bez naknada. Rate uplaćuješ udruženju, a uplata se ovdje upiše kad stigne.",
            )}
          </p>
        )}
      </div>
      <PanelGroup title={t("Rate")}>
        {seen.map((item) => {
          const whole = item.paidMinor === item.amountMinor;
          return (
            <PanelItem
              key={item.number}
              title={t("{number}. rata", { number: item.number })}
              sub={day(item.due)}
              end={
                whole
                  ? end(t("Vraćeno {amount}", { amount: km(item.amountMinor) }), null, "accent")
                  : end(
                      item.late && !item.paidMinor ? t("Nije stigla") : km(item.amountMinor),
                      item.paidMinor > 0 && t("Vraćeno {amount}", { amount: km(item.paidMinor) }),
                      item.late ? "danger" : undefined,
                    )
              }
            />
          );
        })}
        {seen.length < total && (
          <PanelItem
            title={t("Prikaži svih {count}", { count: total })}
            onClick={() => setAll(true)}
          />
        )}
      </PanelGroup>
    </div>
  );
}
