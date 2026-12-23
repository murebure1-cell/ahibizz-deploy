"use client";

import { useActionState, useState } from "react";
import { plainDate } from "../../lib/admin-overview";
import {
  type InvestorStatus,
  investorDetailPath,
  investorLimits,
  investorStatusLabel,
} from "../../lib/investment";
import { phMagnifyingGlass } from "../ph-icons";
import { PanelGroup, PanelItem, Ph, panel } from "../ui/Panel";
import styles from "./content-admin.module.css";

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
  const [email, setEmail] = useState("");
  const [state, action, pending] = useActionState(find, { results: null, error: "" });
  const problem =
    state.error === "invalid"
      ? "Upiši cijelu email adresu iz prijave."
      : state.error === "unavailable"
        ? "Pretraga trenutno nije dostupna. Osvježi stranicu ili pokušaj za nekoliko minuta."
        : "";
  return (
    <>
      <form action={action} className={styles.actions}>
        <input type="hidden" name="operator" value={operatorId} />
        <label className={panel.search}>
          <Ph icon={phMagnifyingGlass} size={20} />
          <span className={panel.srOnly}>Nađi prijavu po emailu</span>
          <input
            name="email"
            type="email"
            placeholder="Email adresa iz prijave"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            enterKeyHint="search"
            spellCheck={false}
            required
            maxLength={investorLimits.email}
            value={email}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? "investor-search-greska" : undefined}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <button className={panel.quiet} type="submit" disabled={pending} aria-busy={pending}>
          Traži
        </button>
      </form>
      {problem && (
        <p className={panel.error} id="investor-search-greska" role="alert">
          {problem}
        </p>
      )}
      {state.results && (
        <PanelGroup title="Prijave s ove adrese">
          {state.results.map((item) => (
            <PanelItem
              key={item.id}
              title={<bdi>{item.name}</bdi>}
              sub={plainDate(item.createdAt)}
              end={investorStatusLabel(item.status)}
              href={investorDetailPath(item.id)}
            />
          ))}
          {state.results.length === 0 && (
            <p className={panel.empty} role="status">
              Nema prijave s tom email adresom.
            </p>
          )}
        </PanelGroup>
      )}
    </>
  );
}
