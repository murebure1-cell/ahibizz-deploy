"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { alertRules } from "../../lib/admin-alerts";
import type { DecisionRow } from "../../lib/admin-overview";
import { errorMessage } from "../../lib/admin-responses";
import { bosnianDateTime } from "../../lib/display-date";
import { packageName } from "../../lib/packages";
import { Icon } from "../Icon";
import styles from "./admin-web.module.css";
import { decide, decidesHere, decisionHref, kindLabels, returnLabels } from "./decision-actions";

const columnNames = { novo: "Novo", dopuna: "Čeka dopunu", rijeseno: "Riješeno danas" } as const;

/** What the drawer checks before a business is published, from its own fields. */
export function publishChecks(row: DecisionRow) {
  const facts = row.business;
  if (!facts) return [];
  return [
    { label: "Tačka na mapi", ok: facts.hasPin, text: facts.hasPin ? "postavljena" : "nedostaje" },
    { label: "Kategorija", ok: true, text: facts.category },
    {
      label: "Opis",
      ok: facts.descriptionLength >= alertRules.shortDescription,
      text:
        facts.descriptionLength === 0
          ? "nema opisa"
          : `${facts.descriptionLength} znakova${facts.descriptionLength < alertRules.shortDescription ? ", kratak" : ""}`,
    },
    {
      label: "Slike",
      ok: facts.photos > 0,
      text:
        facts.photos === 0
          ? "nema slika"
          : `${facts.photos} ${facts.photos === 1 ? "slika" : facts.photos < 5 ? "slike" : "slika"}`,
    },
  ];
}

/**
 * The detail of one card, from the right over the board. Escape closes it; ← and → go to the
 * previous and next card. An account or a Reel is decided here; the rest opens its own screen.
 */
export function DecisionDrawer({
  accountId,
  rows,
  index,
  onMove,
  onClose,
  onReturn,
  onDecided,
}: {
  accountId: string;
  rows: DecisionRow[];
  index: number;
  onMove: (index: number) => void;
  onClose: () => void;
  onReturn: (row: DecisionRow) => void;
  onDecided: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const row = index >= 0 ? rows[index] : undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (row && !element.open) element.showModal();
    if (!row && element.open) element.close();
  }, [row]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new card starts without the old error.
  useEffect(() => {
    setError("");
    setBusy(false);
  }, [index]);
  async function approve() {
    if (!row || busy) return;
    setBusy(true);
    try {
      await decide(accountId, row, "approve");
      onDecided();
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }
  const checks = row ? publishChecks(row) : [];
  const href = row ? decisionHref(row) : null;
  return (
    <dialog
      ref={dialog}
      className={styles.drawer}
      aria-labelledby={heading}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if ((event.target as HTMLElement).closest("input, textarea, select")) return;
        if (event.key === "ArrowLeft" && index > 0) onMove(index - 1);
        if (event.key === "ArrowRight" && index < rows.length - 1) onMove(index + 1);
      }}
    >
      {row && (
        <div className={styles.drawerBody} data-admin-anim="slide" key={`${row.kind}:${row.id}`}>
          <header className={styles.drawerHead}>
            <span className={styles.kind} data-kind={row.kind}>
              {kindLabels[row.kind]}
            </span>
            <span className={styles.drawerState}>{columnNames[row.column]}</span>
            <span className={styles.drawerCount}>
              {index + 1} od {rows.length}
            </span>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Prethodna kartica"
              disabled={index <= 0}
              onClick={() => onMove(index - 1)}
            >
              <Icon name="chevron" className={styles.flip} />
            </button>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Sljedeća kartica"
              disabled={index >= rows.length - 1}
              onClick={() => onMove(index + 1)}
            >
              <Icon name="chevron" />
            </button>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Zatvori (Esc)"
              onClick={onClose}
            >
              <Icon name="close" />
            </button>
          </header>
          <h2 id={heading} className={styles.drawerTitle}>
            {row.title}
          </h2>
          <p className={styles.drawerSub}>
            {row.detail} · {row.column === "rijeseno" ? "riješeno" : "od"} {bosnianDateTime(row.at)}
          </p>
          {row.reason && <p className={styles.reason}>Razlog: {row.reason}</p>}

          {row.business && (
            <>
              <dl className={styles.facts}>
                <div>
                  <dt>Mjesto</dt>
                  <dd>
                    <Icon name="pin" />{" "}
                    {[row.business.city, row.business.address].filter(Boolean).join(" · ") ||
                      "Bez adrese"}
                  </dd>
                </div>
                <div>
                  <dt>Vlasnik</dt>
                  <dd>{row.business.ownerName}</dd>
                </div>
                <div>
                  <dt>Članarina</dt>
                  <dd>
                    {row.business.package ? (
                      <span className={styles.packageName} data-package={row.business.package}>
                        {packageName(row.business.package)}
                      </span>
                    ) : (
                      "Bez ograničenja"
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Oznaka provjere</dt>
                  <dd>{row.business.verified ? "Provjerena" : "Nije provjerena"}</dd>
                </div>
              </dl>
              <p className={styles.messageNote}>
                Članarina ne donosi oznaku provjere ni Halal oznaku; one se dodjeljuju posebno.
              </p>
              <section className={styles.checks} aria-labelledby={`${heading}-check`}>
                <h3 id={`${heading}-check`}>
                  Provjera prije objave · {checks.filter((check) => check.ok).length} od{" "}
                  {checks.length}
                </h3>
                <ul>
                  {checks.map((check) => (
                    <li key={check.label} data-ok={check.ok}>
                      <Icon name={check.ok ? "check" : "info"} />
                      <span>
                        <b>{check.label}</b> {check.text}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}

          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <div className={styles.actions}>
            {decidesHere(row) ? (
              <>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={busy}
                  onClick={() => void approve()}
                >
                  Odobri
                </button>
                <button
                  type="button"
                  className={styles.danger}
                  disabled={busy}
                  onClick={() => onReturn(row)}
                >
                  {row.kind === "nalog" ? returnLabels.nalog : "Vrati uz razlog"}
                </button>
              </>
            ) : href ? (
              <Link href={href} className={styles.primary} prefetch={false}>
                {row.column === "novo" ? "Otvori odluku" : "Otvori"}
              </Link>
            ) : null}
          </div>
          <p className={styles.hint}>
            Esc zatvara · ← → prethodna i sljedeća kartica
            {decidesHere(row) ? " · Vrati traži razlog koji vlasnik vidi" : ""}
          </p>
        </div>
      )}
    </dialog>
  );
}
