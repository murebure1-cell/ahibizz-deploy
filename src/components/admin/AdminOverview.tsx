"use client";

import { useEffect, useState } from "react";
import {
  type AlertItem,
  ageText,
  alertRules,
  attentionCount,
  shortDate,
} from "../../lib/admin-alerts";
import type { AdminSection } from "../../lib/admin-navigation";
import {
  adminStorageKey,
  loadStored,
  moveItem,
  readOrder,
  saveStored,
} from "../../lib/admin-order";
import {
  type AdminDecisions,
  groupDigits,
  type AdminOverview as Overview,
  type PositiveItem,
  percentChange,
  readAdminOverview,
  signedPercent,
} from "../../lib/admin-overview";
import { clearBrowserMessagingRecovery } from "../../lib/messaging-recovery-storage";
import { useAppAppearance } from "../appearance/AppAppearance";
import { Icon } from "../Icon";
import { type Resource, useAdminResource } from "./admin-data";
import { CountUp, order, Pulse, useReorder } from "./admin-motion";
import styles from "./admin-web.module.css";
import { DecisionCardActions } from "./DecisionBoard";
import { kindLabels } from "./decision-actions";
import { MessagePreview, type PreparedMessage } from "./MessagePreview";

const days = ["nedjelja", "ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota"];

/** "Dobro jutro." and "Ponedjeljak, 30. 11. 2026." in Sarajevo, without Bosnian data in Intl. */
function greeting(now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB-u-nu-latn", {
      timeZone: "Europe/Sarajevo",
      weekday: "short",
      day: "numeric",
      month: "numeric",
      year: "numeric",
      hour: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday ?? "");
  const hour = Number(parts.hour);
  const name = days[weekday] ?? "";
  return {
    hello: hour < 11 ? "Dobro jutro." : hour < 18 ? "Dobar dan." : "Dobro veče.",
    date: `${name.charAt(0).toUpperCase()}${name.slice(1)}, ${parts.day}. ${parts.month}. ${parts.year}.`,
  };
}

const tileIds = ["accounts", "businesses", "views", "bookings"] as const;
type TileId = (typeof tileIds)[number];
const tileNames: Record<TileId, string> = {
  accounts: "Nalozi",
  businesses: "Aktivne djelatnosti",
  views: "Pregledi danas",
  bookings: "Termini ove sedmice",
};

function tile(id: TileId, data: Overview) {
  if (id === "accounts")
    return {
      value: data.accounts.total,
      sub: `+${groupDigits(data.accounts.thisWeek)} registrovano ove sedmice`,
    };
  if (id === "businesses")
    return {
      value: data.businesses.active,
      sub: `+${groupDigits(data.businesses.thisMonth)} objavljeno ovaj mjesec`,
    };
  if (id === "views") {
    const change = percentChange(data.views.today, data.views.yesterday);
    return {
      value: data.views.today,
      sub:
        change === null
          ? "Jučer bez pregleda, nema poređenja"
          : `${signedPercent(change)} od jučer`,
    };
  }
  return {
    value: data.bookings.week,
    sub: `${groupDigits(data.bookings.requested)} čeka potvrdu · s najmom i smještajem`,
  };
}

function positiveMessage(item: PositiveItem): PreparedMessage {
  return {
    id: `pozitivno:${item.kind}:${item.businessId}`,
    businessId: item.businessId,
    businessTitle: item.title,
    recipient: item.ownerName,
    template:
      item.kind === "termini"
        ? "termini"
        : item.kind === "rast"
          ? "rast"
          : item.city
            ? "najposjeceniji"
            : "najposjeceniji-kategorija",
    values:
      item.kind === "termini"
        ? { n: String(item.value) }
        : item.kind === "rast"
          ? { p: String(item.percent ?? 0) }
          : { kategorija: item.category, ...(item.city ? { grad: item.city } : {}) },
  };
}

/**
 * The administration's start, as drawn: the day in numbers, good news ready to send, one list
 * of what waits for a decision, and what ends in the next 30 days.
 */
