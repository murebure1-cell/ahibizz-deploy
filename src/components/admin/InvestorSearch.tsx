"use client";

import { useActionState, useState } from "react";
import { localDate } from "../../lib/display-date";
import {
  type InvestorStatus,
  investorDetailPath,
  investorLimits,
  investorStatusLabel,
  investorStatusPill,
} from "../../lib/investment";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { AdminTable, kit, Note, State, Who } from "./AdminKit";
import styles from "./investor-applications.module.css";

/** What a search answers: the applications from one address, or why there is no answer. */
export type InvestorSearchState = {
  results: { id: string; name: string; status: InvestorStatus; createdAt: string }[] | null;
  error: "" | "invalid" | "unavailable";
};
export type InvestorSearchAction = (
  previous: InvestorSearchState,
  form: FormData,
) => Promise<InvestorSearchState>;

/**
 * Finds applications by the exact e-mail address they were sent from, in every state: how the
 * administration reaches one to answer or to delete on request without reading the whole list.
 * The address is posted to the server, never put in the page's own address, so it is in no
 * history and no access log.
 */
export function InvestorSearch({
  find,
  operatorId,
}: {
  find: InvestorSearchAction;
  operatorId: string;
}) {
  const { t, locale } = useI18n();
  const [email, setEmail] = useState("");
  const [state, action, pending] = useActionState(find, { results: null, error: "" });
  const problem =
    state.error === "invalid"
      ? t("Upiši cijelu email adresu iz prijave.")
      : state.error === "unavailable"
        ? t("Pretraga trenutno nije dostupna.")
        : "";
  return (
    <>
      <form action={action} className={styles.search}>
        <input type="hidden" name="operator" value={operatorId} />
        <label className={kit.search}>
          <span className={kit.sr}>{t("Nađi prijavu po emailu")}</span>
          <Icon name="search" aria-hidden="true" />
          <input
            className={kit.input}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            dir="ltr"
            required
            placeholder={t("Nađi prijavu po emailu")}
            maxLength={investorLimits.email}
            value={email}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? "investor-search-greska" : undefined}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <button className="button" type="submit" disabled={pending} aria-busy={pending}>
          {t("Traži")}
        </button>
      </form>
      {(problem || state.results) && (
        <div className={styles.found}>
          {problem && (
            <Note tone="error" icon="warning" role="alert">
              <span id="investor-search-greska">{problem}</span>
            </Note>
          )}
          {!problem &&
            state.results &&
            (state.results.length ? (
              <AdminTable
                label={t("Prijave s ove adrese")}
                columns={[{ label: t("Ime") }, { label: t("Poslano") }, { label: t("Stanje") }]}
                rows={state.results.map((item) => ({
                  key: item.id,
                  name: item.name,
                  href: investorDetailPath(item.id),
                  first: <Who name={item.name} href={investorDetailPath(item.id)} />,
                  cells: [
                    [
                      <span key="p" className={kit.quiet}>
                        {localDate(item.createdAt, locale)}
                      </span>,
                      t("Poslano"),
                    ],
                    [
                      <State
                        key="s"
                        tone={
                          investorStatusPill[item.status] === "ok"
                            ? "ok"
                            : item.status === "new"
                              ? "wait"
                              : undefined
                        }
                      >
                        {t(investorStatusLabel(item.status))}
                      </State>,
                      t("Stanje"),
                    ],
                  ],
                }))}
              />
            ) : (
              <Note role="status">{t("Nema prijave s tom email adresom.")}</Note>
            ))}
        </div>
      )}
    </>
  );
}
