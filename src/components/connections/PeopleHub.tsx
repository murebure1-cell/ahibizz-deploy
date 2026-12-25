"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { connectionAccountRequest, connectionRequest } from "../../lib/connections-client";
import { msg } from "../../lib/i18n/translate";
import { EmptyState } from "../EmptyState";
import { useT } from "../i18n/LocaleProvider";
import { phUserPlus } from "../ph-icons";
import { Ph } from "../ui/Panel";
import { rowStyles } from "../ui/Rows";
import { useToast } from "../ui/Toast";
import { ConnectionsPanel } from "./ConnectionsPanel";
import styles from "./connections.module.css";
import { PeopleSearch } from "./PeopleSearch";

const views = [
  ["prijatelji", msg("Prijatelji")],
  ["zahtjevi", msg("Zahtjevi")],
  ["prijedlozi", msg("Prijedlozi")],
] as const;
type View = (typeof views)[number][0];

/**
 * Članovi as in the Play app: a large title with "Pozovi prijatelja" at its end, the search, and
 * friends, requests and suggestions under one segment. The part stands in the address, so the way
 * back from a profile returns to it.
 */
export function PeopleHub({ accountId }: { accountId: string | null }) {
  const t = useT();
  const toast = useToast();
  const asked = useSearchParams().get("prikaz");
  const view: View =
    views.find(([key]) => key === asked)?.[0] ?? (accountId ? "prijatelji" : "prijedlozi");
  const [waiting, setWaiting] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Another part asks again, as a request may have been answered.
  useEffect(() => {
    if (!accountId) return;
    let live = true;
    connectionAccountRequest(connectionRequest, accountId, "connections?view=incoming&page=1")
      .then((result) => {
        if (live) setWaiting(typeof result.total === "number" ? result.total : 0);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [accountId, view]);

  function show(next: View) {
    window.history.replaceState(null, "", `/ljudi?prikaz=${next}`);
  }

  async function invite() {
    const url = window.location.origin;
    try {
      if (navigator.share) await navigator.share({ title: "AhiBizz", url });
      else {
        await navigator.clipboard.writeText(url);
        toast(t("Link je kopiran."));
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) toast(url);
    }
  }

  return (
    <>
      <header className={`${rowStyles.bar} ${styles.hubHead}`}>
        <h1>{t("Članovi")}</h1>
        <button
          type="button"
          className={styles.hubInvite}
          aria-label={t("Pozovi prijatelja")}
          title={t("Pozovi prijatelja")}
          onClick={() => void invite()}
        >
          <Ph icon={phUserPlus} />
        </button>
      </header>
      <PeopleSearch
        heading={false}
        active={view === "prijedlozi"}
        onSearch={() => show("prijedlozi")}
        segment={
          <fieldset className={`${rowStyles.segment} ${styles.hubSegment}`}>
            <legend className={styles.visuallyHidden}>{t("Pregled prijateljstava")}</legend>
            {views.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={view === key} onClick={() => show(key)}>
                {t(label)}
                {key === "zahtjevi" && waiting > 0 && (
                  <span className={styles.hubCount}>{waiting}</span>
                )}
              </button>
            ))}
          </fieldset>
        }
      >
        {view === "prijedlozi" ? null : !accountId ? (
          <EmptyState
            icon="people"
            title={t(view === "zahtjevi" ? "Zahtjevi" : "Prijatelji")}
            text={t("Prijavi se da vidiš prijatelje i zahtjeve.")}
            action={{
              href: `/prijava?nastavi=${encodeURIComponent("/ljudi")}`,
              label: t("Prijavi se"),
            }}
          />
        ) : view === "prijatelji" ? (
          <ConnectionsPanel key="contacts" fixed="contacts" expectedAccountId={accountId} />
        ) : (
          <>
            <ConnectionsPanel key="incoming" fixed="incoming" expectedAccountId={accountId} />
            <ConnectionsPanel key="outgoing" fixed="outgoing" expectedAccountId={accountId} />
          </>
        )}
      </PeopleSearch>
    </>
  );
}
