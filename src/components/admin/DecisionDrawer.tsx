"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { alertRules } from "../../lib/admin-alerts";
import type { DecisionKind, DecisionRow } from "../../lib/admin-overview";
import { bosnianDateTime } from "../../lib/display-date";
import { msg } from "../../lib/i18n/translate";
import { packageName } from "../../lib/packages";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Avatar, Facts, type KindId, kit, Note, SidePanel, State } from "./AdminKit";
import { decide, decidesHere, decisionHref, kindLabels } from "./decision-actions";
import { errorMessage } from "./responses";

const columnNames = {
  novo: msg("Čeka odluku"),
  dopuna: msg("Čeka dopunu"),
  rijeseno: msg("Riješeno danas"),
} as const;
/** What a resolved card ended as, the words of Danas' cards. */
export const outcomeName = (row: DecisionRow) =>
  row.kind === "prijava"
    ? msg("Riješeno")
    : row.kind === "investitor"
      ? row.outcome === "odobreno"
        ? msg("Prihvaćena")
        : row.outcome === "vraceno"
          ? msg("Odbijena")
          : msg("Kontaktirana")
      : row.outcome === "odobreno"
        ? msg("Odobreno")
        : msg("Vraćeno");

export const kindIds: Record<DecisionKind, KindId> = {
  nalog: "account",
  djelatnost: "business",
  reel: "reel",
  prijava: "report",
  investitor: "investor",
};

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
 * The detail of one decision in the side panel (Airbnb calendar: from the side on a computer, a
 * sheet on a phone). Escape closes it; ← and → and the arrows go to the previous and next card.
 * An account or a Reel is decided here; the rest opens its own screen.
 */
