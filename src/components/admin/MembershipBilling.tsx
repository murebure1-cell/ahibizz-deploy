"use client";

import { type FormEvent, useState } from "react";
import type { PaymentRow } from "../../lib/admin-payments";
import {
  AdminRequestError,
  adminActorRequest,
  errorMessage,
  responseData,
} from "../../lib/admin-responses";
import { happenedAt } from "../../lib/display-date";
import { PanelFact, PanelList, panel } from "../ui/Panel";
import { Sheet } from "../ui/Sheet";
import styles from "./numbers.module.css";

/**
 * A payment billing held instead of acting on it. Resolving writes down who looked and what was
 * concluded; it switches nothing on and sends no money back.
 */
export function HeldPaymentSheet({
  accountId,
  row,
  now,
  onClose,
  onResolved,
}: {
  accountId: string;
  row: PaymentRow | null;
  now: Date;
  onClose: () => void;
  onResolved: () => void;
}) {
  return (
    <Sheet open={row !== null} onClose={onClose} title="Uplata čeka provjeru" closeLabel="Zatvori">
      {row?.held && (
        <HeldPayment
          key={row.id}
          accountId={accountId}
          row={row}
          held={row.held}
          now={now}
          onResolved={onResolved}
        />
      )}
    </Sheet>
  );
}

function HeldPayment({
  accountId,
  row,
  held,
  now,
  onResolved,
}: {
  accountId: string;
  row: PaymentRow;
  held: NonNullable<PaymentRow["held"]>;
  now: Date;
  onResolved: () => void;
}) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function resolve(event: FormEvent) {
    event.preventDefault();
    if (saving || !note.trim()) return;
    setSaving(true);
    setError("");
    try {
      await responseData(
        await adminActorRequest(accountId)("/api/checkout/admin/resolve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inboxId: held.inboxId, note: note.trim() }),
        }),
      );
    } catch (failure) {
      // Not found: somebody has resolved it meanwhile, and the list shows with which words.
      if (!(failure instanceof AdminRequestError && failure.status === 404)) {
        setSaving(false);
        setError(errorMessage(failure));
        return;
      }
    }
    onResolved();
  }
  return (
    <form className={panel.page} onSubmit={(event) => void resolve(event)}>
      <div className={styles.facts}>
        <PanelList>
          <PanelFact label="Šta je stiglo">{held.came}</PanelFact>
          <PanelFact label="Kada">{happenedAt(row.at, now)}</PanelFact>
          <PanelFact label="Član">{row.member?.name ?? "Nije poznato"}</PanelFact>
          <PanelFact label="Iznos">{row.amount || "Nije poznat"}</PanelFact>
          <PanelFact label="Za šta je">{held.ordered ?? "Nije poznato"}</PanelFact>
          <PanelFact label="Zašto čeka" tone="danger">
            {row.reason ?? ""}
          </PanelFact>
        </PanelList>
      </div>
      <p className={panel.lead}>
        Ovim se samo bilježi šta je utvrđeno. Ništa se ne uključuje i novac se ne vraća: povrat ide
        preko Dodoa, a članarina se mijenja na kartici člana.
      </p>
      <label className={panel.field}>
        <span>Šta je utvrđeno</span>
        <textarea
          className={panel.input}
          value={note}
          maxLength={500}
          rows={3}
          required
          disabled={saving}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      {error && (
        <p className={panel.error} role="alert">
          {error}
        </p>
      )}
      <button type="submit" className={panel.main} disabled={saving || !note.trim()}>
        {saving ? "Čuvam…" : "Označi kao riješeno"}
      </button>
    </form>
  );
}
