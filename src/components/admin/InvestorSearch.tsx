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
import { useI18n } from "../i18n/LocaleProvider";
import { Row, RowGroup, RowPill } from "../ui/Rows";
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
        ? t("Pretraga trenutno nije dostupna. Osvježi stranicu ili pokušaj za nekoliko minuta.")
        : "";
  return (
    <>
      <form action={action} className={styles.search}>
        <input type="hidden" name="operator" value={operatorId} />
        <label htmlFor="investor-search">{t("Nađi prijavu po emailu")}</label>
        <div>
          <input
            id="investor-search"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            dir="ltr"
            required
            maxLength={investorLimits.email}
            value={email}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? "investor-search-greska" : undefined}
            onChange={(event) => setEmail(event.target.value)}
          />
          <button
            className="button button-primary"
            type="submit"
            disabled={pending}
            aria-busy={pending}
          >
            {t("Traži")}
          </button>
        </div>
        {problem && (
          <p className={styles.searchProblem} id="investor-search-greska" role="alert">
            {problem}
          </p>
        )}
      </form>
      {state.results &&
        (state.results.length ? (
          <RowGroup title={t("Prijave s ove adrese")}>
            {state.results.map((item) => (
              <Row
                key={item.id}
                icon="user"
                title={<span dir="auto">{item.name}</span>}
                sub={localDate(item.createdAt, locale)}
                value={
                  <RowPill kind={investorStatusPill[item.status]}>
                    {t(investorStatusLabel(item.status))}
                  </RowPill>
                }
                href={investorDetailPath(item.id)}
              />
            ))}
          </RowGroup>
        ) : (
          <p className={styles.empty} role="status">
            {t("Nema prijave s tom email adresom.")}
          </p>
        ))}
    </>
  );
}
