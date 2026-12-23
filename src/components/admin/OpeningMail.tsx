"use client";

import { useEffect, useRef, useState } from "react";
import { adminMailPath, systemBack } from "../../lib/admin-navigation";
import { counted, groupDigits } from "../../lib/admin-overview";
import { AdminRequestError, adminActorRequest, responseData } from "../../lib/admin-responses";
import type { OpeningMailSending, OpeningMailStatus, OpeningVariant } from "../../lib/opening-mail";
import { phEye } from "../ph-icons";
import { PanelGroup, PanelItem, panel } from "../ui/Panel";
import { AdminScreen } from "./AdminScreen";
import styles from "./admin-system.module.css";

const closedText = "Prvo otvori aplikaciju. Dok je zatvorena, ovaj email se ne šalje.";

function failure(error: unknown, delivered: number): string {
  const code = error instanceof AdminRequestError ? error.code : "";
  const status = error instanceof AdminRequestError ? error.status : 0;
  // Once a message went out, "nothing was confirmed" would be false: say what went.
  if (delivered > 0) return `Slanje je prekinuto. Poslano: ${delivered}; ostale pošalji ponovo.`;
  if (status === 401) return "Prijava više nije dostupna. Prijavi se ponovo.";
  if (status === 403) return "Nemaš pristup ovoj radnji.";
  if (status === 429) return "Previše pokušaja. Pokušaj ponovo za nekoliko minuta.";
  if (code === "APP_CLOSED") return closedText;
  if (code === "RECIPIENTS_CHANGED")
    return "Broj primalaca se promijenio. Provjeri novi broj i potvrdi ponovo.";
  return "Radnja nije uspjela. Ništa nije potvrđeno; provjeri i pokušaj ponovo.";
}

/** The three forms of the message, as the page names them, and their examples. */
const variants: {
  id: OpeningVariant;
  title: string;
  sub: string;
  key: "signIn" | "setPassword" | "confirm";
}[] = [
  {
    id: "sign-in",
    key: "signIn",
    title: "Sa lozinkom",
    sub: "Lozinka ili Google · dugme „Prijavi se”",
  },
  {
    id: "set-password",
    key: "setPassword",
    title: "Bez lozinke",
    sub: "Dugme „Postavi lozinku” s linkom za tu osobu",
  },
  {
    id: "confirm",
    key: "confirm",
    title: "Email nije potvrđen",
    sub: "Dugme „Potvrdi email”",
  },
];

/**
 * "AhiBizz je otvoren", for the administration: who would get which form of the message, an
 * example of each, and one action that sends it, confirmed on the page and never in a browser
 * dialog. While the app is closed for the public nothing is sent.
 */
