"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { adminMailPath } from "../../lib/admin-navigation";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import type { OpeningMailSending, OpeningMailStatus, OpeningVariant } from "../../lib/opening-mail";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { AdminScreen, kit, Note, Pills, State, Who } from "./AdminKit";
import look from "./opening-mail.module.css";
import { AdminRequestError, adminActorRequest, responseData } from "./responses";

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
 * dialog. While the app is closed for the public nothing is sent, and the button says why.
 * Laid out as the prototype "ostalo/otvaranje": one card with the numbers, then the e-mail.
 *
 * `fixture` is for the local preview only: it shows a result without a server, and no request
 * is made.
 */
export function OpeningMail({
  operatorId,
  status: initialStatus,
  previews,
  fixture,
}: {
  operatorId: string;
  status: OpeningMailStatus | null;
  /** Each form of the message drawn as the e-mail itself, from the made-up examples. */
  previews?: Partial<Record<OpeningVariant, { subject: string; doc: string }>>;
  fixture?: { sending?: Pick<OpeningMailSending, "delivered" | "sentTo" | "failed"> };
}) {
  const { t } = useI18n();
  const [variant, setVariant] = useState<OpeningVariant>("sign-in");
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
  const shown = variants.find((item) => item.id === variant) ?? variants[0];
  const preview = previews?.[variant];
  const count = (value: number | undefined) => (value === undefined ? "—" : String(value));
  return (
    <AdminScreen
      title={t("Email o otvaranju")}
      backHref="/administracija"
      backLabel={t("Nazad")}
      design="opening-mail"
    >
      <section className={`${kit.card} ${kit.cardInner}`} aria-labelledby="otvaranje-naslov">
        <h2 id="otvaranje-naslov" className={look.title}>
          {t("Email o otvaranju")}
        </h2>
        <p className={look.lead}>
          {t(
            "Jedan email svima koji su tražili nalog: da je aplikacija otvorena i kako da uđu. Svaka osoba ga dobija jednom.",
          )}
        </p>
        {status && (
          <div className={look.note}>
            {status.closed ? (
              <Note tone="wait" icon="lock" role="alert">
                <b>{t(closedText)}</b>
                <br />
                {t("Otvaranje je vlasnikova odluka i samo po sebi ne šalje nijedan email.")}
              </Note>
            ) : (
              <Note tone="ok" icon="check" role="status">
                {t("Aplikacija je otvorena.")}
              </Note>
            )}
          </div>
        )}
        <dl className={look.summary}>
          <div>
            <dt>{t("Primaoci")}</dt>
            <dd>{count(status?.waiting)}</dd>
          </div>
          <div>
            <dt>{t("Od toga čeka odobrenje")}</dt>
            <dd>{count(status?.groups.pending)}</dd>
          </div>
          <div>
            <dt>{t("Ukupno")}</dt>
            <dd>{count(status ? status.waiting + status.sent : undefined)}</dd>
          </div>
          <div>
            <dt>{t("Poslano")}</dt>
            <dd>{count(status?.sent)}</dd>
          </div>
        </dl>

        <section className={look.send} aria-label={t("Slanje emaila o otvaranju")}>
          {!confirming ? (
            <button
              ref={startButton}
              className="button button-primary"
              type="button"
              disabled={busy || closed || !status?.waiting || Boolean(fixture)}
              aria-busy={busy}
              aria-describedby={closed ? "otvaranje-razlog" : undefined}
              onClick={() => {
                setSending(null);
                setError("");
                setConfirming(true);
              }}
            >
              <Icon name="mail" />
              {busy ? t("Šaljemo…") : t("Pošalji email o otvaranju")}
            </button>
          ) : (
            <div className={look.confirm}>
              <Note tone="wait" icon="warning" role="alert">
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
              </Note>
              <div className={look.actions}>
                <button className="button" type="button" onClick={() => setConfirming(false)}>
                  {t("Odustani")}
                </button>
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
              </div>
            </div>
          )}
        </section>
        {closed && status && (
          <p id="otvaranje-razlog" className={`${kit.quiet} ${look.reason}`}>
            {t("Dugme radi tek kad je aplikacija otvorena.")}
          </p>
        )}
        {sending && (
          <div className={look.result}>
            <Note tone={sending.failed.length ? "error" : "ok"} icon="check" role="status">
              {t("Poslano sada: {count}.", { count: sending.delivered })}
              {sending.failed.length > 0 && (
                <>
                  {" "}
                  {t("Nije poslano: {count}. Pokušaj ponovo za nekoliko minuta.", {
                    count: sending.failed.length,
                  })}
                </>
              )}
            </Note>
          </div>
        )}
        {sending && sending.failed.length > 0 && (
          <ul className={look.people}>
            {sending.failed.map((person) => (
              <li key={person.email}>
                <Who name={person.name} sub={person.email} />
                <State tone="error">{t("Nije poslano")}</State>
              </li>
            ))}
          </ul>
        )}
        {sending && sending.sentTo.length > 0 && (
          <details className={look.sent}>
            <summary>{t("Kome je poslano")}</summary>
            <ul className={look.people}>
              {sending.sentTo.map((name, index) => (
                // Two people may share a name; the order of sending tells them apart.
                // biome-ignore lint/suspicious/noArrayIndexKey: the list only grows at its end.
                <li key={`${index}:${name}`}>
                  <Who name={name} />
                  <State tone="ok">{t("Poslano")}</State>
                </li>
              ))}
            </ul>
          </details>
        )}
        {error && (
          <div className={look.result}>
            <Note tone="error" icon="warning" role="alert">
              {t(error)}
            </Note>
          </div>
        )}
        {!status && (
          <div className={look.result}>
            <Note tone="error" icon="warning" role="alert">
              {t("Brojevi trenutno nisu dostupni.")}
            </Note>
          </div>
        )}
      </section>

      <section className={kit.section} aria-labelledby="otvaranje-email">
        <div className={kit.sectionHead}>
          <h2 id="otvaranje-email">{t("Pogledaj email")}</h2>
        </div>
        <div className={kit.toolbar}>
          <Pills
            label={t("Varijanta emaila")}
            row
            value={variant}
            onChange={setVariant}
            items={variants.map((item) => ({
              id: item.id,
              label: t(item.title),
              count: status ? status.groups[item.key] : null,
            }))}
          />
          {shown && <span className={kit.quiet}>{t(shown.sub)}</span>}
        </div>
        {preview && (
          <div className={look.frame}>
            <iframe
              key={variant}
              title={t("Pregled emaila: {predmet}", { predmet: preview.subject })}
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={preview.doc}
            />
          </div>
        )}
        <p className={look.more}>
          <Link
            className={kit.textLink}
            href={`${adminMailPath}?primjer=opening-${variant}`}
            prefetch={false}
          >
            {t("Otvori u Email porukama")}
          </Link>
        </p>
      </section>
    </AdminScreen>
  );
}
