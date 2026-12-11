"use client";
import { useActionState, useEffect, useId, useRef } from "react";
import { appealSentMessage, type SupportTarget } from "../../lib/support-requests";
import styles from "../content-hub/help.module.css";
import { useT } from "../i18n/LocaleProvider";
import { WebIcon } from "../landing/web-icons";
import { submitSupportRequest } from "./request-actions";

/**
 * A request to support as the fifth version draws it (prototype "Web i ulaz", brisanje-naloga):
 * a card with the confirmation or the reason, and its button; once sent, a note that says so.
 * What it sends is as before.
 */
export function RequestForm({ actor, target }: { actor: string; target: SupportTarget }) {
  const t = useT();
  const id = useId();
  const sentTitle = useRef<HTMLHeadingElement>(null);
  const [result, action, pending] = useActionState(submitSupportRequest, {
    sent: false,
    message: "",
  });
  const deletion = target.subject === "deletion";
  const warning = target.subject === "warning";
  useEffect(() => {
    if (result.sent) sentTitle.current?.focus();
  }, [result.sent]);
  // An appeal is confirmed as an appeal, not as a report handed to the administrator.
  if (result.sent)
    return (
      <div className={styles.sent} role="status">
        <span className={styles.sentMark}>
          <WebIcon name="check" />
        </span>
        <h3 ref={sentTitle} tabIndex={-1}>
          {warning ? t(appealSentMessage) : t(result.message)}
        </h3>
      </div>
    );
  return (
    <form action={action} className={`${styles.form} ${styles.formCard}`}>
      {result.message && (
        <p className={styles.error} role="alert">
          <WebIcon name="warning" />
          <span>{t(result.message)}</span>
        </p>
      )}
      <input type="hidden" name="actor" value={actor} />
      <input type="hidden" name="subject" value={target.subject} />
      <input type="hidden" name="reference" value={target.reference} />
      {deletion ? (
        <label className={styles.consent}>
          <input name="confirm" type="checkbox" value="yes" required />
          <span>{t("Želim trajno obrisati svoj nalog i povezane podatke.")}</span>
        </label>
      ) : (
        <div className={styles.field}>
          <label htmlFor={`${id}-razlog`}>
            {warning ? t("Razlog žalbe") : t("Razlog prijave")}
          </label>
          <textarea id={`${id}-razlog`} name="details" required rows={4} maxLength={800} />
        </div>
      )}
      <button
        disabled={pending}
        aria-busy={pending || undefined}
        className="button button-primary"
        type="submit"
      >
        {deletion && !pending && <WebIcon name="trash" />}
        {pending
          ? t("Šaljem…")
          : deletion
            ? t("Zatraži brisanje")
            : warning
              ? t("Pošalji žalbu")
              : t("Pošalji prijavu")}
      </button>
    </form>
  );
}
