"use client";
import { useActionState, useEffect, useId, useRef } from "react";
import { appealSentMessage, type SupportTarget } from "../../lib/support-requests";
import { useT } from "../i18n/LocaleProvider";
import { WebIcon } from "../landing/web-icons";
import { rowStyles } from "../ui/Rows";
import styles from "./request.module.css";
import { submitSupportRequest } from "./request-actions";

/**
 * A report or an appeal to support as the fifth version draws it (prototype "Web i ulaz"): a
 * card with the reason and its button; once sent, a note that says so. What it sends is as
 * before. Account deletion asks in its own sheet (DeletionRequest).
 */
export function RequestForm({ actor, target }: { actor: string; target: SupportTarget }) {
  const t = useT();
  const id = useId();
  const sentTitle = useRef<HTMLHeadingElement>(null);
  const [result, action, pending] = useActionState(submitSupportRequest, {
    sent: false,
    message: "",
  });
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
  // The reason as a field in a grouped card and the button under it, as drawn ("Prijavi sadržaj").
  return (
    <form action={action} className={styles.form}>
      {result.message && (
        <p className={styles.error} role="alert">
          <WebIcon name="warning" />
          <span>{t(result.message)}</span>
        </p>
      )}
      <input type="hidden" name="actor" value={actor} />
      <input type="hidden" name="subject" value={target.subject} />
      <input type="hidden" name="reference" value={target.reference} />
      <div className={rowStyles.group}>
        <div className={rowStyles.card}>
          <div className={rowStyles.field}>
            <label htmlFor={`${id}-razlog`}>
              {warning ? t("Razlog žalbe") : t("Razlog prijave")}
            </label>
            <textarea id={`${id}-razlog`} name="details" required rows={4} maxLength={800} />
          </div>
        </div>
      </div>
      {target.subject === "conversation" && (
        // Said before the report is sent (the owner's decision of 2026-12-12).
        <p className={styles.formNote}>
          <WebIcon name="info" />
          <span>
            {t(
              "Kad pošalješ prijavu, administracija AhiBizza može pročitati ovaj razgovor, s porukama i fotografijama obje strane, sve dok prijavu ne obriše.",
            )}
          </span>
        </p>
      )}
      <div className={rowStyles.actions}>
        <button
          disabled={pending}
          aria-busy={pending || undefined}
          className="button button-primary"
          type="submit"
        >
          {pending ? t("Šaljem…") : warning ? t("Pošalji žalbu") : t("Pošalji prijavu")}
        </button>
      </div>
    </form>
  );
}
