"use client";

import { useEffect, useId, useState } from "react";
import {
  adminMessageLimit,
  fillTemplate,
  type MessageTemplateId,
  messageTemplates,
} from "../../lib/admin-messages";
import { AdminRequestError, adminActorRequest, responseData } from "../../lib/admin-responses";
import { Sheet } from "../ui/Sheet";
import { requestKey } from "./admin-data";
import styles from "./admin-web.module.css";

export type PreparedMessage = {
  id: string;
  businessId: string;
  businessTitle: string;
  recipient: string;
  template: MessageTemplateId;
  values: Record<string, string>;
};

function refusal(error: unknown): string {
  if (!(error instanceof AdminRequestError))
    return "Odgovor nije stigao. Provjeri razgovor prije ponovnog slanja.";
  if (error.code === "BUSINESS_NOT_PUBLISHED" || error.code === "BUSINESS_NOT_FOUND")
    return "Djelatnost nije objavljena, pa joj se ne može pisati. Otvori odluku.";
  if (error.code === "MESSAGING_BLOCKED")
    return "Vlasnik je blokirao ovaj razgovor. Poruka nije poslana.";
  if (error.code === "MESSAGING_RATE_LIMIT") return "Previše poruka zaredom. Pokušaj malo kasnije.";
  if (error.status === 401 || error.status === 403) return "Nemaš pristup ovoj radnji.";
  if (error.status === 400) return "Provjeri tekst poruke.";
  return "Poruka trenutno nije poslana. Pokušaj ponovo.";
}

/**
 * The administrator reads the prepared message, may change it, and sends it. Nothing is sent
 * before the press on Pošalji. It goes into the conversation with the business and to the
 * owner's Obavijesti; no e-mail is written.
 */
export function MessagePreview({
  accountId,
  message,
  onClose,
  onSent,
}: {
  accountId: string;
  message: PreparedMessage | null;
  onClose: () => void;
  onSent: (id: string) => void;
}) {
  const field = useId();
  const [body, setBody] = useState("");
  const [key, setKey] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!message) return;
    let text = "";
    try {
      text = fillTemplate(message.template, message.values);
    } catch {
      text = messageTemplates[message.template].body.replace(/\{\w+\}/g, "…");
    }
    setBody(text);
    setKey(requestKey());
    setState("idle");
    setError("");
  }, [message]);
  async function send() {
    if (!message || state !== "idle") return;
    const text = body.trim();
    if (!text || text.length > adminMessageLimit || text.includes("…")) {
      setError("Dopuni poruku prije slanja.");
      return;
    }
    setState("sending");
    setError("");
    try {
      await responseData(
        await adminActorRequest(accountId)("/api/admin/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ businessId: message.businessId, body: text, requestId: key }),
        }),
      );
      setState("sent");
      onSent(message.id);
    } catch (failure) {
      setState("idle");
      setError(refusal(failure));
    }
  }
  return (
    <Sheet
      open={message !== null}
      onClose={onClose}
      title={message ? messageTemplates[message.template].title : "Poruka"}
      closeLabel="Zatvori"
    >
      {message && (
        <div className={styles.message}>
          <p className={styles.messageTo}>
            Za: <b>{message.recipient}</b> · {message.businessTitle}
          </p>
          <label htmlFor={field} className={styles.messageLabel}>
            Tekst poruke
          </label>
          <textarea
            id={field}
            className={styles.messageBody}
            value={body}
            maxLength={adminMessageLimit}
            rows={5}
            disabled={state !== "idle"}
            onChange={(event) => {
              setBody(event.target.value);
              // A changed text is a new message, with its own key.
              setKey(requestKey());
            }}
          />
          <p className={styles.messageNote}>
            Ide kao poruka od administracije u razgovor s djelatnošću i u obavijesti vlasnika. Ne
            šalje se emailom ni sama od sebe.
          </p>
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          {state === "sent" ? (
            <p role="status" className={styles.success}>
              Poslano. Poruka je u razgovoru s djelatnošću.
            </p>
          ) : null}
          <div className={styles.actions}>
            {state === "sent" ? (
              <button type="button" className={styles.primary} onClick={onClose}>
                Gotovo
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={state !== "idle"}
                  onClick={() => void send()}
                >
                  {state === "sending" ? "Šaljem…" : "Pošalji"}
                </button>
                <button type="button" className={styles.secondary} onClick={onClose}>
                  Odustani
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}
