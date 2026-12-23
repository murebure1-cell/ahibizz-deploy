"use client";

import { useCallback, useEffect, useState } from "react";
import { heldReasons } from "../../lib/admin-billing";
import { accountDate } from "../../lib/display-date";
import type { AdminBilling, AdminHeldEvent } from "../../server/billing/admin";
import styles from "./admin-web.module.css";

/**
 * Billing beside the membership table (specification 5.9). The administration's screen asks for
 * it next to its own rows; while billing is off the answer is 404 and the screen stays exactly
 * as it was. Bosnian only, like the rest of the administration.
 */
export type BillingLoader = () => Promise<AdminBilling | null>;
export type HeldResolver = (inboxId: string, note: string) => Promise<boolean>;

function isBilling(value: unknown): value is AdminBilling {
  if (!value || typeof value !== "object") return false;
  const { mode, accounts, held } = value as Record<string, unknown>;
  return (mode === "test" || mode === "live") && Array.isArray(accounts) && Array.isArray(held);
}

/** The administration's billing: null while it is off, and `failed` when it could not be read. */
export function useAdminBilling(
  accountId: string,
  enabled: boolean,
  load?: BillingLoader,
  resolver?: HeldResolver,
) {
  const [billing, setBilling] = useState<AdminBilling | null>(null);
  const [failed, setFailed] = useState(false);
  const read = useCallback<BillingLoader>(async () => {
    if (load) return load();
    {
      const response = await fetch("/api/checkout/admin", {
        credentials: "same-origin",
        cache: "no-store",
        headers: { "X-AhiBizz-Account-ID": accountId },
      });
      // 404: billing is off, there is nothing to show. Anything else is a failed read.
      if (response.status === 404) return null;
      const body: unknown = response.ok ? await response.json() : null;
      if (!isBilling(body)) throw new Error("billing_unavailable");
      return body;
    }
  }, [accountId, load]);
  const reload = useCallback(() => {
    // With billing off there is no request at all, so no 404 in the console either.
    if (!enabled) return;
    read()
      .then((answer) => {
        setBilling(answer);
        setFailed(false);
      })
      .catch(() => {
        setBilling(null);
        setFailed(true);
      });
  }, [enabled, read]);
  useEffect(reload, [reload]);
  const resolve = useCallback<HeldResolver>(
    async (inboxId, note) => {
      if (resolver) return resolver(inboxId, note);
      {
        const response = await fetch("/api/checkout/admin/resolve", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: { "Content-Type": "application/json", "X-AhiBizz-Account-ID": accountId },
          body: JSON.stringify({ inboxId, note }),
        });
        return response.ok;
      }
    },
    [accountId, resolver],
  );
  return { billing, failed, reload, resolve };
}

export { billingCell } from "../../lib/admin-billing";

function HeldRow({ event, onResolve }: { event: AdminHeldEvent; onResolve: HeldResolver }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <li>
      <span>
        {accountDate(event.receivedAt)} · {event.eventType} ·{" "}
        {heldReasons[event.outcome ?? ""] ?? event.outcome ?? "—"}
        {event.userName && ` · ${event.userName}`}
        {event.amountMinor !== null &&
          ` · ${(event.amountMinor / 100).toFixed(2).replace(".", ",")} ${event.currency ?? ""}`}
      </span>
      <input
        type="text"
        className={styles.search}
        aria-label="Napomena"
        placeholder="Napomena"
        maxLength={500}
        value={note}
        onChange={(change) => setNote(change.target.value)}
      />
      <button
        type="button"
        className={styles.secondary}
        disabled={busy || !note.trim()}
        onClick={() => {
          setBusy(true);
          setFailed(false);
          onResolve(event.inboxId, note.trim())
            .then((done) => setFailed(!done))
            .catch(() => setFailed(true))
            .finally(() => setBusy(false));
        }}
      >
        Riješeno
      </button>
      {failed && (
        <span role="alert" className={styles.error}>
          Nije sačuvano. Pokušaj ponovo.
        </span>
      )}
    </li>
  );
}

/** "Za provjeru": the events billing held instead of acting on them. */
export function HeldEvents({
  held,
  resolve,
  onResolved,
}: {
  held: AdminHeldEvent[];
  resolve: HeldResolver;
  onResolved: () => void;
}) {
  if (!held.length) return null;
  return (
    <section aria-label="Za provjeru">
      <h2 className={styles.boardSummary}>Za provjeru ({held.length})</h2>
      <ul className={styles.stack}>
        {held.map((event) => (
          <HeldRow
            key={event.inboxId}
            event={event}
            onResolve={async (id, note) => {
              const done = await resolve(id, note);
              if (done) onResolved();
              return done;
            }}
          />
        ))}
      </ul>
    </section>
  );
}