export function AdminOverview({
  accountId,
  decisions,
  alerts,
  onNavigate,
  onDecided,
  billing = null,
}: {
  accountId: string;
  /** The mode of web billing from the server's render; null while it is off. */
  billing?: "test" | "live" | null;
  decisions: Resource<AdminDecisions>;
  alerts: Resource<AlertItem[]>;
  onNavigate: (section: AdminSection) => void;
  onDecided: () => void;
}) {
  const overview = useAdminResource(
    accountId,
    "/api/admin/overview",
    "overview",
    readAdminOverview,
  );
  const { resetAppearance } = useAppAppearance();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const storageKey = adminStorageKey(accountId, "raspored");
  const [tiles, setTiles] = useState<string[]>([...tileIds]);
  useEffect(() => setTiles(readOrder(loadStored(storageKey), tileIds)), [storageKey]);
  const [arranging, setArranging] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [message, setMessage] = useState<PreparedMessage | null>(null);
  const [sent, setSent] = useState<string[]>([]);
  const [leaving, setLeaving] = useState(false);
  function move(from: number, to: number) {
    setTiles((current) => {
      const next = moveItem(current, from, to);
      saveStored(storageKey, next);
      const id = next[to] as TileId | undefined;
      if (id && from !== to)
        setAnnouncement(`${tileNames[id]}: mjesto ${to + 1} od ${next.length}.`);
      return next;
    });
  }
  const reorder = useReorder(tiles, move);
  const waiting = decisions.data?.rows.filter((row) => row.column === "novo") ?? [];
  const attention = alerts.data ? attentionCount(alerts.data) : null;
  const ending = overview.data?.promotions ?? [];
  const endingWeek = ending.filter(
    (item) => Date.parse(item.endsAt) - Date.now() <= alertRules.promotionDays * 86_400_000,
  ).length;
  async function signOut() {
    if (leaving) return;
    setLeaving(true);
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error("sign-out");
      clearBrowserMessagingRecovery(accountId);
      resetAppearance();
      window.location.assign("/prijava");
    } catch {
      setLeaving(false);
    }
  }
  const hello = now ? greeting(now) : null;
  return (
    <div className={styles.stack}>
      <section className={styles.hello} aria-label="Danas">
        <p>
          <b>{hello?.hello ?? "Dobar dan."}</b> {hello?.date}
          {decisions.data && (
            <>
              {" · "}
              {groupDigits(decisions.data.open)} čeka tvoju odluku
            </>
          )}
          {overview.data && (
            <>
              {" · "}
              {endingWeek === 1
                ? "1 isticanje ističe ove sedmice"
                : `${groupDigits(endingWeek)} isticanja ističe ove sedmice`}
            </>
          )}
          {attention !== null && <> · {groupDigits(attention)} upozorenja</>}
        </p>
        <span className={styles.offPill}>
          <Icon name="info" />{" "}
          {billing ? `Naplata uključena · Dodo (${billing})` : "Naplata isključena"}
        </span>
      </section>

      <section aria-labelledby="admin-tiles">
        <div className={styles.sectionHead}>
          <h2 id="admin-tiles" className={styles.srOnly}>
            Brojke
          </h2>
          <button
            type="button"
            className={styles.ghost}
            aria-pressed={arranging}
            onClick={() => setArranging(!arranging)}
          >
            <Icon name="sliders" /> {arranging ? "Gotovo" : "Uredi raspored"}
          </button>
        </div>
        <p className={styles.srOnly} aria-live="polite">
          {announcement}
        </p>
        {overview.error ? (
          <p role="alert" className={styles.error}>
            {overview.error}{" "}
            <button type="button" className={styles.link} onClick={overview.reload}>
              Pokušaj ponovo
            </button>
          </p>
        ) : (
          <ol className={styles.tiles} aria-busy={overview.loading || undefined}>
            {tiles.map((id, index) => {
              const key = id as TileId;
              const facts = overview.data ? tile(key, overview.data) : null;
              return (
                <li
                  key={id}
                  data-reorder-id={id}
                  className={styles.tile}
                  data-dragging={reorder.dragging === id || undefined}
                  data-admin-anim={reorder.dragging === id ? "float" : "rise"}
                  style={order(index)}
                >
                  <span className={styles.tileHead}>
                    <span>{tileNames[key]}</span>
                    <span
                      className={styles.grip}
                      title="Prevuci za novi raspored"
                      aria-hidden="true"
                      {...reorder.handle(id)}
                    >
                      <Icon name="more" />
                    </span>
                  </span>
                  <strong className={styles.tileValue}>
                    {facts ? <CountUp value={facts.value} /> : "…"}
                  </strong>
                  <small>{facts?.sub ?? " "}</small>
                  {arranging && (
                    <span className={styles.moveButtons}>
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => move(index, index - 1)}
                        aria-label={`Pomjeri gore: ${tileNames[key]}`}
                      >
                        Gore
                      </button>
                      <button
                        type="button"
                        disabled={index === tiles.length - 1}
                        onClick={() => move(index, index + 1)}
                        aria-label={`Pomjeri dolje: ${tileNames[key]}`}
                      >
                        Dolje
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <div className={styles.overviewGrid}>
        <section className={styles.card} aria-labelledby="admin-decide">
          <div className={styles.cardHead}>
            <span>
              <h2 id="admin-decide" className={styles.cardTitle}>
                Za odluku danas
              </h2>
              <small>
                Nalozi, djelatnosti, reels, prijave i investitori u jednom redu
                {decisions.data &&
                  ` · ${Math.min(8, waiting.length)} od ${decisions.data.open} · najstarije prvo`}
              </small>
            </span>
            <button type="button" className={styles.ghost} onClick={() => onNavigate("decisions")}>
              Otvori ploču
            </button>
          </div>
          {decisions.error && (
            <p role="alert" className={styles.error}>
              {decisions.error}
            </p>
          )}
          {decisions.data && !waiting.length && (
            <p className={styles.empty}>Ništa ne čeka odluku.</p>
          )}
          <ul className={styles.decideList}>
            {waiting.slice(0, 8).map((row, index) => (
              <li key={`${row.kind}:${row.id}`} data-admin-anim="rise" style={order(index)}>
                <span className={styles.kind} data-kind={row.kind}>
                  {kindLabels[row.kind]}
                </span>
                <span className={styles.decideText}>
                  <b>{row.title}</b>
                  <small>{row.detail}</small>
                </span>
                <span className={styles.age}>{now ? ageText(row.at, now.getTime()) : ""}</span>
                <DecisionCardActions accountId={accountId} row={row} onDecided={onDecided} />
              </li>
            ))}
          </ul>
          {decisions.data && waiting.length > 8 && (
            <button type="button" className={styles.more} onClick={() => onNavigate("decisions")}>
              Još {waiting.length - 8} u Odlukama
            </button>
          )}
        </section>

        <div className={styles.stack}>
          <section className={styles.card} aria-labelledby="admin-good">
            <div className={styles.cardHead}>
              <span>
                <h2 id="admin-good" className={styles.cardTitle}>
                  Pozitivno
                </h2>
                <small>Čestitke su spremne, šalješ ih ti</small>
              </span>
            </div>
            {overview.data && !overview.data.positive.length && (
              <p className={styles.empty}>
                Još nema djelatnosti s dovoljno pregleda ili termina za čestitku.
              </p>
            )}
            <ul className={styles.goodList}>
              {overview.data?.positive.slice(0, 5).map((item, index) => {
                const prepared = positiveMessage(item);
                return (
                  <li key={prepared.id} data-admin-anim="rise" style={order(index)}>
                    <span className={styles.goodMark} aria-hidden="true">
                      <Icon name="star" />
                    </span>
                    <span className={styles.decideText}>
                      <b>{item.title}</b>
                      <small>
                        {item.kind === "najposjeceniji"
                          ? `Najposjećeniji: ${item.category}${item.city ? `, ${item.city}` : ""}`
                          : item.kind === "termini"
                            ? `Najviše termina ove sedmice: ${item.value}`
                            : `Pregledi +${item.percent} % za 30 dana`}
                      </small>
                    </span>
                    {sent.includes(prepared.id) ? (
                      <span className={styles.sentMark}>Poslano</span>
                    ) : (
                      <button
                        type="button"
                        className={styles.small}
                        onClick={() => setMessage(prepared)}
                      >
                        Pošalji
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section className={styles.card} aria-labelledby="admin-ending">
            <div className={styles.cardHead}>
              <span>
                <h2 id="admin-ending" className={styles.cardTitle}>
                  Ističe uskoro
                </h2>
                <small>Sljedećih 30 dana</small>
              </span>
              <button type="button" className={styles.ghost} onClick={() => onNavigate("alerts")}>
                Upozorenja
              </button>
            </div>
            <div className={styles.timeline} aria-hidden="true">
              {[0, 7, 14, 21, 30].map((day) => (
                <span key={day} style={{ left: `${(day / 30) * 100}%` }}>
                  {day === 0 ? "danas" : day === 30 ? "30 dana" : day}
                </span>
              ))}
              {now &&
                ending.map((item) => {
                  const left = Math.min(
                    1,
                    (Date.parse(item.endsAt) - now.getTime()) / (30 * 86_400_000),
                  );
                  return (
                    <i
                      key={item.id}
                      style={{ left: `${left * 100}%` }}
                      data-urgent={left * 30 <= alertRules.promotionUrgentDays || undefined}
                    />
                  );
                })}
            </div>
            <ul className={styles.endingList}>
              {now &&
                ending.map((item, index) => {
                  const daysLeft = Math.max(
                    0,
                    Math.ceil((Date.parse(item.endsAt) - now.getTime()) / 86_400_000),
                  );
                  return (
                    <li key={item.id} data-admin-anim="rise" style={order(index)}>
                      <span className={styles.daysLeft}>
                        {daysLeft === 1 ? "1 dan" : `${daysLeft} dana`}
                      </span>
                      <span className={styles.decideText}>
                        <b>{item.title}</b>
                        <small>Sponzorisano ističe {shortDate(item.endsAt)}</small>
                      </span>
                      {daysLeft <= alertRules.promotionUrgentDays && (
                        <Pulse tone="danger" label="Hitno" />
                      )}
                    </li>
                  );
                })}
            </ul>
            {overview.data && !ending.length && (
              <p className={styles.empty}>Nijedno isticanje ne ističe u sljedećih 30 dana.</p>
            )}
            {billing ? (
              <p className={styles.missing}>
                Rok članarine i besplatne godine je u „Članarine”, kolona „Naplata”.
              </p>
            ) : (
              <p className={styles.missing}>
                Rok članarine i besplatne godine: bez podataka. Čeka odluku od kada teče članarina.
              </p>
            )}
          </section>
        </div>
      </div>

      <p className={styles.note}>
        <Icon name="info" aria-hidden="true" />
        <span>Ovo je nalog administracije. Objave i odluke nose ovo ime, ne tvoje lično.</span>
        <button type="button" disabled={leaving} onClick={() => void signOut()}>
          Odjava
        </button>
      </p>

      <MessagePreview
        accountId={accountId}
        message={message}
        onClose={() => setMessage(null)}
        onSent={(id) => setSent((list) => [...list, id])}
      />
    </div>
  );
}
