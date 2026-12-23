"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { type AlertGroup, type AlertItem, ageText, attentionCount } from "../../lib/admin-alerts";
import { fillTemplate, messageTemplates } from "../../lib/admin-messages";
import { type AdminSection, systemStatusPath } from "../../lib/admin-navigation";
import { adminStorageKey, loadStored, readSnoozed, saveStored } from "../../lib/admin-order";
import { Icon } from "../Icon";
import type { Resource } from "./admin-data";
import { order, Pulse } from "./admin-motion";
import styles from "./admin-web.module.css";
import { MessagePreview, type PreparedMessage } from "./MessagePreview";

const chips: { id: AlertGroup | "sve"; label: string }[] = [
  { id: "sve", label: "Sve" },
  { id: "sistem", label: "Sistem i uplate" },
  { id: "ceka", label: "Čeka predugo" },
  { id: "istice", label: "Ističe" },
  { id: "podaci", label: "Nedostaju podaci" },
  { id: "clanarina", label: "Iznad članarine" },
  { id: "pozitivno", label: "Pozitivno" },
];
const sections: Record<
  Exclude<NonNullable<AlertItem["section"]>, "stanje">,
  { target: AdminSection; label: string }
> = {
  odluke: { target: "decisions", label: "Otvori Odluke" },
  clanarine: { target: "memberships", label: "Otvori Članarine" },
  ljudi: { target: "accounts", label: "Otvori Članove" },
};
const day = 86_400_000;

function SectionButton({
  target,
  label,
  onNavigate,
}: {
  target: AdminSection;
  label: string;
  onNavigate: (section: AdminSection) => void;
}) {
  return (
    <button type="button" className={styles.small} onClick={() => onNavigate(target)}>
      {label}
    </button>
  );
}

function prepared(item: AlertItem): PreparedMessage | null {
  if (!item.template || !item.businessId || !item.recipient || !item.published) return null;
  return {
    id: item.id,
    businessId: item.businessId,
    businessTitle: item.title,
    recipient: item.recipient,
    template: item.template,
    values: item.values,
  };
}
function preview(item: AlertItem): string {
  if (!item.template) return "";
  try {
    return fillTemplate(item.template, item.values);
  } catch {
    return messageTemplates[item.template].body;
  }
}

/**
 * Everything that wants attention, each with a prepared message where one fits. A mark pulses
 * until the item is dealt with or put off. Nothing is sent by itself: Pošalji opens the message
 * to read and change first. Odgodi is kept in this browser only.
 */
