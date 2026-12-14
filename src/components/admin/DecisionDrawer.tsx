"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { alertRules } from "../../lib/admin-alerts";
import type { DecisionKind, DecisionRow } from "../../lib/admin-overview";
import { bosnianDateTime } from "../../lib/display-date";
import { bosnian, bosnianForm, msg, type Translate } from "../../lib/i18n/translate";
import { packageName } from "../../lib/packages";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Avatar, Facts, type KindId, kit, Note, SidePanel, State } from "./AdminKit";
import {
  decide,
  decidesHere,
  decisionHref,
  decisionTitle,
  kindLabels,
  needsConfirmationLink,
  sendConfirmationLink,
} from "./decision-actions";
import { AdminRequestError, errorMessage } from "./responses";

/**
 * A new account that has not confirmed its address is already approved: the one thing to do is
 * send it a new link (Danas "Čeka tebe" and Odluke, as in Članovi).
 */
export function SendConfirmationLink({
  accountId,
  row,
  small = false,
  className,
  errorClassName,
}: {
  accountId: string;
  row: DecisionRow;
  small?: boolean;
  className?: string;
  errorClassName?: string;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  async function send() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await sendConfirmationLink(accountId, row);
      setSent(true);
    } catch (failure) {
      setError(
        failure instanceof AdminRequestError && failure.status === 409
          ? t("Već je potvrdio e-mail.")
          : t("E-mail nije poslan. Pokušaj ponovo za minut."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className={className}>
      {sent ? (
        <State tone="ok">{t("Link poslan")}</State>
      ) : (
        <button
          type="button"
          className={`button button-primary${small ? " button-small" : ""}`}
          disabled={busy}
          onClick={() => void send()}
        >
          {busy ? t("Šaljem…") : t("Pošalji ponovo potvrdu")}
        </button>
      )}
      {error && (
        <span role="alert" className={errorClassName}>
          {error}
        </span>
      )}
    </span>
  );
}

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
export function publishChecks(row: DecisionRow, t: Translate = bosnian) {
  const facts = row.business;
  if (!facts) return [];
  const short = facts.descriptionLength < alertRules.shortDescription;
  return [
    {
      label: t("Tačka na mapi"),
      ok: facts.hasPin,
      text: facts.hasPin ? t("postavljena") : t("nedostaje"),
    },
    { label: t("Kategorija"), ok: true, text: facts.category },
    {
      label: t("Opis"),
      ok: !short,
      text:
        facts.descriptionLength === 0
          ? t("nema opisa")
          : short
            ? t("{n} znakova, kratak", { n: facts.descriptionLength })
            : t("{n} znakova", { n: facts.descriptionLength }),
    },
    {
      label: t("Slike"),
      ok: facts.photos > 0,
      text:
        facts.photos === 0
          ? t("nema slika")
          : t(bosnianForm(facts.photos, msg("{n} slika"), msg("{n} slike"), msg("{n} slika")), {
              n: facts.photos,
            }),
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
  const checks = card ? publishChecks(card, t) : [];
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
        (needsConfirmationLink(card) ? (
          <SendConfirmationLink key={card.id} accountId={accountId} row={card} />
        ) : decidesHere(card) ? (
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
            {card.kind === "djelatnost"
              ? t("Otvori pregled djelatnosti")
              : card.column === "novo"
                ? t("Otvori odluku")
                : t("Otvori")}
          </Link>
        ) : null)
      }
    >
      {card && (
        <div key={`${card.kind}:${card.id}`}>
          <div className={`${kit.who} ${kit.person}`}>
            <Avatar name={card.title} size={64} />
            <div className={kit.whoText}>
              <State tone={tone}>
                {card.column === "rijeseno" ? t(outcomeName(card)) : t(columnNames[card.column])}
              </State>
              <h2>{decisionTitle(card, t)}</h2>
              <p className={kit.panelSub}>
                {t(kindLabels[card.kind])} · {t(card.detail)}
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
                className={`${kit.progress} ${kit.spaced}`}
                style={{ ["--n" as string]: `${(done / checks.length) * 100}%` }}
                role="img"
                aria-label={t("{n} od {ukupno} je u redu", { n: done, ukupno: checks.length })}
              >
                <span />
              </div>
              <ul className={`${kit.checks} ${kit.spaced}`}>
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
                {needsConfirmationLink(card)
                  ? t("Nije potvrdio e-mail, pa se ne može prijaviti. Pošalji mu novi link.")
                  : t("Odobriti možeš samo nalog s potvrđenim emailom.")}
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
