"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import {
  verificationNoteLimit,
  verificationPath,
  verificationReference,
  verificationRequestText,
} from "../../lib/profile-verification";
import { Icon, type IconName } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { submitSupportRequest } from "../support/request-actions";
import flow from "../ui/flow-screen.module.css";
import { SuccessMark } from "../ui/SuccessMark";
import styles from "./verification-request.module.css";

type Step = 1 | 2 | 3;
const formId = "verification-request";

/**
 * "Zatraži verifikaciju" in three short steps, on a screen of its own: what is checked, how the
 * check goes, and the request with an optional note. The request reaches the administration as
 * a support ticket of its own kind; the check stays manual and the administration decides. The
 * mark is never bought and never comes with a membership, credits or promotion.
 */
export function VerificationRequest({
  actor,
  requestId,
  email,
  waiting,
}: {
  actor: string;
  /** Made by the server for this visit, so the same request sent twice is stored once. */
  requestId: string;
  email: string;
  /** A request is already with the administration: there is nothing more to send. */
  waiting: boolean;
}) {
  const t = useT();
  const [step, setStep] = useState<Step>(1);
  const [note, setNote] = useState("");
  const [result, action, pending] = useActionState(submitSupportRequest, {
    sent: false,
    message: "",
  });
  const heading = useRef<HTMLHeadingElement>(null);
  const length = Array.from(note.trim()).length;
  // The server draws the screen again once the request is stored, and then says it is waiting.
  const sent = result.sent || waiting;
  // Each step starts at its heading, so a keyboard and a screen reader begin where the eye does.
  function go(next: Step) {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }
  return (
    <main
      id="glavni-sadrzaj"
      className={flow.screen}
      data-design="verification-request"
      data-hides-tab-bar=""
    >
      <div className={flow.top}>
        <Link
          href={verificationPath}
          className="ui-round"
          aria-label={t("Zatvori")}
          prefetch={false}
        >
          <Icon name="close" />
        </Link>
      </div>
      {!sent && (
        <div
          className={flow.steps}
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={3}
          aria-valuenow={step}
          aria-label={t("Korak {n} od {m}", { n: step, m: 3 })}
        >
          <span data-on="" />
          <span data-on={step >= 2 ? "" : undefined} />
          <span data-on={step === 3 ? "" : undefined} />
        </div>
      )}
      {sent ? (
        <SuccessMark title={t("Zahtjev je poslan.")} focusTitle status className={flow.done}>
          {t("Administracija ti se javlja na email naloga i dogovara provjeru.")}
        </SuccessMark>
      ) : step === 1 ? (
        <section className={styles.step}>
          <h1 ref={heading} tabIndex={-1} className={flow.title}>
            {t("Šta provjeravamo")}
          </h1>
          <p className={flow.lead}>
            <Icon name="shield" aria-hidden="true" />
            <span>{t("Provjeru radi administracija, ručno.")}</span>
          </p>
          <ul className={styles.items}>
            <Item
              icon="user"
              title={t("Identitet")}
              sub={t("Da si osoba za koju se predstavljaš")}
            />
            <Item
              icon="shop"
              title={t("Vlasništvo djelatnosti")}
              sub={t("Ako imaš djelatnost, da je zaista tvoja")}
            />
          </ul>
          <p className={flow.note}>
            <Icon name="info" aria-hidden="true" />
            <span>
              {t("Oznaka se ne kupuje i ne dolazi s članarinom, kreditima ni isticanjem.")}
            </span>
          </p>
        </section>
      ) : step === 2 ? (
        <section className={styles.step}>
          <h1 ref={heading} tabIndex={-1} className={flow.title}>
            {t("Kako ide provjera")}
          </h1>
          <ol className={styles.items}>
            <Item
              number={1}
              title={t("Pošalješ zahtjev")}
              sub={t("Stiže administraciji AhiBizza")}
            />
            <Item
              number={2}
              title={t("Administracija ti se javlja")}
              sub={t("Na email naloga, da dogovorite provjeru")}
            />
            <Item
              number={3}
              title={t("Administracija odlučuje")}
              sub={t("O odluci dobijaš email")}
            />
          </ol>
          <p className={flow.note}>
            <Icon name="info" aria-hidden="true" />
            <span>
              {t(
                "Zahtjev ne znači da je oznaka dodijeljena. Odlučuje administracija nakon provjere.",
              )}
            </span>
          </p>
        </section>
      ) : (
        <form className={styles.step} id={formId} action={action}>
          <input type="hidden" name="actor" value={actor} />
          <input type="hidden" name="subject" value="help" />
          <input type="hidden" name="reference" value={verificationReference(requestId)} />
          {/* Support reads Bosnian: without a note the request still says what it is. */}
          <input type="hidden" name="details" value={note.trim() || verificationRequestText} />
          <h1 ref={heading} tabIndex={-1} className={flow.title}>
            {t("Pošalji zahtjev")}
          </h1>
          <dl className={styles.summary}>
            <dt>{t("Odgovor stiže na")}</dt>
            <dd dir="ltr">{email}</dd>
          </dl>
          <div className={styles.field}>
            <label htmlFor="verification-note">{t("Napomena za administraciju")}</label>
            <textarea
              id="verification-note"
              className="ui-input"
              value={note}
              maxLength={verificationNoteLimit}
              aria-describedby="verification-note-hint"
              onChange={(event) => setNote(event.target.value)}
              dir="auto"
            />
            <p className={styles.hint} id="verification-note-hint">
              <span>{t("Neobavezno. Na primjer, kada ti odgovara da ti se javimo.")}</span>
              <span className={styles.count} dir="ltr">
                {length} / {verificationNoteLimit}
              </span>
            </p>
          </div>
          {result.message && !sent && (
            <p className={flow.error} role="alert">
              {t(result.message)}
            </p>
          )}
        </form>
      )}
      <div className={flow.foot}>
        {sent ? (
          <Link
            href={verificationPath}
            className={`button button-ink ${flow.full}`}
            prefetch={false}
          >
            {t("U redu")}
          </Link>
        ) : step === 1 ? (
          <button type="button" className={`button button-ink ${flow.end}`} onClick={() => go(2)}>
            {t("Dalje")}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="button-link"
              disabled={pending}
              onClick={() => go(step === 3 ? 2 : 1)}
            >
              {t("Nazad")}
            </button>
            {step === 2 ? (
              <button
                key="next"
                type="button"
                className={`button button-ink ${flow.end}`}
                onClick={() => go(3)}
              >
                {t("Dalje")}
              </button>
            ) : (
              // Its own element: "Dalje" turned into this one mid-click would send the form.
              <button
                key="send"
                type="submit"
                form={formId}
                className={`button button-ink ${flow.end}`}
                disabled={pending}
              >
                {pending ? t("Šaljem…") : t("Pošalji zahtjev")}
              </button>
            )}
          </>
        )}
      </div>
    </main>
  );
}

/** One line of a step: an icon or its number, a title and a quieter line under it. */
function Item({
  icon,
  number,
  title,
  sub,
}: {
  icon?: IconName;
  number?: number;
  title: string;
  sub: string;
}) {
  return (
    <li className={styles.item}>
      {icon ? (
        <Icon name={icon} aria-hidden="true" />
      ) : (
        <span className={styles.number} aria-hidden="true">
          {number}
        </span>
      )}
      <span className={styles.text}>
        <strong>{title}</strong>
        <span>{sub}</span>
      </span>
    </li>
  );
}