export function AdminAlerts({
  accountId,
  alerts,
  onNavigate,
}: {
  accountId: string;
  alerts: Resource<AlertItem[]>;
  onNavigate: (section: AdminSection) => void;
}) {
  const storageKey = adminStorageKey(accountId, "odgodi");
  const [snoozed, setSnoozed] = useState<Record<string, number>>({});
  const [now, setNow] = useState<number | null>(null);
  const [filter, setFilter] = useState<AlertGroup | "sve">("sve");
  const [showSnoozed, setShowSnoozed] = useState(false);
  const [message, setMessage] = useState<PreparedMessage | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    const at = Date.now();
    setNow(at);
    setSnoozed(readSnoozed(loadStored(storageKey), at));
  }, [storageKey]);
  function snooze(id: string, until: number) {
    setSnoozed((current) => {
      const next = { ...current, [id]: until };
      saveStored(storageKey, next);
      return next;
    });
  }
  function wake(id: string) {
    setSnoozed((current) => {
      const { [id]: _, ...next } = current;
      saveStored(storageKey, next);
      return next;
    });
  }
  const items = alerts.data ?? [];
  const active = items.filter((item) => !snoozed[item.id]);
  const putOff = items.filter((item) => snoozed[item.id]);
  const shown = (showSnoozed ? putOff : active).filter(
    (item) => filter === "sve" || item.group === filter,
  );
  const count = (id: AlertGroup | "sve") =>
    active.filter((item) => id === "sve" || item.group === id).length;
  const focus = items.find((item) => item.id === selected) ?? shown.find((item) => item.template);
  const attention = attentionCount(active);
  const urgent = active.filter((item) => item.urgent).length;
  const positive = active.filter((item) => item.group === "pozitivno").length;
  return (
    <div className={styles.stack}>
      <div className={styles.boardBar}>
        <p className={styles.boardSummary}>
          {alerts.data
            ? `${attention} traže pažnju · ${urgent} hitno · ${positive} ${positive === 1 ? "čestitka spremna" : "čestitke spremne"}`
            : alerts.loading
              ? "Učitavam…"
              : ""}
        </p>
        <span className={styles.pulseNote}>
          <Pulse tone="warning" label="Pulsira dok ne riješiš" />
        </span>
      </div>
      <fieldset className={styles.chips}>
        <legend className={styles.srOnly}>Vrsta upozorenja</legend>
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            aria-pressed={filter === chip.id}
            onClick={() => setFilter(chip.id)}
          >
            {chip.label} <b>{count(chip.id)}</b>
          </button>
        ))}
        {putOff.length > 0 && (
          <button
            type="button"
            aria-pressed={showSnoozed}
            onClick={() => setShowSnoozed(!showSnoozed)}
          >
            Odgođeno <b>{putOff.length}</b>
          </button>
        )}
      </fieldset>
      {alerts.error && (
        <p role="alert" className={styles.error}>
          {alerts.error}{" "}
          <button type="button" className={styles.link} onClick={alerts.reload}>
            Pokušaj ponovo
          </button>
        </p>
      )}
      <div className={styles.alertsGrid}>
        <section className={styles.card} aria-labelledby="alerts-list">
          <div className={styles.cardHead}>
            <span>
              <h2 id="alerts-list" className={styles.cardTitle}>
                {showSnoozed ? "Odgođeno" : "Traže pažnju"}
              </h2>
              <small>
                Svaka poruka je spremna, ali je pregledaš prije slanja · najhitnije prvo
              </small>
            </span>
          </div>
          {alerts.data && !shown.length && (
            <p className={styles.empty}>
              {showSnoozed ? "Ništa nije odgođeno." : "Ništa ne traži pažnju."}
            </p>
          )}
          <ul className={styles.alertList}>
            {shown.map((item, index) => {
              const ready = prepared(item);
              return (
                <li
                  key={item.id}
                  data-admin-anim="rise"
                  style={order(index)}
                  data-selected={focus?.id === item.id || undefined}
                >
                  <span className={styles.alertMark}>
                    {item.group === "pozitivno" ? (
                      <span className={styles.goodMark} aria-hidden="true">
                        <Icon name="star" />
                      </span>
                    ) : (
                      <Pulse
                        tone={item.urgent ? "danger" : "warning"}
                        label={item.urgent ? "Hitno" : "Pažnja"}
                        hiddenLabel
                      />
                    )}
                  </span>
                  <span className={styles.decideText}>
                    <b>{item.title}</b>
                    <small>
                      {item.detail}
                      {item.since && now ? ` · ${ageText(item.since, now)}` : ""}
                      {item.recipient ? ` · ${item.recipient}` : ""}
                    </small>
                    {item.template && (
                      <span className={styles.prepared}>
                        <b>{messageTemplates[item.template].title}</b> {preview(item)}
                      </span>
                    )}
                    <span className={styles.alertActions}>
                      {ready ? (
                        <>
                          <button
                            type="button"
                            className={styles.smallPrimary}
                            onClick={() => setMessage(ready)}
                          >
                            Pošalji
                          </button>
                          <button
                            type="button"
                            className={styles.small}
                            onClick={() => setSelected(item.id)}
                          >
                            Uredi
                          </button>
                        </>
                      ) : item.template ? (
                        <span className={styles.sentMark}>Nije objavljeno · ne može se pisati</span>
                      ) : null}
                      {item.section === "stanje" ? (
                        <Link className={styles.small} href={systemStatusPath}>
                          Otvori Stanje sistema
                        </Link>
                      ) : item.section ? (
                        <SectionButton {...sections[item.section]} onNavigate={onNavigate} />
                      ) : null}
                      {snoozed[item.id] ? (
                        <button
                          type="button"
                          className={styles.small}
                          onClick={() => wake(item.id)}
                        >
                          Vrati u listu
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={styles.small}
                          onClick={() => snooze(item.id, Date.now() + day)}
                        >
                          Odgodi
                        </button>
                      )}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
        <aside className={styles.card} aria-labelledby="alerts-preview">
          <div className={styles.cardHead}>
            <span>
              <h2 id="alerts-preview" className={styles.cardTitle}>
                Pregled poruke
              </h2>
              <small>{focus?.group === "pozitivno" ? "Čestitka" : "Poruka"}</small>
            </span>
          </div>
          {focus?.template ? (
            <div className={styles.letter}>
              <p className={styles.messageTo}>
                Za: <b>{focus.recipient}</b> · {focus.title}
              </p>
              <p className={styles.letterTitle}>{messageTemplates[focus.template].title}</p>
              <p>{preview(focus)}</p>
              <p className={styles.messageNote}>
                Stiže kao poruka od administracije, u razgovor s djelatnošću i u obavijesti
                vlasnika. Ne šalje se emailom ni automatski.
              </p>
              {prepared(focus) && (
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => setMessage(prepared(focus))}
                >
                  Uredi i pošalji
                </button>
              )}
            </div>
          ) : (
            <p className={styles.empty}>Izaberi stavku s porukom.</p>
          )}
        </aside>
      </div>
      <MessagePreview
        accountId={accountId}
        message={message}
        onClose={() => setMessage(null)}
        onSent={(id) => snooze(id, Date.now() + 7 * day)}
      />
    </div>
  );
}