export function OpeningMail({
  operatorId,
  status: initialStatus,
}: {
  operatorId: string;
  status: OpeningMailStatus | null;
}) {
  const request = adminActorRequest(operatorId);
  const [status, setStatus] = useState(initialStatus);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState<Pick<
    OpeningMailSending,
    "delivered" | "sentTo" | "failed"
  > | null>(null);
  const [error, setError] = useState("");
  const startButton = useRef<HTMLButtonElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  // Focus follows the step: to "Pošalji na …" when it appears, back to the first button after
  // "Odustani" or when the sending ends, never lost to the page.
  const focusMoved = useRef(false);
  useEffect(() => {
    if (confirming) {
      confirmButton.current?.focus();
      focusMoved.current = true;
    } else if (focusMoved.current && !busy) {
      startButton.current?.focus();
      focusMoved.current = false;
    }
  }, [confirming, busy]);

  async function refresh() {
    try {
      setStatus(
        (await responseData(
          await request("/api/admin/opening-mail"),
        )) as unknown as OpeningMailStatus,
      );
    } catch {
      // The numbers on the page stay; the next press asks the server again anyway.
    }
  }

  async function send() {
    if (busy || !status?.waiting || status.closed) return;
    setBusy(true);
    setError("");
    setConfirming(false);
    let delivered = 0;
    const sentTo: string[] = [];
    const failed: OpeningMailSending["failed"] = [];
    let expected = status.waiting;
    try {
      // One press of the server sends a few; it is asked again while more can be tried.
      for (let round = 0; round < 100; round++) {
        const result = (await responseData(
          await request("/api/admin/opening-mail", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ confirm: true, expected }),
          }),
        )) as unknown as OpeningMailSending;
        delivered += result.delivered;
        sentTo.push(...result.sentTo);
        failed.push(...result.failed);
        setStatus({
          closed: result.closed,
          waiting: result.waiting,
          groups: result.groups,
          sent: result.sent,
        });
        setSending({ delivered, sentTo: [...sentTo], failed: [...failed] });
        if (!result.ready || !result.delivered) break;
        expected = result.waiting;
      }
    } catch (problem) {
      setError(failure(problem, delivered));
      setSending({ delivered, sentTo, failed });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const waiting = status?.waiting ?? 0;
  const shown = (count: number | undefined) => (count === undefined ? "—" : groupDigits(count));
  return (
    <AdminScreen
      title="Email „AhiBizz je otvoren”"
      lead="Jedan email svima koji su tražili nalog: da je aplikacija otvorena i kako da uđu. Svaka osoba ga dobija jednom."
      back={systemBack}
      design="opening-mail"
    >
      <div className={panel.halves}>
        <div>
          <PanelGroup title="Primaoci">
            {variants.map((variant) => (
              <PanelItem
                key={variant.id}
                title={variant.title}
                sub={<span className={styles.whole}>{variant.sub}</span>}
                end={shown(status?.groups[variant.key])}
              />
            ))}
            <PanelItem title="Od toga čeka odobrenje" end={shown(status?.groups.pending)} />
            <PanelItem title="Ukupno" end={shown(status?.waiting)} />
            <PanelItem title="Poslano" end={shown(status?.sent)} />
          </PanelGroup>
          <PanelGroup title="Pogledaj email">
            {variants.map((variant) => (
              <PanelItem
                key={variant.id}
                icon={phEye}
                title={variant.title}
                href={`${adminMailPath}?primjer=opening-${variant.id}`}
              />
            ))}
          </PanelGroup>
        </div>
        <div>
          <section className={panel.card}>
            <h2 className={panel.cardTitle}>Slanje</h2>
            {!status ? (
              <p className={panel.error} role="alert">
                Brojevi trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.
              </p>
            ) : status.closed ? (
              <p className={panel.error} role="alert">
                {closedText}
              </p>
            ) : (
              <p className={styles.words}>Aplikacija je otvorena.</p>
            )}
            {!confirming ? (
              <div className={styles.actions}>
                <button
                  ref={startButton}
                  className={panel.main}
                  type="button"
                  disabled={busy || status?.closed !== false || !status.waiting}
                  aria-busy={busy}
                  onClick={() => {
                    setSending(null);
                    setError("");
                    setConfirming(true);
                  }}
                >
                  {busy ? "Šaljemo…" : "Pošalji email o otvaranju"}
                </button>
              </div>
            ) : (
              <>
                <p className={styles.words} role="alert">
                  Email će dobiti {counted(waiting, ["osoba", "osobe", "osoba"])}. Poslan email se
                  ne može povući. Svaka osoba ga dobija jednom.
                </p>
                <div className={styles.actions}>
                  <button
                    ref={confirmButton}
                    className={panel.main}
                    type="button"
                    onClick={() => void send()}
                  >
                    Pošalji na {counted(waiting, ["adresu", "adrese", "adresa"])}
                  </button>
                  <button
                    className={panel.quiet}
                    type="button"
                    onClick={() => setConfirming(false)}
                  >
                    Odustani
                  </button>
                </div>
              </>
            )}
            {sending && (
              <p className={styles.words} role="status">
                Poslano sada: {sending.delivered}.
                {sending.failed.length > 0 &&
                  ` Nije poslano: ${sending.failed.length}. Pokušaj ponovo za nekoliko minuta.`}
              </p>
            )}
            {sending && sending.failed.length > 0 && (
              <ul className={styles.people}>
                {sending.failed.map((person) => (
                  <li key={person.email}>
                    <span dir="auto">{person.name}</span> · <span dir="ltr">{person.email}</span>
                  </li>
                ))}
              </ul>
            )}
            {sending && sending.sentTo.length > 0 && (
              <details className={styles.more}>
                <summary>Kome je poslano</summary>
                <ul className={styles.people}>
                  {sending.sentTo.map((name, index) => (
                    // Two people may share a name; the order of sending tells them apart.
                    // biome-ignore lint/suspicious/noArrayIndexKey: the list only grows at its end.
                    <li key={`${index}:${name}`} dir="auto">
                      {name}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {error && (
              <p className={panel.error} role="alert">
                {error}
              </p>
            )}
          </section>
        </div>
      </div>
    </AdminScreen>
  );
}
