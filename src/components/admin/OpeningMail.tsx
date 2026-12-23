"use client";

import { useEffect, useRef, useState } from "react";
import { adminMailPath, adminSectionPath } from "../../lib/admin-navigation";
import { AdminRequestError, adminActorRequest, responseData } from "../../lib/admin-responses";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import type { OpeningMailSending, OpeningMailStatus, OpeningVariant } from "../../lib/opening-mail";
import { useI18n } from "../i18n/LocaleProvider";
import { Row, RowGroup, rowStyles, ScreenBar } from "../ui/Rows";
import styles from "./preregistration-import.module.css";

const closedText = msg("Prvo otvori aplikaciju. Dok je zatvorena, ovaj email se ne šalje.");

function failure(error: unknown, delivered: number): string {
  const code = error instanceof AdminRequestError ? error.code : "";
  const status = error instanceof AdminRequestError ? error.status : 0;
  // Once a message went out, "nothing was confirmed" would be false: say what went.
  if (delivered > 0) return msg("Slanje je prekinuto. Poslano: {count}; ostale pošalji ponovo.");
  if (status === 401) return msg("Prijava više nije dostupna. Prijavi se ponovo.");
  if (status === 403) return msg("Nemaš pristup ovoj radnji.");
  if (status === 429) return msg("Previše pokušaja. Pokušaj ponovo za nekoliko minuta.");
  if (code === "APP_CLOSED") return closedText;
  if (code === "RECIPIENTS_CHANGED")
    return msg("Broj primalaca se promijenio. Provjeri novi broj i potvrdi ponovo.");
  return msg("Radnja nije uspjela. Ništa nije potvrđeno; provjeri i pokušaj ponovo.");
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
    title: msg("Sa lozinkom"),
    sub: msg("Lozinka ili Google · dugme „Prijavi se“"),
  },
  {
    id: "set-password",
    key: "setPassword",
    title: msg("Bez lozinke"),
    sub: msg("Dugme „Postavi lozinku“ s linkom za tu osobu"),
  },
  {
    id: "confirm",
    key: "confirm",
    title: msg("Email nije potvrđen"),
    sub: msg("Dugme „Potvrdi email“"),
  },
];

/**
 * "AhiBizz je otvoren", for the administration: who would get which form of the message, an
 * example of each, and one action that sends it, confirmed on the page and never in a browser
 * dialog. While the app is closed for the public nothing is sent. The screen is not drawn on
 * the canvas; it is built from the list screens' own rows, as the pre-registrations beside it.
 *
 * `fixture` is for the local preview only: it shows a result without a server, and no request
 * is made.
 */
export function OpeningMail({
  operatorId,
  status: initialStatus,
  fixture,
}: {
  operatorId: string;
  status: OpeningMailStatus | null;
  fixture?: { sending?: Pick<OpeningMailSending, "delivered" | "sentTo" | "failed"> };
}) {
  const { t } = useI18n();
  const request = adminActorRequest(operatorId);
  const [status, setStatus] = useState(initialStatus);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState<Pick<
    OpeningMailSending,
    "delivered" | "sentTo" | "failed"
  > | null>(fixture?.sending ?? null);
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
    if (fixture) return;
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
    if (busy || fixture || !status?.waiting || status.closed) return;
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

  const closed = status?.closed !== false;
  const waiting = status?.waiting ?? 0;
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen} data-design="opening-mail">
      <ScreenBar
        title={t("Email o otvaranju")}
        backHref={adminSectionPath("system")}
        backLabel={t("Alati")}
      />
      <p className={rowStyles.lead}>
        {t(
          "Jedan email svima koji su tražili nalog: da je aplikacija otvorena i kako da uđu. Svaka osoba ga dobija jednom.",
        )}
      </p>
      {status && (
        <p
          className={styles.notice}
          data-bad={status.closed ? "" : undefined}
          role={status.closed ? "alert" : "status"}
        >
          {status.closed ? t(closedText) : t("Aplikacija je otvorena.")}
        </p>
      )}

      <RowGroup title={t("Primaoci")}>
        {variants.map((variant) => (
          <Row
            key={variant.id}
            icon="mail"
            title={t(variant.title)}
            sub={t(variant.sub)}
            value={status ? String(status.groups[variant.key]) : "—"}
          />
        ))}
        <Row
          icon="clock"
          title={t("Od toga čeka odobrenje")}
          value={status ? String(status.groups.pending) : "—"}
        />
        <Row icon="people" title={t("Ukupno")} value={status ? String(status.waiting) : "—"} />
        <Row icon="check" title={t("Poslano")} value={status ? String(status.sent) : "—"} />
      </RowGroup>

      <RowGroup title={t("Pogledaj email")}>
        {variants.map((variant) => (
          <Row
            key={variant.id}
            icon="eye"
            title={t(variant.title)}
            href={`${adminMailPath}?primjer=opening-${variant.id}`}
          />
        ))}
      </RowGroup>

      <section className={styles.panel} aria-label={t("Slanje emaila o otvaranju")}>
        {!confirming ? (
          <div className={styles.actions}>
            <button
              ref={startButton}
              className="button button-primary"
              type="button"
              disabled={busy || closed || !status?.waiting || Boolean(fixture)}
              aria-busy={busy}
              onClick={() => {
                setSending(null);
                setError("");
                setConfirming(true);
              }}
            >
              {busy ? t("Šaljemo…") : t("Pošalji email o otvaranju")}
            </button>
          </div>
        ) : (
          <>
            <p role="alert">
              {t(
                bosnianForm(
                  waiting,
                  msg(
                    "Email će dobiti {count} osoba. Poslan email se ne može povući. Svaka osoba ga dobija jednom.",
                  ),
                  msg(
                    "Email će dobiti {count} osobe. Poslan email se ne može povući. Svaka osoba ga dobija jednom.",
                  ),
                  msg(
                    "Email će dobiti {count} osoba. Poslan email se ne može povući. Svaka osoba ga dobija jednom.",
                  ),
                ),
                { count: waiting },
              )}
            </p>
            <div className={styles.actions}>
              <button
                ref={confirmButton}
                className="button button-primary"
                type="button"
                onClick={() => void send()}
              >
                {t(
                  bosnianForm(
                    waiting,
                    msg("Pošalji na {count} adresu"),
                    msg("Pošalji na {count} adrese"),
                    msg("Pošalji na {count} adresa"),
                  ),
                  { count: waiting },
                )}
              </button>
              <button className="button" type="button" onClick={() => setConfirming(false)}>
                {t("Odustani")}
              </button>
            </div>
          </>
        )}
        {sending && (
          <p role="status">
            {t("Poslano sada: {count}.", { count: sending.delivered })}
            {sending.failed.length > 0 && (
              <>
                {" "}
                {t("Nije poslano: {count}. Pokušaj ponovo za nekoliko minuta.", {
                  count: sending.failed.length,
                })}
              </>
            )}
          </p>
        )}
        {sending && sending.failed.length > 0 && (
          <ul className={styles.problems}>
            {sending.failed.map((person) => (
              <li key={person.email}>
                <span dir="auto">{person.name}</span> · <span dir="ltr">{person.email}</span>
              </li>
            ))}
          </ul>
        )}
        {sending && sending.sentTo.length > 0 && (
          <details>
            <summary>{t("Kome je poslano")}</summary>
            <ul className={styles.problems}>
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
          <p className={styles.bad} role="alert">
            {t(error)}
          </p>
        )}
        {!status && (
          <p>
            {t("Brojevi trenutno nisu dostupni. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
          </p>
        )}
      </section>
    </main>
  );
}
