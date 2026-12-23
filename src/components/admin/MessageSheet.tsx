"use client";

import { useEffect, useState } from "react";
import {
  adminMessageLimit,
  type MessageTemplateId,
  messageTemplates,
} from "../../lib/admin-messages";
import { AdminRequestError, adminActorRequest, responseData } from "../../lib/admin-responses";
import { PanelChips, panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";
import { requestKey } from "./admin-data";

export type AdminMessage = {
  recipient: string;
  /** A published business of the recipient, or the recipient's own profile when there is none. */
  to: { businessId: string; title: string } | { memberId: string };
  /** The words the message opens with; empty for a letter written from the start. */
  body: string;
};

function refusal(error: unknown): string {
  if (!(error instanceof AdminRequestError))
    return "Odgovor nije stigao. Provjeri razgovor prije ponovnog slanja.";
  if (error.code === "BUSINESS_NOT_PUBLISHED" || error.code === "BUSINESS_NOT_FOUND")
    return "Djelatnost više nije objavljena, pa joj se ne može pisati.";
  if (error.code === "PERSON_NOT_FOUND")
    return "Profil ove osobe nije javan, pa joj se ne može pisati u aplikaciji. Pošalji email.";
  if (error.code === "MESSAGE_NOT_ACCEPTED" || error.code === "MESSAGE_REQUEST_REQUIRED")
    return "Ova osoba je ograničila ko joj može pisati. Pošalji email.";
  if (error.code === "MESSAGING_BLOCKED") return "Ovaj razgovor je blokiran. Poruka nije poslana.";
  if (error.code === "MESSAGING_RATE_LIMIT") return "Previše poruka zaredom. Pokušaj malo kasnije.";
  if (error.status === 401 || error.status === 403) return "Nemaš pristup ovoj radnji.";
  if (error.status === 400) return "Provjeri tekst poruke.";
  return "Poruka trenutno nije poslana. Pokušaj ponovo.";
}

/**
 * A message of the administration, read and changed before it goes. Nothing is sent before the
 * press on Pošalji. It goes into the ordinary conversation and to the recipient's Obavijesti; no
 * e-mail is written. `ready` offers prepared words.
 */
export function MessageSheet({
  accountId,
  message,
  ready = [],
  onClose,
}: {
  accountId: string;
  message: AdminMessage | null;
  ready?: readonly MessageTemplateId[];
  onClose: () => void;
}) {
  const [body, setBody] = useState("");
  const [key, setKey] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  // A changed text is a new message, with its own key; the same one sent again stays one.
  function write(text: string) {
    setBody(text);
    setKey(requestKey());
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: `write` only sets this state.
  useEffect(() => {
    if (!message) return;
    write(message.body);
    setState("idle");
    setError("");
  }, [message]);
  async function send() {
    if (!message || state !== "idle") return;
    const text = body.trim();
    if (!text) {
      setError("Napiši poruku prije slanja.");
      return;
    }
    setState("sending");
    setError("");
    const { to } = message;
    try {
      await responseData(
        await adminActorRequest(accountId)("/api/admin/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...("businessId" in to ? { businessId: to.businessId } : { memberId: to.memberId }),
            body: text,
            requestId: key,
          }),
        }),
      );
      setState("sent");
    } catch (failure) {
      setState("idle");
      setError(refusal(failure));
    }
  }
  return (
    <Sheet open={message !== null} onClose={onClose} title="Nova poruka" closeLabel="Zatvori">
      {message && (
        <>
          <p className={panel.lead}>
            {message.recipient}
            {"businessId" in message.to ? ` · ${message.to.title}` : ""}
          </p>
          {ready.length > 0 && state === "idle" && (
            <PanelChips
              label="Gotove poruke"
              chips={ready.map((id) => ({ id, label: messageTemplates[id].title }))}
              value={ready.find((id) => messageTemplates[id].body === body)}
              onChange={(id) => write(messageTemplates[id].body)}
            />
          )}
          <label className={panel.field}>
            <span>Tekst poruke</span>
            <textarea
              className={panel.input}
              value={body}
              maxLength={adminMessageLimit}
              rows={5}
              disabled={state !== "idle"}
              onChange={(event) => write(event.target.value)}
            />
          </label>
          <p className={panel.lead}>
            Stiže u Poruke i u obavijesti, od naloga administracije. Ne šalje se emailom.
          </p>
          {error && (
            <p className={panel.error} role="alert">
              {error}
            </p>
          )}
          {state === "sent" ? (
            <>
              <p role="status">Poruka je poslana.</p>
              <button type="button" className={panel.main} onClick={onClose}>
                Gotovo
              </button>
            </>
          ) : (
            <button
              type="button"
              className={panel.main}
              disabled={state !== "idle"}
              onClick={() => void send()}
            >
              {state === "sending" ? "Šaljem…" : "Pošalji"}
            </button>
          )}
        </>
      )}
    </Sheet>
  );
}