export function DecisionDrawer({
  accountId,
  rows,
  index,
  label,
  onMove,
  onClose,
  onReturn,
  onDecided,
}: {
  accountId: string;
  rows: DecisionRow[];
  index: number;
  /** The list the card stands in, for the panel's head ("Za odluku"). */
  label?: string;
  onMove: (index: number) => void;
  onClose: () => void;
  onReturn: (row: DecisionRow) => void;
  onDecided: () => void;
}) {
  const t = useT();
  const row = index >= 0 ? rows[index] : undefined;
  const [shown, setShown] = useState<DecisionRow | undefined>(row);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The panel keeps its last card while it slides away.
  useEffect(() => {
    if (row) setShown(row);
  }, [row]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new card starts without the old error.
  useEffect(() => {
    setError("");
    setBusy(false);
  }, [index]);
  useEffect(() => {
    if (!row) return;
    const key = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest("input, textarea, select, dialog")) return;
      if (event.key === "ArrowLeft" && index > 0) onMove(index - 1);
      if (event.key === "ArrowRight" && index < rows.length - 1) onMove(index + 1);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [row, index, rows.length, onMove]);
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
  const card = row ?? shown;
  const checks = card ? publishChecks(card) : [];
  const done = checks.filter((check) => check.ok).length;
  const href = card ? decisionHref(card) : null;
  const tone = card?.column === "rijeseno" ? "ok" : card?.column === "dopuna" ? "wait" : "wait";
  return (
    <SidePanel
      open={row !== undefined}
      label={
        row
          ? t("{label}, {i} od {n}", {
              label: label ?? t(columnNames[row.column]),
              i: index + 1,
              n: rows.length,
            })
          : null
      }
      onClose={onClose}
      onPrevious={index > 0 ? () => onMove(index - 1) : null}
      onNext={index >= 0 && index < rows.length - 1 ? () => onMove(index + 1) : null}
      footer={
        card &&
        (decidesHere(card) ? (
          <>
            <button
              type="button"
              className={`button ${kit.dangerOutline}`}
              disabled={busy}
              onClick={() => onReturn(card)}
            >
              {card.kind === "nalog" ? t("Odbij") : t("Vrati uz razlog")}
            </button>
            <button
              type="button"
              className="button button-primary"
              disabled={busy}
              onClick={() => void approve()}
            >
              <Icon name="check" />
              {card.kind === "nalog" ? t("Odobri nalog") : t("Odobri")}
            </button>
          </>
        ) : href ? (
          <Link href={href} className="button button-primary" prefetch={false}>
            {card.column === "novo" ? t("Otvori odluku") : t("Otvori")}
          </Link>
        ) : null)
      }
    >
      {card && (
        <div key={`${card.kind}:${card.id}`}>
          <div className={kit.who} style={{ gap: 16 }}>
            <Avatar name={card.title} size={64} />
            <div className={kit.whoText}>
              <State tone={tone}>
                {card.column === "rijeseno" ? t(outcomeName(card)) : t(columnNames[card.column])}
              </State>
              <h2 style={{ marginTop: 4 }}>{card.title}</h2>
              <p className={kit.panelSub} style={{ marginTop: 0 }}>
                {t(kindLabels[card.kind])} · {card.detail}
              </p>
            </div>
          </div>
          <div className={kit.panelBlock}>
            <Facts
              rows={[
                [
                  card.column === "rijeseno" ? t("Riješeno") : t("Čeka od"),
                  bosnianDateTime(card.at),
                ],
                ...(card.business
                  ? ([
                      [
                        t("Mjesto"),
                        [card.business.city, card.business.address].filter(Boolean).join(" · ") ||
                          t("Adresa nije upisana"),
                      ],
                      [t("Vlasnik"), card.business.ownerName],
                      [
                        t("Članarina"),
                        card.business.package === "business" ? (
                          <span key="m" className={kit.business}>
                            Business
                          </span>
                        ) : card.business.package ? (
                          packageName(card.business.package)
                        ) : (
                          t("Bez ograničenja")
                        ),
                      ],
                      [
                        t("Oznaka provjere"),
                        card.business.verified ? t("Provjerena") : t("Nije dodijeljena"),
                      ],
                    ] as [string, ReactNode][])
                  : []),
              ]}
            />
            {card.business && (
              <Note>
                {t(
                  "Članarina ne donosi oznaku provjere ni Halal oznaku; one se dodjeljuju posebno.",
                )}
              </Note>
            )}
          </div>
          {card.reason && (
            <div className={kit.panelBlock}>
              <h3>{t("Razlog koji vlasnik vidi")}</h3>
              <p className={kit.quote}>{card.reason}</p>
            </div>
          )}
          {checks.length > 0 && (
            <div className={kit.panelBlock}>
              <h3>{t("Provjera prije objave")}</h3>
              <p className={kit.panelSub}>
                {t("{n} od {ukupno} je u redu", { n: done, ukupno: checks.length })}
              </p>
              <div
                className={kit.progress}
                style={{ marginTop: 10, ["--n" as string]: `${(done / checks.length) * 100}%` }}
                role="img"
                aria-label={t("{n} od {ukupno} je u redu", { n: done, ukupno: checks.length })}
              >
                <span />
              </div>
              <ul className={kit.checks} style={{ marginTop: 8 }}>
                {checks.map((check) => (
                  <li key={check.label} data-ok={check.ok}>
                    <Icon name={check.ok ? "check" : "warning"} />
                    <div>
                      <b>{check.label}</b>
                      <br />
                      <span>{check.text}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {card.readOnly && card.kind === "nalog" && (
            <div className={kit.panelBlock}>
              <Note tone="wait" icon="warning">
                {t("Odobriti možeš samo nalog s potvrđenim emailom.")}
              </Note>
            </div>
          )}
          {error && (
            <div className={kit.panelBlock}>
              <Note tone="error" icon="warning" role="alert">
                {error}
              </Note>
            </div>
          )}
          <p className={kit.keysHint}>
            {t("Esc zatvara, a strelice lijevo i desno prelaze na prethodnu i sljedeću.")}
          </p>
        </div>
      )}
    </SidePanel>
  );
}
